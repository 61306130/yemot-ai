// שלוחת כוכבית: פתיחת מספר אישי של בוטי, או הטמעת מודול בודד בקו שכבר יש לכם.
// להגדרה בימות: type=api , api_link=https://<הדומיין>/api/setup
import { reply, readParams, digitsRead, tapRead } from '../../../lib/yemot.js';
import { say, speakToPath } from '../../../lib/voice.js';
import { checkLogin, provisionSystem, embedModule, SERVICES, enterSystem } from '../../../lib/systems.js';
import { loadState, saveState, logError } from '../../../lib/store.js';
import { hasDb, sql } from '../../../lib/db.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// מי שאין לו מערכת: אם הוגדרה שלוחת העברה אמיתית בימות (SETUP_ROUTING_FOLDER, type=routing_yemot)
// מעבירים אליה. אחרת - משמיעים הנחיה קולית (בלי go_to_folder לשלוחה שלא קיימת, שגרם ל"אינה ניתנת להפעלה").
const NEW_SYSTEM_FOLDER = process.env.SETUP_ROUTING_FOLDER || '';
const spell = (d) => String(d).split('').join(' ');
// המודולים להטמעה, לפי הקשה
const MODULES = { 1: 'yemot', 2: 'news', 3: 'transit', 4: 'search', 5: 'translate' };
const MOD_NAME = { yemot: 'בוטי העוזר החכם', news: 'מהדורת החדשות', transit: 'בוט התחבורה', search: 'מידע על חנויות ועסקים', translate: 'התרגומון' };

