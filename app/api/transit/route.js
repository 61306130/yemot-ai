import { resolveSystem, enterSystem } from '../../../lib/systems.js';
import { trackEntry, isBlocked, BLOCKED_REPLY } from '../../../lib/entries.js';
// שלוחת תחבורה ציבורית (4): אומרים מאיפה לאיפה, בוחרים מסלול, והמערכת מלווה שלב אחר שלב.
// הנסיעה נשמרת לפי מספר הטלפון - אפשר לנתק ולחזור באמצע עד שסוגרים אותה.
import { reply, readParams, tapRead, recordRead, downloadRecording } from '../../../lib/yemot.js';
import { say, callFileName } from '../../../lib/voice.js';
import { transcribeBoth, quickAnswer as aiAnswer } from '../../../lib/ai.js';
import {
  loadTrip, saveTrip, deleteTrip, listPlaces, savePlace, geocode, planTrip, logSearch,
  buildSteps, nextArrival, arrivalText, hhmm,
} from '../../../lib/transit.js';
import { logError, getSettings, loadState, saveState } from '../../../lib/store.js';
import { waitUntil } from '@vercel/functions';
import { holdMusic } from '../../../lib/music.js';
import { bg } from '../../../lib/bg.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ASK = 'לאן נוסעים? אמרו מאיפה לאיפה, למשל: מהתחנה המרכזית בירושלים לעזריאלי בתל אביב. ' +
  'אפשר גם לשמור מקום, למשל: תשמור את רחוב הרצל 5 בירושלים בתור בית. דברו אחרי הצליל, ובסיום הקישו סולמית.';
const ASK_FROM = 'מאיפה אתם רוצים לנסוע? אמרו את מקום המוצא עם שם העיר. אפשר גם לומר מתי, למשל בעוד שעה, או בשמונה בבוקר. ' +
  'אפשר גם לשמור מקום, למשל: תשמור את רחוב הרצל 5 בירושלים בתור בית. דברו אחרי הצליל, ובסיום הקישו סולמית.';
const ASK_TO = 'ולאן אתם רוצים להגיע? אמרו את היעד עם שם העיר, דברו אחרי הצליל, ובסיום הקישו סולמית.';
const SEARCHING = 'מחפש מסלולים';
const NAV_KEYS = 'לשמיעה חוזרת ועדכון, הקישו 2. לשלב הקודם, הקישו 3. לסיום, הקישו 9.';

export async function GET(request) {
  return handle(request);
}
export async function POST(request) {
  return handle(request);
}

