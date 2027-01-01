// תזכורות בצינתוק: המתקשר אומר לבוט "תזכיר לי ב-5 להתפלל", ובשעה הזו מקבל צינתוק חינמי מהקו.
// כשהוא חוזר לבוט אחרי הצינתוק - בוטי פותח ב"תזכורת: להתפלל".
// צינתוק חינמי בימות = רק למי שנרשם בעצמו לרשימת צינתוקים. לכן לכל מתקשר יש רשימה משלו (rem<טלפון>),
// והרישום (פעם אחת לכל מערכת) נעשה בשלוחת צינתוק קטנה שנוצרת לו: הוא מקיש 1 וחוזר לבוט.
// השליחה: RunTzintuk עם phones=tzl:<הרשימה> - הצינתוק מגיע רק אליו.
import { hasDb, sql, ensureSchema } from './db.js';

export const MAX_ACTIVE = 5;
const API = 'https://www.call2all.co.il/ym/api/';
const REG_FOLDER = '9875'; // תיקייה נסתרת לשלוחות הרישום

let ready;
function ensure() {
  if (!hasDb) throw new Error('תזכורות דורשות מסד נתונים');
  ready ||= ensureSchema().then(() => sql`
    create table if not exists reminders (
      id serial primary key,
      phone text not null,
      sys text not null default '',
      caller_id text not null default '',
      text text not null,
      at timestamptz not null,
      daily boolean not null default false,
      active boolean not null default true,
      last_sent timestamptz,
      heard boolean not null default true,
      last_error text,
      created_at timestamptz not null default now());
    create index if not exists reminders_due on reminders (active, at);
    create index if not exists reminders_phone on reminders (phone);
    create table if not exists tz_registered (
      phone text not null, sys text not null default '', created_at timestamptz not null default now(),
      primary key (phone, sys));
  `.simple()).catch((e) => { ready = null; throw e; });
  return ready;
}

// מספר הרשימה = מספר הטלפון (ימות פונה לרשימות חינמיות לפי מספר: tzl:<מספר>)
export const listName = (phone) => String(phone).replace(/\D/g, '');

// ---------- זמן בישראל ----------
function jerusalemOffsetMin(date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', timeZoneName: 'shortOffset' }).formatToParts(date);
  const m = (parts.find((x) => x.type === 'timeZoneName')?.value || 'GMT+2').match(/GMT([+-]\d+)(?::(\d+))?/);
  return m ? Number(m[1]) * 60 + Math.sign(Number(m[1])) * Number(m[2] || 0) : 120;
}
// "2026-12-04" + "17:00" בשעון ישראל -> Date
export function israelTime(ymd, hhmm) {
  const [y, mo, d] = ymd.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = new Date(Date.UTC(y, mo - 1, d, h, mi));
  return new Date(guess.getTime() - jerusalemOffsetMin(guess) * 60000);
}
export function israelNowParts() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'long' });
  const o = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { ymd: `${o.year}-${o.month}-${o.day}`, hhmm: `${o.hour}:${o.minute}`, weekday: o.weekday };
}
// איך לומר את המועד: "היום בשעה 17:00" / "מחר בשעה 7:30" / "ב-12.12 בשעה 9:00"
export function whenText(at, daily) {
  const f = (d, o) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', ...o }).format(d);
  const day = f(at, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const time = f(at, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });
  if (daily) return `כל יום בשעה ${time}`;
  const today = israelNowParts().ymd;
  const tomorrow = f(new Date(Date.now() + 86400000), { year: 'numeric', month: '2-digit', day: '2-digit' });
  if (day === today) return `היום בשעה ${time}`;
  if (day === tomorrow) return `מחר בשעה ${time}`;
  const [, m, d] = day.split('-');
  return `ב-${Number(d)}.${Number(m)} בשעה ${time}`;
}

