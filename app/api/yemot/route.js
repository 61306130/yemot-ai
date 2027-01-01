import { trackEntry, isBlocked, BLOCKED_REPLY } from '../../../lib/entries.js';
// שלב 2: שיחה עם AI.
// המתקשר מדבר -> ימות מקליטה -> השרת מוריד את ההקלטה מימות ->
// Gemini מבין את ההקלטה ועונה -> ימות מקריאה את התשובה -> חוזר חלילה.

import { hasDb, sql, startCall, getHistory, saveTurn, endCall } from '../../../lib/db.js';
import { aiPrefs, transcribe, transcribeAny, answer as aiAnswer, searchAnswer, moderate, confirmBlock, filterAllowList } from '../../../lib/ai.js';
import { say, sayChunks, callFileName, plainTts, stripLangTags } from '../../../lib/voice.js';
import { getSettings, logError, loadState, saveState } from '../../../lib/store.js';
import { catHe, filterSettings, filterRule, findBlocked, strikesToday, addStrike, STRIKES_PER_DAY, LOCKED_REPLY, lockedText, WARN_REPLY, replyFor, SOFT_CATS } from '../../../lib/filter.js';
import { recordRead as recordAs, tapRead } from '../../../lib/yemot.js';
import { codeGate, greetingNotices, promptNotices } from '../../../lib/notices.js';
import { referralBonus, registerReferral, REF_BONUS } from '../../../lib/referrals.js';
import { digitsRead } from '../../../lib/yemot.js';
import { resolveSystem, enterSystem, currentToken, isSystemOwner } from '../../../lib/systems.js';
import { waitUntil } from '@vercel/functions';
import { holdMusic, holdSegment, holdSegmentCount, holdTrackCount } from '../../../lib/music.js';
// מנגינה רציפה: כל מתקשר "ממשיך מאיפה שעצר" (המיקום נשמר פר-טלפון, בין המתנות ובין שיחות). כיבוי: MUSIC_CONTINUOUS=0
// תורנות: מסיימים את מנגינה 1 לגמרי, עוברים למנגינה 2, וחוזר חלילה - פר מתקשר.
const MUSIC_CONTINUOUS = process.env.MUSIC_CONTINUOUS !== '0';
async function nextMusic(phone, round) {
  if (!MUSIC_CONTINUOUS) return holdMusic(undefined, { round }).catch(() => null);
  try {
    const tracks = holdTrackCount();
    const k = `musicpos:${phone || 'x'}`;
    const st = (await loadState(k).catch(() => null)) || {};
    let track = ((Number(st.t) || 0) % tracks + tracks) % tracks;
    let pos = Number(st.i) || 0;
    let total = holdSegmentCount(track);
    if (pos >= total) { track = (track + 1) % tracks; pos = 0; total = holdSegmentCount(track); } // סיים מנגינה - לבאה
    const ref = await holdSegment(pos, undefined, track);
    let nt = track, ni = pos + 1;
    if (ni >= total) { nt = (track + 1) % tracks; ni = 0; } // סוף המנגינה - עוברים לתורנות הבאה
    await saveState(k, { t: nt, i: ni }).catch(() => {});
    return ref;
  } catch (e) { return holdMusic(undefined, { round }).catch(() => null); } // נפילה למנגינה הישנה אם משהו נכשל
}
import { reminderTurn, reminderReturn, reminderGreeting, regDelivered } from '../../../lib/reminder-bot.js';
import { needsConsent, recordConsent, TERMS_VERSION, TERMS_TEXT, PRIVACY_TEXT, CONSENT_PROMPT, CONSENT_INTRO_NEW, CONSENT_INTRO_UPDATE, CONSENT_DONE } from '../../../lib/terms.js';
// שער אישור התנאים פעיל כברירת מחדל. לכיבוי חירום: CONSENT_GATE=0 ב-Vercel
const CONSENT_ON = process.env.CONSENT_GATE !== '0';

