// יומן הגעה: לכל שיחה ולכל שירות - איך המתקשר הגיע (איזה מספר חייג, דרך איזו מערכת, איזו שלוחה).
// נשמרים גם כל פרמטרי Api* הגולמיים של ימות, כדי לזהות השתלשלות (העברה ממערכת אחרת וכו').
// + חסימת משתמש בכל השירותים (לא רק בבוטי)
import { hasDb, sql } from './db.js';

let ready;
function table() {
  return (ready ||= sql`create table if not exists call_entries (
    call_id text not null, service text not null, phone text, system_did text, did text, real_did text,
    extension text, raw jsonb, created_at timestamptz not null default now(), primary key (call_id, service));
    create index if not exists call_entries_phone on call_entries (phone, created_at desc);
    create index if not exists call_entries_system on call_entries (system_did, created_at desc);
    create index if not exists call_entries_created on call_entries (created_at desc);`.catch(async () => {
      await sql`create table if not exists call_entries (
        call_id text not null, service text not null, phone text, system_did text, did text, real_did text,
        extension text, raw jsonb, created_at timestamptz not null default now(), primary key (call_id, service))`;
      await sql`create index if not exists call_entries_phone on call_entries (phone, created_at desc)`;
      await sql`create index if not exists call_entries_system on call_entries (system_did, created_at desc)`;
      await sql`create index if not exists call_entries_created on call_entries (created_at desc)`;
    }));
}

const serviceOf = (request) => {
  try { return new URL(request.url).pathname.replace(/^\/api\//, '').split('/')[0] || 'other'; } catch { return 'other'; }
};

// ---------- מי בקו עכשיו ----------
// כל בקשה מעדכנת את השיחה: באיזה שירות היא עכשיו, דרך איזו מערכת, ומתי הייתה פעילות אחרונה. ניתוק מסמן סיום
let liveReady;
const liveTable = () => (liveReady ||= sql`create table if not exists live_calls (
  call_id text primary key, phone text, system_did text, service text, step text,
  started_at timestamptz not null default now(), last_at timestamptz not null default now(), ended_at timestamptz)`
  .catch((e) => { liveReady = null; throw e; }));

function stepOf(service, p) {
  const keys = Object.keys(p);
  const count = (re) => keys.filter((k) => re.test(k)).length;
  if (service === 'yemot') {
    const n = count(/^rec\d+$/);
    return n ? `שאלה ${n + 1}` : 'תחילת שיחה';
  }
  if (service === 'search') return 'חיפוש עסק';
  return '';
}
export function touchLive(p, sys = {}, service) {
  if (!hasDb || !p?.ApiCallId) return;
  if (p.hangup === 'yes') return liveEnd(p);
  const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : null;
  const step = stepOf(service, p);
  liveTable()
    .then(() => sql`insert into live_calls (call_id, phone, system_did, service, step)
      values (${p.ApiCallId}, ${phone}, ${sys?.did || null}, ${service}, ${step})
      on conflict (call_id) do update set service = excluded.service, step = excluded.step, last_at = now(), ended_at = null,
        system_did = coalesce(excluded.system_did, live_calls.system_did)`)
    .catch(() => {});
}
export function liveEnd(p) {
  if (!hasDb || !p?.ApiCallId) return;
  liveTable().then(() => sql`update live_calls set ended_at = now() where call_id = ${p.ApiCallId}`).catch(() => {});
}
// השיחות הפעילות: פעילות ב-6 הדקות האחרונות ולא נותקו
export async function liveNow() {
  if (!hasDb) return [];
  await liveTable();
  sql`delete from live_calls where last_at < now() - interval '2 days'`.catch(() => {});
  return sql`select l.call_id, l.phone, l.system_did, l.service, l.step, l.started_at, l.last_at,
      c.name, s.owner_name as system_owner,
      (select m.text from messages m where m.call_id = l.call_id and m.role = 'user' order by m.created_at desc limit 1) as last_q,
      (select count(*)::int from messages m where m.call_id = l.call_id and m.role = 'user') as questions
    from live_calls l
    left join callers c on c.phone = l.phone
    left join systems s on s.did = l.system_did
    where l.ended_at is null and l.last_at > now() - interval '6 minutes'
    order by l.started_at desc limit 200`.catch(() => sql`select l.*, null as name, null as system_owner, null as last_q, 0 as questions
    from live_calls l where l.ended_at is null and l.last_at > now() - interval '6 minutes' order by l.started_at desc limit 200`);
}

// נקרא בתחילת כל בקשה. רושם רק את הבקשה הראשונה של כל שיחה בכל שירות
export function trackEntry(p, request, sys = {}, service) {
  if (!hasDb || !p?.ApiCallId) return;
  touchLive(p, sys, service || serviceOf(request));
  const fresh = !Object.keys(p).some((k) => /^[a-z]{1,3}\d+$/i.test(k));
  if (!fresh || p.hangup === 'yes') return;
  const raw = Object.fromEntries(Object.entries(p).filter(([k]) => /^Api/i.test(k) && !/token|pass/i.test(k)));
  const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : null;
  table()
    .then(() => sql`insert into call_entries (call_id, service, phone, system_did, did, real_did, extension, raw)
      values (${p.ApiCallId}, ${service || serviceOf(request)}, ${phone}, ${sys?.did || null}, ${p.ApiDID || null},
        ${p.ApiRealDID || null}, ${p.ApiExtension || null}, ${JSON.stringify(raw)})
      on conflict (call_id, service) do nothing`)
    .catch((e) => console.error('יומן הגעה:', String(e.message).slice(0, 150)));
}

// מסלול ההגעה של מתקשר (לכרטיס המשתמש)
export async function entriesOf(phone, limit = 40) {
  if (!hasDb) return [];
  await table();
  return sql`select e.call_id, e.service, e.system_did, e.did, e.real_did, e.extension, e.raw, e.created_at,
      s.owner_name as system_owner, s.owner_phone as system_owner_phone
    from call_entries e left join systems s on s.did = e.system_did
    where e.phone = ${phone} order by e.created_at desc limit ${limit}`.catch(() =>
    sql`select call_id, service, system_did, did, real_did, extension, raw, created_at from call_entries
      where phone = ${phone} order by created_at desc limit ${limit}`);
}

// חסימה בכל השירותים. מטמון קצר בזיכרון
const bcache = globalThis.__blockCache || (globalThis.__blockCache = new Map());
export async function isBlocked(phone) {
  if (!hasDb || !phone || !/^\d{5,}$/.test(phone)) return false;
  const hit = bcache.get(phone);
  if (hit && Date.now() - hit.at < 60000) return hit.v;
  const [r] = await sql`select blocked from callers where phone = ${phone}`.catch(() => []);
  const v = !!r?.blocked;
  bcache.set(phone, { at: Date.now(), v });
  return v;
}
export const BLOCKED_REPLY = 'id_list_message=t-הגישה לשירות חסומה&go_to_folder=hangup';

// שימוש בכל שירות (שלוחה) ב-X הימים האחרונים - מיומן ההגעה
export async function serviceStats(days = 7) {
  if (!hasDb) return [];
  await table();
  return sql`select service, count(*)::int as calls, count(distinct phone)::int as people,
      count(*) filter (where system_did is not null)::int as via_systems
    from call_entries where created_at > now() - make_interval(days => ${days})
    group by 1 order by 2 desc`;
}
