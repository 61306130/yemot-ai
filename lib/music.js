// מנגינת המתנה קצרה בזמן שבוטי חושב.
// המנגינה נוצרת כאן בקוד (צלילים פשוטים - בלי זכויות יוצרים), מועלית פעם אחת לכל מערכת ימות ונשמרת.
import { hasDb, sql } from './db.js';
import { currentToken } from './systems.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const VERSION = 'v3';
const FOLDER = '/9876';
const SR = 8000; // ימות עובדת ב-8kHz

// לופ אנרגטי (128 BPM, 4 תיבות): בס-דראם על כל נקישה, קלאפ, היי-האט פתוח באופבית, בס מתגלגל בשש-עשריות,
// ארפג'ו עולה, ובתיבה האחרונה תופים מתגברים + "רייזר" שעולה למעלה - תחושה שעוד רגע זה מגיע.
function makeWav() {
  const BPM = 128, beat = 60 / BPM, bars = 4, steps = bars * 16, step = beat / 4;
  const total = Math.round(SR * (steps * step + 0.15));
  const out = new Float32Array(total);
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 987;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  const add = (t0, dur, fn) => {
    const st = Math.round(t0 * SR), len = Math.round(dur * SR);
    for (let k = 0; k < len && st + k < total; k++) out[st + k] += fn(k / SR);
  };
  const roots = [45, 41, 48, 43]; // A F C G
  const arps = [[69, 72, 76, 81], [65, 69, 72, 77], [67, 72, 76, 79], [67, 71, 74, 79]];
  for (let i = 0; i < steps; i++) {
    const t0 = i * step, bar = Math.floor(i / 16), s16 = i % 16, last = bar === bars - 1;
    // בס-דראם על כל רבע
    if (s16 % 4 === 0) add(t0, 0.22, (t) => 1.0 * Math.exp(-16 * t) * Math.sin(2 * Math.PI * (50 + 110 * Math.exp(-35 * t)) * t));
    // קלאפ על 2 ו-4; בתיבה האחרונה - תופים מתגברים בשש-עשריות
    if (s16 === 4 || s16 === 12 || (last && s16 >= 8)) {
      const g = last && s16 >= 8 ? 0.35 + 0.08 * (s16 - 8) : 0.6;
      add(t0, 0.14, (t) => g * Math.exp(-28 * t) * (noise() * 0.9 + 0.3 * Math.sin(2 * Math.PI * 210 * t)));
    }
    // היי-האט: סגור בשמיניות, פתוח באופבית
    { let prev = 0; const open = s16 % 4 === 2; if (s16 % 2 === 0) add(t0, open ? 0.12 : 0.04, (t) => { const n = noise(); const hp = n - prev; prev = n; return (open ? 0.22 : 0.12) * Math.exp((open ? -22 : -80) * t) * hp; }); }
    // בס מתגלגל (שש-עשריות, אוקטבות)
    { const f = hz(roots[bar] + (s16 % 2 ? 12 : 0)); add(t0, step * 0.95, (t) => 0.38 * Math.exp(-9 * t) * Math.tanh(3 * Math.sin(2 * Math.PI * f * t))); }
    // ארפג'ו בשש-עשריות, עולה אוקטבה בחצי השני של כל תיבה
    { const ch = arps[bar]; const m = ch[s16 % 4] + (s16 >= 8 ? 12 : 0) + (last && s16 >= 12 ? 5 : 0); const f = hz(m);
      add(t0, 0.13, (t) => 0.2 * Math.exp(-18 * t) * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t) + 0.3 * Math.sin(6 * Math.PI * f * t))); }
  }
  // רייזר בתיבה האחרונה: רעש שמתחזק וצליל שעולה
  { const t0 = 3 * 16 * step, dur = 16 * step; let ph = 0;
    add(t0, dur, (t) => { const x = t / dur; ph += 2 * Math.PI * (300 + 1500 * x * x) / SR; return x * x * (0.25 * noise() + 0.22 * Math.sin(ph)); }); }
  // נרמול + דחיסה (חזק וברור בטלפון)
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const pcm = Buffer.alloc(total * 2);
  for (let k = 0; k < total; k++) {
    const fade = Math.min(1, k / (0.02 * SR), (total - k) / (0.08 * SR));
    const v = Math.tanh((out[k] / peak) * 2.0) * 0.9 * fade;
    pcm.writeInt16LE(Math.round(v * 32767), k * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
export { makeWav as makeHoldWav };

// עוד מנגינות לגיוון. הכול צלילים שנוצרים כאן - בלי זכויות יוצרים.
// bars קובע את אורך הקטע: קצר להמתנה ראשונה (מגיב מהר), ארוך יותר להמתנה ממושכת.
const VARIANTS = [
  // רגועה: מרימבה, דו מז'ור, ארפג'ו עולה, בעיטה רכה
  { bpm: 104, roots: [48, 45, 50, 43], arps: [[72, 76, 79, 84], [69, 72, 76, 81], [74, 78, 81, 86], [67, 71, 74, 79]], tone: 'marimba', drums: 'soft' },
  // פאנקית: פלאק, רה מינור, סינקופות, קלאפ
  { bpm: 112, roots: [38, 46, 43, 41], arps: [[74, 77, 81, 77], [70, 74, 77, 82], [69, 74, 77, 81], [65, 69, 72, 77]], tone: 'pluck', drums: 'full', sync: true },
  // פעמונים: מי מז'ור, צלילים יורדים ועולים, בלי תופים
  { bpm: 92, roots: [40, 47, 45, 48], arps: [[88, 83, 80, 76], [83, 87, 90, 95], [81, 84, 88, 93], [84, 88, 91, 96]], tone: 'bell', drums: 'none' },
  // משחקי מחשב: גל מרובע, לה מינור, מהיר
  { bpm: 140, roots: [45, 43, 48, 41], arps: [[69, 72, 76, 72], [67, 71, 74, 79], [72, 76, 79, 76], [65, 69, 72, 77]], tone: 'square', drums: 'full' },
  // לופ "לו-פיי" נעים: מרימבה רכה, סול מז'ור, גרוב מתון - טוב להמתנה ארוכה
  { bpm: 84, roots: [43, 40, 41, 36], arps: [[79, 83, 86, 83], [76, 79, 83, 79], [77, 81, 84, 81], [72, 76, 79, 76]], tone: 'marimba', drums: 'soft' },
  // מצעד עליז: פלאק בהיר, דו מז'ור, מלודיה קופצת
  { bpm: 120, roots: [48, 53, 50, 55], arps: [[72, 76, 79, 83], [77, 81, 84, 88], [74, 77, 81, 84], [79, 83, 86, 91]], tone: 'pluck', drums: 'full' },
  // חלילן רך: פעמונים, לה מז'ור, נינוח - להמתנה ארוכה
  { bpm: 76, roots: [45, 50, 47, 52], arps: [[81, 85, 88, 85], [86, 90, 93, 90], [83, 87, 90, 87], [88, 91, 95, 91]], tone: 'bell', drums: 'none' },
];
function makeVariantWav(v, bars = 2) {
  const beat = 60 / v.bpm, steps = bars * 16, step = beat / 4;
  const total = Math.round(SR * (steps * step + 0.3));
  const out = new Float32Array(total);
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 4242;
  const noise = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x3fffffff) - 1;
  const add = (t0, dur, fn) => {
    const st = Math.round(t0 * SR), len = Math.round(dur * SR);
    for (let k = 0; k < len && st + k < total; k++) out[st + k] += fn(k / SR);
  };
  const voice = (f) => ({
    marimba: [0.35, (t) => Math.exp(-11 * t) * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(2 * Math.PI * 4 * f * t) * Math.exp(-30 * t))],
    pluck: [0.2, (t) => Math.exp(-14 * t) * Math.tanh(2.5 * Math.sin(2 * Math.PI * f * t))],
    bell: [0.4, (t) => Math.exp(-4 * t) * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * 2.76 * f * t) * Math.exp(-6 * t))],
    square: [0.25, (t) => Math.exp(-6 * t) * (Math.sin(2 * Math.PI * f * t) > 0 ? 0.5 : -0.5)],
  })[v.tone];
  for (let i = 0; i < steps; i++) {
    const t0 = i * step, bar = Math.floor(i / 16) % v.roots.length, s16 = i % 16;
    if (v.drums !== 'none' && s16 % 4 === 0) add(t0, 0.2, (t) => (v.drums === 'soft' ? 0.6 : 0.95) * Math.exp(-16 * t) * Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-35 * t)) * t));
    if (v.drums === 'full' && (s16 === 4 || s16 === 12)) add(t0, 0.12, (t) => 0.5 * Math.exp(-28 * t) * noise());
    if (v.drums === 'full' && s16 % 2 === 0) add(t0, 0.03, (t) => 0.1 * Math.exp(-90 * t) * noise());
    // בס על כל רבע (בסינקופה - גם על האופבית)
    if (s16 % 4 === 0 || (v.sync && s16 % 4 === 3)) { const f = hz(v.roots[bar]); add(t0, beat * 0.8, (t) => 0.32 * Math.exp(-5 * t) * Math.tanh(2 * Math.sin(2 * Math.PI * f * t))); }
    // מלודיה בשמיניות
    if (s16 % 2 === 0 && !(v.sync && s16 % 8 === 6)) {
      const m = v.arps[bar][(s16 / 2) % 4] + (s16 >= 8 && v.tone !== 'bell' ? 12 : 0);
      const [g, fn] = voice(hz(m));
      add(t0, v.tone === 'bell' ? 0.6 : 0.25, (t) => g * fn(t));
    }
  }
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  const pcm = Buffer.alloc(total * 2);
  for (let k = 0; k < total; k++) {
    const fade = Math.min(1, k / (0.02 * SR), (total - k) / (0.15 * SR));
    pcm.writeInt16LE(Math.round(Math.tanh((out[k] / peak) * 1.8) * 0.9 * fade * 32767), k * 2);
  }
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
export const HOLD_COUNT = VARIANTS.length + 1;
// בחירת מנגינה לפי מספר סבב ההמתנה:
// סבב 1 - קטע קצר (2 תיבות, ~2.5 שניות) כדי שימות תחזור מהר אם התשובה כבר מוכנה.
// סבב 2 - בינוני (4 תיבות). סבב 3 ואילך - ארוך ורגוע יותר (6 תיבות), כדי לא לחזור שוב ושוב על קטע קצר.
const TIERS = [
  { bars: 2, pool: [4, 6, 1] },   // סבב 1: קצר וקאצ'י (square, מצעד, pluck-funk) ~3.5-4.5 שניות
  { bars: 2, pool: [0, 5, 2] },   // סבב 2: מלודיה אחרת (מרימבה, לו-פיי, פעמונים)
  { bars: 3, pool: [6, 4, 7] },   // סבב 3+: מעט ארוך יותר (מצעד, square, חלילן) - עדיין קצר כדי להגיב מהר
];
function pickTier(round, seed = Math.floor(Math.random() * 1e6)) {
  const t = TIERS[Math.min(round, TIERS.length) - 1] || TIERS[0];
  const idx = t.pool[seed % t.pool.length];
  return { idx, bars: t.bars };
}
const wavOf = (idx, bars) => (idx === 0 ? makeWav() : makeVariantWav(VARIANTS[idx - 1], bars || 2));