async function handle(request) {
  const p = await readParams(request);
  // מערכת של משתמש (k) - הקבצים וההקלטות עוברים דרך הטוקן שלה
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply('', 'תחבורה'); }
  trackEntry(p, request, sys);
  if (await isBlocked(p.ApiPhone)) return reply(BLOCKED_REPLY);
  const callId = p.ApiCallId || 'x';
  const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : `hidden-${callId}`;

  // הקלט האחרון (s1, s2, ...)
  const idx = Object.keys(p).filter((k) => /^s\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`s${n}`]) : null;
  const next = `s${n + 1}`;
  // אותו קול ואותה מהירות כמו התשובות של בוטי (הקול החדש, מהירות 8)
  const R = (await getSettings().catch(() => ({})))['voice.answerRate'] ?? 8;
  let dynN = 0; // כמה קבצים משתנים באותה תשובה - כל אחד בשם משלו
  // שם קובץ: מזהה השיחה + זוגיות התור (שלא יתנגש עם התור הקודם) + מספר הקובץ בתשובה
  const dyn = (text) => say(text, { name: callFileName(callId, n) + String(dynN++ % 10), rate: R }); // טקסט משתנה
  const fixed = (text) => say(text, { cache: true, rate: R }); // טקסט קבוע

  try {
    let trip = (await loadTrip(phone)) || {};

    // ---------- כניסה לשלוחה: שואלים קודם מאיפה ----------
    if (!n) {
      if (trip.stage === 'nav') {
        trip.pending = 'resume';
        await saveTrip(phone, trip);
        return reply(tapRead([await dyn(`יש לכם נסיעה פעילה אל ${trip.dest}. להמשך הנסיעה, הקישו 1. לנסיעה חדשה, הקישו 2.`)], next));
      }
      trip = { pending: 'askfrom' };
      await saveTrip(phone, trip);
      return reply(recordRead([await fixed(ASK_FROM)], next));
    }

    // ---------- המשך נסיעה קיימת ----------
    if (trip.pending === 'resume') {
      if (input === '0') return reply('go_to_folder=/');
      if (input === '1') {
        trip.pending = 'nav';
        trip.idle = 0;
        await saveTrip(phone, trip);
        return navReply(trip, phone, next, dyn, true, '', fixed);
      }
      trip = { pending: 'askfrom' };
      await saveTrip(phone, trip);
      return reply(recordRead([await fixed(ASK_FROM)], next));
    }

    // ---------- מקום המוצא: מקליטים, מזהים, ומוודאים שקיים ----------
    if (trip.pending === 'askfrom') {
      if (input === 'None' || !input) return reply(recordRead([await fixed(ASK_FROM)], next));
      const r = await resolveOne(input, p.ApiExtension, phone, 'from');
      if (r.saved) { // נשמר מקום - שואלים שוב מאיפה
        await saveTrip(phone, { pending: 'askfrom' });
        return reply(recordRead([await dyn(r.say), await fixed('עכשיו, מאיפה אתם רוצים לנסוע? אמרו את מקום המוצא אחרי הצליל, ובסיום סולמית.')], next));
      }
      if (r.notfound || r.say) {
        await saveTrip(phone, { pending: 'askfrom' });
        return reply(recordRead([await dyn(r.notfound ? `לא מצאתי את ${r.label || 'המקום'}. נסו שוב, ואמרו גם את שם העיר.` : r.say), await fixed('אמרו את מקום המוצא אחרי הצליל, ובסיום סולמית.')], next));
      }
      trip = { pending: 'askto', fromPlace: r.place, origin: r.place.name, when: r.when || null };
      await saveTrip(phone, trip);
      return reply(recordRead([await dyn(`מצאתי: ${r.place.name}.`), await fixed(ASK_TO)], next));
    }

    // ---------- היעד: מקליטים, מזהים, ומוודאים שקיים ----------
    if (trip.pending === 'askto') {
      if (input === 'None' || !input) return reply(recordRead([await fixed(ASK_TO)], next));
      const r = await resolveOne(input, p.ApiExtension, phone, 'to');
      if (r.notfound || r.say) {
        await saveTrip(phone, { ...trip, pending: 'askto' });
        return reply(recordRead([await dyn(r.notfound ? `לא מצאתי את ${r.label || 'היעד'}. נסו שוב, ואמרו גם את שם העיר.` : r.say), await fixed('אמרו את היעד אחרי הצליל, ובסיום סולמית.')], next));
      }
      // יש מוצא ויעד מאומתים - מתכננים מסלול (איטי, עם מנגינת המתנה)
      const jobKey = `tplan:${callId}:${n}`;
      trip = { ...trip, pending: 'planning', toPlace: r.place, dest: r.place.name, planJob: jobKey };
      await saveTrip(phone, trip);
      await saveState(jobKey, { status: 'working', at: Date.now() });
      const work = plan(trip.fromPlace, r.place, trip.when, phone)
        .then((result) => saveState(jobKey, { status: 'done', result, at: Date.now() }))
        .catch((e) => saveState(jobKey, { status: 'error', error: String(e?.message || e).slice(0, 200), at: Date.now() }));
      waitUntil(work);
      const quick = await Promise.race([work.then(() => true), new Promise((r2) => setTimeout(() => r2(false), 1500))]);
      if (quick) return reply(tapRead([await fixed(SEARCHING)], next, 1));
      const music = await holdMusic(undefined, { round: 1 }).catch(() => null);
      return reply(tapRead([await fixed(SEARCHING), ...(music ? [music] : [])], next, 1));
    }

    // ---------- המתנה לתכנון המסלול ----------
    if (trip.pending === 'planning') {
      const jobKey = trip.planJob;
      let job = await loadState(jobKey).catch(() => null);
      for (let i = 0; job?.status === 'working' && i < 8; i++) { await new Promise((r) => setTimeout(r, 900)); job = await loadState(jobKey).catch(() => null); }
      let result;
      if (job?.status === 'done') result = job.result;
      else if (job?.status === 'working' && Date.now() - job.at < 40000) {
        const music = await holdMusic(undefined, { round: 2 }).catch(() => null);
        return reply(tapRead([music || 't-רק עוד רגע'], next, 1));
      } else result = await plan(trip.fromPlace, trip.toPlace, trip.when, phone);
      if (!result.options?.length) {
        const d = trip.dest; await deleteTrip(phone);
        return reply(`id_list_message=${await dyn(`לא מצאתי כרגע מסלול אל ${d}. נסו שוב מאוחר יותר.`)}&go_to_folder=/`);
      }
      logSearch(phone, { from: trip.fromPlace, to: trip.toPlace, options: result.options }).catch(() => {});
      trip = { pending: 'choose', options: result.options, dest: trip.dest, origin: trip.origin, fromPlace: trip.fromPlace, toPlace: trip.toPlace };
      await saveTrip(phone, trip);
      return reply(tapRead([await dyn(optionsText(trip)), await fixed('לבחירה, הקישו את מספר האפשרות. לחזרה לתפריט הראשי, הקישו 0.')], next, 10));
    }

    // ---------- בחירת מסלול ----------
    if (trip.pending === 'choose') {
      if (input === '0') return reply('go_to_folder=/'); // מקש גלובלי: חזרה לתפריט הראשי
      const opt = trip.options?.[Number(input) - 1];
      if (input === 'None' || !opt) {
        if (input !== 'None') {
          return reply(tapRead([await dyn(`אין אפשרות מספר ${input}. ` + optionsText(trip)), await fixed('לבחירה, הקישו את מספר האפשרות. לחזרה לתפריט, הקישו 0.')], next, 10));
        }
        trip = { pending: 'askfrom' };
        await saveTrip(phone, trip);
        return reply(recordRead([await fixed(ASK_FROM)], next));
      }
      trip = {
        stage: 'nav', pending: 'nav', dest: trip.dest, origin: trip.origin,
        fromPlace: trip.fromPlace, toPlace: trip.toPlace,
        steps: buildSteps(opt, trip.dest), step: 0, idle: 0,
      };
      await saveTrip(phone, trip);
      prewarm(trip.steps, fixed);
      return navReply(trip, phone, next, dyn, false, `בחרתם: ${opt.walkOnly ? 'ברגל' : opt.summary}. `, fixed);
    }

    // ---------- הצעת נסיעה חזרה (אחרי שהגענו) ----------
    if (trip.pending === 'return_offer') {
      if (input === '0') { await deleteTrip(phone); return reply('go_to_folder=/'); }
      if (input === '1' && trip.fromPlace && trip.toPlace) {
        const options = await planTrip(trip.toPlace, trip.fromPlace);
        if (!options.length) {
          await deleteTrip(phone);
          return reply(`id_list_message=${await dyn(`לא מצאתי כרגע מסלול חזרה אל ${trip.origin}. נסיעה טובה.`)}&go_to_folder=/`);
        }
        trip = {
          pending: 'choose', options,
          dest: trip.origin, origin: trip.dest,
          fromPlace: trip.toPlace, toPlace: trip.fromPlace,
        };
        await saveTrip(phone, trip);
        return reply(tapRead([await dyn(optionsText(trip)), await fixed('לבחירה, הקישו את מספר האפשרות. לסיום, הקישו אפס.')], next, 10));
      }
      await deleteTrip(phone);
      return reply(`id_list_message=${await fixed('נסיעה טובה ולהתראות.')}&go_to_folder=/`);
    }

    // ---------- ניווט ----------
    if (trip.pending === 'nav') {
      if (input === '0') return reply('go_to_folder=/');
      if (input === '9') {
        await deleteTrip(phone);
        return reply(`id_list_message=${await fixed('הנסיעה נסגרה. נסיעה טובה.')}&go_to_folder=/`);
      }
      if (input === 'None') {
        trip.idle = (trip.idle || 0) + 1;
        await saveTrip(phone, trip);
        if (trip.idle >= 2) {
          return reply(`id_list_message=${await fixed('הנסיעה שמורה. אפשר להתקשר שוב בכל רגע ולהמשיך מאותה נקודה.')}&go_to_folder=hangup`);
        }
        return navReply(trip, phone, next, dyn, true, '', fixed);
      }
      trip.idle = 0;
      if (input === '1') trip.step = Math.min(trip.step + 1, trip.steps.length - 1);
      if (input === '3') trip.step = Math.max(trip.step - 1, 0);
      await saveTrip(phone, trip);
      return navReply(trip, phone, next, dyn, input === '2', '', fixed);
    }

    // מצב לא צפוי - מתחילים מחדש
    await saveTrip(phone, { pending: 'askfrom' });
    return reply(recordRead([await fixed(ASK_FROM)], next));
  } catch (err) {
    logError('transit', err);
    await saveTrip(phone, { pending: 'askfrom' }).catch(() => {});
    return reply(recordRead([await fixed('סליחה, הייתה תקלה. אמרו שוב מאיפה אתם רוצים לנסוע, אחרי הצליל ובסיום סולמית.')], next));
  }
}

