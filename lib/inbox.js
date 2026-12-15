// שלוחה 0 - הודעות להנהלה. בכל מערכת (הראשית ומערכות המשתמשים).
// ההקלטה יורדת מהמערכת שבה הושארה, נשמרת אצלנו, ומיד נמחקת מאותה מערכת - כך שבעל מערכת לא יכול לשמוע אותה.
// ההנהלה שומעת אותה רק דרך השרת: באתר, או בשלוחת הניהול (7) במערכת הראשית - שם הקובץ עולה זמנית ונמחק.
import { hasDb, sql } from './db.js';
import { packAudio, unpackAudio } from './names.js';
import { storeAudio, fetchAudioResponse, audioRef, deleteAudio } from './audiostore.js';

let ready = null;
const ensure = () => (ready ||= sql`create table if not exists inbox_messages (
    id serial primary key, phone text, system_did text, audio bytea, seconds real,
    transcript text, heard boolean not null default false, created_at timestamptz not null default now())`
  .then(() => sql`create index if not exists inbox_messages_at on inbox_messages (created_at desc)`)
  // audio_path = ההקלטה נשמרת בשרת ימות (ברירת המחדל החדשה); audio (bytea) נשאר לתאימות לרשומות ישנות
  .then(() => sql`alter table inbox_messages alter column audio drop not null, add column if not exists audio_path text`)
  .catch((e) => { ready = null; throw e; }));

export const INBOX_INTRO = 'הגעתם לתיבת ההודעות של הנהלת בוטי. כאן אפשר להשאיר להנהלה הודעה, הצעה, בקשה או תגובה. ' +
  'ההודעה מגיעה ישירות להנהלה בלבד. דברו אחרי הצליל, ובסיום הקישו סולמית.';
export const INBOX_THANKS = 'ההודעה התקבלה ונשלחה להנהלה. תודה רבה!';

// הקלטה ארוכה (עד 3 דקות) לתיבת ההודעות
export function inboxRecord(msgs, name) {
  const ops = [name, 'no', 'record', '', '', 'no', 'yes', 'no', '2', '180'];
  return `read=${[].concat(msgs).filter(Boolean).join('.')}=${ops.join(',')}`;
}

export async function saveInboxMessage({ phone, did, wav }) {
  await ensure();
  const packed = packAudio(wav, 180); // רק כדי לדעת את משך ההקלטה
  const seconds = packed ? (packed.length - 4) / packed.readUInt32LE(0) : null;
  // ההקלטה נשמרת בשרת ימות; אם זה נכשל - כגיבוי נשמרת דחוסה במסד הנתונים
  let path = null, bytes = null;
  try { path = await storeAudio(wav, 'inbox'); } catch { path = null; }
  if (!path) { if (!packed) throw new Error('ההקלטה ריקה'); bytes = packed; }
  const [r] = await sql`insert into inbox_messages (phone, system_did, audio, audio_path, seconds)
    values (${phone || null}, ${did || null}, ${bytes}, ${path}, ${seconds}) returning id`;
  return r.id;
}
export async function setInboxTranscript(id, text) {
  await ensure();
  await sql`update inbox_messages set transcript = ${String(text || '').slice(0, 2000)} where id = ${id}`;
}

export async function listInbox({ limit = 100 } = {}) {
  if (!hasDb) return [];
  await ensure();
  return sql`select m.id, m.phone, m.system_did, m.seconds, m.transcript, m.heard, m.created_at,
      c.name, s.owner_name as system_owner
    from inbox_messages m left join callers c on c.phone = m.phone left join systems s on s.did = m.system_did
    order by m.heard, m.created_at desc limit ${limit}`
    .catch(() => sql`select id, phone, system_did, seconds, transcript, heard, created_at, null as name, null as system_owner
      from inbox_messages order by heard, created_at desc limit ${limit}`);
}
export async function inboxCounts() {
  if (!hasDb) return { total: 0, unheard: 0 };
  await ensure();
  const [r] = await sql`select count(*)::int as total, count(*) filter (where not heard)::int as unheard from inbox_messages`;
  return r;
}
// השמעה באתר: Response לזרימה (מהשרת), או bytes מרשומה ישנה
export async function inboxAudio(id) {
  await ensure();
  const [r] = await sql`select audio, audio_path from inbox_messages where id = ${Number(id)}`;
  if (!r) return null;
  if (r.audio_path) { const resp = await fetchAudioResponse(r.audio_path); return resp ? { stream: resp.body } : null; }
  return r.audio ? { wav: unpackAudio(Buffer.from(r.audio)) } : null;
}
// הפניה להשמעה בטלפון (למי שנשמר בשרת). לרשומה ישנה אין - מחזיר null
export async function inboxPhoneRef(id) {
  await ensure();
  const [r] = await sql`select audio_path from inbox_messages where id = ${Number(id)}`;
  return r?.audio_path ? audioRef(r.audio_path) : null;
}
export async function markInbox(id, heard = true) {
  await ensure();
  await sql`update inbox_messages set heard = ${!!heard} where id = ${Number(id)}`;
}
export async function deleteInbox(id) {
  await ensure();
  const [r] = await sql`select audio_path from inbox_messages where id = ${Number(id)}`;
  if (r?.audio_path) await deleteAudio(r.audio_path).catch(() => {});
  await sql`delete from inbox_messages where id = ${Number(id)}`;
}
