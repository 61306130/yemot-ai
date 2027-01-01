// קול טבעי: הופך טקסט לשמע בקול עברי של מיקרוסופט (דרך שירות ההקראה של דפדפן Edge),
// מעלה את הקובץ לימות ומחזיר הודעת f- להשמעה.
// זה שירות לא רשמי - אם הוא נכשל, חוזרים אוטומטית להקראה הרגילה של ימות (t-).
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { createHash } from 'node:crypto';
import { currentToken } from './systems.js';
import { spawn } from 'node:child_process';
// ffmpeg הוסר: הוא הוסיף 77MB לכל פונקציה בשרת ומילא את נפח האחסון של Vercel. Chirp ו-Edge משנים מהירות בעצמם
const ffmpegPath = null;
import { hasDb, sql, ensureSchema } from './db.js';
import { getSettings } from './store.js';
import { googleAuthHeaders, hasServiceAccount } from './gauth.js';
import { bg } from './bg.js';
import { speakable, speakablePlain } from './hebnum.js';
import { nakdan, stripNiqqud } from './nakdan.js';
import { reserveCredit, releaseCredit, creditOn, creditStatus, PRICE } from './credit.js';

const DEFAULT_VOICE = process.env.VOICE_NAME || 'he-IL-AvriNeural'; // קול גבר. אחרים: he-IL-HilaNeural (אישה), google (Google Translate)
const FALLBACK_VOICE = 'he-IL-AvriNeural'; // קול גיבוי כשגוגל לא עובד
const FOLDER = process.env.VOICE_FOLDER || '/9876'; // תיקייה בימות לקבצי הקול
const DISABLED = process.env.VOICE_OFF === '1';

// אם השירות נכשל כמה פעמים ברצף - מפסיקים לנסות ל-10 דקות, כדי לא לעכב שיחות
const state = globalThis.__voiceState || (globalThis.__voiceState = { fails: 0, pauseUntil: 0 });
const memCache = globalThis.__voiceMem || (globalThis.__voiceMem = new Map());

