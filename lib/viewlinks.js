// קישורי צפייה חד-פעמיים לאתר הניהול: https://<קוד של 20 תווים>.fixapp.site
// הקישור נפתח פעם אחת בלבד (עד 24 שעות מהיצירה), ונותן שעה של צפייה בלי אפשרות לשנות כלום.
import { randomBytes, createHash } from 'node:crypto';
import { hasDb, sql } from './db.js';

export const VIEW_DOMAIN = 'fixapp.site';
const OPEN_WITHIN_H = 24;
const SESSION_MIN = 60;
const hash = (s) => createHash('sha256').update(String(s)).digest('hex');

let ready;
function table() {
  return (ready ||= sql`create table if not exists view_links (
    token_hash text primary key, hint text not null, note text, created_at timestamptz not null default now(),
    opened_at timestamptz, session_hash text, session_until timestamptz, revoked boolean not null default false)`);
}

function code(n) {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return [...randomBytes(n)].map((b) => abc[b % abc.length]).join('');
}

export async function createViewLink(note = '') {
  if (!hasDb) throw new Error('אין מסד נתונים');
  await table();
  const token = code(20);
  await sql`insert into view_links (token_hash, hint, note) values (${hash(token)}, ${token.slice(0, 4)}, ${String(note).slice(0, 80)})`;
  return { url: `https://${token}.${VIEW_DOMAIN}/`, openWithinHours: OPEN_WITHIN_H, minutes: SESSION_MIN };
}

export async function listViewLinks() {
  if (!hasDb) return [];
  await table();
  const rows = await sql`select hint, note, created_at, opened_at, session_until, revoked from view_links order by created_at desc limit 30`;
  const now = Date.now();
  return rows.map((r) => ({
    id: r.hint + '|' + new Date(r.created_at).getTime(), hint: r.hint, note: r.note, created_at: r.created_at, opened_at: r.opened_at, session_until: r.session_until,
    status: r.revoked ? 'revoked'
      : r.opened_at ? (new Date(r.session_until).getTime() > now ? 'active' : 'ended')
      : (now - new Date(r.created_at).getTime() > OPEN_WITHIN_H * 3600e3 ? 'expired' : 'waiting'),
  }));
}

export async function revokeViewLink(id) {
  await table();
  const [hint, t] = String(id).split('|');
  await sql`update view_links set revoked = true where hint = ${hint} and abs(extract(epoch from created_at) * 1000 - ${Number(t)}) < 2`;
}

// פתיחת הקישור (פעם אחת): מחזיר מפתח צפייה לשעה + השם (note) שהוזן ביצירה
export async function openViewLink(token) {
  if (!/^[a-z0-9]{20}$/.test(String(token || ''))) return null;
  await table();
  const session = code(32);
  const until = new Date(Date.now() + SESSION_MIN * 60e3);
  const [r] = await sql`update view_links set opened_at = now(), session_hash = ${hash(session)}, session_until = ${until}
    where token_hash = ${hash(token)} and opened_at is null and not revoked and created_at > now() - make_interval(hours => ${OPEN_WITHIN_H})
    returning session_until, note`;
  return r ? { session, until: r.session_until, note: r.note || '' } : null;
}

export async function checkViewSession(token, session) {
  if (!token || !session) return null;
  await table();
  const [r] = await sql`select session_until, note from view_links where token_hash = ${hash(token)} and session_hash = ${hash(session)}
    and not revoked and session_until > now()`;
  return r ? { until: r.session_until, note: r.note || '' } : null;
}

// מסתיר טוקנים, מפתחות וכתובות נסתרות מהצופה. סיסמאות המערכות שנפתחו - כן מוצגות (לבקשת שמעיה)
const SECRET = /(token|secret|api_?key|prefix|prefixes)$/i;
export function redact(v, k = '') {
  if (k && SECRET.test(k)) return v == null || v === '' ? v : '••••••';
  if (Array.isArray(v)) return v.map((x) => redact(x));
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, redact(vv, kk)]));
  return v;
}
