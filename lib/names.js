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
  // כל שם חדש שהמשתמש הקליט ואישר (או שהמנהל קבע) מוריד את הסימון "שם לא תקין" - גם אם השם יצא זהה לקודם
  if (source !== 'before') await sql`update callers set name_bad = false where phone = ${phone}`;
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
  await ensureRec().catch(() => ensure());
  return sql`select name, source, at, rec_id from caller_names where phone = ${phone} order by at desc, id desc limit 50`
    .catch(() => sql`select name, source, at from caller_names where phone = ${phone} order by at desc, id desc limit 50`);
}

// ---------- הקלטות השמות ----------
// כל הקלטה של שם נשמרת אצלנו (לא תלויה בימות): מקוצצת משקט, עד 12 שניות, בקידוד μ-law (חצי גודל)
let recReady = null;
const ensureRec = () => (recReady ||= ensure()
  .then(() => sql`create table if not exists name_recordings (
    id serial primary key, phone text not null, call_id text, text text, audio bytea not null,
    confirmed boolean not null default false, source text, created_at timestamptz not null default now())`)
  .then(() => sql`create index if not exists name_recordings_phone on name_recordings (phone, created_at desc)`)
  .then(() => sql`alter table caller_names add column if not exists rec_id int`)
  .then(() => sql`alter table name_recordings alter column audio drop not null, add column if not exists audio_path text`)
  .catch((e) => { recReady = null; throw e; }));

function pcm16(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  let off = 12, rate = 8000, fmt = 1, bits = 16, ch = 1;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') { fmt = buf.readUInt16LE(off + 8); ch = buf.readUInt16LE(off + 10); rate = buf.readUInt32LE(off + 12); bits = buf.readUInt16LE(off + 22); }
    if (id === 'data') {
      const d = buf.subarray(off + 8, Math.min(buf.length, off + 8 + len));
      let s;
      if (fmt === 1 && bits === 16) s = new Int16Array(d.buffer.slice(d.byteOffset, d.byteOffset + (d.length & ~1)));
      else if (fmt === 7) s = Int16Array.from(d, ulawDec);
      else if (fmt === 1 && bits === 8) s = Int16Array.from(d, (b) => (b - 128) << 8);
      else return null;
      if (ch === 2) s = s.filter((_, i) => i % 2 === 0);
      return { rate, s };
    }
    off += 8 + len + (len % 2);
  }
  return null;
}
function ulawEnc(x) {
  const BIAS = 0x84, CLIP = 32635;
  let sign = (x >> 8) & 0x80;
  if (sign) x = -x;
  if (x > CLIP) x = CLIP;
  x += BIAS;
  let exp = 7;
  for (let m = 0x4000; (x & m) === 0 && exp > 0; m >>= 1) exp--;
  const man = (x >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | man) & 0xff;
}
function ulawDec(u) {
  u = ~u & 0xff;
  const sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
  let x = ((man << 3) + 0x84) << exp;
  x -= 0x84;
  return sign ? -x : x;
}
const wav16 = (s, rate) => {
  const pcm = Buffer.from(s.buffer, s.byteOffset, s.length * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};
// מחזיר buffer קטן לשמירה: 4 בתים קצב דגימה + μ-law
export function packAudio(buf, maxSec = 12) { return pack(buf, maxSec); }
export function unpackAudio(b) { return unpack(b); }
function pack(buf, maxSec = 12) {
  const p = pcm16(buf);
  if (!p || !p.s.length) return null;
  let { s, rate } = p;
  // קיצוץ שקט בהתחלה ובסוף (חלונות של 20 מ"ש), עם שוליים של 0.3 שנייה
  const win = Math.round(rate * 0.02), pad = Math.round(rate * 0.3);
  const loud = (i) => { let e = 0; for (let j = i; j < Math.min(s.length, i + win); j++) e += Math.abs(s[j]); return e / win > 500; };
  let a = 0, b = s.length;
  while (a < s.length && !loud(a)) a += win;
  while (b > a && !loud(Math.max(0, b - win))) b -= win;
  if (b <= a) { a = 0; b = s.length; }
  s = s.subarray(Math.max(0, a - pad), Math.min(s.length, b + pad, Math.max(0, a - pad) + rate * maxSec));
  const out = Buffer.alloc(4 + s.length);
  out.writeUInt32LE(rate, 0);
  for (let i = 0; i < s.length; i++) out[4 + i] = ulawEnc(s[i]);
  return out;
}
const unpack = (b) => wav16(Int16Array.from(b.subarray(4), ulawDec), b.readUInt32LE(0));

export async function saveNameRecording(phone, callId, buf, text, source = '') {
  if (!hasDb || !buf) return null;
  await ensureRec();
  // ההקלטה נשמרת בשרת ימות; גיבוי דחוס במסד הנתונים רק אם ההעלאה נכשלה
  let path = null, bytes = null;
  try { const { storeAudio } = await import('./audiostore.js'); path = await storeAudio(buf, 'name'); } catch { path = null; }
  if (!path) { bytes = pack(buf); if (!bytes) return null; }
  const [r] = await sql`insert into name_recordings (phone, call_id, text, audio, audio_path, source)
    values (${phone}, ${callId}, ${String(text || '').slice(0, 120)}, ${bytes}, ${path}, ${source}) returning id`;
  sql`delete from name_recordings where not confirmed and created_at < now() - interval '30 days'`.catch(() => {});
  return r.id;
}
// השם אושר: מסמנים את ההקלטה ומקשרים אותה לשורה האחרונה ביומן השמות
export async function confirmNameRecording(id, phone) {
  if (!hasDb || !id) return;
  await ensureRec();
  await sql`update name_recordings set confirmed = true where id = ${id} and phone = ${phone}`;
  await sql`update caller_names set rec_id = ${id} where id = (select max(id) from caller_names where phone = ${phone})`;
}
export async function nameRecordings(phone) {
  if (!hasDb) return [];
  await ensureRec();
  return sql`select id, text, confirmed, source, created_at, octet_length(audio) as size from name_recordings where phone = ${phone} order by id desc limit 30`;
}
export async function nameRecordingWav(id) {
  if (!hasDb) return null;
  await ensureRec();
  const [r] = await sql`select audio, audio_path from name_recordings where id = ${Number(id)}`;
  if (!r) return null;
  if (r.audio_path) { const { fetchAudioResponse } = await import('./audiostore.js'); const resp = await fetchAudioResponse(r.audio_path); return resp ? { stream: resp.body } : null; }
  return r.audio ? { wav: unpack(Buffer.from(r.audio)) } : null;
}
