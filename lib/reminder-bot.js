// החלק של הבוט בתזכורות: זיהוי בקשה ("תזכיר לי ב-5 להתפלל"), קביעה / רשימה / ביטול, רישום לצינתוקים,
// וההודעה "תזכורת: ..." כשחוזרים לבוט אחרי צינתוק.
import { quickAnswer } from './ai.js';
import { loadState, saveState } from './store.js';
import {
  activeOf, addReminder, cancelReminders, isRegistered, registeredSystem, ensureRegExt, takeRecent,
  israelTime, israelNowParts, whenText, MAX_ACTIVE,
} from './reminders.js';

// גם תמלולים משובשים ("תזכרת", "תזכיר", "צינטוק"). את ההחלטה הסופית מקבל המפענח (none = שאלה רגילה)
export const TRIGGER = /תזכ|להזכיר|זכיר לי|צנת|צינת|צינט|צנט|תצלצל לי|(תעיר|להעיר|תעורר|לעורר)\s+אות/;

function plan(now, list) {
  return `אתה מפענח בקשות תזכורת לקו טלפון. עכשיו בישראל: ${now.weekday}, ${now.ymd}, השעה ${now.hhmm}.
התזכורות הפעילות של המתקשר: ${list.length ? list.map((r) => `[id ${r.id}] ${r.text} - ${whenText(r.at, r.daily)}`).join('; ') : 'אין'}.
החזר JSON בלבד: {"action":"add|list|cancel|ask_time|none","text":"","date":"YYYY-MM-DD או ריק","time":"HH:MM או ריק","daily":false,"cancel_ids":[]}
- add: בקשה לקבוע תזכורת עם שעה. text = מה להזכיר, קצר (למשל "להתפלל מנחה"). שעה בלי בוקר/ערב - המופע הקרוב הבא שעוד לא עבר (למשל "ב-5" כשעכשיו 11:00 = 17:00). "בעוד חצי שעה" - חשב מהשעה עכשיו. date ריק = היום (או מחר אם השעה כבר עברה). "כל יום" / "כל בוקר" = daily true.
- ask_time: בקשה לקבוע תזכורת בלי שעה. text = מה להזכיר.
- list: "אילו תזכורות יש לי", "מה קבעתי".
- cancel: ביטול. cancel_ids = ה-id של התזכורות לביטול לפי ההקשר ("בטל את כולן" = כולן).
- none: כל דבר אחר, כולל שאלה כללית ("מה זה צינתוק", "תזכיר לי מי היה רש"י" = שאלה רגילה).`;
}

export async function parseReminder(text, list = []) {
  const { text: out } = await quickAnswer(plan(israelNowParts(), list), [{ role: 'user', text }], Date.now() + 8000);
  try { return JSON.parse(String(out).slice(String(out).indexOf('{'), String(out).lastIndexOf('}') + 1)); } catch { return {}; }
}

