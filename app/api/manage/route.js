// שלוחת ניהול נסתרת (7 במערכת הראשית, לא מוזכרת בתפריט) - רק למספרים שמוגדרים כמנהל.
// מקישים מספר טלפון של משתמש, שומעים עליו מידע והיסטוריה, ומבצעים פעולות. אפשר גם לבקש בדיבור.
import { reply, readParams, digitsRead, recordRead, downloadRecording } from '../../../lib/yemot.js';
import { say, callFileName } from '../../../lib/voice.js';
import { transcribe } from '../../../lib/ai.js';
import { loadState, saveState, logError, getSettings } from '../../../lib/store.js';
import { hasDb, sql } from '../../../lib/db.js';
import { trackEntry } from '../../../lib/entries.js';
import { TOOLS, userInfo, adminTurn } from '../../../lib/adminagent.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ASK_PHONE = 'ניהול משתמש. הקישו את מספר הטלפון, ובסיום הקישו סולמית.';
const MENU = 'לפרטים המלאים, הקישו 1. לשאלות האחרונות, הקישו 2. להשבתה או הפעלה, הקישו 3. לקביעת מכסה יומית, הקישו 4. ' +
  'לאיפוס הפסילות של היום, הקישו 5. לפטור מסינון או החזרתו, הקישו 6. לבקשה בדיבור, הקישו 8. למספר אחר, הקישו 9.';

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') return reply('', 'ניהול');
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
    if (!role?.is_admin) return reply(`id_list_message=${await fixed('השלוחה הזו למנהלים בלבד.')}&go_to_folder=/`);

    let st = (n && (await loadState(key))) || null;
    const askPhone = async (pre = []) => {
      await saveState(key, { stage: 'phone' });
      return reply(digitsRead([...pre, await fixed(ASK_PHONE)], next, { min: 9, max: 10, secWait: 20 }));
    };
    const menu = async (pre = []) => {
      await saveState(key, { ...st, stage: 'menu' });
      return reply(digitsRead([...pre, await fixed(MENU)], next, { min: 1, max: 1, secWait: 15 }));
    };
    if (!n || !st) return askPhone();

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
      if (input === '1') {
        const res = await TOOLS[st.tool].run(st.args).catch((e) => ({ error: e.message }));
        return menu([await dyn(res?.error ? `לא הצלחתי: ${res.error}.` : 'בוצע.')]);
      }
      return menu([await fixed('בוטל.')]);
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
        await fixed('לבקשה נוספת דברו אחרי הצליל. לחזרה לתפריט, הקישו סולמית בלי לדבר.')], next));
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
      case '8':
        await saveState(key, { ...st, stage: 'voice' });
        return reply(recordRead([await fixed('אמרו מה לעשות או מה לבדוק על המשתמש הזה, ובסיום הקישו סולמית.')], next));
      case '9': return askPhone();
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

function summary(i, short) {
  const via = Object.entries(i.arrived_via || {}).sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 2).join(' ו');
  const base = `המספר ${i.phone}, ${i.name}. ${i.blocked ? 'המשתמש מושבת. ' : ''}${i.calls} שיחות ו-${i.questions} שאלות. היום שאל ${i.questions_today} שאלות, המכסה ${i.daily_question_limit}.`;
  if (short) return base;
  return base + ` שיחה ראשונה ${i.first}, אחרונה ${i.last}. פסילות היום: ${i.strikes_today}. ` +
    `${i.no_filter ? 'פטור מסינון. ' : ''}${i.admin ? 'מוגדר כמנהל. ' : ''}${via ? 'הגיע דרך ' + via + '.' : ''}`;
}

export const GET = handle;
export const POST = handle;
