// שלוחת ניהול נסתרת (7 במערכת הראשית, לא מוזכרת בתפריט) - רק למספרים שמוגדרים כמנהל.
// מקישים מספר טלפון של משתמש, שומעים עליו מידע והיסטוריה, ומבצעים פעולות. אפשר גם לבקש בדיבור.
import { reply, readParams, digitsRead, recordRead, downloadRecording } from '../../../lib/yemot.js';
import { say, callFileName } from '../../../lib/voice.js';
import { transcribe } from '../../../lib/ai.js';
import { loadState, saveState, logError, getSettings, setSettings } from '../../../lib/store.js';
import { hasDb, sql } from '../../../lib/db.js';
import { trackEntry } from '../../../lib/entries.js';
import { TOOLS, userInfo, adminTurn } from '../../../lib/adminagent.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ASK_PHONE = 'ניהול משתמש. הקישו את מספר הטלפון, ובסיום הקישו סולמית.';
const TOP = 'שלוחת הניהול. לניהול משתמש לפי מספר טלפון, הקישו 1. לחיפוש משתמש לפי שם, הקישו 3. לניהול המערכות שחוברו, הקישו 2. להודעות שהושארו להנהלה, הקישו 4. לשמיעת נתונים מהירים, הקישו 5.';
const INBOX_KEYS = 'להודעה הבאה, הקישו 1. לשמיעה חוזרת, הקישו 2. למחיקת ההודעה, הקישו 3. לפעולות על המאזין ששלח, הקישו 4. לחזרה לתפריט, הקישו 0.';
const INBOX_ACTS = 'להוספת עשר שאלות להיום, הקישו 1. לחבילת עשרים שאלות, הקישו 2. לשחרור החסימה היומית, הקישו 3. ' +
  'לחסימת המאזין, הקישו 4. לפתיחת חסימה, הקישו 5. לשמיעת מספר הטלפון, הקישו 6. להשארת הודעה למאזין דרך בוטי, הקישו 7. לניהול מלא, הקישו 8. לחזרה להודעה, הקישו 0.';
const SAY_NAME = 'אמרו את השם של המשתמש, ובסיום הקישו סולמית.';
const SYS_TOP = 'לשמיעת המערכות הפעילות ביותר, הקישו 1. למערכות עם תקלה, הקישו 2. לניהול מערכת מסוימת, הקישו 3. ' +
  'לבדיקת תקינות של כל המערכות, הקישו 4. לבקשה בדיבור על המערכות, הקישו 8. לניהול משתמש, הקישו 9.';
const ASK_SYS = 'הקישו את מספר המערכת, או את מספר הטלפון של בעל המערכת, ובסיום הקישו סולמית.';
const SYS_MENU = 'לפרטים המלאים, הקישו 1. לבדיקת תקינות עכשיו, הקישו 2. להשבתה או הפעלה של המערכת, הקישו 3. ' +
  'להפעלה או כיבוי של שירות במערכת, הקישו 4. לעדכון התפריט והשלוחות, הקישו 5. לכתובת חדשה, הקישו 6. ' +
  'לניהול בעל המערכת כמשתמש, הקישו 7. לבקשה בדיבור על המערכת, הקישו 8. למערכת אחרת, הקישו 9. לתפריט המערכות, הקישו 0.';
