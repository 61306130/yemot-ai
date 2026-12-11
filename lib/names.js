// היסטוריית שמות של כל מתקשר: כל שינוי שם נשמר (מי שינה ומתי)
import { hasDb, sql } from './db.js';

let ready = null;
const ensure = () => (ready ||= sql`create table if not exists caller_names (
    id serial primary key, phone text not null, name text, source text not null default '', at timestamptz not null default now())`
  .then(() => sql`create index if not exists caller_names_phone on caller_names (phone, at desc)`)
  .catch((e) => { ready = null; throw e; }));

export const NAME_SOURCES = { first: 'רישום ראשון', self: 'המשתמש שינה בשיחה', admin: 'מנהל באתר', phone_admin: 'מנהל בטלפון', before: 'השם הקודם' };

// שומר שם חדש בכרטיס ובהיסטוריה. אם זו הפעם הראשונה בהיסטוריה - שומר גם את השם הקודם
export async function setCallerName(phone, name, source = 'admin') {
  if (!hasDb) return;
  await ensure();
  const clean = String(name || '').trim().slice(0, 80) || null;
  const [cur] = await sql`select name from callers where phone = ${phone}`;
  if (cur && (cur.name || null) === clean) return;
  const [{ c }] = await sql`select count(*)::int as c from caller_names where phone = ${phone}`;
  if (!c && cur?.name) await sql`insert into caller_names (phone, name, source, at) values (${phone}, ${cur.name}, 'before', now() - interval '1 second')`;
  await sql`update callers set name = ${clean} where phone = ${phone}`;
  await sql`insert into caller_names (phone, name, source) values (${phone}, ${clean}, ${source})`;
}

export async function nameHistory(phone) {
  if (!hasDb) return [];
  await ensure();
  return sql`select name, source, at from caller_names where phone = ${phone} order by at desc, id desc limit 50`;
}