// ---------- הקראת השלב הנוכחי ----------
// כל שלב מורכב מקבצים: טקסט השלב והמקשים - קבועים ונשמרים מראש (מיידי), ורק זמן ההגעה של הקו נוצר בזמן אמת
const KEYS_TEXT = {
  wait: 'כשעליתם, הקישו 1. ' + NAV_KEYS,
  ride: 'כשירדתם, הקישו 1. ' + NAV_KEYS,
  walk: 'כשהגעתם לתחנה, הקישו 1. ' + NAV_KEYS,
  walk_dir: 'לכיוון הבא, הקישו 1. ' + NAV_KEYS,
  walk_end: 'כשהגעתם, הקישו 1. ' + NAV_KEYS,
};
// יצירת הקול של כל השלבים מראש, ברקע - כדי שהמעבר בין השלבים יהיה מיידי
function prewarm(steps, fixed) {
  const texts = [...new Set([...steps.map((x) => x.text), ...Object.values(KEYS_TEXT), 'השלב הנוכחי:'])];
  bg(async () => {
    for (let i = 0; i < texts.length; i += 4) await Promise.all(texts.slice(i, i + 4).map((t) => fixed(t).catch(() => {})));
  });
}

async function navReply(trip, phone, next, dyn, repeat, prefix = '', fixed = (t) => dyn(t)) {
  const step = trip.steps[trip.step];
  if (step.type === 'arrived') {
    // הגענו - מציעים נסיעה חזרה במקום פשוט לסיים
    if (trip.fromPlace && trip.toPlace) {
      trip.pending = 'return_offer';
      trip.stage = 'return_offer';
      await saveTrip(phone, trip);
      return reply(tapRead([await dyn(prefix + step.text + ` לתכנון נסיעה חזרה אל ${trip.origin}, הקישו 1. לסיום, הקישו כוכבית.`)], next, 8));
    }
    await deleteTrip(phone);
    return reply(`id_list_message=${await dyn(prefix + step.text)}&go_to_folder=/`);
  }
  const files = [];
  if (prefix) files.push(dyn(prefix));
  if (repeat) files.push(fixed('השלב הנוכחי:'));
  files.push(fixed(step.text));
  if (step.type === 'wait') files.push(nextArrival(step.leg).then((a) => dyn(arrivalText(step.leg, a))));
  files.push(fixed(KEYS_TEXT[step.type] || NAV_KEYS));
  return reply(tapRead(await Promise.all(files), next, 30));
}

