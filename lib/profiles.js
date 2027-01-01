// פרופיל כללי ולא-פולשני לכל מתקשר: שם וטלפון (בכרטיס), ובהדרגה פרטים כלליים (עיר, גיל, מגדר, תחומי עניין)
// שנאספים מהשיחות כדי להתאים תשובות. בלי פרטים רגישים (בריאות, דת פרטנית, כסף, בעיות אישיות).
import { sql, hasDb } from './db.js';

let ready;
const ensure = () => (hasDb
  ? (ready ||= sql`create table if not exists user_profiles (
      phone text primary key, data jsonb not null default '{}', updated_at timestamptz not null default now())`)
  : Promise.resolve());

export async function getProfile(phone) {
  if (!hasDb || !phone || phone.startsWith('hidden')) return null;
  await ensure();
  const [r] = await sql`select data from user_profiles where phone = ${phone}`.catch(() => []);
  return r?.data || null;
}

export async function setProfile(phone, data) {
  if (!hasDb || !phone || phone.startsWith('hidden')) return;
  await ensure();
  await sql`insert into user_profiles (phone, data, updated_at) values (${phone}, ${sql.json(data)}, now())
    on conflict (phone) do update set data = ${sql.json(data)}, updated_at = now()`.catch(() => {});
}

// ===================== ניהול מהאתר =====================
export function parseAge(a) { const m = String(a || '').match(/\d{1,3}/); return m ? Number(m[0]) : null; }
const AGE_BUCKETS = [[0, 12, 'עד 12'], [13, 17, '13-17'], [18, 25, '18-25'], [26, 40, '26-40'], [41, 60, '41-60'], [61, 200, '60+']];
function ageBucket(a) { const n = parseAge(a); if (n == null) return null; const b = AGE_BUCKETS.find(([lo, hi]) => n >= lo && n <= hi); return b ? b[2] : null; }
export const AGE_BUCKET_LABELS = AGE_BUCKETS.map((b) => b[2]);

// עריכת פרופיל מאזין מהאתר: עדכון/מחיקה של שדות, הוספה/הסרה של קטגוריות (תחומי עניין), סימון מגדר
export async function adminSetProfile(phone, patch = {}) {
  if (!hasDb || !phone) throw new Error('חסר טלפון');
  await ensure();
  const cur = (await getProfile(phone)) || {};
  const next = { ...cur };
  if ('gender' in patch) { const g = patch.gender; if (g == null || g === '') delete next.gender; else if (/^[mf]/i.test(String(g))) next.gender = String(g).toLowerCase()[0]; }
  if ('age' in patch) { const a = patch.age; if (a == null || a === '') delete next.age; else next.age = String(a).slice(0, 20); }
  if ('city' in patch) { const c = patch.city; if (!c) delete next.city; else next.city = String(c).slice(0, 40); }
  if ('notes' in patch) { const nt = patch.notes; if (!nt) delete next.notes; else next.notes = String(nt).slice(0, 160); }
  if (patch.addInterest) next.interests = [...new Set([...(next.interests || []), String(patch.addInterest).slice(0, 30)])].slice(0, 12);
  if (patch.removeInterest) next.interests = (next.interests || []).filter((x) => x !== patch.removeInterest);
  if (Array.isArray(patch.setInterests)) next.interests = patch.setInterests.filter(Boolean).map((x) => String(x).slice(0, 30)).slice(0, 12);
  await setProfile(phone, next);
  return next;
}

// סטטיסטיקות וסינון לפי גיל/מגדר/קטגוריה (לאתר הניהול)
export async function profileStats(filter = {}) {
  if (!hasDb) return { total: 0, gender: {}, ages: {}, interests: [], list: [] };
  await ensure();
  const rows = await sql`select p.phone, p.data, coalesce(c.name, '') as name from user_profiles p
    left join callers c on c.phone = p.phone order by p.updated_at desc limit 5000`.catch(() => []);
  const gMin = filter.gender || null; // 'm' | 'f' | 'none'
  const aMin = filter.ageMin != null && filter.ageMin !== '' ? Number(filter.ageMin) : null;
  const aMax = filter.ageMax != null && filter.ageMax !== '' ? Number(filter.ageMax) : null;
  const wantInt = filter.interest ? String(filter.interest) : null;
  const gender = { m: 0, f: 0, none: 0 };
  const ages = Object.fromEntries([...AGE_BUCKET_LABELS, 'לא ידוע'].map((k) => [k, 0]));
  const intCount = {};
  const list = [];
  for (const r of rows) {
    const d = r.data || {};
    const g = d.gender === 'm' || d.gender === 'f' ? d.gender : 'none';
    const n = parseAge(d.age);
    const bucket = ageBucket(d.age) || 'לא ידוע';
    // ספירה כללית (לפני סינון הרשימה)
    gender[g]++; ages[bucket]++;
    for (const it of d.interests || []) intCount[it] = (intCount[it] || 0) + 1;
    // סינון הרשימה לפי הבקשה
    if (gMin && g !== gMin) continue;
    if (aMin != null && (n == null || n < aMin)) continue;
    if (aMax != null && (n == null || n > aMax)) continue;
    if (wantInt && !(d.interests || []).includes(wantInt)) continue;
    list.push({ phone: r.phone, name: r.name, age: d.age || '', ageNum: n, gender: d.gender || '', city: d.city || '', interests: d.interests || [], notes: d.notes || '' });
  }
  const interests = Object.entries(intCount).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([name, n]) => ({ name, n }));
  return { total: rows.length, gender, ages, interests, list: list.slice(0, 500) };
}

