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
    const [e] = await sql`select count(*)::int as c from error_log where created_at > now() - interval '24 hours' and source not in ('filter', 'filter-ok', 'voice-late')`.catch(() => [{ c: null }]);
    const [f] = await sql`select count(*)::int as c from error_log where created_at > now() - interval '24 hours' and source = 'filter'`.catch(() => [{ c: null }]);
    return { ...o.totals, errors24h: e.c, filter_blocks24h: f.c };
  } },
  find_user: { kind: 'read', desc: 'חיפוש משתמש לפי שם (גם שם שנשמע דומה או שתומלל לא מדויק, וגם שמות קודמים) או חלק ממספר. מחזיר כמה מועמדים. args: {q}', run: async ({ q }) => {
    const t = String(q || '');
    if (/\d{3,}/.test(t)) {
      const { searchCallers } = await import('./admin.js');
      return (await searchCallers(t.replace(/\D/g, ''), 6)).map((c) => ({ phone: c.phone, name: c.name, calls: c.calls_count, last: when(c.last_call_at), blocked: c.blocked }));
    }
    const { findUsersByName } = await import('./namesearch.js');
    return (await findUsersByName(t, 5)).map((u) => ({ phone: u.phone, name: u.name, earlier_name: u.also, calls: u.calls, last: when(u.last), match: Math.round(u.score * 100) + '%' }));
  } },
  dashboard: { kind: 'read', desc: 'מרכז השליטה של האתר: שיחות היום מול אתמול באותה שעה, שאלות היום, אנשים היום והשבוע, מתקשרים חדשים, שירותים היום, המשתמשים הכי פעילים השבוע, מצב הפודקאסט, ההצבעה, התזכורות והחדשות', run: async () => {
    const { pulse } = await import('./admin.js');
    const p = await pulse();
    const peak = p.hours?.today ? p.hours.today.indexOf(Math.max(...p.hours.today)) : null;
    return { kpi: p.kpi, busiest_hour_today: peak, services_today: p.services, top_users_week: p.top, status: p.status && { podcast: p.status.podcast, vote: p.status.vote, reminders: p.status.reminders, news: p.status.bulletin }, days_last_week: (p.days || []).slice(-7) };
  } },
  live_now: { kind: 'read', desc: 'מי בקו עכשיו: כל המתקשרים הפעילים, באיזה שירות ובאיזו מערכת, ומה שאלו את בוטי', run: async () => {
    const { liveNow } = await import('./entries.js');
    const rows = await liveNow();
    return { count: rows.length, calls: rows.slice(0, 12).map((c) => ({ name: c.name || null, phone: c.phone, service: c.service, step: c.step, line: c.system_did ? `מערכת ${c.system_did} של ${c.system_owner || 'ללא שם'}` : 'הקו הראשי', minutes: Math.round((Date.now() - new Date(c.started_at)) / 60000), last_question: c.last_q })) };
  } },
  recent_questions: { kind: 'read', desc: 'השאלות האחרונות שנשאלו בבוטי מכל המשתמשים, אפשר לסנן לפי מילה. args: {n, q: מילה לחיפוש (לא חובה)}', run: async ({ n, q }) => {
    const lim = Math.min(15, Number(n) || 6);
    const rows = q
      ? await sql`select m.phone, coalesce(c.name, '') as name, m.text, m.created_at from messages m left join callers c on c.phone = m.phone where m.role = 'user' and m.text ilike ${'%' + q + '%'} order by m.id desc limit ${lim}`
      : await sql`select m.phone, coalesce(c.name, '') as name, m.text, m.created_at from messages m left join callers c on c.phone = m.phone where m.role = 'user' order by m.id desc limit ${lim}`;
    return rows.map((r) => ({ who: r.name || r.phone, q: String(r.text).slice(0, 160), at: when(r.created_at) }));
  } },
  name_history: { kind: 'read', desc: 'כל השמות שהיו למשתמש ומתי שונו. args: {phone}', run: async ({ phone }) => {
    const { nameHistory } = await import('./names.js');
    return (await nameHistory(normPhone(phone) || phone)).slice(0, 8).map((r) => ({ name: r.name, source: r.source, at: when(r.at) }));
  } },
  referrals: { kind: 'read', desc: 'צירוף חברים: כמה הצטרפו בהמלצה, מי ממליץ הכי הרבה, ומי מצרף לאחרונה', run: async () => {
    const [t] = await sql`select count(*)::int as total, count(*) filter (where at > now() - interval '7 days')::int as week from referrals`.catch(() => [{}]);
    const top = await sql`select r.ref_phone as phone, coalesce(c.name, '') as name, count(*)::int as n from referrals r left join callers c on c.phone = r.ref_phone group by 1, 2 order by 3 desc limit 5`.catch(() => []);
    return { ...t, top };
  } },
  site_query: { kind: 'read',
    desc: 'שאילתת קריאה חופשית על כל הנתונים של האתר, כשאין כלי אחר שמתאים. args: {sql: שאילתת SELECT אחת ב-PostgreSQL, עם limit}. ' +
      'טבלאות: callers(phone,name,blocked,calls_count,first_call_at,last_call_at,daily_limit,no_filter,is_admin,name_bad) · calls(id,phone,started_at,ended_at) · ' +
      'messages(id,call_id,phone,role[user/model],text,created_at) · call_entries(call_id,service,phone,system_did,created_at) · live_calls(call_id,phone,system_did,service,step,started_at,last_at,ended_at) · ' +
      'systems(did,owner_phone,owner_name,status,created_at,last_seen,calls,health,services_off,note) · system_usage(did,day,service,calls,errors) · ' +
      'error_log(source,message,created_at,did) · filter_strikes(phone,day,n) · caller_names(phone,name,source,at) · referrals(new_phone,ref_phone,at) · ' +
      'news_listens(phone,started_at,last_at,items) · transit_log(phone,said,from_name,to_name,created_at) · reminders · bot_notices(kind,target,text,active) · usage_daily(day,kind,provider,count) · poll_votes(round,phone,candidate_name,created_at). ' +
      'זמנים ב-UTC; ליום בישראל השתמש ב-(created_at at time zone \'Asia/Jerusalem\')::date.',
    run: async ({ sql: q }) => siteQuery(q) },
  user_info: { kind: 'read', desc: 'כל המידע על משתמש כולל הפרופיל שלו (מה שבוטי למד עליו: עיר, גיל, תחומי עניין, הערות), שם, שיחות, שאלות היום, מכסה, חסימה, פסילות היום, דרך איזו מערכת הגיע. גם לבקשות כמו "תקריא לי את הפרופיל של..." או "מה אתה יודע על המשתמש...". args: {phone}', run: async ({ phone }) => userInfo(phone) },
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
    const rows = await sql`select source, message from error_log where created_at > now() - interval '24 hours' and source not in ('filter', 'filter-ok') order by created_at desc limit 200`;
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
  systems: { kind: 'read', desc: 'סיכום כל המערכות שחוברו: כמה יש, פעילות, שיחות היום והשבוע, ומי הכי פעילות או עם תקלה', run: async () => {
    const { systemsMonitor } = await import('./systems.js');
    const { systems, totals } = await systemsMonitor();
    const prob = (x) => x.status === 'active' && (x.health === 'bad' || x.errors24h >= 3 || x.last_error);
    return {
      totals: { systems: totals.systems, active_this_week: totals.active, calls_today: totals.today, calls_week: totals.week, with_problems: totals.problems },
      top: [...systems].sort((a, b) => (b.week || 0) - (a.week || 0)).slice(0, 6).map((s) => ({ did: s.did, owner: s.owner_name, status: s.status, week: s.week, today: s.today, callers_week: s.callersWeek, last: when(s.last_seen) })),
      problems: systems.filter(prob).slice(0, 6).map((s) => ({ did: s.did, owner: s.owner_name, health: s.health_detail, setup_error: s.last_error || null, errors_today: s.errors24h })),
    };
  } },
  system_info: { kind: 'read', desc: 'כל המידע על מערכת אחת: בעלים, שיחות, מתקשרים, שירותים, תקינות, שירותים כבויים, הערה. args: {q: מספר מערכת, טלפון של הבעלים או שם}',
    run: async ({ q }) => withSystem(q, async (did) => {
      const { systemDetail } = await import('./systems.js');
      const x = await systemDetail(did);
      return { did: x.did, owner: x.owner_name, owner_phone: x.owner_phone, status: x.status, created: when(x.created_at), last_use: when(x.last_seen),
        calls_today: x.today, calls_week: x.week, calls_total: x.calls, callers_week: x.callersWeek, callers_total: x.callersTotal,
        services_week: x.services, services_off: x.services_off, health: x.health, health_detail: x.health_detail, setup_error: x.last_error || null,
        errors_today: x.errors24h, note: x.note || null };
    }) },
  system_check: { kind: 'read', desc: 'בדיקת תקינות עכשיו של מערכת אחת (התחברות, תפריט, שלוחות). args: {q}',
    run: async ({ q }) => withSystem(q, async (did) => { const { checkSystem } = await import('./systems.js'); return checkSystem(did); }) },
  system_live: { kind: 'read', desc: 'מידע חי ממערכת ימות של מערכת שחוברה: שם, יחידות, שלוחות. args: {q}',
    run: async ({ q }) => withSystem(q, async (did) => { const { systemLive } = await import('./systems.js'); return systemLive(did); }) },
  system_refresh: { kind: 'write', desc: 'כתיבה מחדש של התפריט, הודעת התפריט והשלוחות במערכת אחת (מתקן מערכת שהשלוחות שלה שונו). args: {q}',
    say: (a) => `לעדכן מחדש את התפריט והשלוחות במערכת ${spellPhone(digitsOnly(a.q) || a.q)}`,
    run: async ({ q }) => withSystem(q, async (did) => {
      const { refreshSystem } = await import('./systems.js');
      const r = await refreshSystem(did, { baseUrl: siteBase(), speakMenu: true });
      return r.warning ? { ok: true, say: 'עודכן, אבל הודעת התפריט לא עלתה כקובץ קול.' } : { ok: true };
    }) },
  system_renew: { kind: 'write', desc: 'כתובת חדשה למערכת (למשל אם הכתובת נחסמה). args: {q}',
    say: (a) => `לתת כתובת חדשה למערכת ${spellPhone(digitsOnly(a.q) || a.q)}`,
    run: async ({ q }) => withSystem(q, async (did) => {
      const { renewSystemAddress } = await import('./systems.js');
      await renewSystemAddress(did, { baseUrl: siteBase(), speakMenu: true });
      return { ok: true };
    }) },
  system_service: { kind: 'write', desc: 'הפעלה או כיבוי של שירות אחד במערכת שחוברה. args: {q, service: yemot (בוטי) / news (חדשות) / transit (תחבורה) / search (חנויות ועסקים) / translate (תרגומון), on: true/false}',
    say: (a) => `${a.on === false ? 'לכבות' : 'להפעיל'} את ${SVC_HE[a.service] || a.service} במערכת ${spellPhone(digitsOnly(a.q) || a.q)}`,
    run: async ({ q, service, on }) => withSystem(q, async (did) => {
      if (!SVC_HE[service]) return { error: 'שירות לא מוכר' };
      const { toggleSystemService } = await import('./systems.js');
      await toggleSystemService(did, service, on !== false);
      return { ok: true };
    }) },
  system_note: { kind: 'write', desc: 'שמירת הערה של המנהל על מערכת. args: {q, note}',
    say: (a) => `לשמור הערה על המערכת ${spellPhone(digitsOnly(a.q) || a.q)}: ${a.note}`,
    run: async ({ q, note }) => withSystem(q, async (did) => { const { setSystemNote } = await import('./systems.js'); await setSystemNote(did, note); return { ok: true }; }) },
  news_listens: { kind: 'read', desc: 'כמה האזינו לחדשות', run: async () => {
    const { newsStats } = await import('./newsstats.js');
    const s = await newsStats(7);
    return { totals: s.totals || s.summary || null, days: (s.days || []).slice(-3) };
  } },

  block_user: { kind: 'write', desc: 'השבתה או הפעלה של משתמש בכל השירותים. args: {phone, blocked: true/false}',
    say: (a) => `${a.blocked === false ? 'להפעיל מחדש' : 'להשבית'} את המשתמש ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone, blocked }) => upd(phone, { blocked: blocked !== false }) },
  consent_reset: { kind: 'write', desc: 'סימון משתמש שיתבקש לאשר מחדש את התקנון ומדיניות הפרטיות בשיחה הבאה שלו. args: {phone}',
    say: (a) => `לסמן את המשתמש ${spellPhone(normPhone(a.phone) || a.phone)} שיאשר מחדש את התקנון בשיחה הבאה`,
    run: async ({ phone }) => {
      const ph = normPhone(phone); if (!ph) return { error: 'מספר לא תקין' };
      const { resetConsent } = await import('./terms.js');
      return (await resetConsent(ph)) ? { ok: true, phone: ph } : { error: 'לא נמצא משתמש כזה' };
    } },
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
  grant_questions: { kind: 'write', desc: 'הוספת שאלות זמנית למשתמש (בלי לשנות את המגבלה הקבועה). args: {phone, amount: כמה שאלות, kind: daily (בכל יום) או once (חבילה חד פעמית שנגמרת בשימוש), days: לכמה ימים (daily: 1 = היום בלבד; once: תפוגה, 0 = בלי)}',
    say: (a) => `להוסיף למשתמש ${spellPhone(normPhone(a.phone) || a.phone)} ${a.kind === 'once' ? `חבילה של ${a.amount} שאלות` : Number(a.days || 1) === 1 ? `עוד ${a.amount} שאלות להיום` : `עוד ${a.amount} שאלות בכל יום, למשך ${a.days} ימים`}`,
    run: async ({ phone, amount, kind, days }) => {
      const { grantQuestions } = await import('./grants.js');
      const g = await grantQuestions({ phone, amount, kind: kind === 'once' ? 'once' : 'daily', days: kind === 'once' ? Number(days) || 0 : Number(days) || 1, note: 'מהניהול הטלפוני' });
      const { addNotice } = await import('./notices.js');
      await addNotice({ kind: 'say', target: g.phone, once: true, hours: 72, label: 'שאלות במתנה',
        text: kind === 'once' ? `קיבלתם מתנה: עוד ${g.amount} שאלות לבוטי, מעבר למגבלה היומית.` : Number(days || 1) === 1 ? `קיבלתם מתנה: עוד ${g.amount} שאלות לבוטי היום.` : `קיבלתם מתנה: עוד ${g.amount} שאלות לבוטי בכל יום, ב-${days} הימים הקרובים.` }).catch(() => {});
      return { ok: true };
    } },
  reset_strikes: { kind: 'write', desc: 'איפוס פסילות הסינון של היום למשתמש (פותח נעילה). args: {phone}',
    say: (a) => `לאפס את הפסילות של היום למשתמש ${spellPhone(normPhone(a.phone) || a.phone)}`,
    run: async ({ phone }) => { const ph = normPhone(phone); if (!ph) return { error: 'מספר לא תקין' };
      await sql`delete from filter_strikes where phone = ${ph} and day = ${dayIL()}`.catch(() => {}); return { ok: true }; } },
  system_status: { kind: 'write', desc: 'הפעלה או השבתה של כל מערכת שנפתחה. args: {did: מספר מערכת, טלפון של הבעלים או שם, active: true/false}',
    say: (a) => `${a.active === false ? 'להשבית' : 'להפעיל'} את המערכת ${spellPhone(digitsOnly(a.did) || a.did)}`,
    run: async ({ did, active }) => withSystem(did, async (d) => { const { setSystemStatus } = await import('./systems.js'); await setSystemStatus(d, active === false ? 'disabled' : 'active'); return { ok: true }; }) },
  filter_allow: { kind: 'write', desc: 'סימון שאלה שנחסמה בטעות בסינון: שאלות כאלה יעברו מעכשיו. args: {text: השאלה}',
    say: (a) => `לאשר בסינון שאלות כמו: ${a.text}`,
    run: async ({ text }) => {
      const q = String(text || '').trim().slice(0, 160); if (!q) return { error: 'חסרה השאלה' };
      const st = await getSettings(); const list = Array.isArray(st['bot.filterAllow']) ? st['bot.filterAllow'] : [];
      await setSettings({ 'bot.filterAllow': [...list.filter((x) => x !== q), q].slice(-40) });
      return { ok: true };
    } },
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
      'args: {kind, phone: מספר טלפון, או "*" לכל המתקשרים, או "sys:<מספר מערכת>" לכל מי שמתקשר לבוטי דרך מערכת מסוימת ("sys:main" = רק הקו הראשי), text: הטקסט המדויק שבוטי יגיד / ההוראה / (לקוד: מה לבקש, לא חובה), code: ספרות (רק לקוד), once: true/false (say: פעם אחת לכל מתקשר; code: לבקש רק עד שיקיש נכון), hours: תוקף בשעות או null}',
    say: (a) => {
      const who = !a.phone || a.phone === '*' ? 'לכל המתקשרים' : String(a.phone).startsWith('sys:') ? (a.phone === 'sys:main' ? 'למתקשרים בקו הראשי בלבד' : `למתקשרים דרך המערכת ${spellPhone(a.phone.slice(4))}`) : `למספר ${spellPhone(normPhone(a.phone) || a.phone)}`;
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
// שאילתת קריאה בלבד: עסקה לקריאה בלבד, זמן מוגבל, עד 40 שורות, בלי סיסמאות והגדרות
async function siteQuery(q) {
  const text = String(q || '').trim().replace(/;+\s*$/, '');
  if (!/^(select|with)\b/i.test(text) || text.includes(';')) return { error: 'רק שאילתת SELECT אחת' };
  if (/\b(password|settings|ivr_state|voice_cache|voice_files|view_links|token|worker_account)\b|systems\s*\.\s*key\b|\bs\.key\b/i.test(text)) return { error: 'הנתונים האלה חסויים' };
  try {
    const rows = await sql.begin('read only', async (tx) => {
      await tx`set local statement_timeout = 4000`;
      return tx.unsafe(`select * from (${text}) as q limit 40`);
    });
    return { rows: rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? when(v) : typeof v === 'string' ? v.slice(0, 200) : v]))) };
  } catch (e) { return { error: String(e.message).slice(0, 200) }; }
}
const siteBase = () => process.env.PUBLIC_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '');
const SVC_HE = { yemot: 'בוטי', news: 'מהדורת החדשות', transit: 'בוט התחבורה', search: 'חנויות ועסקים', translate: 'התרגומון' };
async function withSystem(q, fn) {
  const { findSystem } = await import('./systems.js');
  const did = await findSystem(q);
  if (!did) return { error: 'לא מצאתי מערכת כזו' };
  return fn(did);
}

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
  const { getProfile, profileText } = await import('./profiles.js');
  const pd = await getProfile(ph).catch(() => null);
  const via = {};
  (pr.entries || []).forEach((e) => { const k = e.system_did ? `מערכת ${e.system_did}${e.system_owner ? ' של ' + e.system_owner : ''}` : 'הקו הראשי'; via[k] = (via[k] || 0) + 1; });
  return {
    phone: ph, name: pr.caller.name || 'ללא שם', calls: pr.caller.calls_count, questions: pr.questions,
    first: when(pr.caller.first_call_at), last: when(pr.caller.last_call_at),
    questions_today: pr.limit.today, daily_question_limit: pr.limit.effective || 'ללא הגבלה', blocked: pr.caller.blocked, admin: pr.caller.is_admin,
    no_filter: pr.caller.no_filter, strikes_today: await strikesToday(ph).catch(() => 0), arrived_via: via,
    // הפרופיל הנגזר של המשתמש (מה שבוטי למד עליו): עיר, גיל, מגדר, תחומי עניין, הערות
    profile: pd && Object.keys(pd).length ? { ...pd, summary: profileText(pd) || null } : 'אין עדיין פרופיל',
  };
}

// ---------- המוח: מבין את הבקשה, מבצע, ומנסח תשובה קצרה לטלפון ----------
const PLAN = `אתה עוזר הניהול של קו הטלפון "בוטי". המתקשר הוא מנהל הקו (זוהה לפי מספר הטלפון בשרת).
אם הבקשה היא בקשת ניהול - מידע על הקו, על משתמשים, על מערכות, תקלות, שימוש, או פעולה (השבתה, מכסה, סינון, הגדרות וכו') - בחר כלי אחד.
אם זו שאלה רגילה שלא קשורה לניהול הקו - החזר {"tool":null}.
חשוב מאוד: למנהל יש גישה מלאה לכל נתוני הקו דרך הכלים. לעולם אל תחזיר tool:null בגלל שחסרה גישה לנתונים - תמיד יש כלי, ובמקרה הגרוע site_query. בחר תמיד את הכלי המתאים.
דוגמאות למיפוי בקשות לכלים:
- "מתי המערכת הזאת הייתה פעילה / כמה שיחות היו בה / מה מצבה" → system_info (args: {q: מספר/שם המערכת}).
- "מה המשתמש הזה שאל / מה הוא דיבר / על מה דיברנו איתו" → user_history (args: {phone, n}).
- "מי דיבר על נושא מסוים / מי שאל על X / מי הזכיר את Y" → recent_questions (args: {q: הנושא}).
- "מתי פלוני התקשר לאחרונה / כמה שאל היום / האם חסום" → user_info (args: {phone}).
- כל שאלת נתונים אחרת שאין לה כלי ייעודי → site_query עם שאילתת SELECT מדויקת.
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
  const ctx = (contextPhone ? `\nהמנהל מנהל כרגע את המספר ${contextPhone}. אם לא נאמר מספר אחר - הכוונה למספר הזה.` : '') +
    (st.lastData ? `\nהתוצאה של הבקשה הקודמת בשיחה (כדי להבין "הראשון", "השני", "הוא" וכו'): ${st.lastData}` : '');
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
  if (args.phone && !String(args.phone).startsWith('sys:') && normPhone(args.phone)) { args.phone = normPhone(args.phone); st.lastPhone = args.phone; await saveState(key, { ...st }); }

  if (tool.kind === 'write') {
    await saveState(key, { ...st, pending: { tool: plan.tool, args } });
    return { text: `לאשר: ${tool.say(args)}? אמרו כן או לא.` };
  }
  const data = await tool.run(args).catch((e) => ({ error: String(e.message) }));
  await saveState(key, { ...st, lastData: JSON.stringify(data).slice(0, 1500) }).catch(() => {});
  // ניסוח קצר לטלפון
  const { text } = await quickAnswer(
    'נסח למנהל הקו תשובה קצרה בעברית מדוברת (עד 4 משפטים, ואם ביקשו רשימה - עד 7) על סמך הנתונים. כשיש כמה משתמשים מתאימים - הקרא את השמות עם 4 הספרות האחרונות של המספר, ושאל לאיזה מהם הכוונה. מספרי טלפון - ספרה ספרה עם רווחים. בלי סימנים, בלי רשימות, בלי markdown. ' +
      'אם יש שגיאה - אמור אותה בפשטות. החזר JSON: {"say":"..."}',
    [{ role: 'user', text: `הבקשה: ${transcript}\nהנתונים: ${JSON.stringify(data).slice(0, 3500)}` }]
  ).catch(() => ({ text: '' }));
  let say = '';
  try { say = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)).say; } catch {}
  return { text: say || 'קיבלתי את הנתונים, אבל לא הצלחתי לנסח אותם. נסו שוב.' };
}