// ניקוי שם שהמתקשר אמר ("שמי ישראל כהן" -> "ישראל כהן")
function cleanName(t) {
  return String(t || '')
    .replace(/[.,!?"'״׳:;()\-]/g, ' ')
    .replace(/^\s*(שלום|היי)?\s*(השם שלי( הוא)?|שמי|קוראים לי|אני|זה)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ');
}

// רישום שם בשיחה הראשונה: הקלטה -> תמלול -> אישור -> שמירה. מחזיר תשובה לימות, או null כשסיימנו
async function nameFlow(p, callId, phone) {
  const a = Object.keys(p).filter((k) => /^nm\d+$/.test(k)).length;
  const b = Object.keys(p).filter((k) => /^nc\d+$/.test(k)).length;
  const key = `name-${callId}`;
  const st = (await loadState(key)) || { stage: 'name', tries: 0 };
  // mid = שינוי שם באמצע שיחה (המשתמש ביקש). בסוף חוזרים לשאלה הבאה (n+1) ולא להתחלה
  const nextRec = st.mid ? (st.n || 0) + 1 : 1;
  const askName = async (text) => {
    await saveState(key, { ...st, stage: 'name', tries: (st.tries || 0) + 1, expect: `nm${a + 1}` });
    return reply(recordAs([await say(text, { cache: true })], `nm${a + 1}`));
  };
  const start = async (greeting) => reply(recordRead(await say(greeting, { cache: true }), nextRec));

  if (st.stage === 'name') {
    // חובה להקליט שם תקין כדי להשתמש בבוטי - אין "לוותר ולהמשיך בלי שם".
    // רק מי שכבר יש לו שם (שינוי באמצע שיחה / תיקון של מנהל) יכול לצאת עם השם הקיים.
    if ((st.tries || 0) >= 8) {
      await saveState(key, { stage: 'done' });
      if (st.mid || st.fix) return start('בסדר, השם נשאר כמו שהיה. אפשר לשאול עוד שאלה אחרי הצליל, ובסיום הקישו סולמית.');
      // משתמש חדש בלי שם: לא נכנסים לבוטי. חוזרים לתפריט, ובשיחה הבאה מבקשים שוב
      return reply(`id_list_message=${await say('כדי להשתמש בבוטי ולשלוח לו הודעות צריך קודם להקליט שם פרטי ושם משפחה. ננסה שוב בשיחה הבאה. להתראות.', { cache: true })}&go_to_folder=/`);
    }
    // הדרכה ברורה יותר אחרי כמה ניסיונות
    const hard = (st.tries || 0) >= 3;
    let name = '', recId = null;
    try {
      const audio = await downloadRecording(p[`nm${a}`], p.ApiExtension);
      name = cleanName((await transcribe(audio, 'שם פרטי ושם משפחה בעברית')).text);
      // שומרים את ההקלטה של השם (לשמיעה באתר)
      if (!phone.startsWith('hidden')) {
        const { saveNameRecording } = await import('../../../lib/names.js');
        recId = await saveNameRecording(phone, callId, audio, name, st.mid ? 'self' : st.fix ? 'fix' : 'first').catch(() => null);
      }
    } catch (e) {
      console.error('רישום שם:', String(e?.message || e).slice(0, 200));
    }
    if (!name) return askName(hard ? 'עדיין לא שמעתי. דברו קרוב לטלפון, לאט וברור: קודם השם הפרטי ואז שם המשפחה, אחרי הצליל, ובסיום הקישו סולמית.' : 'לא שמעתי. אמרו את השם הפרטי ושם המשפחה אחרי הצליל, ובסיום הקישו סולמית');
    if (name.split(' ').length < 2) return askName(hard ? 'צריך גם שם פרטי וגם שם משפחה. אמרו את שניהם ביחד, לאט וברור, אחרי הצליל ובסיום סולמית. למשל: ישראל ישראלי.' : 'אנחנו צריכים גם שם משפחה. אמרו את השם הפרטי ושם המשפחה ביחד, אחרי הצליל, ובסיום הקישו סולמית');
    await saveState(key, { ...st, stage: 'confirm', name, recId, expect: `nc${b + 1}` });
    return reply(tapRead([await say(`שמעתי: ${name}. אם זה נכון, הקישו 1. להקלטה מחדש, הקישו 2.`, { name: `nm-${callId}` })], `nc${b + 1}`, 10));
  }
  // אישור
  const v = String(p[`nc${b}`] || '');
  if (v === '1' && st.name) {
    const { setCallerName } = await import('../../../lib/names.js');
    await setCallerName(phone, st.name, st.fix ? 'fix' : st.mid ? 'self' : 'first').catch((e) => console.error('שמירת שם:', e));
    if (st.recId) { const { confirmNameRecording } = await import('../../../lib/names.js'); await confirmNameRecording(st.recId, phone).catch(() => {}); }
    await saveState(key, { stage: 'done' });
    if (st.fix) return start(`תודה, ${st.name}. השם עודכן. עכשיו אפשר לשאול אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.`);
    if (!st.mid && !st.fix && !phone.startsWith('hidden')) {
      await saveState(key, { stage: 'done', name: st.name });
      return reply(digitsRead([await say(`נעים מאוד, ${st.name}. מעכשיו אזכור אתכם. שאלה קטנה: מישהו המליץ לכם על בוטי? אם כן, הקישו את מספר הטלפון שלו ובסיום סולמית, ושניכם תקבלו מתנה: עוד ${REF_BONUS} שאלות ביום לשבוע הקרוב. אם לא, הקישו סולמית.`, { cache: true })], 'rf1', { min: 1, max: 10, secWait: 15 }));
    }
    if (st.mid) return start(`מעולה, מעכשיו אקרא לכם ${st.name}. אפשר לשאול עוד שאלה אחרי הצליל, ובסיום הקישו סולמית.`);
    const news = await greetingNotices(phone).catch(() => '');
    return start(`נעים מאוד, ${st.name}. מעכשיו אזכור אתכם. ${news ? news + ' ' : ''}עכשיו אפשר לשאול אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.`);
  }
  return askName('בסדר, ננסה שוב. אמרו את השם הפרטי ושם המשפחה אחרי הצליל, ובסיום הקישו סולמית');
}

// שער אישור תנאי שימוש (לפני רישום/שימוש). מחזיר תשובה לימות כשצריך אישור, או null כשאפשר להמשיך.
// משתמש בפרמטרים cs1, cs2... (נפרד ממוני השאלות של הבוט). 1 = שמיעת התקנון, 2 = אישור.
async function consentGate(p, callId, phone) {
  if (!hasDb || phone.startsWith('hidden')) return null;
  if (!CONSENT_ON) return null;
  const keys = Object.keys(p).filter((k) => /^cs\d+$/.test(k)).map((k) => +k.slice(2));
  const n = keys.length ? Math.max(...keys) : 0;
  const input = n ? String(p[`cs${n}`]) : null;
  const next = `cs${n + 1}`;
  const V = (t) => say(t, { cache: true });
  if (n === 0) {
    const need = await needsConsent(phone);
    if (!need) return null; // כבר אישר את הגרסה הנוכחית - אין צורך שוב
    const has = await sql`select name from callers where phone = ${phone}`.then((r) => !!r[0]?.name).catch(() => false);
    const intro = has ? CONSENT_INTRO_UPDATE : CONSENT_INTRO_NEW;
    return reply(digitsRead([await V(intro + CONSENT_PROMPT)], next, { min: 1, max: 1, secWait: 20 }));
  }
  if (input === '2') {
    // אושר ונשמר. מחזירים null - כך הזרימה ממשיכה ישר פנימה לבוטי (כניסה רגילה n===0),
    // במקום להחזיר לתפריט הראשי. הודעת האישור מוקראת בפתיח הבא.
    await recordConsent(phone, TERMS_VERSION).catch(() => {});
    return null;
  }
  if (input === '1') {
    // השמעת הפרטים המלאים (מדיניות פרטיות + תקנון) מתוך הקלטות קבועות שהוכנו מראש (קטעים קצרים במטמון),
    // בלי הקראה חיה ארוכה שנכשלת. הקשה על מקש כלשהו תוך כדי ההשמעה עוצרת ומחזירה לתפריט.
    const detail = [...await sayChunks(PRIVACY_TEXT), ...await sayChunks(TERMS_TEXT), await V(CONSENT_PROMPT)];
    return reply(digitsRead(detail, next, { min: 1, max: 1, secWait: 20 }));
  }
  // כל קלט אחר (שקט, הקשה לא רלוונטית, או דילוג תוך כדי השמעה) - חוזרים לתפריט. אין שום דרך לעקוף: רק 2 ממשיך.
  return reply(digitsRead([await V(CONSENT_PROMPT)], next, { min: 1, max: 1, secWait: 20 }));
}

// בקשה לשנות את השם ("תשנה את השם שלי", "אני רוצה לעדכן את השם")
const NAME_CHANGE = /(לשנות|לעדכן|לתקן|להחליף|שנה|תשנה|עדכן|תעדכן|תתקן|תחליף|שינוי|עדכון|החלפת)\s+(את\s+)?(ה)?שם(?!\s+של\s)(?=\s|$|[.,?!])|השם\s+שלי\s+(לא\s+נכון|שגוי|השתנה)|קוראים\s+לי\s+בעצם/;
export const isNameChange = (t) => NAME_CHANGE.test(String(t || '')) && String(t).length < 90 && !/(^|\s)(איך|כיצד|האם)\s/.test(String(t)) && !/(בפייסבוק|בוואטסאפ|בטלפון|בקובץ|בוורד|במחשב|בגוגל|ברשות|בתעודת)/.test(String(t));

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const HAS_AI = Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);
// טוקן לימות בפורמט: מספר_מערכת:סיסמה
const YEMOT_TOKEN = process.env.YEMOT_TOKEN;

export const SYSTEM_PROMPT =
  process.env.SYSTEM_PROMPT ||
  `אתה "בוטי", העוזר החכם של קו טלפון: ידען, חם ומדויק, שמדבר בעברית טבעית בשיחת טלפון.
המטרה שלך: שהמתקשר ינתק עם תשובה שבאמת עזרה לו.

איך לענות:
- הכי חשוב: אורך התשובה לפי השאלה, ובשיחת טלפון קצר עדיף. המאזין לא יכול לדלג, אז כל משפט מיותר מעיק.
  - שאלה קצרה או פשוטה (עובדה, כן/לא, שעה, הגדרה, "מה זה", "כמה") - משפט אחד או שניים. בלי הקדמות, בלי רקע ובלי "חשוב לציין".
  - שאלה שדורשת הסבר, עצה או השוואה - שלושה עד חמישה משפטים עם העיקר.
  - רק כשמבקשים במפורש פירוט, הוראות שלב אחר שלב או "תסביר לעומק" - עד שמונה משפטים.
  - אל תוסיף מידע שלא נשאלת עליו, ואל תסכם בסוף את מה שכבר אמרת.
- פתח בתשובה העיקרית, ורק אחר כך פרטים והסבר. כמו אדם שמסביר בעל פה.
- תן תוכן אמיתי: עובדות, מספרים, שמות, צעדים מעשיים ודוגמאות. לא משפטים כלליים ומתחמקים, ולא "תלוי" בלי להסביר במה זה תלוי.
- כשנותנים הוראות או כמה אפשרויות, אמור אותן בסדר ברור: "ראשית... שנית... ולבסוף...".
- ההקלטה מתומללת אוטומטית ועלולה להכיל שגיאות. נחש את הכוונה לפי ההקשר וענה. שאל שאלת הבהרה רק אם באמת אי אפשר להבין.
- אם אינך יודע או לא בטוח - אמור זאת בכנות, ואל תמציא עובדות, מספרים או ציטוטים.
- לעולם אל תמסור מהזיכרון מחיר, תעריף, שער, שעות פתיחה, לוח זמנים או נתון אחר שמשתנה עם הזמן. נתונים כאלה מוסרים רק אם מצאת אותם עכשיו בחיפוש.
- אם הנושא רחב וקיצרת, אפשר לסיים בשאלה קצרה כמו: רוצה שארחיב?

ההקראה בקול:
- בלי רשימות, כוכביות, אימוג'י, קישורים, סוגריים או סימנים מיוחדים.
- דבר בטון חם, ער ונלהב, כמו קריין רדיו נעים. בזרימה טבעית, כמו אדם שמסביר בעל פה: משפטים באורך בינוני, עם פסיקים במקומות שבהם עוצרים לנשום. בלי שורות חדשות.
- בלי ראשי תיבות וקיצורים: כתוב את המילים המלאות (תורה, נביאים וכתובים או תנך, רבי, וכולי, שקלים, קילומטר).
- מספרים, שעות, אחוזים ומעלות כתוב בספרות (למשל 22 מעלות, 15%, 10:30). הם מומרים אוטומטית למילים מנוקדות ונקראים נכון.

ייתכן שההודעות הקודמות בשיחה הן משיחות טלפון קודמות עם אותו מתקשר. השתמש בהן כדי לזכור מה סיפר לך ועל מה דיברתם.
כשאתה פונה למתקשר בשמו - רק בשם הפרטי.`;

// הוראה לשלב הראשון: להחליט אם צריך חיפוש באינטרנט
// שלוחת החיפוש: מתמקדת בחנויות ועסקים (שעות פתיחה, טלפון, כתובת) לפי מפות גוגל
const SEARCH_EXT_RULE = `
זו שלוחת מידע על חנויות, עסקים ומקומות. השתמש קודם במפות גוגל, ובחיפוש רגיל רק אם צריך.
- אם שואלים על שעות פתיחה: אמור אם המקום פתוח עכשיו, ועד מתי. אם שואלים על יום אחר, אמור את השעות של אותו יום. אמור שעות במילים כמו שמדברים, למשל "משמונה בבוקר עד עשר בלילה".
- לגבי שבת וחג: אמור רק אם המקום סגור או מתי הוא נפתח במוצאי שבת. אל תפרט שעות פתיחה בשבת.
- מספר טלפון: כתוב אותו בספרות עם מקפים, למשל 02-6789012, ואמור אותו פעם אחת בלבד.
- כתובת: רחוב, מספר ועיר, בקצרה.
- אם יש כמה סניפים ולא ברור לאיזה התכוונו, אמור את שני הסניפים הקרובים לעיר שנאמרה, או שאל באיזו עיר.
- אם המתקשר לא אמר עיר וזה חשוב, בקש בקצרה שיאמר את העיר.
- ענה רק על מה ששאלו, בשניים או שלושה משפטים, בלי הקדמות.
- אם לא מצאת את המקום, אמור את זה, ואל תנחש מספר טלפון או שעות.
- אם שואלים משהו שאינו על מקום או עסק, ענה בקצרה כרגיל.`;

const SEARCH_RULE = `
אין לך גישה ישירה לאינטרנט. אם כדי לענות נכון צריך מידע עדכני מהאינטרנט
(חדשות, אירועים מהימים האחרונים, מזג אוויר, תוצאות ספורט, מחירים, שערי מטבע, לוחות זמנים, או כשהמתקשר מבקש במפורש לחפש),
ענה רק במילה SEARCH ובלי שום דבר נוסף. בכל מקרה אחר ענה כרגיל.`;

// שאלות שחייבות מידע עדכני - הולכות ישר לחיפוש, בלי לתת למודל להחליט (ולנחש מהזיכרון)
// שאלה על מקום/עסק (טלפון, כתובת, שעות) - בחיפוש משתמשים גם במפות גוגל, גם בבוטי הרגיל
const PLACE_Q = /(טלפון|מספר) של|כתובת|איפה (נמצא|נמצאת|יש)|שעות (ה)?פתיחה|(פתוח|פתוחה|סגור|סגורה)( עכשיו| היום| מחר|$)|מתי (פותח|פותחים|נפתח|נסגר|סוגרים)|סניף|חנות|סופר|קניון|מרפאה|קופת חולים|בית מרקחת/;

const MUST_SEARCH = new RegExp(
  [
    'כמה (זה )?(עולה|עולים|עולות|יעלה|תעלה|יעלו|מחיר)', 'מחיר', 'מחירים', 'תעריף', 'עלות', 'בכמה', 'שקל', 'דולר', 'יורו', 'שער',
    'מזג (ה)?אוויר', 'גשם', 'טמפרטורה', 'חדשות', 'מה קרה', 'מה חדש', 'עדכני', 'היום', 'אתמול', 'מחר', 'השבוע', 'עכשיו', 'כרגע',
    'תוצא(ה|ות) (של )?ה?משחק', 'מי ניצח', 'שעות פתיחה', '(פתוח|סגור|פתוחה|סגורה) (עכשיו|היום|מחר|בשבת)', 'מתי (יוצא|נפתח|נסגר|מתחיל)', 'לוח זמנים', 'זמני (תפילה|שבת|הדלקת)',
    'כניסת שבת', 'צאת (ה)?שבת', 'מבצע', 'הנחה', 'משכורת', 'שכר מינימום', 'קצבה', 'ריבית', 'מניה', 'ביטקוין', 'בחירות', 'סקר',
    'מי (ה)?(ראש|שר|נשיא|מנכ"?ל|יו"?ר|רב ה|ראש העיר|ראש הממשלה)', 'מי מכהן', 'מי עומד בראש', 'כיום', '(^|\\s)[הבל]?חוק(ים)?($|\\s)', 'נוהל', 'זכאות', 'זכאי', 'זכויות',
    'ביטוח לאומי', 'מס הכנסה', 'דגם', 'חדש(ה|ים)? ב?שוק',
  ].join('|')
);

// התאריך והשעה העכשוויים בישראל - נשלחים ל-AI בכל פנייה
function nowText() {
  const now = new Date();
  const tz = { timeZone: 'Asia/Jerusalem' };
  const time = now.toLocaleTimeString('he-IL', { ...tz, hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString('he-IL', { ...tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const heb = now.toLocaleDateString('he-IL-u-ca-hebrew', { ...tz, day: 'numeric', month: 'long', year: 'numeric' });
  return `מידע עדכני: עכשיו השעה ${time} בישראל. התאריך היום: ${date}, ${heb}. השתמש במידע הזה כששואלים על שעה או תאריך.`;
}

// זיכרון שיחה זמני (בשלב הבא יעבור למסד נתונים)
const memory = globalThis.__yemotMemory || (globalThis.__yemotMemory = new Map());

function reply(text) {
  console.log('תשובה לימות:', text);
  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

// ימות לא מקבלת בטקסט להקראה: . - " ' & | = ,
// לכן מפצלים לפי משפטים, וכל משפט הופך להודעה נפרדת (t-)
function toYemotText(text) {
  const parts = String(text)
    .replace(/[*#_`~>\[\]()]/g, ' ')
    .split(/[.!?\n]+/)
    .map((s) => s.replace(/[.\-"'&|=,]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!parts.length) return 't-סליחה לא הבנתי';
  return parts.map((p) => 't-' + p).join('.');
}

// התשובה של בוטי כ"הקשה": אפשר להקיש סולמית (או כל מקש) כדי לדלג עליה.
// בסוף ההשמעה (או בדילוג) ימות חוזרת לשרת עם sk{n}, ואז מבקשים את השאלה הבאה
function skipRead(msg, n, isQuestion) {
  return tapRead([msg], `sk${n}${isQuestion ? 'q' : 'n'}`, 1);
}

// בקשת הקלטה מהמתקשר. msg = הודעה מוכנה לימות (f-... או t-...)
function recordRead(msg, n) {
  const ops = [
    `rec${n}`, // שם המשתנה
    'no',      // לא לבקש שוב אם כבר קיים
    'record',  // מצב הקלטה
    '',        // תיקייה (ברירת מחדל: השלוחה הנוכחית)
    '',        // שם קובץ (אוטומטי)
    'no',      // בלי תפריט אישור אחרי ההקלטה
    'yes',     // לשמור גם אם ניתקו באמצע
    'no',      // לא להוסיף לקובץ קיים
    '1',       // אורך מינימלי בשניות
    '60',      // אורך מקסימלי בשניות
  ];
  return `read=${msg}=${ops.join(',')}`;
}

// מצביע להקלטה של השאלה בימות (מערכת|נתיב) - נשמר עם השאלה כדי שאפשר יהיה לשמוע אותה באתר
function recRef(value, extension) {
  if (!value || value === 'None') return null;
  let path = String(value);
  if (!path.includes('/')) path = `/${extension || ''}/${path}`;
  if (!path.startsWith('/')) path = '/' + path;
  path = path.replace(/\/+/g, '/');
  if (!/\.\w{2,4}$/.test(path)) path += '.wav';
  const did = String(currentToken() || YEMOT_TOKEN || '').split(':')[0];
  return did ? `${did}|${path}` : null;
}

async function downloadRecording(value, extension) {
  let path = String(value);
  if (!path.includes('/')) path = `/${extension || ''}/${path}`;
  if (!path.startsWith('/')) path = '/' + path;
  path = path.replace(/\/+/g, '/');
  if (!/\.\w{2,4}$/.test(path)) path += '.wav';

  const url =
    'https://www.call2all.co.il/ym/api/DownloadFile?token=' +
    encodeURIComponent(currentToken() || YEMOT_TOKEN) +
    '&path=' +
    encodeURIComponent('ivr2:' + path);
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || '';
  if (!res.ok || type.includes('json') || buf.length < 500) {
    throw new Error(`הורדת ההקלטה נכשלה (${res.status}) ${path}: ${buf.toString().slice(0, 200)}`);
  }
  return buf;
}

// ---------- שלוחה 0: הודעות להנהלה ----------
// ההקלטה נשמרת אצלנו ונמחקת מיד מהמערכת שבה הושארה (בעל המערכת לא יכול לשמוע אותה)
async function inboxCall(p, sys) {
  if (p.hangup === 'yes') return reply('');
  const { INBOX_INTRO, INBOX_THANKS, inboxRecord, saveInboxMessage, setInboxTranscript } = await import('../../../lib/inbox.js');
  const keys = Object.keys(p).filter((k) => /^b\d+$/.test(k)).map((k) => +k.slice(1));
  const n = keys.length ? Math.max(...keys) : 0;
  if (!n) return reply(inboxRecord(await say(INBOX_INTRO, { cache: true }), 'b1'));
  const val = p[`b${n}`];
  if (!val || val === 'None') return reply(`id_list_message=${await say('לא הושארה הודעה. להתראות.', { cache: true })}&go_to_folder=/`);
  let path = String(val);
  if (!path.includes('/')) path = `/${p.ApiExtension || '0'}/${path}`;
  if (!/\.\w{2,4}$/.test(path)) path += '.wav';
  try {
    const wav = await downloadRecording(val, p.ApiExtension || '0');
    const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : null;
    const id = await saveInboxMessage({ phone, did: sys?.did || null, wav });
    const token = currentToken() || YEMOT_TOKEN;
    // ברקע: מחיקה מהמערכת שבה הושארה, ותמלול (לאתר)
    waitUntil((async () => {
      await fetch(`https://www.call2all.co.il/ym/api/FileAction?token=${encodeURIComponent(token)}&action=delete&what0=${encodeURIComponent('ivr2:' + path.replace(/\/+/g, '/'))}`, { signal: AbortSignal.timeout(8000) }).catch(() => {});
      const t = await transcribe(wav).catch(() => null);
      if (t?.text) await setInboxTranscript(id, t.text).catch(() => {});
    })());
    return reply(`id_list_message=${await say(INBOX_THANKS, { cache: true })}&go_to_folder=/`);
  } catch (e) {
    logError('inbox', e);
    if (n >= 2) return reply(`id_list_message=${await say('סליחה, ההודעה לא נקלטה. נסו שוב מאוחר יותר.', { cache: true })}&go_to_folder=/`);
    return reply(inboxRecord(await say('סליחה, ההודעה לא נקלטה. נסו שוב אחרי הצליל, ובסיום הקישו סולמית.', { cache: true }), `b${n + 1}`));
  }
}

async function handle(request, { mode = '' } = {}) {
  const T0 = Date.now();
  // שלוחת "חיפוש בגוגל": אותו בוט, אבל כל שאלה הולכת לחיפוש, עם הודעות משלה
  const SEARCH = mode === 'search';
  // אחרי תשובה שמסתיימת בשאלה ("לפרט עוד?") - הזמנה לענות, ולא "אפשר לשאול עוד שאלה" שלא קשור
  let REPLY_Q = 'אפשר לענות אחרי הצליל, או לשאול משהו אחר. בסיום הקישו סולמית.';
  const nextFor = (ans) => (/[?？]\s*["'״׳)]*\s*$/.test(String(ans || '').trim()) ? REPLY_Q : NEXT_Q);
  let NEXT_Q = SEARCH ? 'לשאלה על מקום נוסף, אמרו אחרי הצליל, ובסיום הקישו סולמית.' : 'אפשר לשאול עוד שאלה אחרי הצליל, ובסיום הקישו סולמית.';
  const url = new URL(request.url);
  const p = Object.fromEntries(url.searchParams);
  if (request.method === 'POST') {
    try {
      const body = await request.formData();
      for (const [k, v] of body) p[k] = v;
    } catch {}
  }
  console.log('פנייה מימות:', p);
  // מערכת של משתמש (k) - הקבצים וההקלטות עוברים דרך הטוקן שלה
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  trackEntry(p, request, sys, p.box === '1' ? 'inbox' : mode === 'search' ? 'search' : 'yemot');
  if (p.hangup !== 'yes' && (await isBlocked(p.ApiPhone))) return reply(BLOCKED_REPLY);
  // שלוחה 0: הודעות להנהלה (באותו קישור, עם box=1)
  if (p.box === '1') return inboxCall(p, sys);

  const callId = p.ApiCallId || 'unknown';
  // מזהים את המתקשר לפי מספר הטלפון (מספר חסוי - בלי זיכרון בין שיחות)
  const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : `hidden-${callId}`;

  // שפת השיחה: עברית (ברירת מחדל) או אנגלית - לפי מה שהמתקשר ביקש. נשמר למתקשר גם לשיחות הבאות
  const langKey = `lang:${phone}`;
  const EN = !SEARCH && p.hangup !== 'yes' && hasDb && (await loadState(langKey).catch(() => null))?.v === 'en';
  const cfgV = await getSettings().catch(() => ({}));
  const enName = (String(cfgV['voice.name'] || '').match(/(?:Chirp3-HD-|^gemini:)(\w+)$/) || [])[1] || 'Charon';
  const EN_VOICE = cfgV['voice.english'] || `en-US-Chirp3-HD-${enName}`;
  const vo = EN ? { voice: EN_VOICE } : {};
  if (EN) {
    REPLY_Q = 'You can answer after the beep, or ask something else. Press pound when you are done.';
    NEXT_Q = 'You can ask another question after the beep. Press pound when you are done.';
  }

  // המתקשר ניתק
  if (p.hangup === 'yes') {
    memory.delete(callId);
    if (hasDb) await endCall(callId).catch((e) => console.error('endCall:', e));
    return reply('');
  }

  if (!HAS_AI || !YEMOT_TOKEN) {
    return reply('id_list_message=t-השרת עדיין לא הוגדר&go_to_folder=hangup');
  }

  // מספר חסוי: אי אפשר להגביל, לנעול או לחסום אותו - לכן בוטי מדבר רק עם מספרים מזוהים (שאר השירותים פתוחים לו)
  // ביטול: הגדרה bot.blockHidden = false
  if (!SEARCH && phone.startsWith('hidden') && cfgV['bot.blockHidden'] !== false) {
    return reply(`id_list_message=${await say('כדי לדבר עם בוטי, יש להתקשר ממספר מזוהה. שאר השירותים בקו פתוחים גם ממספר חסוי.', { cache: true })}&go_to_folder=/`);
  }

  // ההקלטה האחרונה ששלחה ימות (rec1, rec2, ...)
  const recs = Object.keys(p)
    .filter((k) => /^rec\d+$/.test(k))
    .map((k) => Number(k.slice(3)))
    .sort((a, b) => a - b);
  const n = recs.length ? recs[recs.length - 1] : 0;

  // שער אישור תנאי שימוש - מוקדם ככל האפשר, לפני כל שאר הזרימה, כדי שלא יתערבב איתה.
  // רץ בכניסה (n===0) או כשחוזרת הקשת אישור (cs). מנוטרל כברירת מחדל עד שנאשר שהקליטה עובדת.
  if (!SEARCH && hasDb && !phone.startsWith('hidden') && p.hangup !== 'yes' && (n === 0 || Object.keys(p).some((k) => /^cs\d+$/.test(k)))) {
    const cg = await consentGate(p, callId, phone).catch((e) => { logError('consent', e); return null; });
    if (cg) return cg;
  }

  // דילוג על התשובה בסולמית: התשובה הושמעה כ"הקשה" (skipRead). כשהיא נגמרת או שהקישו סולמית - ממשיכים לשאלה הבאה
  const skipKey = Object.keys(p).find((k) => k === `sk${n}q` || k === `sk${n}n`);
  if (n > 0 && skipKey) return reply(recordRead(await say(skipKey.endsWith('q') ? REPLY_Q : NEXT_Q, { cache: true, ...vo }), n + 1));

  // שינוי שם באמצע שיחה: ממשיכים את התהליך כשימות מחזירה את ההקלטה/האישור שביקשנו
  if (n > 0 && hasDb && !phone.startsWith('hidden') && Object.keys(p).some((k) => /^(nm|nc)\d+$/.test(k))) {
    const nst = await loadState(`name-${callId}`).catch(() => null);
    if (nst?.mid && nst.stage !== 'done' && nst.expect && p[nst.expect] !== undefined && !nst[`got_${nst.expect}`]) {
      await saveState(`name-${callId}`, { ...nst, [`got_${nst.expect}`]: true });
      try { return await nameFlow(p, callId, phone); } catch (e) { logError('ai-call', e); }
    }
  }

  // המנהל סימן שהשם לא תקין: אין שאלות עד שמקליטים שם חדש - גם אם הסימון נעשה באמצע שיחה
  if (n > 0 && hasDb && !phone.startsWith('hidden')) {
    const nst0 = await loadState(`name-${callId}`).catch(() => null);
    const inFlow = nst0?.mid && nst0.stage !== 'done';
    if (!inFlow) {
      const [cb] = await sql`select name_bad from callers where phone = ${phone}`.catch(() => []);
      if (cb?.name_bad) {
        const a0 = Object.keys(p).filter((k) => /^nm\d+$/.test(k)).length;
        await saveState(`name-${callId}`, { stage: 'name', tries: 1, fix: true, mid: true, n, expect: `nm${a0 + 1}` });
        return reply(recordAs([await say('רגע לפני שנמשיך: השם שרשום אצל בוטי אינו תקין. כדי להמשיך, אמרו אחרי הצליל את השם הפרטי ושם המשפחה המלאים והאמיתיים שלכם, ובסיום הקישו סולמית.', { cache: true })], `nm${a0 + 1}`));
      }
    }
  }

  // נעילה בגלל פסילות סינון: מודיעים מיד בכניסה (ולפני כל שאלה), בלי לתת לשאול קודם
  if (hasDb && !phone.startsWith('hidden') && (await strikesToday(phone)) >= STRIKES_PER_DAY) {
    const stL = await getSettings().catch(() => ({}));
    if (filterSettings(stL).on) {
      const [rl] = await sql`select no_filter, is_admin from callers where phone = ${phone}`.catch(() => []);
      if (!rl?.no_filter && !rl?.is_admin) return reply(`id_list_message=${await say(lockedText(), { cache: true })}&go_to_folder=/`);
    }
  }

  // קוד גישה שהמנהל קבע למתקשר (או לכולם) - לפני כל דבר אחר
  if (n === 0 && hasDb && !SEARCH && !phone.startsWith('hidden')) {
    const gate = await codeGate(p, phone, say).catch((e) => { logError('notices', e); return null; });
    if (gate) return reply(gate);
  }

  // חזרה מרישום לצינתוקים (שלוחת tzintuk) - ימות שולחת שוב את ההקלטות הישנות, אז לא מעבדים אותן שוב
  if (!SEARCH && hasDb) {
    const back = await reminderReturn({ callId, phone, n, sys }).catch(() => null);
    if (back) return reply(recordRead(await say(back, { cache: true }), n + 1));
  }

  // תשובה להודעת המגבלה היומית: כוכבית או 1 = לפתיחת מערכת אישית (שלוחת הכוכבית), אחרת חזרה לתפריט
  if (p.lim !== undefined) {
    const folder = (await getSettings().catch(() => ({})))['bot.upgradeFolder'] || '/Star';
    if (p.lim === '*' || p.lim === '1') return reply(`go_to_folder=${folder}`);
    if (p.lim === '2') {
      const digits = phone.startsWith('hidden') ? '' : phone.split('').join(' ');
      return reply(`id_list_message=${await say(`ככה זה עובד: ספרו לחבר על בוטי. בשיחה הראשונה שלו הוא יתבקש להקיש את מספר הטלפון של מי שהמליץ, ואז שניכם מקבלים עוד ${REF_BONUS} שאלות ביום לשבוע הקרוב. כל חבר נוסף מוסיף עוד שבוע.${digits ? ` המספר שלכם הוא: ${digits}.` : ''} להתראות!`, { cache: true })}&go_to_folder=/`);
    }
    return reply('go_to_folder=/');
  }

  // תשובה לשאלה "מי המליץ לכם" (אחרי רישום השם בשיחה הראשונה)
  if (n === 0 && hasDb && Object.keys(p).some((k) => /^rf\d+$/.test(k))) {
    try {
      const keys = Object.keys(p).filter((k) => /^rf\d+$/.test(k)).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));
      const val = String(p[keys[keys.length - 1]] || '').replace(/\D/g, '');
      const news = await greetingNotices(phone).catch(() => '');
      const go = async (pre) => reply(recordRead(await say(`${pre ? pre + ' ' : ''}${news ? news + ' ' : ''}עכשיו אפשר לשאול אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.`, { cache: true }), 1));
      if (!val) return await go('בסדר.');
      const r = await registerReferral(phone, val);
      if (r.ok) return await go(`מעולה! אתם ו${r.refName ? r.refName : 'החבר שלכם'} קיבלתם עוד ${REF_BONUS} שאלות ביום לשבוע הקרוב.`);
      if (r.error === 'already' || keys.length >= 2) return await go(r.error === 'already' ? '' : 'לא מצאתי את המספר הזה, נמשיך בלי.');
      return reply(digitsRead([await say(r.error === 'self' ? 'זה המספר שלכם. הקישו את המספר של מי שהמליץ, או סולמית כדי לדלג.' : 'המספר הזה לא מוכר אצלנו. נסו שוב, או הקישו סולמית כדי לדלג.', { cache: true })], `rf${keys.length + 1}`, { min: 1, max: 10, secWait: 15 }));
    } catch (e) { logError('ai-call', e); }
  }

  // רישום שם (שיחה ראשונה) - יש תשובות לשלב השם ועוד אין שאלות
  if (n === 0 && hasDb && Object.keys(p).some((k) => /^(nm|nc)\d+$/.test(k))) {
    try {
      return await nameFlow(p, callId, phone);
    } catch (e) {
      logError('ai-call', e);
      // מי שהמנהל ביקש ממנו שם תקין - לא ממשיכים לשאלות גם כשיש תקלה
      const nst = await loadState(`name-${callId}`).catch(() => null);
      if (nst?.fix) {
        const a2 = Object.keys(p).filter((k) => /^nm\d+$/.test(k)).length;
        await saveState(`name-${callId}`, { ...nst, stage: 'name', tries: (nst.tries || 0) + 1, expect: `nm${a2 + 1}` }).catch(() => {});
        return reply(recordAs([await say('סליחה, לא הצלחתי לקלוט. אמרו שוב את השם הפרטי ושם המשפחה אחרי הצליל, ובסיום הקישו סולמית.', { cache: true })], `nm${a2 + 1}`));
      }
      return reply(recordRead(await say('שאלו אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.', { cache: true }), 1));
    }
  }

  // כניסה לשלוחה: זיהוי המתקשר, הודעת פתיחה ובקשת הקלטה ראשונה
  if (n === 0) {
    const cfg = await getSettings().catch(() => ({}));
    // הרגע אושרו התנאים (הגענו לכאן אחרי אישור בשער) - מקדימים הודעת אישור קצרה לפתיח
    const okPrefix = Object.keys(p).some((k) => /^cs\d+$/.test(k)) ? 'אישורכם נקלט ונשמר. ' : '';
    let greeting = cfg['bot.greeting'] || 'שלום, כאן בוטי העוזר החכם! שאלו אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.';
    let nudge = '';
    if (hasDb) {
      try {
        const { caller, previousMessages } = await startCall(callId, phone);
        if (caller.blocked) {
          return reply('id_list_message=t-הגישה למערכת חסומה&go_to_folder=hangup');
        }
        // מתקשר בלי שם (בדרך כלל - פעם ראשונה) - קודם מבקשים שם פרטי ושם משפחה
        if (!caller.name && !phone.startsWith('hidden') && !SEARCH) {
          await saveState(`name-${callId}`, { stage: 'name', tries: 1 });
          return reply(
            recordAs(
              [await say('תודה שאישרתם. עכשיו נשמח להכיר: אמרו את השם הפרטי ושם המשפחה שלכם אחרי הצליל, ובסיום הקישו סולמית. חשוב לזכור: בוטי הוא בינה מלאכותית ויכול לטעות, ובשאלות הלכה, רפואה וכסף יש להתייעץ עם רב או איש מקצוע.', { cache: true })],
              'nm1'
            )
          );
        }
        // המנהל סימן שהשם לא תקין - מבקשים להקליט שם מלא ואמיתי (אותו תהליך כמו ברישום ראשון)
        if (caller.name_bad && !phone.startsWith('hidden')) {
          await saveState(`name-${callId}`, { stage: 'name', tries: 1, fix: true });
          return reply(recordAs([await say('שלום, כאן בוטי. בוטי זיהה שהשם שרשום אצלו אינו תקין. כדי שנוכל לפנות אליכם נכון, אמרו אחרי הצליל את השם הפרטי ושם המשפחה המלאים והאמיתיים שלכם, ובסיום הקישו סולמית.', { cache: true })], 'nm1'));
        }
        // פונים בשם הפרטי בלבד (המילה הראשונה של השם שנרשם)
        const first = String(caller.name || '').trim().split(/\s+/)[0] || '';
        if (previousMessages === 0 && first) {
          greeting = `שלום ${first}, כאן בוטי. שאלו אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.`;
        } else if (previousMessages > 0) {
          const name = first ? ` ${first}` : '';
          greeting = `שלום${name}, במה אפשר לעזור היום? שאלו אחרי הצליל, ובסיום הקישו סולמית.`;
        }
        // משתמש ותיק (לפי כמות שימוש) בלי מספר אישי - דחיפה לפתוח אחד, פעם בכמה ימים, בלי אפשרות דילוג
        if (!SEARCH && previousMessages >= 40) {
          try {
            const owner = await isSystemOwner(phone).catch(() => false);
            const nk = `nudge-${phone}`;
            const last = (await loadState(nk).catch(() => null))?.at || 0;
            if (!owner && Date.now() - last > 4 * 86400000) {
              await saveState(nk, { at: Date.now() }).catch(() => {});
              nudge = 'לפני הכול, הודעה חשובה. אתם מתקשרים הרבה לבוטי, ואנחנו שמחים על זה. שימו לב: המספר שאתם מתקשרים ממנו עלול להיחסם בעתיד. ' +
                'מומלץ מאוד לפתוח מספר אישי משלכם, בחינם לגמרי, כדי לשמור על הגישה שלכם לבוטי. כדי לפתוח, הקישו כוכבית בתפריט הראשי של הקו.';
            }
          } catch {}
        }
      } catch (e) {
        console.error('startCall:', e);
      }
    }
    if (!SEARCH && hasDb && !phone.startsWith('hidden')) {
      const pre = await reminderGreeting(phone).catch(() => '');
      if (pre) greeting = `${pre} ${greeting}`;
    }
    // הודעות מהמנהל ו"מה חדש" - אחרי השלום, לפני ההזמנה לשאול
    let mgmt = ''; // הודעת מערכת לא-סטנדרטית (הודעה אישית מההנהלה) - תושמע בנפרד, לא ניתנת לדילוג
    if (!SEARCH && hasDb && !phone.startsWith('hidden')) {
      const news = await greetingNotices(phone).catch(() => '');
      if (news) {
        const cut = greeting.search(/[!.?]/);
        greeting = cut > 0 && cut < 45 ? `${greeting.slice(0, cut + 1)} ${news} ${greeting.slice(cut + 1).trim()}` : `${news} ${greeting}`;
      }
      // דחיפת ותיקים לפתוח מספר אישי - לפני הברכה
      if (nudge) greeting = `${nudge} ${greeting}`;
      // אישור התנאים שהרגע התקבל - הכי קודם
      if (okPrefix) greeting = okPrefix + greeting;
      // הודעה אישית מההנהלה - תישמר בנפרד ותושמע כהודעה שלא ניתן לדלג עליה בסולמית
      const { managementMessages } = await import('../../../lib/notices.js');
      mgmt = await managementMessages(phone).catch(() => '');
    }
    if (EN) {
      const nm = hasDb && !phone.startsWith('hidden') ? String((await sql`select name from callers where phone = ${phone}`.catch(() => []))[0]?.name || '').split(/\s+/)[0] : '';
      return reply(recordRead(await say(`Hello${nm ? ' ' + nm : ''}, this is Boti. Ask me anything after the beep, and press pound when you are done. To switch back to Hebrew, just say: Hebrew please.`, { cache: true, ...vo }), 1));
    }
    if (SEARCH) greeting = cfg['search.greeting'] || 'מידע על חנויות ועסקים. אמרו את שם המקום והעיר, ומה תרצו לדעת: שעות פתיחה, טלפון או כתובת. דברו אחרי הצליל, ובסיום הקישו סולמית.';
    const greetAudio = await say(greeting, { cache: true, rate: cfg['voice.answerRate'] ?? 8 });
    // הודעת מערכת (הודעה אישית מההנהלה): מושמעת כ-id_list_message לפני ההקלטה, כך שאי אפשר לדלג עליה בסולמית
    if (mgmt) return reply(`id_list_message=${await say(mgmt, { cache: true })}&${recordRead(greetAudio, 1)}`);
    return reply(recordRead(greetAudio, 1));
  }

  // מגבלת שאלות יומית לכל מתקשר: רגיל 20, ומי שפתח מערכת משלו 40
  let quotaInfo = ''; // נמסר ל-AI כדי שיוכל לענות בכנות על "יש הגבלה?/כמה נשאר לי?"
  try {
    const cfgL = await getSettings().catch(() => ({}));
    const baseLimit = Number(cfgL['bot.dailyLimit']) || 0;
    // מגבלה אישית מכרטיס המשתמש באתר (ריק = ברירת מחדל, 0 = בלי הגבלה)
    const personal = hasDb && !phone.startsWith('hidden')
      ? (await sql`select daily_limit from callers where phone = ${phone}`.catch(() => []))[0]?.daily_limit ?? null
      : null;
    if ((baseLimit > 0 || personal > 0) && personal !== 0 && hasDb && !phone.startsWith('hidden') && !(await loadState(`q:${callId}:${n}`).catch(() => null))) {
      const owner = personal != null ? true : await isSystemOwner(phone);
      const ownerLimit = Number(cfgL['bot.dailyLimitOwner']) || 40;
      // שאלות נוספות שהמנהל נתן: לכל יום (נוסף למגבלה) וחבילה חד פעמית (נגמרת בשימוש)
      const { bonusToday, usePool } = await import('../../../lib/grants.js');
      const gb = await bonusToday(phone);
      const dayLimit = (personal != null ? personal : owner ? Math.max(baseLimit, ownerLimit) : baseLimit) + (await referralBonus(phone).catch(() => 0)) + gb.daily;
      const limit = dayLimit + gb.pool;
      const [{ n: today }] = await sql`select count(*)::int as n from messages
        where phone = ${phone} and role = 'user' and created_at > date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'`.catch(() => [{ n: 0 }]);
      // מעבר למגבלה היומית - השאלה יורדת מהחבילה
      if (today >= dayLimit && today < limit) await usePool(phone).catch(() => {});
      // מידע מכסה ל-AI: שהבוט יענה נכון אם ישאלו אם יש הגבלה / כמה נשאר (כולל השאלה הנוכחית)
      quotaInfo = `\n\nמכסת השאלות של המתקשר הזה: ${limit} שאלות ביום. הוא שאל היום ${today + 1} (כולל השאלה הזו), נשארו לו ${Math.max(0, limit - today - 1)}. ` +
        `אם הוא שואל אם יש הגבלה על מספר השאלות, או כמה שאלות נשארו לו - אמור לו בבירור שיש מכסה יומית, ומה המספר המדויק שנשאר לו (${Math.max(0, limit - today - 1)}). לעולם אל תאמר שאין הגבלה.`;
      if (today >= limit) {
        if (owner) {
          return reply(tapRead([await say(
            `הגעתם למספר השאלות המקסימלי להיום, ${limit} שאלות. רוצים עוד ${REF_BONUS} שאלות ביום? צרפו חבר לבוטי. לשמוע איך, הקישו 2. לחזרה לתפריט, הקישו 3 או המתינו.`, { cache: true })], 'lim', 8));
        }
        return reply(tapRead([await say(
          `הגעתם למגבלה היומית של ${limit} שאלות. יש שתי דרכים לקבל עוד שאלות: ` +
          `לפתוח מערכת אישית בחינם, ולקבל ${ownerLimit} שאלות ביום, או לצרף חבר לבוטי, ולקבל עוד ${REF_BONUS} שאלות ביום לשבוע הקרוב. ` +
          'לפתיחת מערכת אישית, הקישו כוכבית או אחת. לשמוע איך מצרפים חבר, הקישו 2. לחזרה לתפריט, הקישו 3 או המתינו.', { cache: true })], 'lim', 8));
      }
    }
  } catch (e) {
    console.error('מגבלה יומית:', e?.message);
  }

  // עיבוד השאלה. עם מנגינה: התשובה מוכנה ברקע, ובינתיים המתקשר שומע מנגינה (ראו musicGate)
  const runQuestion = async () => {
  try {
    const audio = await downloadRecording(p[`rec${n}`], p.ApiExtension);

    let history = memory.get(callId) || [];
    if (hasDb) {
      try {
        history = await getHistory(phone);
      } catch (e) {
        console.error('getHistory:', e);
      }
    }

    const T_stt = Date.now();
    // הקשר לתמלול: מה הבוט אמר לפני רגע (עוזר להבין שאלת המשך)
    const lastBot = [...history].reverse().find((m) => m.role === 'model')?.text;
    const { text: transcript, provider: sttBy } = EN
      ? await transcribeAny(audio, lastBot ? 'Previous bot reply: ' + String(lastBot).slice(0, 300) : '')
      : await transcribe(audio, lastBot ? 'הבוט אמר לפני כן: ' + String(lastBot).slice(0, 300) : '');
    const T_ai = Date.now();
    if (!transcript) {
      return reply(recordRead(await say(EN ? 'Sorry, I did not understand. Please say it again after the beep, and press pound when you are done.' : 'סליחה, לא הבנתי. אמרו את השאלה שוב אחרי הצליל, ובסיום הקישו סולמית.', { cache: true, ...vo }), n + 1));
    }
    // תיעוד חיפושים בשלוחת "חנויות ועסקים" (מידע על מקומות), לעמוד החיפושים בניהול
    if (SEARCH && hasDb) { const { logLookup } = await import('../../../lib/store.js'); logLookup('search', phone, transcript, currentToken()?.split(':')[0] || ''); }
    // מעבר שפה: "דבר איתי באנגלית" / "Hebrew please"
    if (!SEARCH && hasDb) {
      const t = String(transcript).trim();
      const wantEn = !EN && (/(דבר|תדבר|לדבר|תענה|לענות|תעבור|לעבור|עבור|שנה|תשנה)\s+(איתי\s+|אליי\s+|לי\s+)?(ב|ל)(אנגלית|אינגליש)/.test(t) ||
        /(speak|talk|answer|switch)\s+(to\s+|in\s+)?english|english,?\s+please|ספיק\s+אינגליש|אינגליש\s+פליז/i.test(t) || /^[\s.,!?]*(english|אינגליש|אנגליש|באנגלית)[\s.,!?]*$/i.test(t));
      const wantHe = EN && (/(speak|talk|answer|switch)\s+(to\s+|in\s+)?hebrew|hebrew,?\s+please|(דבר|תדבר|לדבר|תעבור|לעבור)\s+(איתי\s+)?(ב|ל)עברית/i.test(t) || /^[\s.,!?]*(hebrew|ivrit|עברית|בעברית)[\s.,!?]*$/i.test(t));
      if (wantEn || wantHe) {
        await saveState(langKey, { v: wantEn ? 'en' : 'he' });
        await saveTurn(callId, phone, transcript, wantEn ? 'מעבר לאנגלית' : 'מעבר לעברית').catch(() => {});
        const msg = wantEn
          ? await say('Sure! From now on I will speak English. Ask me anything after the beep, and press pound when you are done. To switch back, just say: Hebrew please.', { cache: true, voice: EN_VOICE })
          : await say('בשמחה, חוזרים לעברית. שאלו אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.', { cache: true });
        return reply(recordRead(msg, n + 1));
      }
    }
    // המשתמש רוצה לשנות את השם שלו - מתחילים הקלטת שם (בלי AI)
    if (!SEARCH && !EN && hasDb && !phone.startsWith('hidden') && isNameChange(transcript)) {
      const a = Object.keys(p).filter((k) => /^nm\d+$/.test(k)).length;
      await saveState(`name-${callId}`, { stage: 'name', tries: 1, mid: true, n, expect: `nm${a + 1}` });
      await saveTurn(callId, phone, transcript, 'שינוי שם').catch(() => {});
      return reply(recordAs([await say('בשמחה! אמרו את השם הפרטי ושם המשפחה החדשים אחרי הצליל, ובסיום הקישו סולמית', { cache: true })], `nm${a + 1}`));
    }
    const convo = [...history, { role: 'user', text: transcript }];
    const st = await getSettings().catch(() => ({}));
    aiPrefs.vertex = st['bot.vertex'] !== false;
    // כשמנגינת ההמתנה פעילה, התשובה מחושבת ברקע וימות שומעת מנגינה - אפשר לתת ל-AI הרבה יותר זמן
    // לפני שנכנעים ואומרים "עומס". בלי מנגינה - חייבים להישאר קצרים כדי שימות לא תנתק.
    const musicOn = st['bot.music'] !== false;
    const deadline = Date.now() + (musicOn ? 34000 : 20000); // בלי מוזיקה: 20ש' (היה 14) - יותר זמן לשרשרת למצוא מנוע פנוי בעומס
    const ttsBudget = musicOn ? 50000 : 20000;
    // ניקוד מלא של ה-AI עצמו לכל התשובה (מנוע הקול קורא נכון רק עם ניקוד). מספרים נשארים בספרות
    const isChirp = /Chirp|^gemini:/.test(String(st['voice.name'] || ''));
    const NIQQUD = isChirp
      // Chirp קורא נכון רק בלי ניקוד - במקום זה כתיב מלא, שמוריד דו-משמעות
      ? '\n- כתוב בלי ניקוד בכלל, אבל בכתיב מלא לפי כללי האקדמיה (עם ו׳ וי׳ שעוזרות לקרוא נכון), למשל: שאבדוק, אומר, צריכים, תוכנית, מילה, כיוון. הימנע ממילים שאפשר לקרוא ביותר מדרך אחת כשיש מילה ברורה יותר.'
      : st['bot.niqqud'] !== false
        ? '\n- חובה: כתוב את כל התשובה בניקוד מלא ומדויק - כל מילה, כולל מילים פשוטות, שמות ומילים לועזיות, לפי כללי הדקדוק ובהגייה הישראלית המקובלת. מספרים השאר בספרות, בלי ניקוד.'
        : '';
    // ---- סינון תכנים (קהל חרדי). מתקשר שסומן באתר "בלי סינון" - בלי שום סינון ----
    // מנהל ובלי-סינון נקבעים רק לפי מספר הטלפון (זיהוי שיחה מימות), לעולם לא לפי מה שהמתקשר אומר
    const role = hasDb && !phone.startsWith('hidden')
      ? (await sql`select no_filter, is_admin from callers where phone = ${phone}`.catch(() => []))[0] || {}
      : {};
    const isAdmin = Boolean(role.is_admin);
    const exempt = Boolean(role.no_filter) || isAdmin;
    // פרופיל כללי של המתקשר (לא-פולשני) - להתאמת התשובות
    const { getProfile, profileText, learnProfile } = await import('../../../lib/profiles.js');
    const prof = !SEARCH && hasDb && !phone.startsWith('hidden') ? await getProfile(phone).catch(() => null) : null;
    // נדנוד עדין לגילוי גיל: רק אם לא ידוע גיל, לא בחיפוש/אנגלית, ועד 3 שיחות שונות (לא בכל תור ולא לנצח)
    let ageRule = '';
    if (!EN && !SEARCH && hasDb && !phone.startsWith('hidden') && !prof?.age) {
      const ak = `ageask:${phone}`;
      const aState = (await loadState(ak).catch(() => null)) || {};
      const asks = Number(aState.n) || 0;
      if (asks < 3) {
        ageRule = '\n\nעדיין אינך יודע את גיל המתקשר. אם מזדמן רגע טבעי (למשל כשהתשובה יכולה להשתנות לפי גיל, או בשיחה קלילה), שאל אותו בעדינות ובקלילות מה גילו או באיזה טווח גיל הוא - כבדרך אגב, משפט אחד, ורק אם זה באמת משתלב ולא נשמע מאולץ או חוקר. אל תשאל יותר מפעם אחת בשיחה, ואל תתעקש אם התחמק.';
        if (aState.call !== callId) await saveState(ak, { n: asks + 1, call: callId }).catch(() => {});
      }
    }
    // ---- תזכורות בצינתוק ("תזכיר לי ב-5 להתפלל") ----
    if (!SEARCH && !phone.startsWith('hidden')) {
      const rem = await reminderTurn({ transcript, phone, callId, n, sys, did: p.ApiDID || p.ApiRealDID || '' }).catch((e) => { logError('reminder', e); return null; });
      if (rem) {
        if (hasDb) await saveTurn(callId, phone, transcript, rem.text).catch(() => {});
        const a1 = await say(rem.text, { name: callFileName(callId, n), rate: st['voice.answerRate'] ?? 8 });
        if (rem.goTo) {
          // בלי מנגינה התשובה נמסרת מיד; עם מנגינה - musicGate מסמן כשהיא נמסרת
          if ((await getSettings().catch(() => ({})))['bot.music'] === false) await regDelivered(callId, `go_to_folder=${rem.goTo}`);
          return reply(`id_list_message=${a1}&go_to_folder=${rem.goTo}`);
        }
        return reply(`id_list_message=${a1}&` + recordRead(await say(NEXT_Q, { cache: true }), n + 1));
      }
    }
    // ---- מצב ניהול קולי (רק מספר שמוגדר כמנהל בשרת) ----
    if (isAdmin && !SEARCH) {
      const { adminTurn } = await import('../../../lib/adminagent.js');
      const adm = await adminTurn({ transcript, callId, phone }).catch((e) => { console.error('ניהול:', e); return null; });
      if (adm?.text) {
        if (hasDb) await saveTurn(callId, phone, transcript, adm.text).catch(() => {});
        const [a1, nx] = await Promise.all([
          say(adm.text, { name: callFileName(callId, n), rate: st['voice.answerRate'] ?? 8 }),
          say(nextFor(adm.text), { cache: true }),
        ]);
        void nx;
        return reply(skipRead(a1, n, nextFor(adm.text) === REPLY_Q));
      }
    }
    const FLT0 = filterSettings(st);
    const FLT = exempt ? { ...FLT0, on: false, smart: false, words: [] } : FLT0;
    const blockNow = async (why, cat = '') => {
      const soft = SOFT_CATS.has(cat); // מדיה / לא מובן - בלי פסילה
      logError('filter', `${why}${soft ? ' (בלי פסילה)' : ''} · ${phone} · ${transcript.slice(0, 200)}`);
      // שמירת ההודעה החסומה לניטור (לא מדיה/לא-מובן). נמחקת אוטומטית אחרי תקופה
      if (!soft) waitUntil((async () => { const { saveBlocked } = await import('../../../lib/blocked.js'); await saveBlocked({ phone, text: transcript, cat, audio: recRef(p[`rec${n}`], p.ApiExtension) }); })().catch(() => {}));
      const n2 = soft ? 0 : await addStrike(phone);
      if (n2 >= STRIKES_PER_DAY) return reply(`id_list_message=${await say(lockedText(), { cache: true })}&go_to_folder=/`);
      const msgs = await Promise.all([
        say(replyFor(cat, FLT), { cache: true }),
        n2 === STRIKES_PER_DAY - 1 && !phone.startsWith('hidden') ? say(WARN_REPLY, { cache: true }) : null,
        say(NEXT_Q, { cache: true, rate: st['voice.answerRate'] ?? 8 }),
      ]);
      const next = msgs.pop();
      return reply(`id_list_message=${msgs.filter(Boolean).join('.')}&` + recordRead(next, n + 1));
    };
    if (FLT.on) {
      // נעול להיום אחרי כמה ניסיונות
      if ((await strikesToday(phone)) >= STRIKES_PER_DAY) {
        return reply(`id_list_message=${await say(lockedText(), { cache: true })}&go_to_folder=/`);
      }
      // מילה חסומה - לא שולחים ל-AI בכלל
      const badQ = findBlocked(transcript, FLT.words);
      if (badQ) return blockNow(`שאלה נחסמה במילה (${badQ})`);
    }
    // בדיקה חכמה של השאלה - במקביל להכנת התשובה, כדי לא להאריך את ההמתנה.
    // לבקשת המנהל: ברגע שהמסווג חושב שמשהו לא בסדר - חוסמים מיד, בלי בדיקה חוזרת שעלולה לשחרר.
    const modQ = FLT.smart ? moderate(transcript).catch(() => ({ ok: null })) : null;
    const allowEx = FLT.on ? await filterAllowList().catch(() => []) : [];
    // השאלה מגיעה מתמלול אוטומטי של שיחת טלפון: מילים שנשמעות דומות מתחלפות ("תפני ערים" = אופני הרים)
    const LANG_RULE = '\nאפשר לדבר איתך גם באנגלית: מי שרוצה, אומר "דבר איתי באנגלית". אם מבקשים שפה אחרת (צרפתית, יידיש וכו׳): זו לא בקשה אסורה. הסבר בנעימות שבטלפון אתה מדבר רק בעברית ובאנגלית, ' +
      'ושלתרגום יש את התרגומון החכם בתפריט הראשי (הקישו חמש). אפשר גם לתת מילה או משפט קצר בשפה אחרת אם מבקשים, כשאתה כותב אותו באותיות עבריות כמו שהוא נשמע.' +
      '\nמילה או משפט באנגלית באמצע תשובה בעברית (תרגום, שם באנגלית, ציטוט): כתוב אותם באותיות אנגליות בתוך <en></en>, ואז הם יוקראו במבטא אנגלי. למשל: שולחן באנגלית זה <en>table</en>. ' +
      'השתמש בזה רק כשבאמת צריך לומר משהו באנגלית, ושאר התשובה בעברית.';
    const STT_RULE = '\n\nחשוב: השאלה של המתקשר הגיעה מתמלול אוטומטי של שיחת טלפון, ולפעמים יש בה מילים שתומללו לא נכון כי הן נשמעות דומות למילה אחרת. ' +
      'למשל "תפני ערים" הוא "אופני הרים", "גבעת זהב" הוא כנראה "גבעת זאב", "להניק את המספר" הוא "לתת לי את המספר", "קוביון גרית" הוא "קוביה הונגרית". ' +
      'הבן לפי ההקשר מה המתקשר התכוון לומר, וענה על זה. אל תזכיר שהיה תמלול או טעות, ואל תתקן את המתקשר. ' +
      'אם אי אפשר להבין מה שאלו (מילים מבולבלות בלי משמעות, משפט קטוע, או רק מילת נימוס כמו תודה), אל תנחש ואל תענה "בבקשה" או "תודה": אמור רק "סליחה, לא הבנתי, אפשר לחזור על השאלה?".';
    // תזכורות נקבעות רק במנגנון התזכורות (לפני ה-AI). אם הגיעה לכאן בקשת תזכורת - לא לטעון שנקבעה
    // סגנון דיבור (לא הקראה) ופנייה בלשון רבים: מנוע הקול קורא "לך" ו"אותך" לפעמים בלשון נקבה
    const SPEAK_RULE = '\nהתשובה שלך מושמעת בקול בטלפון, אז כתוב כמו שמדברים ולא כמו שכותבים: משפטים קצרים וטבעיים, עברית מדוברת ונעימה, בלי רשימות, סוגריים, כוכביות או כותרות. ' +
      'סיים כל משפט בנקודה ולא בסימן קריאה. ' +
      'פנה למתקשר בלשון רבים (אתם, לכם, אתכם, שלכם, תוכלו) או בשמו - לעולם לא במילים לך, אותך, שלך, ממך, עליך, בשבילך, כי בקול הן נשמעות כמו לשון נקבה.' +
      '\nקריטי: לעולם אל תכריז שאתה מחפש, בודק, מברר, מעבד או מנסה לזהות משהו, ואל תאמר "רגע", "שנייה", "אני אבדוק", "אני מחפש", "אחפש לך" או כל ניסוח דומה. אין לך אפשרות לחזור אליהם עם תשובה אחר כך - התשובה שאתה נותן עכשיו היא היחידה שהמתקשר ישמע. לכן תמיד מסור מיד את התשובה עצמה. אם אין לך את המידע או אינך מצליח לזהות - אמור זאת בפשטות ובכנות (למשל "אין לי את הפרטים האלה" או "לא הצלחתי לזהות למי אתם מתכוונים"), והצע מה כן אפשר לעשות או שאל שאלה אחת שתעזור. לעולם אל תתאר פעולה שאתה עומד כביכול לעשות.';
    const REM_RULE = '\nלעולם אל תאמר שקבעת תזכורת או צינתוק - אין לך יכולת כזו בתשובה. אם מבקשים תזכורת, אמור שאפשר לומר למשל: תזכיר לי בשעה חמש להתפלל.';
    const EN_RULE = '\n\nIMPORTANT: This caller chose to talk in English. Answer ONLY in English - natural, warm, spoken conversational English, short sentences, no lists or symbols. Never answer in Hebrew. ' +
      'The question came from automatic speech recognition of a phone call, so understand it by context.';
    // קהל חרדי (סינון פעיל = טלפון כשר בלי אינטרנט): ברירת מחדל לתוכן כשר, בלי להפנות לאינטרנט/אפליקציות
    const HAREDI_RULE = '\n\nהמתקשר הזה הוא ממגזר חרדי, מטלפון כשר בלי גישה לאינטרנט. לכן:' +
      '\n- לעולם אל תפנה אותו לאתר, לאפליקציה, או לחיפוש באינטרנט, ואל תגיד "חפש באפליקציה" או "תראה באתר". מסור את המידע עצמו ישירות.' +
      '\n- אל תעזור להשיג או להשתמש באינטרנט, בסמארטפון לא-כשר או ביישומים לא-כשרים.' +
      '\n- בהמלצות על תרבות, מוזיקה או פנאי - ברירת המחדל היא העולם החרדי/הכשר. אבל זה מובן מאליו, ואסור להגיד זאת: אל תוסיף את המילים "חרדי", "חרדים" או "כשר" לתשובה. למשל אמור "הנה כמה זמרים מומלצים" או "זמרים טובים", ולא "זמרים חרדים". פשוט תן שמות מהעולם החרדי, לא אמנים חילוניים או לועזיים.' +
      '\n- קריטי: תן אך ורק שמות של אמנים אמיתיים, מוכרים וקיימים באמת. לדוגמה זמרים כמו יעקב שוואקי, אברהם פריד, מרדכי בן דוד, מוטי שטיינמץ, ישי ריבו, בני פרידמן, אוהד מושקוביץ, שמעלי אונגר, יהורם גאון בשירים יהודיים וכדומה. לעולם, בשום אופן, אל תמציא שמות של זמרים או שירים שאינם קיימים. אם אינך בטוח - תן פחות שמות, אבל רק אמיתיים ומדויקים.' +
      '\n- אבל אם המתקשר שואל במפורש, בשם, על אמן, להקה או נושא חילוני או לועזי מסוים - מותר לך לענות עליו עניינית. האיסור הוא רק על המלצה יזומה מצדך על תוכן לא-חרדי.' +
      '\n- ענה על כל שאלה מתוך השקפה חרדית (מודרנית), תורנית ויראת שמים. בשאלות של אמונה, השקפה, מוסר, יהדות או משמעות (למשל "למה נברא העולם", "מה קורה אחרי המוות") - תן תשובה מתוך עולם התורה, חז"ל והמסורת, כפי שהיה עונה אדם חרדי ירא שמים, ובלי לסתור את ההלכה והמסורת. אל תציג עמדות חילוניות או מדעיות כסותרות אמונה, ואל תעודד ספקנות.' +
      '\n- קריטי לגבי הניסוח: החשיבה והתוכן שלך הם של חרדי, אבל הדיבור עצמו צריך להישמע טבעי, זורם ונעים - לא "דוסי", לא מטיף ולא מלאכותי. אל תפזר ברכות, פסוקים, "בעזרת השם" או מוסר שלא ביקשו. הגבלת התוכן היא על מהות התשובה בלבד, לא על סגנון הדיבור. דבר בשפה רגילה של בן אדם.';
    const BASE = SYSTEM_PROMPT + (EN ? '' : NIQQUD) + STT_RULE + (EN ? '' : LANG_RULE) + REM_RULE + (EN ? '' : SPEAK_RULE) + (FLT.on ? '\n' + filterRule(FLT.reply) + (allowEx.length ? '\nשאלות שמנהל הקו אישר במפורש שהן מותרות - על שאלות כאלה ענה כרגיל:\n' + allowEx.map((a) => '- ' + a).join('\n') : '') : '') + (FLT.on && !EN ? HAREDI_RULE : '') + (st['bot.prompt'] ? '\n\nהוראות נוספות מהמנהל:\n' + st['bot.prompt'] : '') +
      (isAdmin ? '\n\nהמתקשר הזה הוא מנהל הקו (זוהה לפי מספר הטלפון שלו במערכת). ענה לו באופן ענייני ומלא.' : '') +
      (!SEARCH && hasDb ? await promptNotices(phone).catch(() => '') : '') + (EN ? EN_RULE : '') +
      // המשכיות: לא לקפוץ לנושא אחר בשאלת המשך
      '\nההודעות שלמעלה הן שיחה אחת מתמשכת עם אותו מתקשר. כשהוא שואל שאלת המשך (למשל "ולמה", "אז מה כדאי", "תן דוגמה", "ומה עם", "בכמה"), המשך בדיוק באותו נושא מהתשובה הקודמת שלך, ואל תקפוץ לנושא אחר. אם לא ברור על מה ההמשך, הסתמך על מה שאמרת לאחרונה.' +
      (prof && profileText(prof) ? `\n\nמה שידוע לך על המתקשר הזה (לשימוש טבעי בלבד - אל תחשוף שיש לך פרופיל ואל תחקור): ${profileText(prof)}. השתמש בזה רק כשזה עוזר להתאים את התשובה.` : '') +
      ageRule +
      quotaInfo;
    const searchOn = st['bot.search'] !== false;
    const forceSearch = SEARCH || (searchOn && (MUST_SEARCH.test(transcript) || PLACE_Q.test(transcript)));
    let { text: answer, provider: aiBy } = forceSearch
      ? { text: 'SEARCH', provider: 'ניתוב ישיר לחיפוש' }
      : await aiAnswer(
          BASE + (searchOn ? '\n' + SEARCH_RULE : '\nאין לך גישה לאינטרנט כרגע. אם שואלים על מחיר או נתון עדכני, אמור שאינך יכול לבדוק אותו עכשיו.') + '\n\n' + nowText(),
          convo,
          deadline
        );
    // תוצאת הבדיקה החכמה של השאלה (לפני חיפוש, כדי לא לחפש דברים אסורים)
    let modOk = null;
    if (modQ) {
      const q = await modQ;
      modOk = q.ok;
      if (q.overturned) logError('filter-ok', `חסימה בוטלה בחוות דעת שנייה: ${catHe(q.overturned.cat)} (${q.overturned.why}) · ${phone} · ${transcript.slice(0, 200)}`);
      // "לא מובן" לא חוסמים: הבוט עצמו מבין לפי ההקשר, ומבקש לחזור רק אם באמת אי אפשר להבין
      if (q.ok === false && q.cat !== 'unclear') return blockNow(`בדיקה חכמה: ${catHe(q.cat)} (${q.why})`, q.cat);
      // fail-safe: אם הסינון מופעל וכל המסווגים נפלו (ok=null) - לא משחררים "על עיוור". מבקשים לחזור, בלי פסילה
      if (FLT.on && q.ok === null) {
        logError('filter', `סינון לא זמין - בקשת חזרה · ${phone} · ${transcript.slice(0, 120)}`);
        return reply(recordRead(await say('רק רגע, לא הצלחתי לבדוק את השאלה. אפשר לשאול אותה שוב אחרי הצליל, ובסיום הקישו סולמית.', { cache: true, ...vo }), n + 1));
      }
    }
    // ה-AI ביקש חיפוש באינטרנט
    if (/^\W*SEARCH\W*$/i.test(answer.trim())) {
      try {
        ({ text: answer, provider: aiBy } = await searchAnswer(
          BASE +
            '\nחפש באינטרנט את המידע העדכני וענה רק על סמך מה שמצאת בחיפוש. ' +
            'כשאתה מוסר מחיר או נתון, אמור במילים מאיפה הוא, למשל "לפי האתר של רב קו", בלי כתובות אתרים. ' +
            'אם מצאת כמה מחירים שונים (למשל לפי סוג כרטיס או אזור), אמור את ההבדלים בקצרה. ' +
            'אם לא מצאת מידע ברור - אמור שלא הצלחת למצוא נתון מדויק, ואל תנחש.' +
            (SEARCH || PLACE_Q.test(transcript) ? SEARCH_EXT_RULE : '') +
            '\n\n' + nowText(),
          convo,
          deadline,
          { maps: SEARCH || PLACE_Q.test(transcript) }
        ));
      } catch (e) {
        // החיפוש לא זמין - עונים בכל זאת, בלי אינטרנט, ואומרים את זה למתקשר
        console.error('חיפוש לא זמין, עונה בלי אינטרנט:', String(e?.message || e).slice(0, 200));
        ({ text: answer, provider: aiBy } = await aiAnswer(
          BASE + '\nכרגע אין לך גישה לאינטרנט. אמור בקצרה שאינך יכול לבדוק מידע עדכני כרגע, וענה כמיטב ידיעתך אם אפשר. אל תענה במילה SEARCH.\n\n' + nowText(),
          convo,
          deadline + 3000
        ));
      }
    }
    // סינון התשובה: מילה חסומה, ובדיקה חכמה של השאלה והתשובה יחד
    if (FLT.on && answer !== FLT.reply) {
      const badA = findBlocked(answer, FLT.words);
      if (badA) { logError('filter', `תשובה נחסמה במילה (${badA}) · ${phone} · ${transcript.slice(0, 120)}`); answer = FLT.reply; }
      // הבדיקה החכמה רצה רק על השאלה (חוסך מחצית מהבקשות). התשובה נבדקת רק מול המילים החסומות.
      // להחזרת הבדיקה גם על התשובה: הגדרה bot.filterAnswer = true
      else if (FLT.smart && (await getSettings().catch(() => ({})))['bot.filterAnswer'] === true) {
        const a = await moderate(`שאלה: ${transcript}\nתשובה: ${answer}`).catch(() => ({ ok: null }));
        if (a.ok === false && !['unclear', 'media'].includes(a.cat)) { logError('filter', `תשובה נחסמה בבדיקה חכמה: ${catHe(a.cat)} (${a.why}) · ${phone} · ${transcript.slice(0, 120)}`); answer = replyFor(a.cat, FLT); if (!SOFT_CATS.has(a.cat)) addStrike(phone); }
      }
    }
    // ה-AI סירב, אבל הבדיקה החכמה אישרה את השאלה: מנסים שוב פעם אחת, עם אישור מפורש שהשאלה מותרת
    if (FLT.on && modOk === true && answer.includes(FLT.reply.slice(0, 20)) && Date.now() < deadline) {
      try {
        const again = await aiAnswer(
          BASE + '\n\nהשאלה הבאה נבדקה ונמצאה מותרת ומתאימה לקהל החרדי. ענה עליה עניינית ובלשון נקייה, ואל תסרב.\n\n' + nowText(),
          convo, Math.min(deadline + 3000, Date.now() + 8000));
        if (again?.text && !again.text.includes(FLT.reply.slice(0, 20)) && !/^\W*SEARCH\W*$/i.test(again.text.trim())) {
          logError('filter-ok', `ה-AI סירב, ונענה בניסיון שני כי הבדיקה החכמה אישרה · ${phone} · ${transcript.slice(0, 200)}`);
          ({ text: answer, provider: aiBy } = again);
        }
      } catch {}
    }
    if (FLT.on && answer.includes(FLT.reply.slice(0, 20))) logError('filter', `ה-AI סירב · ${phone} · ${transcript.slice(0, 200)}`);
    console.log(`המתקשר אמר (${sttBy}):`, transcript, `| AI ענה (${aiBy}):`, answer);

    const mem = memory.get(callId) || [];
    const answerPlain = stripLangTags(answer);
    mem.push({ role: 'user', text: transcript }, { role: 'model', text: answerPlain });
    memory.set(callId, mem.slice(-20));
    if (hasDb) {
      await saveTurn(callId, phone, transcript, answerPlain, recRef(p[`rec${n}`], p.ApiExtension)).catch((e) => console.error('saveTurn:', e));
      // לימוד פרופיל ברקע (לא מעכב): פרטים כלליים חדשים מהשיחה
      if (!SEARCH && !phone.startsWith('hidden')) waitUntil(learnProfile(phone, [...convo, { role: 'model', text: answerPlain }], prof).catch(() => {}));
    }

    // התשובה בקול טבעי (קובץ קבוע לכל שיחה), והשאלה הבאה מהמטמון
    // אם הקול הטבעי לא מוכן בזמן (שירות הקול איטי / כבר עבר הרבה זמן) - ימות מקריאה בעצמה, בלי ניתוק
    const T_tts = Date.now();
    const left = Math.max(1500, ttsBudget - (T_tts - T0));
    let late = false;
    // בוטי שאל שאלה (כן/לא, "רוצים שאפרט?"): בלי הודעה נפרדת אחרי התשובה. סיומת קצרה באותה הקראה ממש, ומיד צליל להקלטה
    const asks = nextFor(answer) === REPLY_Q;
    const spoken = asks ? `${String(answer).trim()} ${EN ? 'Answer after the beep, then press pound.' : 'ענו אחרי הצליל, ובסיום סולמית.'}` : answer;
    const [answerMsg, nextMsg] = await Promise.all([
      Promise.race([say(spoken, { name: callFileName(callId, n), rate: st['voice.answerRate'] ?? 8, ...vo }), new Promise((r) => setTimeout(() => { late = true; r(plainTts(spoken)); }, left))]),
      say(nextFor(answer), { cache: true, ...vo }),
    ]);
    // מעקב: תשובה שלא הוקראה בקול הנבחר - כמה זמן לקח כל שלב
    if (late || String(answerMsg).startsWith('t-')) {
      logError('voice-late', `${late ? 'הקול לא היה מוכן בזמן' : 'הקול נכשל'} · הורדה ${T_stt - T0}ms · תמלול ${T_ai - T_stt}ms · AI (${aiBy}) ${T_tts - T_ai}ms · קול ${Date.now() - T_tts}ms · ${answer.length} תווים`);
    }
    void nextMsg;
    if (asks) return reply(recordRead(answerMsg, n + 1));
    return reply(skipRead(answerMsg, n, false));
  } catch (err) {
    if (err?.busy) {
      logError('ai-busy', err);
      // לא מנתקים - משאירים את המשתמש בשיחה כדי שינסה שוב (המנועים החינמיים משתחררים תוך שניות)
      return reply(recordRead(await say('רק רגע, יש כרגע הרבה פניות לבוטי. אפשר לשאול שוב אחרי הצליל, ובסיום הקישו סולמית.', { cache: true, ...vo }), n + 1));
    }
    logError('ai-call', err);
    return reply(recordRead(await say('סליחה, הייתה תקלה. נסו לשאול שוב אחרי הצליל.', { cache: true }), n + 1));
  }
  };

  const cfgM = await getSettings().catch(() => ({}));
  if (cfgM['bot.music'] === false) return runQuestion();
  return musicGate(`q:${callId}:${n}`, runQuestion, p, n);
}

// מנגינה בזמן ההמתנה: הבקשה הראשונה מתחילה לעבד ברקע ומחזירה מנגינה קצרה.
// אחרי המנגינה ימות פונה שוב לשרת (עם אותם פרמטרים) - ואז מחזירים את התשובה אם היא מוכנה,
// מחכים לה עוד כמה שניות, או משמיעים מנגינה נוספת.
async function musicGate(jobKey, runQuestion, p = {}, n = 0) {
  // ימות לא חוזרת לשרת אחרי הודעה רגילה (id_list_message) - היא ממשיכה לתפריט.
  // לכן המנגינה נשלחת כ"הקשה" עם המתנה של שנייה: בסוף המנגינה ימות פונה שוב לשרת עם התשובה (None).
  // לכל פנייה שם משתנה חדש, אחרת ימות מדלגת על השאלה כי כבר יש לה תשובה
  // תשובה שנמסרת לימות (אם היא מעבירה לרישום צינתוקים - מסמנים שנמסרה)
  const out = async (text) => { await regDelivered(p.ApiCallId || 'x', text); return reply(text); };
  const waits = Object.keys(p).filter((k) => new RegExp(`^mw${n}x\\d+$`).test(k)).length;
  const musicReply = (file) => reply(tapRead([file], `mw${n}x${waits + 1}`, 1));
  const job = await loadState(jobKey).catch(() => null);
  if (!job) {
    await saveState(jobKey, { status: 'working', at: Date.now() });
    const work = (async () => {
      let text;
      try {
        text = await (await runQuestion()).text();
      } catch (e) {
        text = recordRead(await say('סליחה, הייתה תקלה. נסו לשאול שוב אחרי הצליל.', { cache: true }), 1);
      }
      await saveState(jobKey, { status: 'done', reply: text, at: Date.now() });
    })();
    waitUntil(work);
    // תשובה מיידית רק אם היא ממש מוכנה תוך חצי שנייה (נדיר) - אחרת המנגינה מתחילה מיד, כמבוקש
    const fast = await Promise.race([work.then(() => true), new Promise((r) => setTimeout(() => r(false), 500))]);
    if (fast) { const j = await loadState(jobKey).catch(() => null); if (j?.status === 'done') return out(j.reply); }
    const music = await nextMusic(p.ApiPhone, waits + 1);
    if (!music) { await work; const j = await loadState(jobKey); return out(j?.reply || ''); } // בלי מנגינה - כמו פעם
    return musicReply(music);
  }
  if (job.status === 'done') return out(job.reply);
  // עדיין עובד: בדיקה קצרה לתשובה, ואם אין - ממשיכים מיד את המנגינה (רציף, בלי שתיקה ארוכה).
  // הבדיקה קצרה יותר במצב רציף כי המנגינה ממשיכה מהנקודה האחרונה וקטע חדש נטען מהר.
  const polls = MUSIC_CONTINUOUS ? 3 : 9;
  for (let i = 0; i < polls; i++) {
    await new Promise((r) => setTimeout(r, 900));
    const j = await loadState(jobKey).catch(() => null);
    if (j?.status === 'done') return out(j.reply);
  }
  // העבודה ברקע נתקעה/נעצרה - עושים אותה כאן
  if (Date.now() - job.at > 45000) {
    await saveState(jobKey, { status: 'working', at: Date.now() });
    const res = await runQuestion();
    const text = await res.text();
    await saveState(jobKey, { status: 'done', reply: text, at: Date.now() });
    return out(text);
  }
  const music = await nextMusic(p.ApiPhone, waits + 1);
  return musicReply(music || 't-רק עוד רגע');
}

export const GET = (request) => handle(request);
export const POST = (request) => handle(request);
export const handleBot = handle;
