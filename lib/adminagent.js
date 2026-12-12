// מצב ניהול קולי - רק למספרים שמוגדרים כמנהל (callers.is_admin).
// בוטי מבין בקשת ניהול, שולף מידע מאתר הניהול או מבצע פעולה. פעולה שמשנה משהו - רק אחרי אישור בקול ("כן").
// הזיהוי הוא לפי מספר הטלפון בלבד (שנבדק בשרת), אף פעם לא לפי מה שהמתקשר אומר.
import { hasDb, sql } from './db.js';
import { quickAnswer } from './ai.js';
import { loadState, saveState, getSettings, setSettings } from './store.js';

const digitsOnly = (p) => String(p || '').replace(/\D/g, '');
const normPhone = (p) => {
  let d = digitsOnly(p);
  if (d.startsWith('972')) d = '0' + d.slice(3);
  return /^0\d{8,9}$/.test(d) ? d : null;
};
const spellPhone = (p) => String(p).split('').join(' ');
const dayIL = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const when = (d) => (d ? new Date(d).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'אף פעם');

// ---------- כלים ----------
// read: בלי אישור. write: מתבצע רק אחרי "כן"
export const TOOLS = {
  overview: { kind: 'read', desc: 'סיכום כללי של הקו: שיחות היום, מתקשרים, חסומים, שגיאות', run: async () => {
    const { overview } = await import('./admin.js');
    const o = await overview();
    const [e] = await sql`select count(*)::int as c from error_log where created_at > now() - interval '24 hours' and source not in ('filter', 'voice-late')`.catch(() => [{ c: null }]);
    const [f] = await sql`select count(*)::int as c from error_log where created_at > now() - interval '24 hours' and source = 'filter'`.catch(() => [{ c: null }]);
    return { ...o.totals, errors24h: e.c, filter_blocks24h: f.c };
  } },
  find_user: { kind: 'read', desc: 'חיפוש משתמש לפי שם או חלק ממספר. args: {q}', run: async ({ q }) => {
    const { searchCallers } = await import('./admin.js');
    return (await searchCallers(String(q || ''), 6)).map((c) => ({ phone: c.phone, name: c.name, calls: c.calls_count, last: when(c.last_call_at), blocked: c.blocked }));
  } },
  user_info: { kind: 'read', desc: 'כל המידע על משתמש: שם, שיחות, שאלות היום, מכסה, חסימה, פסילות היום, דרך איזו מערכת הגיע. args: {phone}', run: async ({ phone }) => userInfo(phone) },
  user_history: { kind: 'read', desc: 'השאלות האחרונות של משתמש והתשובות. args: {phone, n}', run: async ({ phone, n }) => {
    const ph = normPhone(phone); if (!ph) return { error: 'מספר לא תקין' };
    const rows = await sql`select role, text as content, created_at from messages where phone = ${ph} order by created_at desc limit ${Math.min(20, (Number(n) || 4) * 2)}`;
    return rows.reverse().map((r) => ({ who: r.role === 'user' ? 'שאל' : 'בוטי', text: String(r.content).slice(0, 220), at: when(r.created_at) }));
  } },
  recent_calls: { kind: 'read', desc: 'השיחות האחרונות בקו. args: {n}', run: async ({ n }) => {
    const { recentCalls } = await import('./admin.js');
    return (await recentCalls(Math.min(10, Number(n) || 5))).map((c) => ({ phone: c.phone, name: c.name, at: when(c.started_at), turns: c.turns }));
  } },
  errors: { kind: 'read', desc: 'שגיאות ותקלות אחרונות, מקובצות לפי סוג', run: async () => {
    const rows = await sql`select source, message from error_log where created_at > now() - interval '24 hours' and source not in ('filter') order by created_at desc limit 200`;
    const by = {};
    rows.forEach((r) => { const k = r.source + ': ' + String(r.message).split('\n')[0].replace(/\d{5,}/g, '').slice(0, 70); by[k] = (by[k] || 0) + 1; });
    return Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, c]) => `${c} פעמים - ${k}`);
  } },
  filter_log: { kind: 'read', desc: 'חסימות אחרונות של הסינון. args: {n}', run: async ({ n }) => {
    const rows = await sql`select message, created_at from error_log where source = 'filter' order by created_at desc limit ${Math.min(10, Number(n) || 5)}`;
    return rows.map((r) => ({ at: when(r.created_at), what: String(r.message).replace(/\[.*?\]/g, '').slice(0, 160) }));
  } },
  usage: { kind: 'read', desc: 'שימוש בספקים היום וכמה קרדיט נוצל', run: async () => {
    const { usageToday } = await import('./admin.js');
    const { creditStatus } = await import('./credit.js');
    return { usage: await usageToday().catch(() => null), credit: await creditStatus().catch(() => null) };
  } },
  systems: { kind: 'read', desc: 'המערכות שנפתחו: מספר, בעלים, מצב, שיחות', run: async () => {
    const { listSystems } = await import('./systems.js');
    return (await listSystems()).map((s) => ({ did: s.did, owner: s.owner_name, status: s.status, calls: s.calls, last: when(s.last_seen) }));
  } },
  news_listens: { kind: 'read', desc: 'כמה האזינו לחדשות', run: async () => {
    const { newsStats } = await import('./newsstats.js');
    const s = await newsStats(7);
    return { totals: s.totals || s.summary || null, days: (s.days || []).slice(-3) };
  } },

  block_user: { kind: 'write', desc: 'השבתה או הפעלה של משתמש בכל השירותים. args: {phone, blocked: true/false}',
    say: (a) => `${a.blocked === false ? 'להפעיל מחדש' : 'להשבית'} את המשתמש ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone, blocked }) => upd(phone, { blocked: blocked !== false }) },
  set_limit: { kind: 'write', desc: 'מכסת שאלות יומית למשתמש. args: {phone, limit: מספר או null לברירת מחדל}',
    say: (a) => (a.limit == null ? `להחזיר את המשתמש ${spellPhone(normPhone(a.phone) || a.phone)} למכסה הרגילה` : `לקבוע למשתמש ${spellPhone(normPhone(a.phone) || a.phone)} מכסה של ${a.limit} שאלות ביום`),
    run: async ({ phone, limit }) => upd(phone, { daily_limit: limit == null || limit === '' ? null : Number(limit) }) },
  set_no_filter: { kind: 'write', desc: 'פטור מסינון תוכן למשתמש. args: {phone, on: true/false}',
    say: (a) => `${a.on === false ? 'להחזיר את הסינון' : 'לפטור מסינון'} למשתמש ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone, on }) => upd(phone, { no_filter: on !== false }) },
  set_admin: { kind: 'write', desc: 'הגדרת משתמש כמנהל או הסרה. args: {phone, on: true/false}',
    say: (a) => `${a.on === false ? 'להסיר מהמנהלים' : 'להגדיר כמנהל'} את ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone, on }) => upd(phone, { is_admin: on !== false }) },
  set_name: { kind: 'write', desc: 'שינוי שם של משתמש. args: {phone, name}',
    say: (a) => `לשנות את השם של ${spellPhone(normPhone(a.phone) || a.phone)} ל${a.name}`,
    run: async ({ phone, name }) => upd(phone, { name: String(name || '').slice(0, 60), nameSource: 'phone_admin' }) },
  reset_strikes: { kind: 'write', desc: 'איפוס פסילות הסינון של היום למשתמש (פותח נעילה). args: {phone}',
    say: (a) => `לאפס את הפסילות של היום למשתמש ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone }) => { const ph = normPhone(phone); if (!ph) return { error: 'מספר לא תקין' };
      await sql`delete from filter_strikes where phone = ${ph} and day = ${dayIL()}`.catch(() => {}); return { ok: true }; } },
  system_status: { kind: 'write', desc: 'הפעלה או השבתה של מערכת שנפתחה. args: {did, active: true/false}',
    say: (a) => `${a.active === false ? 'להשבית' : 'להפעיל'} את המערכת ${spellPhone(digitsOnly(a.did))}`,
    run: async ({ did, active }) => { const { setSystemStatus } = await import('./systems.js'); await setSystemStatus(digitsOnly(did), active === false ? 'disabled' : 'active'); return { ok: true }; } },
  setting: { kind: 'write', desc: 'שינוי הגדרה של הבוט. args: {key, value}. מפתחות מותרים: bot.dailyLimit (מספר), bot.filter (true/false), bot.filterSmart (true/false), bot.search (true/false), bot.vertex (true/false)',
    say: (a) => `לשנות את ההגדרה ${SETTING_NAMES[a.key] || a.key} ל${typeof a.value === 'boolean' ? (a.value ? 'פעיל' : 'כבוי') : a.value}`,
    run: async ({ key, value }) => {
      if (!SETTING_NAMES[key]) return { error: 'הגדרה לא מותרת' };
      await setSettings({ [key]: key === 'bot.dailyLimit' ? Number(value) || 0 : value === true || value === 'true' });
      return { ok: true };
    } },
  name_bad: { kind: 'write', desc: 'סימון שהשם של מתקשר לא תקין: בשיחה הבאה שלו בוטי יבקש ממנו להקליט שם מלא ואמיתי. args: {phone, on: true/false}',
    say: (a) => `${a.on === false ? 'לבטל את הסימון של' : 'לסמן שהשם לא תקין אצל'} ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone, on }) => { const { markNameBad } = await import('./names.js'); await markNameBad(normPhone(phone) || phone, on !== false); return { ok: true }; } },
  notices: { kind: 'read', desc: 'ההודעות וההתערבויות הפעילות (הודעה בשיחה הבאה, הוראה לבוטי, קוד גישה)', run: async () => {
    const { listNotices } = await import('./notices.js');
    return (await listNotices()).filter((n) => n.active).map((n) => ({ id: n.id, kind: { say: 'הודעה', prompt: 'הוראה לבוטי', code: 'קוד גישה' }[n.kind], to: n.target === '*' ? 'כולם' : n.target, text: String(n.text).slice(0, 140), code: n.code, heard: n.seen }));
  } },
  add_notice: { kind: 'write',
    desc: 'התערבות בשיחות: kind=say (בוטי יגיד את הטקסט בתחילת השיחה הבאה), kind=prompt (הוראה לבוטי איך להתנהג בשיחות), kind=code (לא לדבר עם המתקשר עד שיקיש קוד). ' +
      'args: {kind, phone: מספר או "*" לכל המתקשרים, text: הטקסט המדויק שבוטי יגיד / ההוראה / (לקוד: מה לבקש, לא חובה), code: ספרות (רק לקוד), once: true/false (say: פעם אחת לכל מתקשר; code: לבקש רק עד שיקיש נכון), hours: תוקף בשעות או null}',
    say: (a) => {
      const who = !a.phone || a.phone === '*' ? 'לכל המתקשרים' : `למספר ${spellPhone(normPhone(a.phone) || a.phone)}`;
      if (a.kind === 'code') return `לבקש קוד ${spellPhone(String(a.code || ''))} ${who} לפני שמדברים עם בוטי`;
      if (a.kind === 'prompt') return `לתת לבוטי הוראה ${who}: ${a.text}`;
      return `שבוטי יגיד ${who} בשיחה הבאה: ${a.text}`;
    },
    run: async (a) => { const { addNotice } = await import('./notices.js'); const r = await addNotice({ ...a, target: a.phone || '*' }); return { ok: true, id: r.id }; } },
  remove_notice: { kind: 'write', desc: 'ביטול הודעה או התערבות לפי מספר (id מהרשימה). args: {id}',
    say: (a) => `לבטל את ההתערבות מספר ${a.id}`,
    run: async ({ id }) => { const { updateNotice } = await import('./notices.js'); return updateNotice(id, { active: false }); } },
  rebuild_news: { kind: 'write', desc: 'בניית מהדורת חדשות חדשה עכשיו', say: () => 'לבנות עכשיו מהדורת חדשות חדשה',
    run: async () => { const { refreshBulletin } = await import('./news.js'); const b = await refreshBulletin(); return { ok: true, items: b.items.length }; } },
};
const SETTING_NAMES = { 'bot.dailyLimit': 'מכסת השאלות היומית', 'bot.filter': 'סינון התוכן', 'bot.filterSmart': 'הבדיקה החכמה', 'bot.search': 'החיפוש בגוגל', 'bot.vertex': 'ורטקס' };

async function upd(phone, fields) {
  const ph = normPhone(phone);
  if (!ph) return { error: 'מספר לא תקין' };
  const { updateCaller } = await import('./admin.js');
  await updateCaller(ph, fields);
  return { ok: true };
}

export async function userInfo(phone) {
  const ph = normPhone(phone);
  if (!ph) return { error: 'מספר לא תקין' };
  const { callerProfile } = await import('./admin.js');
  const pr = await callerProfile(ph);
  if (!pr) return { error: 'המספר לא מופיע במערכת' };
  const { strikesToday } = await import('./filter.js');
  const via = {};
  (pr.entries || []).forEach((e) => { const k = e.system_did ? `מערכת ${e.system_did}${e.system_owner ? ' של ' + e.system_owner : ''}` : 'הקו הראשי'; via[k] = (via[k] || 0) + 1; });
  return {
    phone: ph, name: pr.caller.name || 'ללא שם', calls: pr.caller.calls_count, questions: pr.questions,
    first: when(pr.caller.first_call_at), last: when(pr.caller.last_call_at),
    questions_today: pr.limit.today, daily_question_limit: pr.limit.effective || 'ללא הגבלה', blocked: pr.caller.blocked, admin: pr.caller.is_admin,
    no_filter: pr.caller.no_filter, strikes_today: await strikesToday(ph).catch(() => 0), arrived_via: via,
  };
}

// ---------- המוח: מבין את הבקשה, מבצע, ומנסח תשובה קצרה לטלפון ----------
const PLAN = `אתה עוזר הניהול של קו הטלפון "בוטי". המתקשר הוא מנהל הקו (זוהה לפי מספר הטלפון בשרת).
אם הבקשה היא בקשת ניהול - מידע על הקו, על משתמשים, על מערכות, תקלות, שימוש, או פעולה (השבתה, מכסה, סינון, הגדרות וכו') - בחר כלי אחד.
אם זו שאלה רגילה שלא קשורה לניהול הקו - החזר {"tool":null}.
כלים:
${'@TOOLS@'}
מספרי טלפון: כתוב ספרות בלבד, למשל 0541234567 (גם אם נאמרו במילים).
רק אם ברור שזו בקשת ניהול וחסר בה מידע הכרחי (למשל לא נאמר מספר) - החזר {"tool":null,"ask":"..."} כשבמקום ... כתוב את השאלה עצמה, למשל "על איזה מספר מדובר?". טקסט לא ברור או משובש - {"tool":null} בלי ask.
החזר JSON בלבד: {"tool":"שם","args":{...}}`;

export async function adminTurn({ transcript, callId, phone, contextPhone }) {
  if (!hasDb) return null;
  const key = `adm-${callId}`;
  const st = (await loadState(key).catch(() => null)) || {};

  // יש פעולה שמחכה לאישור
  if (st.pending) {
    const t = String(transcript || '');
    const yes = /^(כן|מאשר|אישור|תאשר|בסדר|יאללה|תעשה|בצע|נכון)/.test(t.trim()) || /\b(כן|מאשר)\b/.test(t);
    const no = /(לא|בטל|תבטל|עזוב|אל ת)/.test(t);
    const pend = st.pending;
    await saveState(key, { ...st, pending: null });
    if (yes && !no) {
      const tool = TOOLS[pend.tool];
      const res = await tool.run(pend.args || {}).catch((e) => ({ error: String(e.message) }));
      if (res?.error) return { text: `לא הצלחתי: ${res.error}.` };
      return { text: 'בוצע.' };
    }
    if (no) return { text: 'בסדר, ביטלתי.' };
    // לא כן ולא לא - ממשיכים כרגיל עם הבקשה החדשה
  }

  // המספר שבו מדובר עכשיו: מהשלוחה (הוקש), או המספר האחרון שדובר עליו בשיחה הזו
  contextPhone = contextPhone || st.lastPhone || null;
  const toolsText = Object.entries(TOOLS).map(([n, t]) => `- ${n} (${t.kind === 'write' ? 'פעולה' : 'מידע'}): ${t.desc}`).join('\n');
  const ctx = contextPhone ? `\nהמנהל מנהל כרגע את המספר ${contextPhone}. אם לא נאמר מספר אחר - הכוונה למספר הזה.` : '';
  let plan = {};
  try {
    const { text } = await quickAnswer(PLAN.replace('@TOOLS@', toolsText) + ctx,
      [{ role: 'user', text: (contextPhone ? `(המשתמש שמדברים עליו עכשיו: ${contextPhone}) ` : '') + transcript }]);
    plan = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch { return null; }
  // שאלת הבהרה אמיתית בלבד (לא העתקה של הדוגמה מההנחיות)
  const ask = String(plan.ask || '').trim();
  if (!plan.tool) return ask.length > 4 && !/^\.*$|שאלה קצרה|למנהל$/.test(ask) ? { text: ask } : null;
  const tool = TOOLS[plan.tool];
  if (!tool) return null;
  const args = plan.args || {};
  if (contextPhone && !args.phone && /phone/.test(tool.desc)) args.phone = contextPhone;
  if (args.phone && normPhone(args.phone)) { args.phone = normPhone(args.phone); st.lastPhone = args.phone; await saveState(key, { ...st }); }

  if (tool.kind === 'write') {
    await saveState(key, { ...st, pending: { tool: plan.tool, args } });
    return { text: `לאשר: ${tool.say(args)}? אמרו כן או לא.` };
  }
  const data = await tool.run(args).catch((e) => ({ error: String(e.message) }));
  // ניסוח קצר לטלפון
  const { text } = await quickAnswer(
    'נסח למנהל הקו תשובה קצרה בעברית מדוברת (עד 4 משפטים) על סמך הנתונים. מספרי טלפון - ספרה ספרה עם רווחים. בלי סימנים, בלי רשימות, בלי markdown. ' +
      'אם יש שגיאה - אמור אותה בפשטות. החזר JSON: {"say":"..."}',
    [{ role: 'user', text: `הבקשה: ${transcript}\nהנתונים: ${JSON.stringify(data).slice(0, 3500)}` }]
  ).catch(() => ({ text: '' }));
  let say = '';
  try { say = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).say; } catch {}
  return { text: say || 'קיבלתי את הנתונים, אבל לא הצלחתי לנסח אותם. נסו שוב.' };
}
