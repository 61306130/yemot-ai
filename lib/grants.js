// שאלות נוספות למשתמש, לא קבועות (המגבלה הקבועה נשארת בכרטיס המשתמש):
// daily - עוד X שאלות בכל יום, למשך N ימים (יום אחד = היום בלבד)
// once  - חבילה חד פעמית של X שאלות, שנגמרת כשמשתמשים בה (אפשר גם עם תפוגה)
import { hasDb, sql } from './db.js';

let ready = null;
const ensure = () => (ready ||= sql`create table if not exists bonus_grants (
    id serial primary key, phone text not null, kind text not null, amount int not null,
    until timestamptz, used int not null default 0, note text, active boolean not null default true,
    created_at timestamptz not null default now())`
  .then(() => sql`create index if not exists bonus_grants_phone on bonus_grants (phone)`)
  .catch((e) => { ready = null; throw e; }));

const norm = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  return /^0\d{8,9}$/.test(d) ? d : null;
};

export async function grantQuestions({ phone, kind = 'daily', amount, days = 1, note = '' }) {
  if (!hasDb) throw new Error('אין מסד נתונים');
  await ensure();
  const ph = norm(phone);
  if (!ph) throw new Error('מספר טלפון לא תקין');
  const n = Math.round(Number(amount));
  if (!(n > 0 && n <= 1000)) throw new Error('מספר השאלות צריך להיות בין 1 ל-1000');
  const d = Math.round(Number(days)) || 0;
  if (kind === 'daily' && !(d >= 1 && d <= 365)) throw new Error('מספר הימים צריך להיות בין 1 ל-365');
  if (!['daily', 'once'].includes(kind)) throw new Error('סוג לא מוכר');
  // סוף היום (שעון ישראל) בעוד d ימים. לחבילה: תפוגה רק אם נבחרו ימים
  const [r] = kind === 'daily' || d > 0
    ? await sql`insert into bonus_grants (phone, kind, amount, until, note)
        values (${ph}, ${kind}, ${n}, ((now() at time zone 'Asia/Jerusalem')::date + ${d}::int) at time zone 'Asia/Jerusalem', ${String(note || '').slice(0, 120)}) returning *`
    : await sql`insert into bonus_grants (phone, kind, amount, note) values (${ph}, ${kind}, ${n}, ${String(note || '').slice(0, 120)}) returning *`;
  return r;
}

// כמה נוסף היום: daily (נוסף למגבלה של היום) ו-pool (שאלות שנשארו בחבילות)
export async function bonusToday(phone) {
  if (!hasDb || !phone) return { daily: 0, pool: 0 };
  try {
    await ensure();
    const [r] = await sql`select
        coalesce(sum(amount) filter (where kind = 'daily'), 0)::int as daily,
        coalesce(sum(amount - used) filter (where kind = 'once'), 0)::int as pool
      from bonus_grants where phone = ${phone} and active and (until is null or until > now())
        and (kind <> 'once' or used < amount)`;
    return { daily: r.daily, pool: r.pool };
  } catch { return { daily: 0, pool: 0 }; }
}

// שאלה אחת מהחבילה (הוותיקה קודם)
export async function usePool(phone) {
  await ensure();
  await sql`update bonus_grants set used = used + 1 where id = (
      select id from bonus_grants where phone = ${phone} and kind = 'once' and active and used < amount and (until is null or until > now())
      order by created_at limit 1)`;
}

export async function listGrants(phone) {
  if (!hasDb) return [];
  await ensure();
  return sql`select *, (active and (until is null or until > now()) and (kind <> 'once' or used < amount)) as live
    from bonus_grants where phone = ${norm(phone) || phone} order by id desc limit 30`;
}
export async function cancelGrant(id) {
  await ensure();
  await sql`update bonus_grants set active = false where id = ${Number(id)}`;
}

// תיאור במילים (לטלפון ולאתר)
export function grantText({ kind, amount, days }) {
  if (kind === 'once') return `חבילה של ${amount} שאלות נוספות${Number(days) > 0 ? `, בתוקף ל-${days} ימים` : ''}`;
  return Number(days) === 1 ? `עוד ${amount} שאלות להיום` : `עוד ${amount} שאלות בכל יום, למשך ${days} ימים`;
}
