// הודעות שבוטי חסם (סינון תוכן): נשמרות לתקופה מוגבלת לניטור, ואז נמחקות אוטומטית (ראו lib/cleanup.js).
import { sql, hasDb } from './db.js';

let ready;
const ensure = () => (hasDb
  ? (ready ||= sql`create table if not exists blocked_messages (
      id serial primary key, phone text, text text, cat text, audio text,
      created_at timestamptz not null default now())`)
  : Promise.resolve());

// audio = "<מספר מערכת>|<נתיב>" של הקלטת השאלה בימות (כמו ב-messages), להשמעה באתר
export async function saveBlocked({ phone, text, cat, audio }) {
  if (!hasDb) return;
  await ensure();
  await sql`insert into blocked_messages (phone, text, cat, audio)
    values (${phone || ''}, ${String(text || '').slice(0, 500)}, ${cat || ''}, ${audio || null})`.catch(() => {});
}

export async function listBlocked(limit = 100) {
  if (!hasDb) return [];
  await ensure();
  return sql`select b.id, b.phone, b.text, b.cat, b.audio, b.created_at, coalesce(c.name, '') as name
    from blocked_messages b left join callers c on c.phone = b.phone
    order by b.id desc limit ${Math.min(300, Number(limit) || 100)}`;
}

export async function blockedAudioRef(id) {
  if (!hasDb) return null;
  await ensure();
  const [r] = await sql`select audio from blocked_messages where id = ${Number(id)}`;
  return r?.audio || null;
}

export async function deleteBlocked(id) {
  if (!hasDb) return;
  await ensure();
  await sql`delete from blocked_messages where id = ${Number(id)}`.catch(() => {});
}

export async function cleanupBlocked(days = 30) {
  if (!hasDb) return 0;
  await ensure();
  const r = await sql`delete from blocked_messages where created_at < now() - make_interval(days => ${days})`.catch(() => ({ count: 0 }));
  return r.count || 0;
}