function transfersWord(t) {
  if (t <= 0) return 'נסיעה ישירה';
  if (t === 1) return 'החלפה אחת';
  if (t === 2) return 'שתי החלפות';
  return `${t} החלפות`;
}

function optionsText(trip) {
  const opts = trip.options;
  const count = opts.length === 1 ? 'אפשרות אחת' : `${opts.length} אפשרויות`;
  return (
    `הבנתי: מ${trip.origin}, אל ${trip.dest}. מצאתי ${count}. ` +
    opts
      .map(
        (o, i) =>
          o.walkOnly
            ? `אפשרות ${i + 1}: ברגל, ${o.minutes} דקות הליכה, עם הכוונה רחוב אחרי רחוב.`
            : `אפשרות ${i + 1}: ${o.summary}. ${transfersWord(o.transfers)}. ` +
              `${o.minutes} דקות. יציאה ב-${hhmm(o.start)}, הגעה ב-${hhmm(o.end)}.`
      )
      .join(' ')
  );
}

// ---------- הבנת הבקשה, חיפוש מקומות ותכנון ----------
// זיהוי מקום בודד (מוצא או יעד) מהקלטה, עם אימות שהוא קיים דרך geocode
async function resolveOne(rec, ext, phone, role) {
  const audio = await downloadRecording(rec, ext);
  const versions = await transcribeBoth(audio, 'מקום בתחבורה ציבורית בישראל: רחוב ומספר בית, שכונה, עיר, תחנה, קניון או בית חולים' + (role === 'from' ? ', ואולי זמן יציאה' : ''));
  if (!versions.length) return { say: 'לא שמעתי.' };
  return resolveOneText(versions, phone, role);
}
async function resolveOneText(versions, phone, role) {
  if (typeof versions === 'string') versions = [['text', versions]];
  const text = versions.length === 1 ? versions[0][1]
    : 'שתי גרסאות תמלול של אותה הקלטה (ייתכנו שגיאות בשמות), בחר את ההגיוני:\n' + versions.map(([w, t], i) => `גרסה ${i + 1}: ${t}`).join('\n');
  const places = await listPlaces(phone);
  const names = places.map((x) => x.name);
  const system = `אתה מפענח ${role === 'from' ? 'את מקום המוצא' : 'את היעד'} לנסיעה בתחבורה ציבורית בישראל. החזר JSON בלבד.
הטקסט מתמלול טלפוני ועלול להכיל שגיאות - תקן שמות ערים, רחובות ומקומות מוכרים לכתיב הנכון.
החזר {"name":"שם המקום בלי העיר","city":"העיר בכתיב רשמי"${role === 'from' ? ',"when":{...} (אופציונלי)' : ''}}.
${role === 'from' ? 'when רק אם נאמר זמן: {"inMinutes":N} עבור "בעוד שעה", או {"atTime":"HH:MM","arriveBy":false} ליציאה בשעה, {"atTime":"HH:MM","arriveBy":true} להגעה עד שעה. אם לא נאמר זמן - אל תכלול when.\n' : ''}אם המשתמש מתייחס למקום שמור (למשל "מהבית"), החזר {"saved":"שם המקום השמור בדיוק כפי שהוא ברשימה"}.
${role === 'from' ? 'אם המשתמש מבקש לשמור מקום: {"intent":"save","name":"שם קצר כמו בית","place":{"name":"...","city":"..."}}.\n' : ''}מקומות שמורים של המשתמש: ${names.length ? names.join(', ') : 'אין'}.`;
  const { text: raw } = await aiAnswer(system, [{ role: 'user', text }]);
  let r; try { r = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); } catch { r = {}; }
  if (r.intent === 'save' && r.name && r.place?.name) {
    const place = await geocode(r.place);
    if (!place) return { say: `לא מצאתי את הכתובת ${[r.place.name, r.place.city].filter(Boolean).join(' ')}.` };
    await savePlace(phone, String(r.name).trim(), place);
    return { saved: true, say: `שמרתי את ${place.name} בתור ${r.name}.` };
  }
  const saved = r.saved && places.find((pl) => pl.name === String(r.saved).trim());
  const place = saved ? { name: saved.name, lat: saved.lat, lon: saved.lon }
    : (r.name ? await geocode({ name: r.name, city: r.city || '' }) : null);
  if (!place) return { notfound: true, label: [r.name, r.city].filter(Boolean).join(' ') };
  return { place, when: r.when };
}
// תכנון מסלול בין שני מקומות מאומתים
async function plan(from, to, when, phone) {
  const options = await planTrip(from, to, parseWhen(when));
  return { options };
}
async function search(rec, ext, phone) {
  const audio = await downloadRecording(rec, ext);
  const t0 = Date.now();
  const versions = await transcribeBoth(
    audio,
    'בקשת נסיעה בתחבורה ציבורית בישראל: מאיפה לאיפה. שמות רחובות ומספרי בתים, שכונות, ערים, תחנות, קניונים ובתי חולים.'
  );
  console.log('תחבורה: תמלולים:', JSON.stringify(versions), Date.now() - t0, 'ms');
  if (!versions.length) return { say: 'לא שמעתי.' };
  return searchText(versions, phone);
}

