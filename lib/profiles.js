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
אסוף רק פרטים כלליים שנאמרו או עולים בבירור מהשיחה. חשוב מאוד: אל תאסוף מידע רגיש - בריאות, מצב רפואי, דת והשקפה פרטנית, כסף והכנסה, או בעיות אישיות.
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