// ---------- ניהול ----------
export async function activeOf(phone) {
  await ensure();
  return sql`select id, text, at, daily from reminders where phone = ${phone} and active order by at`;
}
// משתמשים שחסומים מתזכורות (לפי המנהל). נשמר בהגדרות כדי לא להוסיף עמודה
export async function reminderBlocked(phone) {
  try {
    const { getSettings } = await import('./store.js');
    const list = (await getSettings())['reminders.blocked'];
    return Array.isArray(list) && list.includes(String(phone));
  } catch { return false; }
}
export async function setReminderBlocked(phone, blocked) {
  const { getSettings, setSettings } = await import('./store.js');
  const cur = (await getSettings())['reminders.blocked'];
  const set = new Set(Array.isArray(cur) ? cur.map(String) : []);
  if (blocked) set.add(String(phone)); else set.delete(String(phone));
  await setSettings({ 'reminders.blocked': [...set] });
  if (blocked) await sql`update reminders set active = false where phone = ${phone} and active`.catch(() => {});
  return [...set];
}
// כל התזכורות הפעילות (לכל המשתמשים) - לניהול באתר ובטלפון
export async function allActive() {
  await ensure();
  return sql`select r.id, r.phone, r.text, r.at, r.daily, r.sys, coalesce(c.name, '') as name
    from reminders r left join callers c on c.phone = r.phone
    where r.active order by r.at limit 500`;
}
export async function cancelById(id) {
  await ensure();
  const rows = await sql`update reminders set active = false where id = ${Number(id)} and active returning id`;
  return rows.length;
}
// רשימת כל מי שרשום לצינתוקים (לאתר הניהול)
export async function listRegistered() {
  await ensure();
  return sql`select t.phone, t.sys, t.created_at, coalesce(c.name, '') as name
    from tz_registered t left join callers c on c.phone = t.phone
    order by t.created_at desc limit 500`;
}
// הפעלת צינתוק ידנית (ניהול): שולח צינתוק עכשיו למספר שכבר רשום לצינתוקים
export async function sendManual(phone) {
  await ensure();
  const ph = String(phone || '').replace(/\D/g, '');
  if (!ph) throw new Error('מספר לא תקין');
  const sys = await registeredSystem(ph).catch(() => null);
  if (sys === null) throw new Error('המספר לא רשום לצינתוקים. המשתמש צריך לבקש תזכורת/צינתוק פעם אחת כדי להירשם.');
  await sendTzintuk({ id: 'manual', phone: ph, sys: sys || '' });
  return { ok: true, phone: ph, sys: sys || '' };
}

// שליחה מרובה: לרשימת מספרים, או לכל הרשומים ('all'). מחזיר כמה הצליחו/נכשלו
export async function sendManualMany(phones) {
  await ensure();
  let list = [];
  if (phones === 'all' || phones === '*') {
    const rows = await sql`select phone, sys from tz_registered`.catch(() => []);
    list = rows.map((r) => ({ phone: String(r.phone).replace(/\D/g, ''), sys: r.sys || '' }));
  } else if (Array.isArray(phones)) {
    list = phones.map((p) => ({ phone: String(p).replace(/\D/g, ''), sys: '' })).filter((x) => x.phone);
  }
  const out = { sent: 0, failed: 0, errors: [] };
  for (const it of list) {
    try {
      const sys = it.sys || (await registeredSystem(it.phone).catch(() => null));
      if (sys === null) { out.failed++; out.errors.push(`${it.phone}: לא רשום`); continue; }
      await sendTzintuk({ id: 'manual', phone: it.phone, sys: sys || '' });
      out.sent++;
    } catch (e) { out.failed++; out.errors.push(`${it.phone}: ${String(e?.message || e).slice(0, 60)}`); }
  }
  out.errors = out.errors.slice(0, 10);
  return out;
}
export async function addReminder({ phone, sys = '', callerId = '', text, at, daily = false }) {
  await ensure();
  if (await reminderBlocked(phone)) return { status: 'blocked' };
  const [{ n }] = await sql`select count(*)::int as n from reminders where phone = ${phone} and active`;
  if (n >= MAX_ACTIVE) return { status: 'full' };
  if (at.getTime() < Date.now() + 30000) return { status: 'past' };
  const [row] = await sql`insert into reminders (phone, sys, caller_id, text, at, daily)
    values (${phone}, ${sys}, ${callerId}, ${String(text).slice(0, 200)}, ${at}, ${daily}) returning id`;
  return { status: 'ok', id: row.id };
}
export async function cancelReminders(phone, ids) {
  await ensure();
  if (!ids?.length) return 0;
  const rows = await sql`update reminders set active = false where phone = ${phone} and active and id = any(${ids.map(Number)}) returning id`;
  return rows.length;
}
// רשום לצינתוקים? קודם במסד, ואם לא - בודקים בימות עצמה (רשימת המנויים), ושומרים
export async function isRegistered(phone, sys = '', token) {
  await ensure();
  const [row] = await sql`select 1 from tz_registered where phone = ${phone} and sys = ${sys}`;
  if (row) return true;
  const tok = token || (await tokenFor(sys));
  if (!tok) return false;
  const r = await yemot('TzintukimListManagement', { token: tok, action: 'getlistEnteres', TzintukimList: listName(phone) }).catch(() => ({}));
  const ok = Array.isArray(r.enteres) && r.enteres.some((e) => String(e.phone || '').replace(/\D/g, '').endsWith(listName(phone).replace(/^0/, '')));
  if (ok) await markRegistered(phone, sys);
  return ok;
}
// באיזו מערכת המתקשר כבר רשום לצינתוקים (הרישום תקף רק במערכת שבה נעשה). null = באף אחת
export async function registeredSystem(phone, preferSys = '', preferToken) {
  if (await isRegistered(phone, preferSys, preferToken)) return preferSys;
  await ensure();
  const [row] = await sql`select sys from tz_registered where phone = ${phone} order by created_at desc limit 1`;
  return row ? row.sys : null;
}
export async function markRegistered(phone, sys = '') {
  await ensure();
  await sql`insert into tz_registered (phone, sys) values (${phone}, ${sys}) on conflict do nothing`;
}
// תזכורת שצונתקה בשעה וחצי האחרונות ועוד לא נשמעה - לפתיחת השיחה הבאה ("תזכורת: ...")
export async function takeRecent(phone) {
  await ensure();
  const rows = await sql`update reminders set heard = true
    where phone = ${phone} and not heard and last_sent > now() - interval '90 minutes' returning text`;
  return rows.map((r) => r.text);
}