// תקציר קצר לפרומפט של הבוט
export function profileText(data) {
  if (!data) return '';
  const parts = [];
  if (data.city) parts.push(`עיר מגורים: ${data.city}`);
  if (data.age) parts.push(`גיל: ${data.age}`);
  if (data.gender) parts.push(`מגדר: ${data.gender === 'm' ? 'זכר' : data.gender === 'f' ? 'נקבה' : data.gender}`);
  if (Array.isArray(data.interests) && data.interests.length) parts.push(`תחומי עניין: ${data.interests.slice(0, 5).join(', ')}`);
  if (data.notes) parts.push(data.notes);
  return parts.join('. ');
}

// רק מפתחות כלליים ולא-רגישים נשמרים (הגנה נוספת מעבר להוראה למודל)
function sanitize(j) {
  const out = {};
  if (j.city && typeof j.city === 'string') out.city = j.city.slice(0, 40);
  if (j.age) out.age = String(j.age).slice(0, 20);
  if (j.gender && /^[mf]/i.test(String(j.gender))) out.gender = String(j.gender).toLowerCase()[0];
  if (Array.isArray(j.interests)) out.interests = j.interests.filter(Boolean).slice(0, 5).map((x) => String(x).slice(0, 30));
  if (j.notes && typeof j.notes === 'string') out.notes = j.notes.slice(0, 160);
  return out;
}

// לומד מהשיחה פרטים כלליים חדשים ומעדכן את הפרופיל. רץ ברקע, לא מעכב את התשובה.
export async function learnProfile(phone, history, cur) {
  if (!hasDb || !phone || phone.startsWith('hidden')) return;
  try {
    const { bulkAnswer } = await import('./ai.js');
    const convo = (history || []).slice(-12).map((m) => `${m.role === 'user' ? 'מתקשר' : 'בוט'}: ${m.text}`).join('\n');
    if (!convo.trim()) return;
    const sys = `אתה בונה פרופיל כללי ולא-פולשני על מתקשר לקו טלפון, מתוך השיחה.
החזר JSON בלבד: {"city":"עיר מגורים","age":"גיל או טווח","gender":"m או f","interests":["עד 5 תחומי עניין כלליים"],"notes":"עד משפט אחד של מידע כללי שימושי להיכרות"}.
אסוף רק פרטים כלליים שנאמרו או עולים בבירור מהשיחה. שים לב במיוחד לגיל ולמגדר - אם המתקשר הזכיר את גילו, טווח גיל, שלב בחיים (ילד, בחור, אברך, מבוגר), או רמז ברור למגדר, תפוס זאת. חשוב מאוד: אל תאסוף מידע רגיש - בריאות, מצב רפואי, דת והשקפה פרטנית, כסף והכנסה, או בעיות אישיות.
אם אין מידע חדש מעבר למה שכבר בפרופיל - החזר {}.
הפרופיל הקיים: ${JSON.stringify(cur || {})}.`;
    const { text } = await bulkAnswer(sys, [{ role: 'user', text: convo }], Date.now() + 12000);
    let j; try { j = JSON.parse(String(text).slice(String(text).indexOf('{'), String(text).lastIndexOf('}') + 1)); } catch { return; }
    const clean = sanitize(j || {});
    if (!Object.keys(clean).length) return;
    // מיזוג: תחומי עניין מתאחדים, השאר מתעדכן
    const merged = { ...(cur || {}), ...clean };
    if (cur?.interests || clean.interests) {
      merged.interests = [...new Set([...(cur?.interests || []), ...(clean.interests || [])])].slice(0, 8);
    }
    await setProfile(phone, merged);
  } catch (e) {
    console.error('learnProfile:', String(e?.message || e).slice(0, 120));
  }
}