const SVC_ASK = 'בחרו שירות: לבוטי הקישו 1, לחדשות 2, לתחבורה 3, לחנויות ועסקים 4, לתרגומון 5.';
const SVC_KEYS = { 1: 'yemot', 2: 'news', 3: 'transit', 4: 'search', 5: 'translate' };
const MENU = 'לפרטים המלאים, הקישו 1. לשאלות האחרונות, הקישו 2. להשבתה או הפעלה, הקישו 3. לקביעת מכסה יומית, הקישו 4. ' +
  'לאיפוס הפסילות של היום, הקישו 5. לפטור מסינון או החזרתו, הקישו 6. להוספת שאלות זמנית, הקישו 7. לבקשה בדיבור, הקישו 8. למספר אחר, הקישו 9. לתפריט הניהול הראשי, הקישו 0.';

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply('', 'ניהול'); }
  trackEntry(p, request, {}, 'manage');
  const callId = p.ApiCallId || 'x';
  const me = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : '';
  const idx = Object.keys(p).filter((k) => /^m\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`m${n}`]) : null;
  const next = `m${n + 1}`;
  const R = (await getSettings().catch(() => ({})))['voice.answerRate'] ?? 8;
  const fixed = (t) => say(t, { cache: true, rate: R });
  let dn = 0;
  const dyn = (t) => say(t, { name: callFileName(callId, n) + String(dn++ % 10), rate: R });
  const key = `mg-${callId}`;

  try {
    // הרשאה: רק לפי מספר הטלפון המזוהה של השיחה
    const [role] = me && hasDb ? await sql`select is_admin from callers where phone = ${me}`.catch(() => []) : [];
    // שלוחה מוסתרת: מי שאינו מנהל לא ידע שהיא קיימת - חוזר ישר לתפריט בלי שום הודעה
    if (!role?.is_admin) return reply('go_to_folder=/');

    let st = (n && (await loadState(key))) || null;
    const askPhone = async (pre = []) => {
      await saveState(key, { stage: 'phone' });
      return reply(digitsRead([...pre, await fixed(ASK_PHONE)], next, { min: 9, max: 10, secWait: 20 }));
    };
    const menu = async (pre = []) => {
      await saveState(key, { ...st, stage: 'menu' });
      return reply(digitsRead([...pre, await fixed(MENU)], next, { min: 1, max: 1, secWait: 15 }));
    };
    const top = async (pre = []) => {
      await saveState(key, { stage: 'top' });
      return reply(digitsRead([...pre, await fixed(TOP)], next, { min: 1, max: 1, secWait: 15 }));
    };
    const sysTop = async (pre = []) => {
      await saveState(key, { stage: 'systop' });
      return reply(digitsRead([...pre, await fixed(SYS_TOP)], next, { min: 1, max: 1, secWait: 15 }));
    };
    const askSys = async (pre = []) => {
      await saveState(key, { stage: 'sysask' });
      return reply(digitsRead([...pre, await fixed(ASK_SYS)], next, { min: 7, max: 12, secWait: 20 }));
    };
    const sysMenu = async (did, pre = []) => {
      await saveState(key, { stage: 'sysmenu', did });
      return reply(digitsRead([...pre, await fixed(SYS_MENU)], next, { min: 1, max: 1, secWait: 15 }));
    };
    if (!n || !st) return top();

    const askName = async (pre = []) => {
      await saveState(key, { stage: 'name' });
      return reply(recordRead([...pre, await fixed(SAY_NAME)], next));
    };
    // ---------- חיפוש משתמש לפי שם ----------
    if (st.stage === 'name') {
      if (!input || input === 'None') return top();
      const audio = await downloadRecording(input, p.ApiExtension);
      const said = (await transcribe(audio)).text?.trim() || '';
      if (!said) return askName([await fixed('לא שמעתי.')]);
      const { findUsersByName } = await import('../../../lib/namesearch.js');
      const found = await findUsersByName(said, 5);
      if (!found.length) return askName([await dyn(`לא מצאתי משתמש בשם ${said}.`), await fixed('אפשר לנסות שוב.')]);
      await saveState(key, { stage: 'namepick', found: found.map((u) => u.phone) });
      const ago = (d) => {
        if (!d) return 'אף פעם';
        const days = Math.floor((Date.now() - new Date(d)) / 864e5);
        return days <= 0 ? 'היום' : days === 1 ? 'אתמול' : days === 2 ? 'לפני יומיים' : `לפני ${days} ימים`;
      };
      const list = found.map((u, i) => `${i + 1}: ${u.name}${u.also ? `, שנקרא בעבר ${u.also}` : ''}. ${u.calls} שיחות, שיחה אחרונה ${ago(u.last)}, מספר שמסתיים ב ${spell(u.phone.slice(-4))}.`).join(' ');
      const head = found.length === 1 ? 'מצאתי משתמש אחד.' : `מצאתי ${found.length} משתמשים עם שם דומה.`;
      return reply(digitsRead([await dyn(`${head} ${list}`),
        await fixed('הקישו את המספר של המשתמש שתרצו לנהל. לחיפוש שם אחר, הקישו 9. לחזרה, הקישו 0.')], next, { min: 1, max: 1, secWait: 20 }));
    }
    if (st.stage === 'namepick') {
      if (input === '9') return askName();
      const ph = (st.found || [])[Number(input) - 1];
      if (!ph) return top();
      const info = await userInfo(ph);
      if (info.error) return top([await dyn(`${info.error}.`)]);
      st = { phone: info.phone };
      return menu([await dyn(summary(info, true))]);
    }

    // ---------- הודעות להנהלה (שלוחה 0 בכל המערכות) ----------
    // הקובץ עולה זמנית לתיקייה חבויה בקו הראשי, ונמחק כשעוברים להודעה אחרת
    const inboxPlay = async (list, i, pre = []) => {
      const ib = await import('../../../lib/inbox.js');
      const m = list[i];
      if (!m) return top([...pre, await fixed('אין עוד הודעות.')]);
      // ההקלטה שמורה בשרת הראשי - הפניה ישירה בלי העלאה זמנית. רשומה ישנה (bytea) - מעלים לקובץ זמני
      let fileRef = await ib.inboxPhoneRef(m.id).catch(() => null);
      let tmp = null;
      if (!fileRef) {
        const a = await ib.inboxAudio(m.id).catch(() => null);
        if (a?.wav) {
          tmp = `/InboxPlay/m${m.id}-${Date.now() % 100000}`;
          const form = new FormData();
          form.append('token', process.env.YEMOT_TOKEN); form.append('path', `ivr2:${tmp}.wav`); form.append('convertAudio', '1');
          form.append('file', new Blob([a.wav], { type: 'audio/wav' }), 'm.wav');
          const up = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: form, signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => ({}));
          fileRef = up.responseStatus === 'OK' ? `f-${tmp}` : null;
        }
      }
      if (st.tmp) fetch(`https://www.call2all.co.il/ym/api/FileAction?token=${encodeURIComponent(process.env.YEMOT_TOKEN)}&action=delete&what0=${encodeURIComponent('ivr2:' + st.tmp + '.wav')}`).catch(() => {});
      await ib.markInbox(m.id, true).catch(() => {});
      const mins = Math.round((Date.now() - new Date(m.created_at)) / 60000);
      const hrs = Math.round(mins / 60), days = Math.round(mins / 1440);
      const ago = mins <= 1 ? 'לפני דקה' : mins < 60 ? `לפני ${mins} דקות` : hrs === 1 ? 'לפני שעה' : mins < 1440 ? `לפני ${hrs} שעות` : days === 1 ? 'אתמול' : `לפני ${days} ימים`;
      const who = m.phone ? `${m.name || 'מתקשר ללא שם'}, מספר שמסתיים ב ${spell(m.phone.slice(-4))}` : 'מספר חסוי';
      const via = m.system_did ? `דרך המערכת של ${m.system_owner || spell(m.system_did)}` : 'דרך הקו הראשי';
      await saveState(key, { stage: 'inbox', ids: list.map((x) => x.id), i, tmp, actPhone: m.phone || null });
      const parts = [...pre, await dyn(`הודעה ${i + 1} מתוך ${list.length}${m.heard ? '' : ', חדשה'}. מאת ${who}, ${via}, ${ago}.`)];
      parts.push(fileRef || (await fixed('לא הצלחתי להשמיע את ההקלטה.')));
      parts.push(await fixed(INBOX_KEYS));
      return reply(digitsRead(parts, next, { min: 1, max: 1, secWait: 15 }));
    };
    const inboxList = async () => {
      const ib = await import('../../../lib/inbox.js');
      const all = await ib.listInbox({ limit: 60 });
      // קודם החדשות (מהוותיקה לחדשה), ואחריהן אלה שנשמעו
      return [...all.filter((x) => !x.heard).reverse(), ...all.filter((x) => x.heard)];
    };
    if (st.stage === 'inbox') {
      const ib = await import('../../../lib/inbox.js');
      const list = await inboxList();
      const ids = st.ids || [];
      const curId = ids[st.i || 0];
      const ordered = ids.map((id) => list.find((x) => x.id === id)).filter(Boolean);
      const at = ordered.findIndex((x) => x.id === curId);
      if (input === '1') return inboxPlay(ordered, at + 1);
      if (input === '2') return inboxPlay(ordered, Math.max(0, at));
      if (input === '3') {
        await ib.deleteInbox(curId).catch(() => {});
        const rest = ordered.filter((x) => x.id !== curId);
        return inboxPlay(rest, Math.max(0, at), [await fixed('ההודעה נמחקה.')]);
      }
      if (input === '4') {
        const m = ordered[at];
        if (!m?.phone) return inboxPlay(ordered, Math.max(0, at), [await fixed('ההודעה הושארה ממספר חסוי, אין פעולות.')]);
        await saveState(key, { ...st, stage: 'inboxact', actPhone: m.phone, backIds: ids, backAt: at });
        return reply(digitsRead([await fixed(INBOX_ACTS)], next, { min: 1, max: 1, secWait: 15 }));
      }
      return top();
    }
    // פעולות מהירות על המאזין ששלח הודעה
    if (st.stage === 'inboxact') {
      const ph = st.actPhone;
      const backToList = async (pre) => {
        const list = await inboxList();
        const ordered = (st.backIds || []).map((id) => list.find((x) => x.id === id)).filter(Boolean);
        return inboxPlay(ordered, Math.min(st.backAt || 0, Math.max(0, ordered.length - 1)), pre);
      };
      const { grantQuestions } = await import('../../../lib/grants.js');
      const { updateCaller } = await import('../../../lib/admin.js');
      const dayIL = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      if (input === '1') { await grantQuestions({ phone: ph, amount: 10, kind: 'daily', days: 1, note: 'מהודעת הנהלה' }).catch(() => {}); return backToList([await fixed('נוספו עשר שאלות להיום.')]); }
      if (input === '2') { await grantQuestions({ phone: ph, amount: 20, kind: 'daily', days: 7, note: 'מהודעת הנהלה' }).catch(() => {}); return backToList([await fixed('נוספו עשרים שאלות ביום לשבוע.')]); }
      if (input === '3') { await sql`delete from filter_strikes where phone = ${ph} and day = ${dayIL}`.catch(() => {}); return backToList([await fixed('החסימה היומית שוחררה.')]); }
      if (input === '4') { await updateCaller(ph, { blocked: true }).catch(() => {}); return backToList([await fixed('המאזין נחסם.')]); }
      if (input === '5') { await updateCaller(ph, { blocked: false }).catch(() => {}); return backToList([await fixed('חסימת המאזין בוטלה.')]); }
      if (input === '6') return reply(digitsRead([await dyn(`מספר הטלפון של המאזין הוא ${spell(ph)}.`), await fixed(INBOX_ACTS)], next, { min: 1, max: 1, secWait: 15 }));
      if (input === '7') { await saveState(key, { ...st, stage: 'inboxmsg' }); return reply(recordRead([await fixed('אמרו את ההודעה שבוטי ישמיע למאזין בשיחה הבאה שלו, ובסיום הקישו סולמית.')], next)); }
      if (input === '8') { const info = await userInfo(ph); if (info.error) return top([await dyn(`${info.error}.`)]); st = { phone: info.phone }; return menu([await dyn(summary(info, true))]); }
      return backToList();
    }
    // השארת הודעה למאזין דרך בוטי (הקלטה -> תמלול -> אישור -> הודעת say חד-פעמית)
    if (st.stage === 'inboxmsg') {
      if (!input || input === 'None') { await saveState(key, { ...st, stage: 'inboxact' }); return reply(digitsRead([await fixed('בוטל. ' + INBOX_ACTS)], next, { min: 1, max: 1, secWait: 15 })); }
      const audio = await downloadRecording(input, p.ApiExtension);
      const text = (await transcribe(audio)).text?.trim() || '';
      if (!text) { await saveState(key, { ...st, stage: 'inboxact' }); return reply(digitsRead([await fixed('לא שמעתי. ' + INBOX_ACTS)], next, { min: 1, max: 1, secWait: 15 })); }
      // אישור לפני שליחה: משמיעים את ההודעה ושואלים אם לשלוח
      await saveState(key, { ...st, stage: 'inboxmsgok', msgText: text });
      return reply(digitsRead([await dyn(`זאת ההודעה שתישלח למאזין: ${text}.`), await fixed('לשליחה, הקישו 1. להקלטה מחדש, הקישו 2. לביטול, הקישו 3.')], next, { min: 1, max: 1, secWait: 15 }));
    }
    // אישור שליחת ההודעה למאזין
    if (st.stage === 'inboxmsgok') {
      if (input === '2') { await saveState(key, { ...st, stage: 'inboxmsg', msgText: null }); return reply(recordRead([await fixed('אמרו שוב את ההודעה, ובסיום הקישו סולמית.')], next)); }
      if (input === '1' && st.msgText) {
        const { addNotice } = await import('../../../lib/notices.js');
        await addNotice({ kind: 'say', target: st.actPhone, text: `הודעה מהנהלת בוטי: ${st.msgText}`, once: true, hours: 336, label: 'תגובה להודעה' }).catch(() => {});
        await saveState(key, { ...st, stage: 'inboxact', msgText: null });
        return reply(digitsRead([await fixed('ההודעה נשלחה ותושמע למאזין בשיחה הבאה שלו. לפעולה נוספת: ' + INBOX_ACTS)], next, { min: 1, max: 1, secWait: 15 }));
      }
      await saveState(key, { ...st, stage: 'inboxact', msgText: null });
      return reply(digitsRead([await fixed('ההודעה לא נשלחה. ' + INBOX_ACTS)], next, { min: 1, max: 1, secWait: 15 }));
    }

    // ---------- תפריט פתיחה ----------
    if (st.stage === 'top') {
      if (input === '4') {
        const ib = await import('../../../lib/inbox.js');
        const list = await inboxList();
        const c = await ib.inboxCounts();
        if (!list.length) return top([await fixed('אין הודעות.')]);
        return inboxPlay(list, 0, [await dyn(c.unheard ? `יש ${c.unheard} הודעות חדשות, ובסך הכול ${c.total} הודעות.` : `אין הודעות חדשות. יש ${c.total} הודעות שכבר נשמעו.`)]);
      }
      if (input === '1') return askPhone();
      if (input === '3') return askName();
      if (input === '2') {
        const { systemsMonitor } = await import('../../../lib/systems.js');
        const { totals: t } = await systemsMonitor();
        return sysTop([await dyn(`יש ${t.systems} מערכות. ${t.active} מהן היו פעילות השבוע. היום היו ${t.today} שיחות בכל המערכות, והשבוע ${t.week}. ` +
          (t.problems ? `${t.problems} מערכות עם תקלה.` : 'אין מערכות עם תקלה.'))]);
      }
      if (input === '5') {
        const { liveNow } = await import('../../../lib/entries.js');
        const { sql } = await import('../../../lib/db.js');
        const DAY = sql`date_trunc('day', now() at time zone 'Asia/Jerusalem')`;
        const [live, users, qToday, newToday, callsToday] = await Promise.all([
          liveNow().then((r) => r.length).catch(() => 0),
          sql`select count(*)::int n from callers`.then((r) => r[0]?.n || 0).catch(() => 0),
          sql`select count(*)::int n from messages where role = 'user' and (created_at at time zone 'Asia/Jerusalem') >= ${DAY}`.then((r) => r[0]?.n || 0).catch(() => 0),
          sql`select count(*)::int n from callers where (first_call_at at time zone 'Asia/Jerusalem') >= ${DAY}`.then((r) => r[0]?.n || 0).catch(() => 0),
          sql`select count(distinct call_id)::int n from call_entries where service = 'yemot' and (created_at at time zone 'Asia/Jerusalem') >= ${DAY}`.then((r) => r[0]?.n || 0).catch(() => 0),
        ]);
        const liveTxt = live === 0 ? 'אין שיחות פעילות' : live === 1 ? 'יש שיחה אחת פעילה' : `יש ${live} שיחות פעילות`;
        return reply(digitsRead([await dyn(
          `נתונים מהירים. כרגע ${liveTxt}. בסך הכול ${users} משתמשים רשומים בבוטי. ` +
          `היום נרשמו ${newToday} משתמשים חדשים, היו ${callsToday} שיחות בבוטי, ונשאלו ${qToday} שאלות.`), await fixed(TOP)], next, { min: 1, max: 1, secWait: 15 }));
      }
      return reply(`id_list_message=${await fixed('להתראות.')}&go_to_folder=/`);
    }

    // ---------- ניהול מערכות ----------
    if (st.stage === 'systop') {
      const { systemsMonitor, checkAllSystems } = await import('../../../lib/systems.js');
      if (input === '1' || input === '2') {
        const { systems } = await systemsMonitor();
        const prob = (x) => x.status === 'active' && (x.health === 'bad' || x.errors24h >= 3 || x.last_error);
        const list = input === '1'
          ? [...systems].filter((x) => x.status === 'active').sort((a, b) => (b.week || 0) - (a.week || 0)).slice(0, 5)
          : systems.filter(prob).slice(0, 5);
        const text = !list.length ? (input === '1' ? 'אין מערכות פעילות.' : 'אין מערכות עם תקלה.')
          : list.map((x) => `מערכת ${spell(x.did)}, של ${x.owner_name || 'ללא שם'}: ` +
              (input === '1' ? `${x.week || 0} שיחות השבוע, ${x.callersWeek || 0} מתקשרים.` : `${x.health_detail && x.health === 'bad' ? x.health_detail : x.last_error ? 'שגיאה בהקמה' : x.errors24h + ' שגיאות היום'}.`)).join(' ');
        return sysTop([await dyn(text)]);
      }
      if (input === '3') return askSys();
      if (input === '4') {
        const res = await checkAllSystems({ limit: 25 });
        const bad = res.filter((r) => r.health === 'bad').length, warn = res.filter((r) => r.health === 'warn').length;
        return sysTop([await dyn(`נבדקו ${res.length} מערכות. ${bad ? bad + ' עם תקלה. ' : ''}${warn ? warn + ' דורשות בדיקה. ' : ''}${!bad && !warn ? 'כולן תקינות.' : ''}`)]);
      }
      if (input === '8') {
        await saveState(key, { stage: 'sysvoice' });
        return reply(recordRead([await fixed('אמרו מה לבדוק או לעשות במערכות, ובסיום הקישו סולמית.')], next));
      }
      if (input === '9') return askPhone();
      return reply(`id_list_message=${await fixed('להתראות.')}&go_to_folder=/`);
    }
    if (st.stage === 'sysask') {
      if (!input || input === 'None') return sysTop();
      const { findSystem } = await import('../../../lib/systems.js');
      const did = await findSystem(input);
      if (!did) return askSys([await fixed('לא מצאתי מערכת כזו.')]);
      return sysMenu(did, [await dyn(await sysSummary(did, true))]);
    }
    if (st.stage === 'syssvc') {
      const route = SVC_KEYS[input];
      if (!route) return sysMenu(st.did);
      const { systemDetail } = await import('../../../lib/systems.js');
      const x = await systemDetail(st.did);
      const isOff = (x?.services_off || []).includes(route);
      return confirm({ ...st, stage: 'sysmenu' }, 'system_service', { q: st.did, service: route, on: isOff });
    }
    if (st.stage === 'sysvoice' || st.stage === 'sysvoice1') {
      if (!input || input === 'None') return st.stage === 'sysvoice1' ? sysMenu(st.did) : sysTop();
      const audio = await downloadRecording(input, p.ApiExtension);
      const text = (await transcribe(audio)).text?.trim() || '';
      if (!text) return st.stage === 'sysvoice1' ? sysMenu(st.did, [await fixed('לא שמעתי.')]) : sysTop([await fixed('לא שמעתי.')]);
      const r = await adminTurn({ transcript: (st.did ? `(מדובר על המערכת ${st.did}) ` : '') + text, callId, phone: me });
      await saveState(key, { ...st });
      return reply(recordRead([await dyn(r?.text || 'לא הבנתי את הבקשה.'),
        await fixed('לבקשה נוספת דברו אחרי הצליל. לחזרה לתפריט, הקישו סולמית בלי לדבר.')], next, { minSec: 0 }));
    }
    if (st.stage === 'sysmenu') {
      const did = st.did;
      switch (input) {
        case '1': return sysMenu(did, [await dyn(await sysSummary(did, false))]);
        case '2': {
          const r = await TOOLS.system_check.run({ q: did });
          return sysMenu(did, [await dyn(r.error ? `לא הצלחתי: ${r.error}.` : `${r.health === 'ok' ? 'המערכת תקינה' : r.health === 'warn' ? 'המערכת דורשת בדיקה' : 'יש תקלה במערכת'}. ${r.detail === 'הכול תקין' ? '' : r.detail}`)]);
        }
        case '3': {
          const { systemDetail } = await import('../../../lib/systems.js');
          const x = await systemDetail(did);
          return confirm(st, 'system_status', { did, active: x?.status !== 'active' });
        }
        case '4':
          await saveState(key, { ...st, stage: 'syssvc' });
          return reply(digitsRead([await fixed(SVC_ASK)], next, { min: 1, max: 1, secWait: 15 }));
        case '5': return confirm(st, 'system_refresh', { q: did });
        case '6': return confirm(st, 'system_renew', { q: did });
        case '7': {
          const { systemDetail } = await import('../../../lib/systems.js');
          const x = await systemDetail(did);
          if (!x?.owner_phone) return sysMenu(did, [await fixed('לבעל המערכת אין מספר מזוהה.')]);
          const info = await userInfo(x.owner_phone);
          if (info.error) return sysMenu(did, [await dyn(`${info.error}.`)]);
          st = { phone: info.phone };
          return menu([await dyn(summary(info, true))]);
        }
        case '8':
          await saveState(key, { ...st, stage: 'sysvoice1' });
          return reply(recordRead([await fixed('אמרו מה לבדוק או לעשות במערכת הזו, ובסיום הקישו סולמית.')], next));
        case '9': return askSys();
        case '0': return sysTop();
        default: return reply(`id_list_message=${await fixed('להתראות.')}&go_to_folder=/`);
      }
    }

    // ---------- הוקש מספר ----------
    if (st.stage === 'phone') {
      if (!input || input === 'None') return reply(`id_list_message=${await fixed('להתראות.')}&go_to_folder=/`);
      const info = await userInfo(input);
      if (info.error) return askPhone([await dyn(`${info.error}.`)]);
      st = { phone: info.phone };
      return menu([await dyn(summary(info, true))]);
    }

    const phone = st.phone;
    // ---------- אישור פעולה ----------
    if (st.stage === 'confirm') {
      const back = (pre) => (st.did && !st.phone ? sysMenu(st.did, pre) : menu(pre));
      if (input === '1') {
        const res = await TOOLS[st.tool].run(st.args).catch((e) => ({ error: e.message }));
        return back([await dyn(res?.error ? `לא הצלחתי: ${res.error}.` : res?.say || 'בוצע.')]);
      }
      return back([await fixed('בוטל.')]);
    }
    // ---------- שאלות נוספות זמניות ----------
    if (st.stage === 'gkind') {
      const kind = { 1: 'today', 2: 'daily', 3: 'once' }[input];
      if (!kind) return menu();
      await saveState(key, { ...st, stage: 'gamt', gkind: kind });
      return reply(digitsRead([await fixed('כמה שאלות להוסיף? הקישו מספר, ובסיום סולמית.')], next, { min: 1, max: 4, secWait: 15 }));
    }
    if (st.stage === 'gamt') {
      const amount = Number(input);
      if (!(amount > 0)) return menu();
      if (st.gkind === 'daily') {
        await saveState(key, { ...st, stage: 'gdays', gamount: amount });
        return reply(digitsRead([await fixed('לכמה ימים? הקישו מספר, ובסיום סולמית.')], next, { min: 1, max: 3, secWait: 15 }));
      }
      return confirm({ ...st, stage: 'menu' }, 'grant_questions', { phone, amount, kind: st.gkind === 'once' ? 'once' : 'daily', days: st.gkind === 'once' ? 0 : 1 });
    }
    if (st.stage === 'gdays') {
      const days = Number(input);
      if (!(days > 0)) return menu();
      return confirm({ ...st, stage: 'menu' }, 'grant_questions', { phone, amount: st.gamount, kind: 'daily', days });
    }
    // ---------- מכסה ----------
    if (st.stage === 'limit') {
      if (!input || input === 'None') return menu();
      const lim = Number(input);
      const args = { phone, limit: lim === 0 ? null : lim };
      return confirm(st, 'set_limit', args);
    }
    // ---------- בקשה בדיבור ----------
    if (st.stage === 'voice') {
      if (!input || input === 'None') return menu();
      const audio = await downloadRecording(input, p.ApiExtension);
      const text = (await transcribe(audio)).text?.trim() || '';
      if (!text) return menu([await fixed('לא שמעתי.')]);
      const r = await adminTurn({ transcript: text, callId, phone: me, contextPhone: phone });
      await saveState(key, { ...st, stage: 'voice' });
      return reply(recordRead([await dyn(r?.text || 'לא הבנתי את הבקשה.'),
        await fixed('לבקשה נוספת דברו אחרי הצליל. לחזרה לתפריט, הקישו סולמית בלי לדבר.')], next, { minSec: 0 }));
    }

    // ---------- תפריט ----------
    const info = await userInfo(phone);
    switch (input) {
      case '1': return menu([await dyn(summary(info, false))]);
      case '2': {
        const h = await TOOLS.user_history.run({ phone, n: 3 });
        const text = Array.isArray(h) && h.length
          ? h.map((x) => `${x.who === 'שאל' ? 'שאל' : 'בוטי ענה'}: ${x.text}`).join('. ')
          : 'אין שאלות שמורות.';
        return menu([await dyn(text)]);
      }
      case '3': return confirm(st, 'block_user', { phone, blocked: !info.blocked });
      case '4':
        await saveState(key, { ...st, stage: 'limit' });
        return reply(digitsRead([await fixed('הקישו את מספר השאלות ליום, ובסיום סולמית. לביטול מכסה אישית, הקישו אפס.')], next, { min: 1, max: 3 }));
      case '5': return confirm(st, 'reset_strikes', { phone });
      case '6': return confirm(st, 'set_no_filter', { phone, on: !info.no_filter });
      case '7':
        await saveState(key, { ...st, stage: 'gkind' });
        return reply(digitsRead([await fixed('להוספת שאלות להיום בלבד, הקישו 1. לתוספת בכל יום למשך כמה ימים, הקישו 2. לחבילה חד פעמית שנגמרת בשימוש, הקישו 3.')], next, { min: 1, max: 1, secWait: 15 }));
      case '8':
        await saveState(key, { ...st, stage: 'voice' });
        return reply(recordRead([await fixed('אמרו מה לעשות או מה לבדוק על המשתמש הזה, ובסיום הקישו סולמית.')], next));
      case '9': return askPhone();
      case '0': return top();
      default: return reply(`id_list_message=${await fixed('להתראות.')}&go_to_folder=/`);
    }

    async function confirm(cur, tool, args) {
      await saveState(key, { ...cur, stage: 'confirm', tool, args });
      return reply(digitsRead([await dyn(`${TOOLS[tool].say(args)}? לאישור הקישו 1, לביטול הקישו 2.`)], next, { min: 1, max: 1 }));
    }
  } catch (err) {
    logError('manage', err);
    return reply(`id_list_message=${await fixed('סליחה, הייתה תקלה.')}&go_to_folder=/`);
  }
}