// מחזיר null (לא תזכורת - הבוט עונה כרגיל) או { text, goTo? }
export async function reminderTurn({ transcript, phone, callId, n, sys = {}, did = '' }) {
  const pendKey = `rem-ask-${callId}`;
  const pending = await loadState(pendKey).catch(() => null);
  if (!TRIGGER.test(transcript) && !(pending && !pending.done)) return null;
  const now = israelNowParts();
  const list = await activeOf(phone);
  const ctx = pending && !pending.done ? `(לפני רגע המתקשר ביקש תזכורת "${pending.text}" ונשאל באיזו שעה. התשובה שלו: )` : '';
  const j = await parseReminder(ctx + transcript, list);
  if (pending && !pending.done) await saveState(pendKey, { done: true }).catch(() => {});
  const what = String(j.text || pending?.text || '').trim();

  if (j.action === 'list') {
    if (!list.length) return { text: 'אין לכם כרגע תזכורות פעילות. אפשר לומר למשל: תזכיר לי בשעה חמש להתפלל.' };
    return { text: `יש לכם ${list.length === 1 ? 'תזכורת אחת' : `${list.length} תזכורות`}: ` + list.map((r) => `${whenText(r.at, r.daily)}, ${r.text}`).join('. ') + '.' };
  }
  if (j.action === 'cancel') {
    const ids = (Array.isArray(j.cancel_ids) ? j.cancel_ids : []).filter((id) => list.some((r) => r.id === Number(id)));
    if (!ids.length) return { text: list.length ? 'לא הבנתי איזו תזכורת לבטל. אפשר לשאול אילו תזכורות יש לי, ואז לבקש לבטל אחת מהן.' : 'אין לך תזכורות פעילות לביטול.' };
    const c = await cancelReminders(phone, ids);
    return { text: c === 1 ? 'ביטלתי את התזכורת.' : `ביטלתי ${c} תזכורות.` };
  }
  if (j.action === 'ask_time' || (j.action === 'add' && !/^\d{1,2}:\d{2}$/.test(String(j.time || '')))) {
    await saveState(pendKey, { text: what }).catch(() => {});
    return { text: `באיזו שעה להזכיר לכם${what ? ' ' + what : ''}?` };
  }
  if (j.action !== 'add') return null;

  let at = israelTime(/^\d{4}-\d{2}-\d{2}$/.test(String(j.date || '')) ? j.date : now.ymd, String(j.time).padStart(5, '0'));
  if (!j.date && at.getTime() < Date.now()) at = new Date(at.getTime() + 86400000);
  const sysKey = sys.did || '';
  const token = sys.token || process.env.YEMOT_TOKEN;
  // הצינתוק נשלח מהמערכת שבה המתקשר רשום (הרישום תקף רק שם). רשום במערכת אחרת - שולחים משם, בלי רישום נוסף
  const regSys = await registeredSystem(phone, sysKey, token);
  const sendSys = regSys ?? sysKey;
  const r = await addReminder({ phone, sys: sendSys, callerId: sendSys === sysKey ? did : '', text: what || 'תזכורת', at, daily: !!j.daily });
  if (r.status === 'full') return { text: `יש לכם כבר ${MAX_ACTIVE} תזכורות פעילות, וזה המקסימום. אפשר לבטל אחת ואז לקבוע חדשה.` };
  if (r.status === 'past') return { text: 'השעה הזו כבר עברה. באיזו שעה להזכיר?' };
  if (r.status === 'blocked') return { text: 'התזכורות אינן זמינות עבורכם כרגע. אפשר לשאול אותי כל שאלה אחרת אחרי הצליל.' };
  const done = `קבעתי. ${whenText(at, !!j.daily)} תקבלו צינתוק: ${what}.`;
  if (regSys !== null) return { text: done };
  // פעם ראשונה: רישום לצינתוקים החינמיים במערכת הזו (מקישים 1 וחוזרים לבוט)
  const goTo = await ensureRegExt(token, phone);
  await saveState(`tzreg-${callId}`, { n, sent: false }).catch(() => {});
  return { text: `${done} פעם ראשונה בלבד: כדי שהצינתוק יגיע בחינם, הקישו עכשיו 1.`, goTo };
}

// חזרה לבוט אחרי שלוחת הרישום. מחזיר טקסט להשמעה, או null
export async function reminderReturn({ callId, phone, n, sys = {} }) {
  const st = await loadState(`tzreg-${callId}`).catch(() => null);
  // sent=false: התשובה עם המעבר לרישום עוד לא נמסרה לימות (למשל בזמן המנגינה) - זו לא חזרה מהרישום
  if (!st || st.done || !st.sent || n > st.n) return null;
  await saveState(`tzreg-${callId}`, { ...st, done: true }).catch(() => {});
  // בודקים בימות שהמספר באמת נרשם (הקיש 1)
  const ok = await isRegistered(phone, sys.did || '', sys.token || process.env.YEMOT_TOKEN).catch(() => false);
  if (ok) return 'מעולה, הכל מוכן. אפשר לשאול עוד שאלה אחרי הצליל, ובסיום הקישו סולמית';
  return 'האישור לא נקלט, ולכן התזכורת לא תגיע. אפשר לבקש אותה שוב ולהקיש 1, או לשאול שאלה אחרת אחרי הצליל. בסיום הקישו סולמית';
}

// התשובה שמעבירה לשלוחת הרישום נמסרה לימות עכשיו - מכאן כל פנייה באותה שיחה היא חזרה מהרישום
export async function regDelivered(callId, text) {
  if (!String(text || '').includes('go_to_folder=/9875/')) return;
  const st = await loadState(`tzreg-${callId}`).catch(() => null);
  if (st && !st.sent) await saveState(`tzreg-${callId}`, { ...st, sent: true }).catch(() => {});
}

// בפתיחת שיחה: "תזכורת: להתפלל." אם היה צינתוק בשעה וחצי האחרונות
export async function reminderGreeting(phone) {
  const texts = await takeRecent(phone);
  if (!texts.length) return '';
  return texts.map((t) => `תזכורת: ${t}.`).join(' ');
}