// ---------- ימות ----------
async function yemot(cmd, params) {
  const r = await fetch(API + cmd, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(15000) });
  return r.json().catch(() => ({}));
}
// שלוחת הרישום של המתקשר (נוצרת פעם אחת בכל מערכת). מחזיר את הנתיב שלה
export async function ensureRegExt(token, phone) {
  const id = String(phone).replace(/\D/g, '');
  const path = `/${REG_FOLDER}/${id}`;
  const ini = ['type=tzintuk', `list_tzintuk=${listName(phone)}`, 'tzintuk_end=/1'].join('\n');
  const r = await yemot('UploadTextFile', { token, what: `ivr2:${path}/ext.ini`, contents: ini });
  if (r.responseStatus !== 'OK') throw new Error('יצירת שלוחת רישום לצינתוק נכשלה: ' + JSON.stringify(r).slice(0, 150));
  return path;
}
async function tokenFor(sys) {
  if (!sys) return process.env.YEMOT_TOKEN;
  const [s] = await sql`select did, password from systems where did = ${sys} and status = 'active'`;
  return s ? `${s.did}:${s.password}` : null;
}
async function sendTzintuk(rem) {
  const token = await tokenFor(rem.sys);
  if (!token) throw new Error('המערכת לא פעילה');
  const params = { token, phones: `tzl:${listName(rem.phone)}` };
  if (rem.caller_id) params.callerId = rem.caller_id;
  let r = await yemot('RunTzintuk', params);
  // מספר המתקשר לא מאושר כמזהה - בלי callerId (ברירת המחדל של המערכת)
  if (r.responseStatus !== 'OK' && params.callerId) { delete params.callerId; r = await yemot('RunTzintuk', params); }
  if (r.responseStatus !== 'OK') throw new Error(JSON.stringify(r).slice(0, 200));
  // לתיעוד: מה ימות החזירו (כמה מספרים צונתקו וכו')
  import('./store.js').then((m) => m.logError('reminder-sent', `תזכורת ${rem.id} · ${JSON.stringify(r).slice(0, 300)}`)).catch(() => {});
  return r;
}

async function inCall(phone) {
  const [row] = await sql`select 1 from calls where phone = ${phone} and ended_at is null and started_at > now() - interval '20 minutes'
    union all select 1 from messages where phone = ${phone} and created_at > now() - interval '90 seconds' limit 1`.catch(() => []);
  return !!row;
}

// נקרא כל דקה (טריגר של Cloudflare): שולח את כל מה שהגיע זמנו
export async function runDue() {
  await ensure();
  const due = await sql`select * from reminders where active and at <= now() and at > now() - interval '30 minutes' order by at limit 50`;
  // תזכורות שפוספסו מזמן (השרת לא רץ) - לא שולחים באיחור גדול; יומית מתקדמת, חד-פעמית נסגרת
  await sql`update reminders set at = at + make_interval(days => greatest(1, ceil(extract(epoch from now() - at) / 86400)::int))
    where active and daily and at <= now() - interval '30 minutes'`;
  await sql`update reminders set active = false where active and not daily and at <= now() - interval '30 minutes'`;
  const out = [];
  for (const rem of due) {
    // צינתוק לא מגיע לטלפון שנמצא בשיחה. המתקשר עדיין בקו (למשל קבע תזכורת לעוד 3 דקות ולא ניתק) -
    // מחכים עד שינתק, עד 10 דקות, ואז שולחים בכל מקרה
    if (Date.now() - new Date(rem.at).getTime() < 10 * 60000 && (await inCall(rem.phone))) { out.push({ id: rem.id, waiting: 'בשיחה' }); continue; }
    let err = null;
    try { await sendTzintuk(rem); } catch (e) { err = String(e?.message || e).slice(0, 300); }
    // רשימת הצינתוקים שלו במערכת ריקה = הרישום נמחק. מבטלים את הרישום אצלנו, כדי שבפעם הבאה בוטי יבקש להירשם מחדש
    if (err && /list is empty/i.test(err)) await sql`delete from tz_registered where phone = ${rem.phone} and sys = ${rem.sys || ''}`.catch(() => {});
    if (rem.daily) {
      await sql`update reminders set at = at + interval '1 day', last_sent = now(), heard = ${!!err}, last_error = ${err} where id = ${rem.id}`;
    } else {
      await sql`update reminders set active = false, last_sent = now(), heard = ${!!err}, last_error = ${err} where id = ${rem.id}`;
    }
    out.push({ id: rem.id, ok: !err, error: err || undefined });
  }
  return out;
}