const spell = (d) => String(d).split('').join(' ');
async function sysSummary(did, short) {
  const { systemDetail, SERVICE_NAMES } = await import('../../../lib/systems.js');
  const x = await systemDetail(did);
  if (!x) return 'המערכת לא נמצאה.';
  const HL = { ok: 'תקינה', warn: 'דורשת בדיקה', bad: 'עם תקלה' };
  const base = `מערכת ${spell(x.did)}, של ${x.owner_name || 'ללא שם'}. ${x.status !== 'active' ? 'המערכת מושבתת. ' : ''}` +
    `היום ${x.today} שיחות, השבוע ${x.week}, ומתחילת הדרך ${x.calls}. ${x.callersWeek || 0} מתקשרים שונים השבוע.`;
  if (short) return base;
  const svc = Object.entries(x.services || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${SERVICE_NAMES[k] || k} ${v}`).join(', ');
  const off = (x.services_off || []).map((k) => SERVICE_NAMES[k] || k).join(', ');
  return base + ` ${x.health ? 'בבדיקה האחרונה המערכת ' + (HL[x.health] || 'לא נבדקה') + '. ' : ''}` +
    `${x.health === 'bad' || x.health === 'warn' ? x.health_detail + '. ' : ''}${x.last_error ? 'יש שגיאה מההקמה. ' : ''}` +
    `${svc ? 'השימוש השבוע: ' + svc + '. ' : ''}${off ? 'שירותים כבויים: ' + off + '. ' : ''}` +
    `${x.owner_phone ? 'הטלפון של הבעלים ' + spell(x.owner_phone) + '. ' : ''}${x.last_seen ? '' : 'עוד לא היו שיחות. '}${x.note ? 'הערה: ' + x.note : ''}`;
}

function summary(i, short) {
  const via = Object.entries(i.arrived_via || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2).join(' ו');
  const base = `המספר ${i.phone}, ${i.name}. ${i.blocked ? 'המשתמש מושבת. ' : ''}${i.calls} שיחות ו-${i.questions} שאלות. היום שאל ${i.questions_today} שאלות, המכסה ${i.daily_question_limit}.`;
  if (short) return base;
  return base + ` שיחה ראשונה ${i.first}, אחרונה ${i.last}. פסילות היום: ${i.strikes_today}. ` +
    `${i.no_filter ? 'פטור מסינון. ' : ''}${i.admin ? 'מוגדר כמנהל. ' : ''}${via ? 'הגיע דרך ' + via + '.' : ''}`;
}

export const GET = handle;
export const POST = handle;