// הקראה רגילה של ימות: בלי . - " ' & | = , בטקסט; כל משפט הודעה נפרדת
// קטעים באנגלית באמצע תשובה בעברית מסומנים <en>...</en> (ה-AI מסמן). כאן מורידים את הסימון
export const stripLangTags = (t) => String(t || '').replace(/<\/?en>/gi, '');
export function plainTts(text) {
  const parts = stripLangTags(text)
    .replace(/[\u0591-\u05C7]/g, '') // בלי ניקוד - ההקראה של ימות לא בנויה לזה
    .replace(/(\d{1,2}):(\d{2})/g, '$1 $2') // שעות: 14:30 -> 14 30
    .replace(/(\d)\.(\d)/g, '$1 נקודה $2')
    .replace(/[*#_`~>\[\]()]/g, ' ')
    .split(/[.!?\n:]+/)
    .map((s) => s.replace(/[.\-"'&|=,]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return parts.length ? parts.map((p) => 't-' + p).join('.') : 't-';
}

function digits(str, len) {
  const hex = createHash('sha1').update(String(str)).digest('hex').slice(0, 15);
  return (BigInt('0x' + hex) % 10n ** BigInt(len)).toString().padStart(len, '0');
}

function cleanForSpeech(text) {
  return String(text)
    .replace(/בוטי/g, 'בּוֹטִי') // ניקוד השם "בוטי" כדי שה-TTS יהגה אותו נכון (בּוֹטִי), בכל מקום
    .replace(/מעונ/g, 'מְעוּנ') // "מעונן" (ענן) - ניקוד שמכריח הגייה נכונה, אחרת ה-TTS קורא "מאונן"
    .replace(/[*#_`~>\[\]]/g, ' ')
    .replace(/&/g, ' ו ')
    .replace(/</g, ' ')
    .replace(/>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------- הקול של Google Translate ----------
// שירות לא רשמי (כמו בספרייה הפתוחה gTTS): חינם, בלי מפתח. מגבלה של כ-200 תווים לבקשה,
// לכן מחלקים את הטקסט לחלקים ומחברים את קובצי ה-MP3.
export const GOOGLE_VOICE = 'google';

function splitForGoogle(text, max = 190) {
  const out = [];
  const sentences = String(text).split(/(?<=[.!?,:;])\s+/);
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const sen of sentences) {
    if ((cur + ' ' + sen).trim().length <= max) { cur = (cur + ' ' + sen).trim(); continue; }
    push();
    if (sen.length <= max) { cur = sen; continue; }
    for (const w of sen.split(/\s+/)) {
      if ((cur + ' ' + w).trim().length > max) push();
      cur = (cur + ' ' + w).trim();
    }
  }
  push();
  return out;
}

async function googleTts(text, rate = 0) {
  const parts = splitForGoogle(cleanForSpeech(text));
  if (!parts.length) throw new Error('גוגל: טקסט ריק');
  const fetchPart = async (q, i) => {
    const url =
      'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=iw' +
      `&total=${parts.length}&idx=${i}&textlen=${q.length}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Referer: 'https://translate.google.com/' },
      signal: AbortSignal.timeout(8000),
    });
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok || buf.length < 200 || !(res.headers.get('content-type') || '').includes('audio')) {
      throw new Error(`גוגל: ${res.status}`);
    }
    return buf;
  };
  // עד 4 בקשות במקביל, ושמירה על הסדר
  const bufs = new Array(parts.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, parts.length) }, async () => {
      while (next < parts.length) {
        const i = next++;
        bufs[i] = await fetchPart(parts[i], i);
      }
    })
  );
  return speedUp(Buffer.concat(bufs), rate);
}

// בחירת מנוע: גוגל, ואם נכשל - חזרה אוטומטית לקול של מיקרוסופט (אברי, גבר)
// האצת קובץ קול בלי לשנות את גובה הקול (ffmpeg atempo). אם נכשל - מחזירים את המקור.
async function speedUp(buf, rate) {
  if (!rate || !ffmpegPath) return buf;
  const factor = Math.max(0.7, Math.min(1.6, 1 + rate / 100)).toFixed(2);
  try {
    return await new Promise((resolve, reject) => {
      const p = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-filter:a', `atempo=${factor}`, '-ac', '1', '-b:a', '48k', '-f', 'mp3', 'pipe:1']);
      const out = [];
      const t = setTimeout(() => (p.kill('SIGKILL'), reject(new Error('ffmpeg: חריגת זמן'))), 8000);
      p.stdout.on('data', (d) => out.push(d));
      p.stderr.on('data', () => {});
      p.on('error', (e) => (clearTimeout(t), reject(e)));
      p.on('close', (code) => {
        clearTimeout(t);
        const res = Buffer.concat(out);
        code === 0 && res.length > 500 ? resolve(res) : reject(new Error('ffmpeg: קוד ' + code));
      });
      p.stdin.on('error', () => {});
      p.stdin.end(buf);
    });
  } catch (e) {
    console.error('האצת קול נכשלה, משתמש בקובץ המקורי:', String(e?.message || e).slice(0, 150));
    return buf;
  }
}

// ---------- Google Cloud Text-to-Speech (קולות Chirp 3: HD) ----------
// מפתח אחד: GOOGLE_TTS_API_KEY (חשבון הניסיון).
// קודם 950 אלף תווים בחודש מתוך המכסה החינמית (מיליון), ואחר כך - רק כשקופת הקרדיט פעילה (lib/credit.js) -
// על חשבון הקרדיט, עם הגבול הקשיח המשותף. כשאין מקום - הקול של מיקרוסופט.
// כל הספירות במסד, בפעולה אטומית, *לפני* הפנייה לגוגל. בלי מסד - אין Chirp בכלל.
// חשבון שירות (GOOGLE_SERVICE_ACCOUNT) עדיף - יש פרויקטים שבהם Text-to-Speech לא מקבל מפתח API
// כמה מפתחות של גוגל, כל אחד עם מכסה חינמית משלו (מיליון תווים בחודש). המערכת מפזרת ביניהם.
// להוספת מכסה: מגדירים ב-Vercel עוד משתני סביבה GOOGLE_TTS_API_KEY_2 / _3 / _4 / _5 (כל אחד מחשבון/פרויקט גוגל נפרד).
const CLOUD_KEYS = [
  process.env.GOOGLE_TTS_API_KEY,
  process.env.GOOGLE_TTS_API_KEY_2,
  process.env.GOOGLE_TTS_API_KEY_3,
  process.env.GOOGLE_TTS_API_KEY_4,
  process.env.GOOGLE_TTS_API_KEY_5,
].map((k) => String(k || '').trim()).filter(Boolean);
if (!CLOUD_KEYS.length && hasServiceAccount) CLOUD_KEYS.push('');
const CHIRP_CAP = Number(process.env.CHIRP_MAX_CHARS) || 3_000_000; // תקרת צ'ירפ לחודש לכל מפתח. מעל מיליון מחויב מול הקרדיט (300$). אפשר לשנות דרך CHIRP_MAX_CHARS ב-Vercel.
const isChirpVoice = (v) => /^[a-z]{2}-[A-Z]{2}-Chirp/.test(String(v || ''));
// קולות Gemini TTS (gemini:Charon וכו'): מכוונים בהוראת סגנון בשפה רגילה. על חשבון הקרדיט בלבד
const isGeminiVoice = (v) => /^gemini:\w+$/.test(String(v || ''));
const isCloudVoice = (v) => isChirpVoice(v) || isGeminiVoice(v);
export const DEFAULT_STYLE = 'Speak natural, conversational Israeli Hebrew, like a warm and friendly young man talking on the phone. ' +
  'Relaxed natural pace, as if speaking and not reading. End statements with a calm falling tone, never rising.';

// פיסוק שמתאים לדיבור: Chirp קובע את הטון לפי הפיסוק. משפט בלי נקודה בסוף נשמע "לא גמור" (הטון עולה),
// וסימן קריאה מעלה טון ("שלום שמעיה!"). לכן: סימן קריאה -> נקודה, וכל קטע נגמר בנקודה (שאלה נשארת שאלה)
export function speechPunct(text) {
  let t = String(text || '').replace(/!+/g, '.').replace(/\.{4,}/g, '...').replace(/\s+([.,?])/g, '$1').trim();
  if (t && !/[.?…,]$/.test(t)) t = t.replace(/[:;\-–—]+$/, '') + '.'; // פסיק בסוף = המשך (בקטע שממשיך בשפה אחרת)
  return t;
}

// חיבור קובצי WAV (PCM) לקובץ אחד, עם הפסקה קצרה בין החלקים
function pcmOf(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  let off = 12;
  let rate = 8000;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') rate = buf.readUInt32LE(off + 12);
    if (id === 'data') return { rate, data: buf.subarray(off + 8, Math.min(buf.length, off + 8 + len)) };
    off += 8 + len + (len % 2);
  }
  return null;
}
function wavOf(pcm, rate) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
function joinAudio(bufs, gapSec = 0.15) {
  const pcms = bufs.map(pcmOf);
  if (pcms.some((x) => !x)) return Buffer.concat(bufs); // MP3 - פריימים מתחברים כמו שהם
  const rate = pcms[0].rate;
  if (pcms.some((x) => x.rate !== rate)) return Buffer.concat(bufs);
  const gap = Buffer.alloc(Math.round(rate * gapSec) * 2);
  const parts = [];
  pcms.forEach((x, i) => { if (i) parts.push(gap); parts.push(x.data); });
  return wavOf(Buffer.concat(parts), rate);
}
// החודש לפי שעון קליפורניה (כך גוגל סופרים חיוב)
const monthNow = () => new Date().toLocaleString('en-CA', { timeZone: 'America/Los_Angeles' }).slice(0, 7);
// גוגל סופרים כל תו, כולל רווחים וניקוד. length של JS סופר כל סימן ניקוד וכל רווח, ואמוג'י כשניים - כלומר לא פחות מגוגל
const charsOf = (t) => String(t).length;

let ttsTableReady = null;
function usageTable() {
  return (ttsTableReady ||= sql`create table if not exists tts_usage (month text, idx int, chars bigint not null default 0, primary key (month, idx))`
    .catch((e) => { ttsTableReady = null; throw e; }));
}
// שמירת מקום לפני הקראה. מחזיר {free} או {paid} (כמה נשמר מהקופה), או null אם אין מקום
async function reserve(idx, n) {
  if (!hasDb) return null;
  try {
    await usageTable();
    const m = monthNow();
    await sql`insert into tts_usage (month, idx, chars) values (${m}, ${idx}, 0) on conflict do nothing`;
    const free = await sql`update tts_usage set chars = chars + ${n}
      where month = ${m} and idx = ${idx} and chars + ${n} <= ${CHIRP_CAP} returning chars`;
    if (free.length) return { free: n };
    const paid = await reserveCredit(n * PRICE.ttsChar);
    if (!paid) return null;
    await sql`update tts_usage set chars = chars + ${n} where month = ${m} and idx = ${idx}`.catch(() => {});
    return { paid, n };
  } catch (e) {
    console.error('tts_usage:', e.message);
    return null; // לא הצלחנו לספור - לא מסתכנים
  }
}
// החזרה - רק כשגוגל החזירו שגיאה מפורשת (בקשה שנכשלה לא מחויבת)
function release(idx, r) {
  if (!r) return;
  const n = r.free || r.n || 0;
  sql`update tts_usage set chars = greatest(0, chars - ${n}) where month = ${monthNow()} and idx = ${idx}`.catch(() => {});
  if (r.paid) releaseCredit(r.paid);
}
async function usageNow() {
  if (!hasDb) return CLOUD_KEYS.map(() => CHIRP_CAP);
  try {
    await usageTable();
    const rows = await sql`select idx, chars from tts_usage where month = ${monthNow()}`;
    return CLOUD_KEYS.map((_, i) => Number(rows.find((r) => r.idx === i)?.chars || 0));
  } catch {
    return CLOUD_KEYS.map(() => CHIRP_CAP);
  }
}
// האם יש מקום לטקסט הזה (בלי לשמור - רק לבחירת קול). הבדיקה האמיתית היא ב-reserve
async function cloudHasRoom(n) {
  if (!CLOUD_KEYS.length || !hasDb) return false;
  if ((await usageNow()).some((c) => c + n <= CHIRP_CAP)) return true;
  if (!creditOn) return false;
  const st = await creditStatus();
  return st.on && st.spentUsd + n * PRICE.ttsChar * 1.2 <= st.capUsd;
}
export async function cloudTtsUsage() {
  return { month: monthNow(), keys: CLOUD_KEYS.length, chars: CLOUD_KEYS.length ? await usageNow() : [], free: CHIRP_CAP, credit: await creditStatus() };
}

class QuotaFull extends Error {}

// Chirp דוחה משפט ארוך מדי (שגיאה 400 "sentences that are too long") ואז עוברים לקול אחר.
// לכן מפרקים משפטים ארוכים: שורה חדשה = סוף משפט, פסיקים במשפט ארוך = נקודות, ואם עדיין ארוך - חותכים ברווח.
function chirpSafe(text, max = 200) {
  const t = String(text).replace(/\s*\n+\s*/g, '. ').replace(/\.\s*\./g, '.');
  return t.split(/(?<=[.!?:;])\s+/).map((sen) => {
    if (sen.length <= max) return sen;
    let out = sen.replace(/,\s+/g, '. ').replace(/\s[-–—]\s/g, '. ');
    return out.split(/(?<=[.!?])\s+/).map((part) => {
      if (part.length <= max) return part;
      const words = part.split(' ');
      const chunks = [];
      let cur = '';
      for (const w of words) {
        if ((cur + ' ' + w).length > max && cur) { chunks.push(cur + '.'); cur = w; } else cur = cur ? cur + ' ' + w : w;
      }
      if (cur) chunks.push(cur);
      return chunks.join(' ');
    }).join(' ');
  }).join(' ');
}

// טקסט ארוך: חלקים של עד ~500 תווים לפי סוף משפט, 3 במקביל, וחיבור קובצי ה-MP3 (פריימים של MP3 מתחברים כמו שהם).
// כך גם 2000 תווים מוכנים בכמה שניות, במקום לחכות לבקשה אחת ארוכה שנגמר לה הזמן.
const CHIRP_PIECE = 500;
function splitChirp(text) {
  const sens = String(text).split(/(?<=[.!?:;\n])\s+/);
  const out = [];
  let cur = '';
  for (const s of sens) {
    if (cur && (cur + ' ' + s).length > CHIRP_PIECE) { out.push(cur); cur = s; } else cur = cur ? cur + ' ' + s : s;
  }
  if (cur) out.push(cur);
  return out;
}
async function cloudTts(text, voice, rate = 0) {
  const parts = String(text).length > CHIRP_PIECE ? splitChirp(text) : [String(text)];
  if (parts.length === 1) return cloudTtsRetry(parts[0], voice, rate);
  const bufs = new Array(parts.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(3, parts.length) }, async () => {
    while (i < parts.length) { const k = i++; bufs[k] = await cloudTtsRetry(parts[k], voice, rate); }
  }));
  return joinAudio(bufs);
}
// ניסיון חוזר אחד על תקלת רשת/זמן, ועל "משפט ארוך מדי" - עם חיתוך קצר יותר
async function cloudTtsRetry(text, voice, rate) {
  try { return await cloudTtsOne(text, voice, rate); }
  catch (e) {
    if (e instanceof QuotaFull) throw e;
    if (e.status === 400 && /too long/i.test(String(e.message))) return cloudTtsOne(chirpSafe(text, 90), voice, rate);
    if (!e.status) return cloudTtsOne(text, voice, rate);
    throw e;
  }
}
async function cloudTtsOne(text, voice, rate = 0) {
  if (isGeminiVoice(voice)) return geminiTtsOne(text, voice, rate);
  if (!CLOUD_KEYS.length) throw new Error('חסר GOOGLE_TTS_API_KEY');
  // ניקוד בנקדן של דיקטה (מחליף ניקוד שגוי של ה-AI), ואחר כך מספרים למילים מנוקדות
  const vcfg = await getSettings().catch(() => ({}));
  const heb = voice.startsWith('he-');
  text = heb && vcfg['voice.nakdan'] === true ? await nakdan(String(text), 3500) : String(text); // הנקדן כבוי כברירת מחדל
  // Chirp קורא עברית בלי ניקוד הכי טוב (בדיקה: עם ניקוד יצא "רשפונו" במקום "ראשונה") - מוחקים כל ניקוד
  text = speechPunct(chirpSafe(heb ? stripNiqqud(speakablePlain(text)) : text)).slice(0, 4500); // מספרים וראשי תיבות במילים, בכתיב מלא (רק בעברית)
  const n = charsOf(text);
  const call = async (key, withRate) =>
    fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
      method: 'POST',
      signal: AbortSignal.timeout(Math.min(12000, 5000 + text.length * 8)),
      headers: { 'Content-Type': 'application/json', ...(await googleAuthHeaders(key)) },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: voice.slice(0, 5), name: voice },
        // ישר באיכות טלפון (8kHz) - ההמרה נעשית אצל גוגל, ולא אצל ימות מ-MP3 (שהופך את הקול לעמום)
        audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 8000, ...(withRate && rate ? { speakingRate: Math.max(0.7, Math.min(1.6, 1 + rate / 100)) } : {}) },
      }),
    }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.audioContent) {
        const e = new Error(`Cloud TTS ${r.status}: ${String(d?.error?.message || '').slice(0, 160)}`);
        e.status = r.status;
        throw e;
      }
      return Buffer.from(d.audioContent, 'base64');
    });
  let lastErr = new QuotaFull('המכסה החודשית של Chirp נגמרה בכל המפתחות');
  for (let i = 0; i < CLOUD_KEYS.length; i++) {
    const r = await reserve(i, n);
    if (!r) continue; // אין מקום במפתח הזה - לא נוגעים בו
    try {
      return await call(CLOUD_KEYS[i], !!rate);
    } catch (e) {
      // שגיאה מפורשת מגוגל = לא חויב. שגיאת רשת / זמן - לא יודעים, אז לא מחזירים (צד בטוח)
      if (e.status) release(i, r);
      // אם הקול לא תומך בשינוי מהירות - מנסים פעם אחת בלי, ומאיצים בעצמנו
      let r2;
      if (rate && e.status === 400 && /speaking_?rate|speakingRate/i.test(String(e.message)) && (r2 = await reserve(i, n))) {
        try { return await speedUp(await call(CLOUD_KEYS[i], false), rate); } catch (e2) { if (e2.status) release(i, r2); lastErr = e2; continue; }
      }
      lastErr = e;
      if (![400, 401, 403, 429].includes(e.status)) throw e;
    }
  }
  throw lastErr;
}

// Gemini TTS: אותם קולות כמו Chirp, אבל מקבל הוראת סגנון ("דבר כמו...") ונשמע פחות מוקרא.
// משלמים מהקרדיט: טקסט נכנס זול, שמע יוצא ~25 טוקנים לשנייה. שומרים מראש לפי הערכה מחמירה
async function geminiTtsOne(text, voice, rate = 0) {
  const { creditOn, reserveCredit, settleCredit, releaseCredit } = await import('./credit.js');
  if (!creditOn) throw new Error('קול Gemini דורש קרדיט פעיל של גוגל');
  const vcfg = await getSettings().catch(() => ({}));
  text = speechPunct(chirpSafe(stripNiqqud(speakablePlain(String(text))))).slice(0, 3000);
  const style = String(vcfg['voice.style'] || DEFAULT_STYLE) + (rate ? ` Speak about ${Math.abs(rate)}% ${rate > 0 ? 'faster' : 'slower'} than normal.` : '');
  const secs = text.length / 11 + 2; // עברית: ~11-14 תווים לשנייה, מחמירים
  const est = (text.length + style.length) * 1.0e-6 + secs * 25 * 10e-6 * 1.5;
  const reserved = await reserveCredit(est);
  if (!reserved) throw new QuotaFull('קופת הקרדיט מלאה');
  const r = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    signal: AbortSignal.timeout(Math.min(20000, 7000 + text.length * 15)),
    headers: { 'Content-Type': 'application/json', ...(await googleAuthHeaders(CLOUD_KEYS[0])) },
    body: JSON.stringify({
      input: { text, prompt: style },
      voice: { languageCode: 'he-IL', name: voice.slice(7), modelName: vcfg['voice.geminiModel'] || 'gemini-2.5-flash-tts' },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 8000 },
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.audioContent) {
    releaseCredit(reserved);
    const e = new Error(`Gemini TTS ${r.status}: ${String(d?.error?.message || '').slice(0, 200)}`);
    e.status = r.status;
    throw e;
  }
  const buf = Buffer.from(d.audioContent, 'base64');
  const p = pcmOf(buf);
  const real = p ? p.data.length / 2 / p.rate : secs;
  settleCredit(reserved, (text.length + style.length) * 1.0e-6 + real * 25 * 10e-6);
  return buf;
}

// תשובה בעברית עם קטעים באנגלית: כל קטע מוקרא בקול המתאים (אותו קול, בגרסה האנגלית), ומחברים לקובץ אחד
async function mixedTts(text, voice, rate) {
  const name = (String(voice).match(/(?:Chirp3-HD-|^gemini:)(\w+)$/) || [])[1] || 'Charon';
  const enVoice = `en-US-Chirp3-HD-${name}`;
  const segs = [];
  String(text).split(/(<en>[\s\S]*?<\/en>)/i).forEach((part) => {
    const en = /^<en>/i.test(part);
    const t = stripLangTags(part).trim().replace(/^[,.;:\s]+/, '');
    if (t && /[\p{L}\d]/u.test(t)) segs.push({ en, t });
  });
  // קטע שאחריו בא עוד קטע - נגמר בפסיק (טון של המשך), חוץ ממשפט שכבר נגמר
  segs.forEach((g, i) => { if (i < segs.length - 1 && !/[.?!…,:]$/.test(g.t)) g.t += ','; });
  const bufs = [];
  for (const g of segs) bufs.push(await cloudTts(g.t, g.en ? enVoice : voice, rate));
  return joinAudio(bufs, 0.08);
}

// rate = שינוי מהירות באחוזים (0 = רגיל, 20 = מהר ב-20%)
async function synthesize(text, voice = DEFAULT_VOICE, rate = 0, opts = {}) {
  if (isCloudVoice(voice) && /<en>/i.test(text) && String(voice).startsWith('he-') || (isGeminiVoice(voice) && /<en>/i.test(text))) {
    try { return await mixedTts(text, voice, rate); } catch (e) { console.error('הקראה משולבת נכשלה:', String(e?.message || e).slice(0, 150)); }
  }
  text = stripLangTags(text);
  if (isCloudVoice(voice)) {
    try {
      return await cloudTts(text, voice, rate);
    } catch (e) {
      if (isGeminiVoice(voice)) {
        import('./store.js').then((m) => m.logError('voice-fallback', `${voice} נכשל (${String(e?.message || e).slice(0, 120)}) - הוקרא ב-Chirp`)).catch(() => {});
        try { return await cloudTts(text, `he-IL-Chirp3-HD-${voice.slice(7)}`, rate); } catch {}
      }
      if (!(e instanceof QuotaFull)) {
        console.error('קול Chirp נכשל, עובר לאברי:', String(e?.message || e).slice(0, 200));
        import('./store.js').then((m) => m.logError('chirp-fail', `${voice} · ${String(text).length} תווים: ${String(e?.message || e).slice(0, 300)}`)).catch(() => {});
      }
      const buf = await edgeTts(text, FALLBACK_VOICE, rate, opts);
      buf.fallback = true; // לא שומרים במטמון, כדי שבפעם הבאה ינסה שוב את Chirp
      return buf;
    }
  }
  if (voice === GOOGLE_VOICE) {
    try {
      return await googleTts(text, rate);
    } catch (e) {
      console.error('קול גוגל נכשל, עובר לאברי:', String(e?.message || e).slice(0, 150));
      return edgeTts(text, FALLBACK_VOICE, rate, opts);
    }
  }
  return edgeTts(text, voice, rate, opts);
}
const rateOf = (cfg) => Math.max(-30, Math.min(60, Number(cfg?.['voice.rate']) || 0));

// לבדיקת קול באתר: מחזיר את השמע עצמו ואיזה מנוע באמת הקריא (כדי לדעת אם גוגל נפל לגיבוי)
export async function previewVoice(text, voice, rate = 0) {
  if (isCloudVoice(voice)) {
    try {
      return { audio: await cloudTts(text, voice, rate), engine: voice };
    } catch (e) {
      return { audio: await edgeTts(text, FALLBACK_VOICE, rate), engine: 'fallback', error: String(e?.message || e) };
    }
  }
  if (voice === GOOGLE_VOICE) {
    try {
      return { audio: await googleTts(text, rate), engine: 'google' };
    } catch (e) {
      return { audio: await edgeTts(text, FALLBACK_VOICE, rate), engine: 'fallback', error: String(e?.message || e) };
    }
  }
  return { audio: await edgeTts(text, voice, rate), engine: voice };
}

// long=true: הקראה ברקע (לא בזמן שמתקשר מחכה) - מותר לה לקחת יותר זמן
// טקסט ארוך (למשל מהדורת חדשות) נחתך בשרת של מייקרוסופט באמצע ("Stream closed", חריגת זמן).
// לכן מחלקים לקטעים של עד ~900 תווים בגבולות משפט, מקריאים 3 במקביל (עם ניסיון חוזר) ומחברים את ה-MP3.
const EDGE_PIECE = 600;
function splitForEdge(text) {
  const parts = String(text).match(/[^.!?\n]+[.!?\n]*\s*/g) || [String(text)];
  const out = [];
  let cur = '';
  for (const p of parts) {
    if (cur && (cur + p).length > EDGE_PIECE) { out.push(cur); cur = ''; }
    cur += p;
  }
  if (cur.trim()) out.push(cur);
  return out;
}
async function edgeTts(text, voice = DEFAULT_VOICE, rate = 0, opts = {}) {
  const pieces = splitForEdge(text);
  if (pieces.length <= 1) return edgeTtsOne(text, voice, rate, opts);
  const res = new Array(pieces.length);
  let next = 0;
  // קטע קצר = זמן קצוב קצר (מייקרוסופט לפעמים "נתקע" על חיבור) ועד 3 ניסיונות לכל קטע.
  // 2 חיבורים במקביל (3 גרמו לחסימות מצד מייקרוסופט)
  const one = (t) => edgeTtsOne(t, voice, rate, { ...opts, long: false, pieceMs: 20000 });
  const worker = async () => {
    while (next < pieces.length) {
      const i = next++;
      let err;
      for (let k = 0; k < 3 && !res[i]; k++) {
        try { res[i] = await one(pieces[i]); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 400 * (k + 1))); }
      }
      if (!res[i]) throw err;
    }
  };
  await Promise.all([worker(), worker()]);
  return Buffer.concat(res);
}

async function edgeTtsOne(text, voice = DEFAULT_VOICE, rate = 0, { long = false, pieceMs } = {}) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: long ? 10000 : 6000, synthesisTimeoutMs: pieceMs || (long ? 40000 : 8000) });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = await tts.toStream(cleanForSpeech(text), rate ? { rate: `${rate > 0 ? '+' : ''}${rate}%` } : undefined);
    const chunks = [];
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('הקראה: חריגת זמן')), pieceMs ? pieceMs + 2000 : long ? 45000 : 12000);
      audioStream.on('data', (d) => chunks.push(Buffer.from(d)));
      audioStream.on('close', () => (clearTimeout(t), resolve()));
      audioStream.on('end', () => (clearTimeout(t), resolve()));
      audioStream.on('error', (e) => (clearTimeout(t), reject(e)));
    });
    const buf = Buffer.concat(chunks);
    if (buf.length < 500) throw new Error('הקראה: קובץ ריק');
    return buf;
  } finally {
    try {
      tts.close();
    } catch {}
  }
}

async function uploadToYemot(buf, name, fullPath, token = process.env.YEMOT_TOKEN) {
  const form = new FormData();
  form.append('token', token);
  form.append('path', fullPath || `ivr2:${FOLDER}/${name}.wav`);
  form.append('convertAudio', '1');
  const wav = buf.toString('ascii', 0, 4) === 'RIFF';
  form.append('file', new Blob([buf], { type: wav ? 'audio/wav' : 'audio/mpeg' }), `${name}.${wav ? 'wav' : 'mp3'}`);
  const res = await fetch('https://www.call2all.co.il/ym/api/UploadFile', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (data.responseStatus !== 'OK') throw new Error('העלאת קול נכשלה: ' + JSON.stringify(data).slice(0, 200));
  return data;
}

// יצירת קובץ קול ושמירתו בנתיב מסוים בימות (למשל הודעת תפריט: /M1000)
const CREDIT_RE = /\s*המערכת הוקמה על ידי [^.!]+[.!]?\s*/;
export async function speakToPath(text, path, token, { force = false } = {}) {
  const cfg = await getSettings().catch(() => ({}));
  // בתפריט הראשי הוקלטה הודעה משלנו - לא דורסים אותה בהקראה (אלא כשמפרסמים תפריט חדש מהאתר במפורש)
  const isMainMenu = !token && String(path).replace(/^ivr2:/, '').replace(/\.wav$/, '') === String(cfg['menu.path'] || '/M1000');
  if (isMainMenu && cfg['menu.customAudio'] === true) return { skipped: 'הודעת תפריט מוקלטת' };
  void force;
  const VOICE = cfg['voice.name'] || DEFAULT_VOICE;
  // "המערכת הוקמה על ידי..." - בסוף ההודעה ובמהירות (קטע נפרד, מוצמד לסוף)
  const m = String(text).match(CREDIT_RE);
  const main = m ? String(text).replace(CREDIT_RE, ' ').trim() : String(text);
  // הודעות תפריט ארוכות - מותר לקחת יותר זמן (לא מתקשר שמחכה)
  // באותה מהירות של התשובות של בוטי (נשמע ער וטבעי)
  const R = Math.max(-30, Math.min(60, Number(cfg['voice.answerRate'] ?? 8) || 0));
  let audio = await synthesize(main, VOICE, R, { long: true });
  if (m) {
    try {
      const tail = await synthesize(m[0].trim(), VOICE, R + 20, { long: true });
      if (!!tail.fallback === !!audio.fallback) audio = Buffer.concat([audio, tail]); // רק כששני הקטעים מאותו מנוע (אותו פורמט)
    } catch (e) { console.error('קרדיט בתפריט:', e.message); }
  }
  const clean = path.replace(/^ivr2:/, '').replace(/\.wav$/, '');
  return uploadToYemot(audio, null, `ivr2:${clean.startsWith('/') ? clean : '/' + clean}.wav`, token || currentToken() || process.env.YEMOT_TOKEN);
}

// רישום כל קובץ שהועלה, כדי שהניקוי האוטומטי יידע מה חדש ואסור למחוק
function trackFile(name, tok) {
  if (!hasDb) return;
  const sys = String(tok || '').split(':')[0];
  ensureTable()
    .then(() => sql`insert into voice_files (name, sys) values (${String(name)}, ${sys})
      on conflict (name, sys) do update set created_at = now()`)
    .catch(() => {});
}
export const VOICE_FOLDER = FOLDER;

let tableReady = null;
function ensureTable() {
  if (!hasDb) return Promise.resolve();
  return (tableReady ||= createTables().catch((e) => ((tableReady = null), Promise.reject(e))));
}
async function createTables() {
  await ensureSchema();
  await sql`create table if not exists voice_cache (
    key text primary key, file text not null, created_at timestamptz not null default now())`;
  await sql`create table if not exists voice_files (
    name text not null, sys text not null, created_at timestamptz not null default now(), primary key (name, sys))`;
}

/**
 * מחזיר הודעה לימות: f-<קובץ> בקול טבעי, או t-<טקסט> אם הקול הטבעי לא זמין.
 * cache=true: טקסט קבוע (תפריטים, מהדורה) - נוצר פעם אחת ונשמר.
 * name: שם קבוע לקובץ (למשל לתשובות בשיחה), כדי שלא יצטברו אלפי קבצים.
 */
// voice: קול מסוים להודעה הזו (למשל קול באנגלית בתרגומון). ברירת מחדל: הקול שנבחר באתר
// background=true (רק עם cache): אם ההודעה עוד לא מוקלטת - עונים מיד בהקראה של ימות,
// ומקליטים ברקע אחרי התשובה. כך מתקשר אף פעם לא מחכה להקלטה, והבא בתור כבר שומע את הקול הטבעי.
const pendingBg = globalThis.__voiceBg || (globalThis.__voiceBg = new Set());
export async function say(text, { cache = false, name, token, voice, background = false, long = false, rate } = {}) {
  // token: טוקן של מערכת ימות אחרת (למשל מערכת ההצבעה). ברירת מחדל: המערכת הראשית
  const tok = token || currentToken() || process.env.YEMOT_TOKEN;
  text = String(text || '').trim();
  if (!text) return 't-';
  const cfg = await getSettings().catch(() => ({}));
  let VOICE = voice || cfg['voice.name'] || DEFAULT_VOICE;
  if (DISABLED || cfg['voice.enabled'] === false || Date.now() < state.pauseUntil || !tok) return plainTts(text);

  const RATE = rate != null ? Math.max(-30, Math.min(60, Number(rate) || 0)) : rateOf(cfg);
  // Chirp שהמכסה החודשית שלו נגמרה - הקול של מיקרוסופט (ונשמר במטמון כאברי, לא כ-Chirp)
  if (isChirpVoice(VOICE) && !(await cloudHasRoom(charsOf(text)))) VOICE = FALLBACK_VOICE;
  const key = `${VOICE}|${RATE ? RATE + '|' : ''}${text}` + (tok !== process.env.YEMOT_TOKEN ? `|${digits(tok, 6)}` : '');
  // ימות משמיע רק קבצים עם שם מספרי - שם עם אותיות הופך למספר קבוע
  const fileName = name ? (/^\d+$/.test(name) ? name : digits(name, 10)) : digits(key, 10);
  const ref = `f-${FOLDER}/${fileName}`;

  if (cache) {
    if (memCache.get(key)) return memCache.get(key);
    if (hasDb) {
      try {
        await ensureTable();
        // תקרת זמן: אם המסד תקוע - ממשיכים בלי מטמון במקום לתקוע את השיחה
        const [row] = await Promise.race([
          sql`select file from voice_cache where key = ${key}`,
          new Promise((_, rej) => setTimeout(() => rej(new Error('מטמון: חריגת זמן')), 3000)),
        ]);
        if (row && /^f-[^ ]*\/\d+$/.test(row.file)) return memCache.set(key, row.file).get(key); // שמות ישנים עם אותיות - נוצרים מחדש
      } catch (e) {
        console.error('קול: מטמון', e.message);
      }
    }
  }

  if (background && cache) {
    if (!pendingBg.has(key)) {
      pendingBg.add(key);
      const job = () =>
        generate(text, VOICE, RATE, fileName, tok, key, ref, cache, true)
          .catch((e) => console.error('קול ברקע נכשל:', String(e?.message || e).slice(0, 200)))
          .finally(() => pendingBg.delete(key));
      bg(job);
    }
    return plainTts(text);
  }

  try {
    try {
      return await generate(text, VOICE, RATE, fileName, tok, key, ref, cache, long);
    } catch (e1) {
      // "Stream closed" של מייקרוסופט בדרך כלל חולף - ניסיון חוזר אחד
      if (isCloudVoice(VOICE) || !/Stream closed|turn\.end|חריגת זמן|ECONNRESET|socket/i.test(String(e1?.message))) throw e1;
      return await generate(text, VOICE, RATE, fileName, tok, key, ref, cache, long);
    }
  } catch (err) {
    // קול ענן (Chirp/Gemini) נכשל - לפני ההקראה הרובוטית של ימות, מנסים מנוע קול אמיתי אחר (מיקרוסופט אדג')
    if (isCloudVoice(VOICE)) {
      try {
        const fbKey = `${FALLBACK_VOICE}|${RATE ? RATE + '|' : ''}${text}` + (tok !== process.env.YEMOT_TOKEN ? `|${digits(tok, 6)}` : '');
        const fbFile = name ? fileName : digits(fbKey, 10);
        return await generate(text, FALLBACK_VOICE, RATE, fbFile, tok, fbKey, `f-${FOLDER}/${fbFile}`, cache, long);
      } catch (e2) {
        import('./store.js').then((m) => m.logError('voice-fallback', `${VOICE} נכשל, גם קול מיקרוסופט נכשל (${String(e2?.message || e2).slice(0, 80)}) - הוקרא בקול של ימות`)).catch(() => {});
      }
    }
    // קול עברי של מייקרוסופט (חדשות וכו') נכשל - לפני ההקראה הרובוטית של ימות, מנסים את Chirp של גוגל
    // הגיבוי לקול של מייקרוסופט: עוד ניסיון אחד, ואז ההקראה של ימות.
    // לא Chirp - כדי לא לבזבז את המכסה החודשית שלו על הודעות ארוכות (חדשות וכו')
    if (/^he-IL-\w+Neural$/.test(VOICE)) {
      try {
        await new Promise((r) => setTimeout(r, 800));
        return await generate(text, VOICE, RATE, fileName, tok, key, ref, cache, long);
      } catch {}
      // ואם גם זה נכשל - ההקראה של ימות (קול גבר), ולא Google Translate (קול אישה)
      import('./store.js').then((m) => m.logError('voice-fallback', `${VOICE} נכשל פעמיים (${String(err?.message || err).slice(0, 80)}) - הוקרא בקול של ימות`)).catch(() => {});
      return plainTts(text);
    }
    // כישלון של קול צדדי (חדשות, תרגומון) לא משבית את הקול הראשי
    if (!voice) state.fails++;
    if (state.fails >= 3) {
      state.pauseUntil = Date.now() + 2 * 60 * 1000;
      import('./store.js').then((m) => m.logError('voice-pause', 'קול: 3 כישלונות ברצף - הקראה של ימות ל-2 דקות')).catch(() => {});
      state.fails = 0;
      console.error('קול: 3 כישלונות ברצף - עובר להקראה של ימות ל-10 דקות');
    }
    console.error('קול: נכשל, משתמש בהקראה של ימות:', String(err?.message || err).slice(0, 200));
    import('./store.js').then((m) => m.logError('voice-fail', `${VOICE}: ${String(err?.message || err).slice(0, 300)}`)).catch(() => {});
    return plainTts(text);
  }
}

// טקסט קבוע וארוך (תקנון, מדיניות פרטיות): מחלקים לקטעים קצרים בגבולות משפט, ומכינים הקלטה קבועה
// לכל קטע (מטמון). כך ההשמעה מהירה ואמינה - בלי הקראה חיה ארוכה שנכשלת או חורגת מזמן הפונקציה.
// מחזיר מערך של הפניות קול (f-...), מוכן להעברה ל-digitsRead/recordRead.
export async function sayChunks(text, { voice = 'he-IL-AvriNeural', max = 400 } = {}) {
  const parts = String(text || '').match(/[^.!?\n]+[.!?\n]*\s*/g) || [String(text || '')];
  const chunks = [];
  let cur = '';
  for (const p of parts) { if (cur && (cur + p).length > max) { chunks.push(cur.trim()); cur = ''; } cur += p; }
  if (cur.trim()) chunks.push(cur.trim());
  // יצירה מקבילית (עד 3 בו-זמנית) כדי להישאר בתוך זמן הפונקציה גם כשהמטמון ריק. אחרי הפעם הראשונה - הכל ממטמון.
  const refs = new Array(chunks.length);
  let next = 0;
  const worker = async () => { while (next < chunks.length) { const i = next++; refs[i] = await say(chunks[i], { cache: true, voice }); } };
  await Promise.all([worker(), worker(), worker()]);
  return refs;
}

async function generate(text, VOICE, RATE, fileName, tok, key, ref, cache, long) {
  {
    const t = Date.now();
    const audio = await synthesize(text, VOICE, RATE, { long });
    await uploadToYemot(audio, fileName, undefined, tok);
    state.fails = 0;
    console.log(`קול: ${text.length} תווים, ${Date.now() - t}ms -> ${ref}`);
    trackFile(fileName, tok);
    if (cache && !audio.fallback) {
      memCache.set(key, ref);
      if (hasDb) {
        await sql`insert into voice_cache (key, file) values (${key}, ${ref})
          on conflict (key) do update set file = excluded.file, created_at = now()`.catch(() => {});
      }
    }
    return ref;
  }
}

// שם קובץ קבוע לכל שיחה (מתחלף בין שניים), כדי לא למלא את התיקייה
export function callFileName(callId, n) {
  return digits('call|' + callId, 9) + String(n % 2);
}

// בדיקה: הקראה קצרה ב-Chirp (נספרת במכסה כרגיל) + מצב המכסה
export async function testCloudTts(voice = 'he-IL-Chirp3-HD-Charon') {
  const t = Date.now();
  try {
    const buf = await cloudTts('שלום, כאן בוטי.', voice, 0);
    return { ok: true, bytes: buf.length, ms: Date.now() - t, usage: await cloudTtsUsage() };
  } catch (e) {
    return { ok: false, error: String(e?.message || e).slice(0, 300), keys: CLOUD_KEYS.length, usage: await cloudTtsUsage().catch(() => null) };
  }
}

// יצירה מחדש של כל ההודעות השמורות (תפריטים, הודעות קבועות, הצבעות, תחבורה...) בקול הנוכחי.
// עובר על המטמון: כל הודעה שעוד אין לה גרסה בקול הנוכחי - נוצרת מחדש ונשמרת.
// כל קריאה עובדת עד budgetMs ומחזירה כמה נשארו, כדי לא לעבור את זמן הריצה של Vercel.
// before (לא חובה): גם הודעות שכבר בקול הנוכחי, אבל נוצרו לפני הזמן הזה (למשל אחרי שינוי בניקוד) - נוצרות מחדש
export async function regenAll({ budgetMs = 45000, maxChars = 1500, before = null } = {}) {
  if (!hasDb) return { error: 'אין מסד' };
  await ensureTable();
  const t0 = Date.now();
  const cfg = await getSettings().catch(() => ({}));
  const VOICE = cfg['voice.name'] || DEFAULT_VOICE;
  const RATE = rateOf(cfg);
  const mainTok = process.env.YEMOT_TOKEN;
  // טוקנים של כל המערכות, לפי הסיומת שנשמרה במפתח המטמון
  const toks = new Map();
  try {
    const { sql: s2 } = await import('./db.js');
    const rows = await s2`select did, password from systems where status = 'active'`.catch(() => []);
    for (const r of rows) toks.set(digits(`${r.did}:${r.password}`, 6), `${r.did}:${r.password}`);
  } catch {}
  for (const v of [process.env.VOTE_YEMOT_TOKEN, process.env.VOTING_YEMOT_TOKEN].filter(Boolean)) toks.set(digits(v, 6), v);

  const rows = await sql`select key from voice_cache order by created_at desc`;
  const want = new Map(); // מפתח חדש -> {text, tok}
  for (const { key } of rows) {
    const parts = key.split('|');
    if (parts.length < 2) continue;
    let rest = parts.slice(1);
    if (/^-?\d+$/.test(rest[0]) && rest.length > 1) rest = rest.slice(1); // מהירות
    let tok = mainTok;
    if (rest.length > 1 && /^\d{6}$/.test(rest[rest.length - 1])) {
      tok = toks.get(rest[rest.length - 1]);
      if (!tok) continue; // מערכת שכבר לא קיימת
      rest = rest.slice(0, -1);
    }
    const text = rest.join('|');
    if (!text || text.length > maxChars) continue; // מהדורות חדשות ארוכות נוצרות מחדש כשמאזינים להן
    const nk = `${VOICE}|${RATE ? RATE + '|' : ''}${text}` + (tok !== mainTok ? `|${digits(tok, 6)}` : '');
    if (!want.has(nk)) want.set(nk, { text, tok });
  }
  const keys = [...want.keys()];
  const have = new Set();
  for (let i = 0; i < keys.length; i += 500) {
    const chunk = keys.slice(i, i + 500);
    (await sql`select key from voice_cache where key in ${sql(chunk)}`).forEach((r) => have.add(r.key));
  }
  let stale = new Set();
  if (before) {
    for (let i = 0; i < keys.length; i += 500) {
      const chunk = keys.slice(i, i + 500);
      (await sql`select key from voice_cache where key in ${sql(chunk)} and created_at < ${new Date(before)}`).forEach((r) => stale.add(r.key));
    }
  }
  const todo = keys.filter((k) => !have.has(k) || stale.has(k));
  let done = 0, failed = 0;
  for (const k of todo) {
    if (Date.now() - t0 > budgetMs) break;
    const { text, tok } = want.get(k);
    if (stale.has(k)) { memCache.delete(k); await sql`delete from voice_cache where key = ${k}`.catch(() => {}); }
    const r = await say(text, { cache: true, token: tok, long: true }).catch(() => null);
    if (r && !String(r).startsWith('t-')) done++; else failed++;
  }
  return { voice: VOICE, total: keys.length, alreadyNew: have.size - stale.size, done, failed, left: Math.max(0, todo.length - done - failed) };
}

// אבחון: אותו טקסט בכמה גרסאות (עם/בלי ניקוד, מהירות) - אורך השמע ותמלול חוזר, כדי לראות איזו גרסה נקראת הכי נכון
export async function ttsAB(variants, voice, transcribeFn) {
  const out = [];
  for (const v of variants) {
    const t0 = Date.now();
    try {
      const buf = await cloudTts(v.text, voice, v.rate || 0);
      let secs = null;
      if (ffmpegPath) {
        secs = await new Promise((res) => {
          const p = spawn(ffmpegPath, ['-hide_banner', '-i', 'pipe:0', '-f', 'null', '-']);
          let err = '';
          p.stderr.on('data', (d) => (err += d));
          p.on('close', () => { const m = err.match(/time=(\d+):(\d+):([\d.]+)/g); const last = m?.[m.length - 1]?.match(/(\d+):(\d+):([\d.]+)/); res(last ? +last[1] * 3600 + +last[2] * 60 + +last[3] : null); });
          p.stdin.on('error', () => {});
          p.stdin.end(buf);
        });
      }
      const back = transcribeFn ? await transcribeFn(buf).catch((e) => 'שגיאה: ' + e.message) : null;
      out.push({ name: v.name, chars: v.text.length, bytes: buf.length, secs, ms: Date.now() - t0, back });
    } catch (e) {
      out.push({ name: v.name, error: String(e?.message || e).slice(0, 200) });
    }
  }
  return out;
}