async function handle(request) {
  const p = await readParams(request);
  // הקול של setup חייב לעלות למערכת שממנה המתקשר חייג (לפי ה-DID), אחרת ימות לא מוצא את הקובץ ב-ivr2 שלה → שגיאה.
  // (setup לא מקבל k/h כי הוא עובד לפי הטלפון, אז מזהים את המערכת הנוכחית דרך ה-DID.)
  try {
    if (p.ApiDID && hasDb) {
      const [sys] = await sql`select did, password, key from systems where did = ${p.ApiDID} and status = 'active'`;
      if (sys) enterSystem({ token: `${sys.did}:${sys.password}`, key: sys.key, did: sys.did });
    }
  } catch (e) { logError('setup-dbg', 'enterSystem: ' + String(e?.message || e).slice(0, 100)); }
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply(''); }
  try { (await import('../../../lib/entries.js')).touchLive(p, {}, 'setup'); } catch (e) { logError('setup-dbg', 'touchLive: ' + String(e?.message || e).slice(0, 100)); }
  const callId = p.ApiCallId || 'x';
  const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : '';
  const key = `setup-${callId}`;
  const idx = Object.keys(p).filter((k) => /^q\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`q${n}`]) : null;
  const next = `q${n + 1}`;
  const S = (t) => say(t, { cache: true });
  const D = (t, tag) => say(t, { name: `setup-${callId}-${tag}` });
  const ask1 = async (text, sec = 15) => reply(tapRead([await S(text)], next, sec));
  const askDigits = async (text, min, max, dyn) => reply(digitsRead([dyn ? await D(text, dyn) : await S(text)], next, { min, max, secWait: 20 }));
  const bye = async (text) => reply(`id_list_message=${await S(text)}&go_to_folder=hangup`);
  const ownerName = async () => (hasDb && phone ? (await sql`select name from callers where phone = ${phone}`.catch(() => []))[0]?.name || null : null);

  try {
    let st = (n && (await loadState(key))) || null;
    const save = (x) => saveState(key, (st = { ...st, ...x }));

    // ---------- פתיחה ----------
    if (!n || !st) {
      st = {};
      await save({ stage: 'top', tries: 0 });
      return ask1('הגעתם לפתיחת מספר אישי של בוטי. חשוב לדעת: פתיחת מערכת בימות המשיח היא בחינם לגמרי, בלי שום עלות. ' +
        'החיבור נעשה על אחריותכם בלבד, ואין לנו אחריות על המערכת שלכם או על תקלות שייתכנו בה. ' +
        'אם כבר יש לכם מערכת בימות המשיח, הקישו 1. לפתיחת מערכת חדשה, הקישו 2. ' +
        'ואם אתם רק רוצים לשלב את בוטי או שירות אחר בקו שכבר יש לכם, הקישו 3.');
    }
    if (input === 'None') {
      if ((st.silent = (st.silent || 0) + 1) >= 3) return bye('לא נקלטה בחירה. להתראות!');
      await save({});
    }

    // ---------- תפריט ראשי ----------
    if (st.stage === 'top') {
      if (input === '2') {
        // יש שלוחת העברה אמיתית - מעבירים אליה
        if (NEW_SYSTEM_FOLDER) {
          return reply(`id_list_message=${await S('מעבירים אתכם עכשיו לימות המשיח לפתיחת מערכת חדשה בחינם. ' +
            'כשתבחרו סיסמה, רשמו אותה בצד. בסיום, חזרו לכאן והקישו 1.')}&go_to_folder=${NEW_SYSTEM_FOLDER}`);
        }
        // אין שלוחת העברה - משמיעים הנחיה ומחזירים לתפריט (בלי לקרוס)
        await save({ stage: 'top', tries: 0 });
        return ask1('כדי לפתוח מערכת חדשה בחינם בימות המשיח, התקשרו למוקד ימות המשיח ופתחו מערכת. רשמו את מספר המערכת והסיסמה. ' +
          'לאחר שפתחתם, חזרו לכאן: אם יש לכם כבר מערכת, הקישו 1. לשילוב בוטי בקו קיים, הקישו 3.');
      }
      if (input === '3') { await save({ stage: 'embed_mod' }); return embedAsk(); }
      if (input === '1') { await save({ stage: 'did', flow: 'full' }); return askDigits('מצוין. הקישו את מספר המערכת שלכם, ובסיום סולמית.', 9, 10); }
      return ask1('אם יש לכם מערכת, הקישו 1. לפתיחת מערכת חדשה, הקישו 2. לשילוב שירות בקו שלכם, הקישו 3.');
    }

    // ---------- הטמעת מודול: בחירת השירות ----------
    async function embedAsk() {
      return reply(digitsRead([await S('איזה שירות לשלב אצלכם? לבוטי העוזר החכם, הקישו 1. למהדורת החדשות, הקישו 2. ' +
        'לבוט התחבורה, הקישו 3. למידע על חנויות ועסקים, הקישו 4. לתרגומון, הקישו 5. אפשר לשלב עוד שירותים בשיחות נוספות.')], next, { min: 1, max: 1, secWait: 15 }));
    }
    if (st.stage === 'embed_mod') {
      const route = MODULES[input];
      if (!route) return embedAsk();
      await save({ stage: 'did', flow: 'embed', route });
      return askDigits(`${MOD_NAME[route]}. הקישו את מספר המערכת שבה לשלב אותו, ובסיום סולמית.`, 9, 10);
    }

    // ---------- מספר מערכת (לשני המסלולים) ----------
    if (st.stage === 'did') {
      if (!/^0\d{8,9}$/.test(input || '')) {
        if (++st.tries > 3) return bye('לא הצלחנו לקלוט את מספר המערכת. נסו שוב מאוחר יותר. להתראות!');
        await save({});
        return askDigits('המספר לא תקין. הקישו את מספר המערכת המלא, ובסיום סולמית.', 9, 10);
      }
      await save({ stage: 'did_ok', did: input });
      return reply(tapRead([await D(`הקשתם: ${spell(input)}. אם נכון, הקישו 1. לתיקון, הקישו 2.`, 'd')], next, 15));
    }
    if (st.stage === 'did_ok') {
      if (input !== '1') { await save({ stage: 'did' }); return askDigits('הקישו שוב את מספר המערכת, ובסיום סולמית.', 9, 10); }
      await save({ stage: 'pw' });
      return askDigits('הקישו את סיסמת המערכת, ובסיום סולמית.', 1, 15);
    }

    // ---------- סיסמה + בדיקה ----------
    if (st.stage === 'pw') {
      const pw = input && input !== 'None' ? input : '';
      if (!pw || !(await checkLogin(st.did, pw))) {
        if (++st.tries > 3) return bye('מספר המערכת או הסיסמה אינם נכונים. בדקו ונסו שוב מאוחר יותר. להתראות!');
        await save({ stage: 'did' });
        return askDigits('לא הצלחנו להתחבר. נתחיל שוב: הקישו את מספר המערכת, ובסיום סולמית.', 9, 10);
      }
      await save({ pw });
      if (st.flow === 'embed') {
        await save({ stage: 'embed_slot' });
        return askDigits(`התחברנו. באיזו שלוחה לשים את ${MOD_NAME[st.route]}? הקישו מספר שלוחה, למשל 6, ובסיום סולמית. ` +
          'אם כבר יש שם משהו, הוא יוחלף.', 1, 2);
      }
      await save({ stage: 'confirm' });
      return ask1('התחברנו למערכת שלכם. אנחנו נבנה בה את התפריט והשירותים של בוטי, וננהל אותה עבורכם. ' +
        'קבצים ושלוחות שלא שייכים לנו יישארו. לאישור, הקישו 1. לביטול, הקישו כוכבית.', 20);
    }

    // ---------- הטמעה: בחירת שלוחה ----------
    if (st.stage === 'embed_slot') {
      if (!/^\d{1,2}$/.test(input || '')) {
        if (++st.tries > 3) return bye('לא נקלטה שלוחה תקינה. נסו שוב מאוחר יותר. להתראות!');
        await save({});
        return askDigits('הקישו מספר שלוחה, למשל 6, ובסיום סולמית.', 1, 2);
      }
      await save({ stage: 'embed_ok', slot: input });
      return reply(tapRead([await D(`לשלב את ${MOD_NAME[st.route]} בשלוחה ${spell(input)}. לאישור, הקישו 1. לתיקון, הקישו 2.`, 's')], next, 15));
    }
    if (st.stage === 'embed_ok') {
      if (input !== '1') { await save({ stage: 'embed_slot' }); return askDigits('הקישו שוב את מספר השלוחה, ובסיום סולמית.', 1, 2); }
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      await embedModule({ did: st.did, password: st.pw, route: st.route, slot: st.slot, ownerPhone: phone, ownerName: await ownerName(), baseUrl });
      await save({ stage: 'done', pw: null });
      return bye(`מצוין! ${MOD_NAME[st.route]} משולב עכשיו בשלוחה ${spell(st.slot)} שלכם. ` +
        'כדי לשלב עוד שירות, התקשרו שוב והקישו כוכבית ואז 3. בהצלחה!');
    }

    // ---------- הקמה מלאה ----------
    if (st.stage === 'confirm') {
      if (input !== '1') return bye('ההקמה בוטלה. לא שינינו כלום במערכת שלכם. להתראות!');
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      await provisionSystem({ did: st.did, password: st.pw, ownerPhone: phone, ownerName: await ownerName(), baseUrl, speakMenu: speakToPath });
      await save({ stage: 'done', pw: null });
      return bye(`המספר האישי שלכם מוכן! התקשרו ל-${spell(st.did)} ותשמעו את התפריט החדש. ` +
        'בכוכבית, כל מי שמתקשר אליכם יוכל לפתוח לעצמו מספר אישי. תהנו!');
    }

    await save({ stage: 'top', tries: 0 });
    return ask1('אם יש לכם מערכת, הקישו 1. לפתיחת מערכת חדשה, הקישו 2. לשילוב שירות בקו שלכם, הקישו 3.');
  } catch (err) {
    logError('setup', err);
    return bye('סליחה, הייתה תקלה. נסו שוב בעוד כמה דקות.');
  }
}

export const GET = handle;
export const POST = handle;