export async function searchText(versions, phone) {
  if (typeof versions === 'string') versions = [['text', versions]];
  const text =
    versions.length === 1
      ? versions[0][1]
      : `יש שתי גרסאות תמלול של אותה הקלטה (מערכות שונות, ייתכנו שגיאות בשמות). שקול את שתיהן ובחר את מה שהגיוני ככתובת או מקום אמיתי בישראל:\n` +
        versions.map(([who, t], i) => `גרסה ${i + 1}: ${t}`).join('\n');

  const places = await listPlaces(phone);
  const names = places.map((x) => x.name);
  const system = `אתה מפענח בקשות לתחבורה ציבורית בישראל. החזר JSON בלבד.
הטקסט הגיע מתמלול של הקלטה טלפונית ועלול להכיל שגיאות - תקן שמות של ערים, רחובות, שכונות ומקומות מוכרים בישראל לכתיב הנכון.
לכל מקום החזר אובייקט {"name":"...","city":"..."}:
- name: שם המקום בלי העיר (רחוב ומספר בית, תחנה, קניון, בית חולים, שכונה וכו')
- city: שם העיר בכתיב הרשמי. אם לא נאמרה עיר, נחש לפי ההקשר (למשל עיר המוצא), ואם אי אפשר - השאר ריק.
אם המשתמש מבקש נסיעה: {"intent":"trip","from":{...},"to":{...},"when":{...}}
שדה when אופציונלי, רק אם המשתמש ציין זמן:
- {"inMinutes":60} אם אמר "בעוד שעה" / "בעוד חצי שעה" וכדומה.
- {"atTime":"HH:MM","arriveBy":false} אם אמר "בשמונה בבוקר" (יציאה בשעה זו).
- {"atTime":"HH:MM","arriveBy":true} אם אמר "אני צריך להגיע עד תשע" (הגעה עד שעה זו).
אם לא צוין זמן, אל תכלול את השדה when (ברירת מחדל: עכשיו).
אם המשתמש מבקש לשמור מקום: {"intent":"save","name":"שם קצר כמו בית או עבודה","place":{...}}
אחרת: {"intent":"unknown"}
מקומות שמורים של המשתמש: ${names.length ? names.join(', ') : 'אין'}.
אם המשתמש מתייחס למקום שמור (למשל "מהבית"), החזר עבורו {"saved":"שם המקום השמור בדיוק כפי שהוא ברשימה"}.`;
  const { text: raw } = await aiAnswer(system, [{ role: 'user', text }]);
  let req;
  try {
    req = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  } catch {
    req = { intent: 'unknown' };
  }

  console.log('תחבורה: פוענח:', JSON.stringify(req));
  const label = (x) => (typeof x === 'string' ? x : [x?.name, x?.city].filter(Boolean).join(' '));

  if (req.intent === 'save' && req.name && req.place?.name) {
    const place = await geocode(req.place);
    if (!place) return { say: `לא מצאתי את הכתובת ${label(req.place)}.` };
    await savePlace(phone, req.name.trim(), place);
    return { say: `שמרתי את ${place.name} בתור ${req.name}.` };
  }
  if (req.intent !== 'trip' || !req.to) return { say: 'לא הבנתי מאיפה לאיפה נוסעים.' };
  if (!req.from) return { say: 'לא שמעתי מאיפה יוצאים.' };

  const resolve = async (x) => {
    const savedName = x?.saved || (typeof x === 'string' ? x : null);
    const saved = savedName && places.find((pl) => pl.name === String(savedName).trim());
    if (saved) return { name: saved.name, lat: saved.lat, lon: saved.lon };
    return geocode(typeof x === 'string' ? x : { name: x?.name || '', city: x?.city || '' });
  };
  const [from, to] = await Promise.all([resolve(req.from), resolve(req.to)]);
  console.log('תחבורה: נמצא:', from?.name, '->', to?.name);
  if (!from) return { say: `לא מצאתי את המקום ${label(req.from)}.` };
  if (!to) return { say: `לא מצאתי את המקום ${label(req.to)}.` };

  const plan = parseWhen(req.when);
  const options = await planTrip(from, to, plan);
  if (!options.length) {
    const whenNote = plan.when ? ' בזמן שביקשת' : ' בשעות הקרובות';
    return { say: `לא מצאתי מסלול בתחבורה ציבורית מ${from.name} אל ${to.name}${whenNote}.` };
  }
  return { from, to, options, said: versions[0]?.[1] || '' };
}

// הפיכת תיאור הזמן מה-AI ל-{ when: Date, arriveBy }
function parseWhen(when) {
  if (!when || typeof when !== 'object') return {};
  try {
    if (when.inMinutes > 0) return { when: new Date(Date.now() + when.inMinutes * 60000), arriveBy: false };
    if (when.atTime && /^\d{1,2}:\d{2}$/.test(when.atTime)) {
      const [h, m] = when.atTime.split(':').map(Number);
      // בונים תאריך בשעון ישראל, להיום. אם השעה כבר עברה - למחר
      const now = new Date();
      const il = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
      il.setHours(h, m, 0, 0);
      if (il.getTime() < now.getTime() - 60000) il.setDate(il.getDate() + 1);
      // התאמה חזרה ל-UTC דרך הפרש שעון ישראל
      const offset = now.getTime() - new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' })).getTime();
      return { when: new Date(il.getTime() + offset), arriveBy: !!when.arriveBy };
    }
  } catch {}
  return {};
}
