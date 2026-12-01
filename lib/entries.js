// יומן הגעה: לכל שיחה ולכל שירות - איך המתקשר הגיע (איזה מספר חייג, דרך איזו מערכת, איזו שלוחה).
// נשמרים גם כל פרמטרי Api* הגולמיים של ימות, כדי לזהות השתלשלות (העברה ממערכת אחרת וכו').
// + חסימת משתמש בכל השירותים (לא רק בבוטי)
import { hasDb, sql } from './db.js';

let ready;
function table() {
  return (ready ||= sql`create table if not exists call_entries (
    call_id text not null, service text not null, phone text, system_did text, did text, real_did text,
    extension text, raw jsonb, created_at timestamptz not null default now(), primary key (call_id, service));
    create index if not exists call_entries_phone on call_entries (phone, created_at desc);`.catch(async () => {
      await sql`create table if not exists call_entries (
        call_id text not null, service text not null, phone text, system_did text, did text, real_did text,
        extension text, raw jsonb, created_at timestamptz not null default now(), primary key (call_id, service))`;
      await sql`create index if not exists call_entries_phone on call_entries (phone, created_at desc)`;
    }));
}

const serviceOf = (request) => {
  try { return new URL(request.url).pathname.replace(/^\/api\//, '').split('/')[0] || 'other'; } catch { return 'other'; }
};

// נקרא בתחילת כל בקשה. רושם רק את הבקשה הראשונה של כל שיחה בכל שירות
export function trackEntry(p, request, sys = {}, service) {
  if (!hasDb || !p?.ApiCallId) return;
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
