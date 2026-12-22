// שלוחת ניהול ההצבעה (מוגנת בקוד). המנהל יכול: לשמוע תוצאות, לפתוח/לסגור הצבעה,
// לאפס, ולהגדיר שמות מועמדים בהקלטה. רוב הניהול נוח יותר מאתר הניהול.
// להגדרה בימות:
//   type=api
//   api_link=https://<הדומיין>/api/vote-admin
import { reply, readParams, tapRead, digitsRead, recordRead, downloadRecording } from '../../../lib/yemot.js';
import { say, plainTts } from '../../../lib/voice.js';
// ההצבעה רצה על מערכת ימות נפרדת. אם הוגדר VOTE_YEMOT_TOKEN - קול טבעי שמועלה למערכת ההיא.
// אחרת - הקראה רגילה של ימות (עובדת בכל מערכת בלי הגדרות).
const VT = process.env.VOTE_YEMOT_TOKEN;
const speak = (t, o = {}) => (VT ? say(t, { ...o, token: VT }) : Promise.resolve(plainTts(t)));

import { transcribe } from '../../../lib/ai.js';
import { loadState, saveState, getSetting, logError } from '../../../lib/store.js';
import {
  getConfig, getCandidates, getResults, setOpen, resetVotes, resetAll, setCandidate, MAX_CANDIDATES, setMode, voteOf, setJudgeScore, getCombined, setIntro,
} from '../../../lib/voting.js';
import { warmVoting } from '../../../lib/voting-voice.js';
import { bg } from '../../../lib/bg.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DEFAULT_PIN = process.env.VOTE_ADMIN_PIN || '1234';

// ניסוח עברי תקין למספר קולות
function votesWord(nn) {
  nn = Number(nn);
  if (nn === 0) return 'אין קולות';
  if (nn === 1) return 'קול אחד';
  if (nn === 2) return 'שני קולות';
  return `${nn} קולות`;
}

export async function GET(request) {
  return handle(request);
}
export async function POST(request) {
  return handle(request);
}