const mem = globalThis.__holdMusic || (globalThis.__holdMusic = new Map());
const numName = (s) => {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 1e10;
  return String(h).padStart(10, '0');
};

// ===================== מנגינה רציפה (קובץ ארוך שהמשתמש העלה, מחולק לקטעים) =====================
// הקובץ assets/hold.wav (8kHz מונו 16-ביט) נחתך לקטעים של SEG_SEC שניות. המתקשר "ממשיך מאיפה שעצר"
// (מיקום נשמר פר-מתקשר, גם בין המתנות וגם בין שיחות) - כלופ אינסופי, בלי להתחיל מההתחלה כל פעם.
const HOLD_VERSION = 'h1';
const SEG_SEC = Number(process.env.HOLD_SEG_SEC) || 5;
// מנגינות רציפות לתורנות: מסיימים את הראשונה לגמרי, עוברים לשנייה, וחוזר חלילה (המיקום נשמר פר-מתקשר).
const TRACK_FILES = ['assets/hold.wav', 'assets/hold2.wav'];
export const holdTrackCount = () => TRACK_FILES.length;
const _srcs = [];
function loadSrc(track = 0) {
  const t = ((track | 0) % TRACK_FILES.length + TRACK_FILES.length) % TRACK_FILES.length;
  if (_srcs[t]) return _srcs[t];
  const b = readFileSync(join(process.cwd(), TRACK_FILES[t]));
  let off = 12, dataOff = 44, dataSize = b.length - 44;
  while (off + 8 <= b.length) {
    const id = b.toString('ascii', off, off + 4), sz = b.readUInt32LE(off + 4);
    if (id === 'data') { dataOff = off + 8; dataSize = sz; break; }
    off += 8 + sz + (sz % 2);
  }
  const sr = b.readUInt32LE(24), ch = b.readUInt16LE(22), bits = b.readUInt16LE(34);
  const bps = sr * ch * (bits / 8);
  const src = { src: b, dataStart: dataOff, dataSize, bps, segs: Math.max(1, Math.ceil(dataSize / (bps * SEG_SEC))) };
  _srcs[t] = src;
  return src;
}
function wavSegment(idx, track = 0) {
  const s = loadSrc(track);
  const segBytes = s.bps * SEG_SEC;
  const start = s.dataStart + (((idx % s.segs) + s.segs) % s.segs) * segBytes;
  let pcm = s.src.subarray(start, Math.min(start + segBytes, s.dataStart + s.dataSize));
  if (pcm.length % 2) pcm = pcm.subarray(0, pcm.length - 1); // יישור לדגימה שלמה
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(8000, 24); h.writeUInt32LE(16000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
export function holdSegmentCount(track = 0) { try { return loadSrc(track).segs; } catch { return 1; } }
// מחזיר הפניה לקטע idx של מנגינה track הרציפה, במערכת הנוכחית. מעלה לימות פעם אחת (עצלני) ושומר במטמון.
export async function holdSegment(idx, token = currentToken() || process.env.YEMOT_TOKEN, track = 0) {
  if (!token) return null;
  const sys = String(token).split(':')[0];
  const s = loadSrc(track);
  const i = (((idx | 0) % s.segs) + s.segs) % s.segs;
  const key = `holdseg|${HOLD_VERSION}|${SEG_SEC}|t${track}|${i}|${sys}`;
  if (mem.has(key)) return mem.get(key);
  if (hasDb) { const [row] = await sql`select file from voice_cache where key = ${key}`.catch(() => []); if (row?.file) { mem.set(key, row.file); return row.file; } }
  const name = numName(key);
  const form = new FormData();
  form.append('token', token);
  form.append('path', `ivr2:${FOLDER}/${name}.wav`);
  form.append('convertAudio', '1');
  form.append('file', new Blob([wavSegment(i, track)], { type: 'audio/wav' }), `${name}.wav`);
  const res = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: form, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (data.responseStatus !== 'OK') throw new Error('העלאת קטע מנגינה נכשלה: ' + JSON.stringify(data).slice(0, 120));
  const ref = `f-${FOLDER}/${name}`;
  mem.set(key, ref);
  if (hasDb) {
    await sql`insert into voice_cache (key, file) values (${key}, ${ref}) on conflict (key) do update set file = excluded.file`.catch(() => {});
    await sql`insert into voice_files (name, sys) values (${name}, ${sys}) on conflict (name, sys) do update set created_at = now()`.catch(() => {});
  }
  return ref;
}

// מחזיר הפניה לקובץ (f-/9876/...) במערכת של הבקשה הנוכחית.
// round = סבב ההמתנה (1,2,3...) - קובע אורך וסגנון. בלי round - מנגינה אקראית קצרה.
export async function holdMusic(token = currentToken() || process.env.YEMOT_TOKEN, opts = {}) {
  if (!token) return null;
  const sys = String(token).split(':')[0];
  const round = opts.round || 1;
  const { idx, bars } = pickTier(round, opts.seed ?? Math.floor(Math.random() * 1e6));
  const key = `music|${VERSION}-${idx}b${bars}|${sys}`;
  if (mem.has(key)) return mem.get(key);
  if (hasDb) {
    const [row] = await sql`select file from voice_cache where key = ${key}`.catch(() => []);
    if (row?.file) { mem.set(key, row.file); return row.file; }
  }
  const name = numName(key);
  const form = new FormData();
  form.append('token', token);
  form.append('path', `ivr2:${FOLDER}/${name}.wav`);
  form.append('convertAudio', '1');
  form.append('file', new Blob([wavOf(idx, bars)], { type: 'audio/wav' }), `${name}.wav`);
  const res = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: form, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (data.responseStatus !== 'OK') throw new Error('העלאת מנגינה נכשלה: ' + JSON.stringify(data).slice(0, 150));
  const ref = `f-${FOLDER}/${name}`;
  mem.set(key, ref);
  if (hasDb) {
    await sql`insert into voice_cache (key, file) values (${key}, ${ref}) on conflict (key) do update set file = excluded.file`.catch(() => {});
    // שלא יימחק בניקוי הלילי
    await sql`insert into voice_files (name, sys) values (${name}, ${sys}) on conflict (name, sys) do update set created_at = now()`.catch(() => {});
  }
  return ref;
}
