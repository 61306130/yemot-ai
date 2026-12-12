// היסטוריית שמות של כל מתקשר: כל שינוי שם נשמר (מי שינה ומתי)
import { hasDb, sql } from './db.js';

let ready = null;
const ensure = () => (ready ||= sql`create table if not exists caller_names (
    id serial primary key, phone text not null, name text, source text not null default '', at timestamptz not null default now())`
  .then(() => sql`create index if not exists caller_names_phone on caller_names (phone, at desc)`)
  .then(() => sql`alter table callers add column if not exists name_bad boolean not null default false`)
  .catch((e) => { ready = null; throw e; }));

export const NAME_SOURCES = { first: 'רישום ראשון', self: 'המשתמש שינה בשיחה', fix: 'הקליט מחדש לבקשת המנהל', admin: 'מנהל באתר', phone_admin: 'מנהל בטלפון', before: 'השם הקודם' };

// סימון "השם לא תקין": בשיחה הבאה בוטי יבקש מהמתקשר להקליט שם מלא ואמיתי
export async function markNameBad(phone, on = true) {
  if (!hasDb) return;
  await ensure();
  await sql`update callers set name_bad = ${!!on} where phone = ${phone}`;
}

// שומר שם חדש בכרטיס ובהיסטוריה. אם זו הפעם הראשונה בהיסטוריה - שומר גם את השם הקודם
export async function setCallerName(phone, name, source = 'admin') {
  if (!hasDb) return;
  await ensure();
  const clean = String(name || '').trim().slice(0, 80) || null;
  const [cur] = await sql`select name from callers where phone = ${phone}`;
  if (source === 'fix') await sql`update callers set name_bad = false where phone = ${phone}`;
  if (cur && (cur.name || null) === clean) return;
  const [{ c }] = await sql`select count(*)::int as c from caller_names where phone = ${phone}`;
  if (!c && cur?.name) await sql`insert into caller_names (phone, name, source, at) values (${phone}, ${cur.name}, 'before', now() - interval '1 second')`;
  await sql`update callers set name = ${clean} where phone = ${phone}`;
  await sql`insert into caller_names (phone, name, source) values (${phone}, ${clean}, ${source})`;
}

export async function nameBadOf(phone) {
  if (!hasDb) return false;
  await ensure();
  const [r] = await sql`select name_bad from callers where phone = ${phone}`;
  return !!r?.name_bad;
}

export async function nameHistory(phone) {
  if (!hasDb) return [];
  await ensure();
  return sql`select name, source, at from caller_names where phone = ${phone} order by at desc, id desc limit 50`;
}