const MENU =
  'תפריט הניהול של המוכשר. ' +
  'לשמיעת התוצאות, הקישו 1. ' +
  'לפתיחת ההצבעה, הקישו 2. ' +
  'לסגירת ההצבעה, הקישו 3. ' +
  'להגדרת שם של מתמודד, הקישו 4. ' +
  'לאיפוס הקולות בלבד, כשהשמות נשארים, הקישו 5. ' +
  'לאיפוס מלא של הקולות וגם של שמות המתמודדים, הקישו 6. ' +
  'להחלפת אופן ההצבעה, בין הקראת שמות להקשת מספר בלבד, הקישו 7. ' +
  'לבדיקה למי הצביע מספר טלפון מסוים, הקישו 8. ' +
  'להזנת ציוני השופטים, הקישו 9. ' +
  'לשמיעת התוצאה המשולבת של השופטים והמאזינים, הקישו כוכבית. ' +
  'לשינוי משפט הפתיחה של ההצבעה, הקישו סולמית. ' +
  'לשמיעת התפריט שוב, הקישו 0.';

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') return reply('', 'ניהול-הצבעה');
  const callId = p.ApiCallId || 'x';
  const key = `vote-admin-${callId}`;

  const idx = Object.keys(p).filter((k) => /^a\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`a${n}`]) : null;
  const next = `a${n + 1}`;
  const dyn = (t) => speak(t, { name: `va-${callId}-${n % 3}` });
  const fixed = (t) => speak(t, { cache: true });

  try {
    const pin = (await getSetting('vote.pin')) || DEFAULT_PIN;
    let st = (await loadState(key)) || { stage: 'pin' };

    // ---------- קוד כניסה ----------
    if (st.stage === 'pin') {
      if (!n) {
        await saveState(key, st);
        return reply(digitsRead([await fixed('ניהול ההצבעה של המוכשר. הקישו את קוד הניהול, ובסיום סולמית')], next, { min: 1, max: 8, secWait: 15 }));
      }
      if (input === 'None') {
        // לא הקישו קוד - מבקשים שוב (עד 3 פעמים) לפני ניתוק
        if (n < 3) {
          return reply(digitsRead([await fixed('לא נקלט קוד. הקישו את קוד הניהול, ובסיום סולמית')], next, { min: 1, max: 8, secWait: 15 }));
        }
        return reply(`id_list_message=${await fixed('לא נקלט קוד. להתראות')}&go_to_folder=hangup`);
      }
      if (String(input) !== String(pin)) {
        return reply(`id_list_message=${await fixed('קוד שגוי')}&go_to_folder=hangup`);
      }
      st = { stage: 'menu' };
      await saveState(key, st);
      return reply(tapRead([await fixed(MENU)], next));
    }

    // ---------- הגדרת שם מועמד: שלב מספר ----------
    if (st.stage === 'cand_num') {
      if (input === 'None') {
        st = { stage: 'menu' };
        await saveState(key, st);
        return reply(tapRead([await fixed(MENU)], next));
      }
      const num = Number(input);
      if (!(num >= 1 && num <= MAX_CANDIDATES)) {
        return reply(digitsRead([await dyn(`מספר לא חוקי. הקישו מספר מתמודד בין 1 ל-${MAX_CANDIDATES}, ובסיום סולמית`)], next, { min: 1, max: 2, secWait: 15 }));
      }
      st = { stage: 'cand_rec', num };
      await saveState(key, st);
      return reply(recordRead([await dyn(`אמרו את השם של מתמודד מספר ${num} אחרי הצליל, ובסיום הקישו סולמית. כדי למחוק את המתמודד, הקישו סולמית בלי להקליט`)], next, { minSec: 0 }));
    }

    // ---------- הגדרת שם מועמד: שלב הקלטה ----------
    if (st.stage === 'cand_rec') {
      const num = st.num;
      if (input === 'None' || !input) {
        await setCandidate(num, ''); // מחיקה
        st = { stage: 'menu' };
        await saveState(key, st);
        return reply(tapRead([await dyn(`מתמודד מספר ${num} נמחק.`), await fixed(MENU)], next));
      }
      let name = '';
      try {
        const audio = await downloadRecording(input, p.ApiExtension, VT || process.env.YEMOT_TOKEN);
        const { text } = await transcribe(audio, 'שם פרטי ושם משפחה של בחור ישיבה, בעברית');
        name = (text || '').replace(/[.,]/g, '').trim();
      } catch (e) {
        logError('vote-admin:transcribe', e);
      }
      if (!name) {
        return reply(recordRead([await dyn(VT ? 'לא הצלחתי להבין את השם. אמרו שוב את שם המתמודד אחרי הצליל, ובסיום סולמית' : 'לא הצלחתי לקלוט את ההקלטה. אפשר להגדיר את שמות המתמודדים באתר הניהול. או נסו לומר שוב את השם אחרי הצליל, ובסיום סולמית')], next));
      }
      await setCandidate(num, name);
      bg(() => warmVoting().catch(() => {})); // הקלטת ההודעות של המתמודד החדש מראש
      st = { stage: 'menu' };
      await saveState(key, st);
      return reply(tapRead([await dyn(`מתמודד מספר ${num}: ${name}.`), await fixed('להגדרת מתמודד נוסף הקישו 4. לתפריט הקישו 0')], next));
    }

    // ---------- שינוי משפט הפתיחה של ההצבעה ----------
    if (st.stage === 'intro_rec') {
      if (input === 'None' || !input) {
        await setIntro(''); // סולמית בלי הקלטה = חזרה למשפט ברירת המחדל
        bg(() => warmVoting().catch(() => {}));
        st = { stage: 'menu' };
        await saveState(key, st);
        return reply(tapRead([await fixed('חזרנו למשפט הפתיחה הרגיל.'), await fixed(MENU)], next));
      }
      let text = '';
      try {
        const audio = await downloadRecording(input, p.ApiExtension, VT || process.env.YEMOT_TOKEN);
        const r = await transcribe(audio, 'משפט פתיחה להצבעה, בעברית');
        text = (r.text || '').replace(/\s+/g, ' ').trim();
      } catch (e) {
        logError('vote-admin:intro', e);
      }
      if (!text) {
        return reply(recordRead([await dyn('לא הצלחתי לקלוט. אמרו שוב את משפט הפתיחה אחרי הצליל, ובסיום סולמית. לחזרה למשפט הרגיל, הקישו סולמית בלי להקליט.')], next, { minSec: 0 }));
      }
      await setIntro(text);
      bg(() => warmVoting().catch(() => {})); // הקלטת משפט הפתיחה החדש מראש
      st = { stage: 'menu' };
      await saveState(key, st);
      return reply(tapRead([await dyn(`משפט הפתיחה עודכן ל: ${text}.`), await fixed(MENU)], next));
    }

    // ---------- ציוני שופטים: מספר מתמודד ואז ציון ----------
    if (st.stage === 'judge_num') {
      const num = Number(String(input || '').replace(/\D/g, ''));
      if (!num) { st = { stage: 'menu' }; await saveState(key, st); return reply(tapRead([await fixed(MENU)], next)); }
      const c = (await getCandidates()).find((x) => x.num === num);
      if (!c) return reply(digitsRead([await dyn(`אין מתמודד במספר ${num}. הקישו מספר מתמודד וסולמית, או אפס לחזרה לתפריט`)], next, { min: 1, max: 2, secWait: 15 }));
      st = { stage: 'judge_score', num };
      await saveState(key, st);
      return reply(digitsRead([await dyn(`${c.name}. הקישו את ציון השופטים, מאפס עד ארבעים, ובסיום סולמית`)], next, { min: 1, max: 2, secWait: 20 }));
    }
    if (st.stage === 'judge_score') {
      const raw = String(input || '').replace(/\D/g, '');
      const r = raw === '' ? 'badscore' : await setJudgeScore(st.num, Number(raw));
      if (r !== 'ok') return reply(digitsRead([await fixed('הציון צריך להיות בין אפס לארבעים. הקישו שוב, ובסיום סולמית')], next, { min: 1, max: 2, secWait: 20 }));
      const name = (await getCandidates()).find((x) => x.num === st.num)?.name || `מתמודד ${st.num}`;
      st = { stage: 'judge_num' };
      await saveState(key, st);
      return reply(digitsRead([await dyn(`נשמר: ${name}, ${raw} נקודות. למתמודד הבא הקישו את מספרו וסולמית. לסיום הקישו אפס וסולמית`)], next, { min: 1, max: 2, secWait: 20 }));
    }

    // ---------- בדיקה למי הצביע מספר ----------
    if (st.stage === 'check_num') {
      st = { stage: 'menu' };
      await saveState(key, st);
      const ph = String(input || '').replace(/\D/g, '');
      if (!ph || ph.length < 9) return reply(tapRead([await fixed('לא נקלט מספר תקין.'), await fixed(MENU)], next));
      const v = await voteOf(ph);
      const spoken = ph.split('').join(' ');
      const text = v
        ? `המספר ${spoken} הצביע למתמודד מספר ${v.num}, ${v.name}.`
        : `המספר ${spoken} לא הצביע בסבב הנוכחי.`;
      return reply(tapRead([await dyn(text), await fixed('לבדיקת מספר נוסף הקישו 8. לתפריט הקישו 0')], next));
    }

    // ---------- אישור איפוס ----------
    if (st.stage === 'reset_confirm') {
      if (input === '1') {
        const all = st.kind === 'all';
        if (all) await resetAll();
        else await resetVotes();
        st = { stage: 'menu' };
        await saveState(key, st);
        const msg = all
          ? 'בוצע איפוס מלא. כל הקולות וכל שמות המתמודדים נמחקו, וההצבעה סגורה. להגדרת מתמודדים חדשים הקישו 4.'
          : 'הקולות אופסו, ושמות המתמודדים נשארו. ההצבעה סגורה, ואפשר לפתוח אותה מחדש בעזרת מקש 2.';
        return reply(tapRead([await fixed(msg), await fixed(MENU)], next));
      }
      st = { stage: 'menu' };
      await saveState(key, st);
      return reply(tapRead([await fixed('האיפוס בוטל.'), await fixed(MENU)], next));
    }

    // ---------- תפריט ראשי ----------
    const choice = input;
    if (choice === '1') {
      const { results, total, config } = await getResults();
      if (!total) {
        return reply(tapRead([await dyn(`בהצבעה של ${config.title || 'המוכשר'} עדיין אין קולות.`), await fixed(MENU)], next));
      }
      const top = results.filter((r) => r.votes > 0);
      const tie = results.length > 1 && results[1].votes === results[0].votes;
      let text = `תוצאות ${config.title || 'המוכשר'}. ${config.is_open ? 'ההצבעה עדיין פתוחה. ' : 'ההצבעה סגורה. '}סך הכל ${votesWord(total)}. `;
      text += tie
        ? `יש תיקו במקום הראשון, עם ${votesWord(results[0].votes)} לכל אחד. `
        : `${config.is_open ? 'מוביל כרגע' : 'המוכשר הוא'} ${results[0].name}, עם ${votesWord(results[0].votes)}! `;
      text += 'הפירוט: ' + top.map((r) => `${r.name}, ${votesWord(r.votes)}`).join('. ') + '.';
      return reply(tapRead([await dyn(text), await fixed(MENU)], next));
    }
    if (choice === '2') {
      await setOpen(true);
      return reply(tapRead([await fixed('ההצבעה נפתחה! מעכשיו כל מי שמתקשר יכול להצביע.'), await fixed(MENU)], next));
    }
    if (choice === '3') {
      await setOpen(false);
      return reply(tapRead([await fixed('ההצבעה נסגרה.'), await fixed(MENU)], next));
    }
    if (choice === '4') {
      st = { stage: 'cand_num' };
      await saveState(key, st);
      const cands = await getCandidates();
      const have = cands.length ? `מוגדרים כרגע ${cands.length} מתמודדים. ` : 'עדיין אין מתמודדים. ';
      return reply(digitsRead([await dyn(`${have}הקישו את מספר המתמודד שתרצו להגדיר, בין 1 ל-${MAX_CANDIDATES}, ובסיום סולמית`)], next, { min: 1, max: 2, secWait: 15 }));
    }
    if (choice === '5') {
      st = { stage: 'reset_confirm', kind: 'votes' };
      await saveState(key, st);
      return reply(tapRead([await fixed('איפוס הקולות בלבד. כל הקולות יימחקו, ושמות המתמודדים יישארו. לאישור הקישו 1. לביטול, הקישו כוכבית או המתינו')], next, 6));
    }
    if (choice === '6') {
      st = { stage: 'reset_confirm', kind: 'all' };
      await saveState(key, st);
      return reply(tapRead([await fixed('איפוס מלא. כל הקולות וגם כל שמות המתמודדים יימחקו. לאישור הקישו 1. לביטול, הקישו כוכבית או המתינו')], next, 6));
    }
    if (choice === '7') {
      const cfg = await getConfig();
      const mode = cfg.mode === 'numbers' ? 'names' : 'numbers';
      await setMode(mode);
      bg(() => warmVoting().catch(() => {}));
      const msg = mode === 'numbers'
        ? 'אופן ההצבעה הוחלף להקשה: המצביעים ישמעו רק בקשה להקיש את מספר המתמודד, בלי הקראת השמות.'
        : 'אופן ההצבעה הוחלף לרגיל: המצביעים ישמעו את רשימת שמות המתמודדים.';
      return reply(tapRead([await fixed(msg), await fixed(MENU)], next));
    }
    if (choice === '9') {
      st = { stage: 'judge_num' };
      await saveState(key, st);
      return reply(digitsRead([await fixed('הזנת ציוני שופטים. הקישו את מספר המתמודד, ובסיום סולמית')], next, { min: 1, max: 2, secWait: 20 }));
    }
    if (choice === '*') {
      const c = await getCombined();
      if (!c.rows.length) return reply(tapRead([await fixed('אין מתמודדים.'), await fixed(MENU)], next));
      const say1 = (x) => String(Math.round(x * 10) / 10);
      let text = `התוצאה המשולבת: שופטים שישים אחוז, מאזינים ארבעים אחוז. `;
      if (c.missing.length) text += `שימו לב: חסר ציון שופטים ל${c.missing.length === 1 ? 'מתמודד אחד' : `־${c.missing.length} מתמודדים`}. `;
      const [a, b] = c.rows;
      text += b && a.final === b.final ? `יש תיקו במקום הראשון, עם ${say1(a.final)} נקודות. ` : `במקום הראשון: ${a.name}, עם ${say1(a.final)} נקודות! `;
      text += 'הפירוט: ' + c.rows.map((r) => `${r.name}: ${say1(r.final)} נקודות, מהן ${say1(r.judgePts)} מהשופטים ו־${say1(r.listenerPts)} מהמאזינים`).join('. ') + '.';
      return reply(tapRead([await dyn(text), await fixed(MENU)], next));
    }
    if (choice === '8') {
      st = { stage: 'check_num' };
      await saveState(key, st);
      return reply(digitsRead([await fixed('הקישו את מספר הטלפון לבדיקה, ובסיום סולמית')], next, { min: 9, max: 10, secWait: 20 }));
    }
    if (choice === '#') {
      st = { stage: 'intro_rec' };
      await saveState(key, st);
      const cur = (await getConfig()).intro;
      return reply(recordRead([await dyn(
        (cur ? `משפט הפתיחה הנוכחי הוא: ${cur}. ` : 'כרגע מופעל משפט הפתיחה הרגיל. ') +
        'אמרו את משפט הפתיחה החדש אחרי הצליל, ובסיום הקישו סולמית. כדי לחזור למשפט הרגיל, הקישו סולמית בלי להקליט.')], next, { minSec: 0 }));
    }
    // 0 או כל דבר אחר - התפריט שוב
    return reply(tapRead([await fixed(MENU)], next));
  } catch (err) {
    logError('vote-admin', err);
    return reply(`id_list_message=${await speak('סליחה, הייתה תקלה', { cache: true })}&go_to_folder=hangup`);
  }
}
