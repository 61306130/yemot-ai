// "הזמינו חבר": מצטרף חדש מקיש בשיחה הראשונה את מספר הטלפון של מי שהמליץ לו,
// ושניהם מקבלים 20 שאלות נוספות ביום לשבוע. כל הזמנה מוסיפה עוד שבוע.
import { hasDb, sql } from './db.js';

export const REF_BONUS = 20;
const REF_DAYS = 7;

let ready = null;
function ensure() {
  ready ||= (async () => {
    await sql`create table if not exists referrals (new_phone text primary key, ref_phone text not null, at timestamptz not null default now())`;
    await sql`create table if not exists ref_bonus (phone text primary key, until timestamptz not null)`;
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const norm = (t) => {
  let d = String(t || '').replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  return /^0\d{8,9}$/.test(d) ? d : null;
};

// כמה שאלות נוספות יש היום למתקשר הזה (0 או REF_BONUS)
export async function referralBonus(phone) {
  if (!hasDb || !phone || phone.startsWith('hidden')) return 0;
  await ensure();
  const [r] = await sql`select until from ref_bonus where phone = ${phone} and until > now()`;
  return r ? REF_BONUS : 0;
}

async function addWeek(phone) {
  await sql`insert into ref_bonus (phone, until) values (${phone}, now() + make_interval(days => ${REF_DAYS}))
    on conflict (phone) do update set until = greatest(ref_bonus.until, now()) + make_interval(days => ${REF_DAYS})`;
}

// רישום הזמנה. מחזיר {ok, refName} או {error}
export async function registerReferral(newPhone, refInput) {
  if (!hasDb) return { error: 'אין מסד' };
  await ensure();
  const ref = norm(refInput);
  if (!ref) return { error: 'bad' };
  if (ref === newPhone) return { error: 'self' };
  const [exists] = await sql`select coalesce(name, '') as name from callers where phone = ${ref}`;
  if (!exists) return { error: 'unknown' };
  const [already] = await sql`select 1 from referrals where new_phone = ${newPhone}`;
  if (already) return { error: 'already' };
  await sql`insert into referrals (new_phone, ref_phone) values (${newPhone}, ${ref}) on conflict do nothing`;
  await addWeek(newPhone);
  await addWeek(ref);
  // הודעה למזמין בשיחה הבאה שלו
  const [me] = await sql`select coalesce(name, '') as name from callers where phone = ${newPhone}`;
  const who = String(me?.name || '').trim().split(/\s+/)[0];
  const { addNotice } = await import('./notices.js');
  await addNotice({
    kind: 'say', target: ref, once: true, hours: 24 * REF_DAYS, label: 'חבר הצטרף',
    text: `חדשות טובות! ${who ? who : 'חבר'} הצטרף לבוטי בזכותכם, ולכן קיבלתם עוד ${REF_BONUS} שאלות ביום לשבוע הקרוב. תודה שאתם משתפים.`,
  }).catch(() => {});
  return { ok: true, refName: String(exists.name || '').trim().split(/\s+/)[0] };
}

export async function referralStats(phone) {
  if (!hasDb) return { invited: 0 };
  await ensure();
  const [r] = await sql`select count(*)::int as n from referrals where ref_phone = ${phone}`;
  const [b] = await sql`select until from ref_bonus where phone = ${phone}`;
  const [by] = await sql`select ref_phone from referrals where new_phone = ${phone}`;
  return { invited: r.n, bonusUntil: b?.until || null, invitedBy: by?.ref_phone || null };
}
