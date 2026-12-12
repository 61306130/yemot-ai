// חיפוש משתמש לפי שם שנאמר בטלפון: השוואה גמישה (טעויות תמלול, אותיות שנשמעות אותו דבר, סדר שם/משפחה),
// גם מול שמות קודמים של המשתמש (יומן השמות).
import { hasDb, sql } from './db.js';

const FINAL = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
export function normName(s) {
  return String(s || '')
    .replace(/[֑-ׇ]/g, '')
    .replace(/[ךםןףץ]/g, (c) => FINAL[c])
    .replace(/[^א-תa-z0-9\s]/gi, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
// מפתח צליל: אותיות שנשמעות דומה בטלפון
const SOUND = { 'ט': 'ת', 'ק': 'כ', 'ע': 'א', 'ח': 'כ', 'ה': 'א', 'ס': 'ש', 'ב': 'ו' };
const soundKey = (w) => w.replace(/[טקעחהסב]/g, (c) => SOUND[c]).replace(/(.)\1+/g, '$1').replace(/^[אי]+|[אי]+$/g, '').replace(/י/g, '');

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
const sim = (a, b) => (!a || !b ? 0 : 1 - lev(a, b) / Math.max(a.length, b.length));
const wordSim = (a, b) => Math.max(sim(a, b), 0.95 * sim(soundKey(a), soundKey(b)), a.length >= 2 && (b.startsWith(a) || a.startsWith(b)) ? 0.85 : 0);

// ציון 0..1: כל מילה בשאלה מול המילה הכי דומה בשם (בלי חשיבות לסדר)
export function nameScore(query, name) {
  const q = normName(query).split(' ').filter(Boolean);
  const n = normName(name).split(' ').filter(Boolean);
  if (!q.length || !n.length) return 0;
  const per = q.map((w) => Math.max(...n.map((x) => wordSim(w, x))));
  let score = per.reduce((a, b) => a + b, 0) / q.length;
  // שם שיש בו הרבה יותר מילים ממה שנאמר - קצת פחות
  if (n.length > q.length) score -= 0.04 * (n.length - q.length);
  if (normName(name) === normName(query)) score = 1;
  return Math.max(0, Math.min(1, score));
}

// מחזיר עד limit משתמשים: {phone, name, also (שם קודם שהתאים), calls, last, score}
export async function findUsersByName(query, limit = 5) {
  if (!hasDb || !normName(query)) return [];
  // מורידים מילות פתיחה נפוצות ("תמצא לי את", "המשתמש")
  const FILL = new Set(['תמצא', 'תחפש', 'חפש', 'מצא', 'לי', 'את', 'המשתמש', 'משתמש', 'של', 'בשם', 'קוראים', 'לו', 'שקוראים', 'מי', 'זה', 'יש', 'אם', 'ה']);
  const q = normName(query).split(' ').filter((w) => !FILL.has(w)).join(' ') || normName(query);
  const rows = await sql`select phone, name, calls_count, last_call_at from callers where coalesce(name, '') <> '' limit 30000`;
  const old = await sql`select distinct phone, name from caller_names where coalesce(name, '') <> ''`.catch(() => []);
  const byPhone = new Map(rows.map((r) => [r.phone, { phone: r.phone, name: r.name, calls: r.calls_count || 0, last: r.last_call_at, score: nameScore(q, r.name), also: null }]));
  for (const o of old) {
    const u = byPhone.get(o.phone);
    if (!u || o.name === u.name) continue;
    const sc = nameScore(q, o.name) * 0.97;
    if (sc > u.score) { u.score = sc; u.also = o.name; }
  }
  const all = [...byPhone.values()].filter((u) => u.score >= 0.62).sort((a, b) => b.score - a.score || b.calls - a.calls);
  // אם יש התאמה כמעט מושלמת - מציגים רק את הקרובות אליה
  const top = all[0]?.score || 0;
  return all.filter((u) => u.score >= top - 0.2).slice(0, limit);
}
