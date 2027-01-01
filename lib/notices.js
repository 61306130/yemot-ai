// הודעות והתערבויות של המנהל בשיחות של בוטי.
// סוגים:
//   say    - בוטי אומר את הטקסט בתחילת השיחה הבאה (חדשות במערכת, "שלום מאליהו הנביא"...)
//   prompt - הוראה ל-AI בשיחות עם המתקשר (או עם כולם), עד שמבטלים או שפג התוקף
//   code   - המתקשר לא יכול לדבר עם בוטי עד שהוא מקיש קוד
// target: מספר טלפון, או '*' לכל המתקשרים.
// once: say - פעם אחת לכל מתקשר. code - אחרי קוד נכון לא מבקשים שוב (אחרת - בכל שיחה).
import { hasDb, sql } from './db.js';
import { digitsRead } from './yemot.js';

const NEWS_V1 =
  'חדש אצל בוטי! אפשר לבקש ממני תזכורות, למשל: תזכיר לי בשעה חמש להתפלל, ותקבלו צינתוק בזמן. ' +
  'רוצים יותר שאלות ביום? פתחו מערכת בוטי משלכם בשלוחה אפס בתפריט הראשי. ' +
  'ועוד טיפ: באמצע התשובה שלי אפשר להקיש סולמית, כדי לדלג ולשאול מיד שאלה חדשה.';
const DEFAULT_NEWS =
  'חדש אצל בוטי! אפשר לבקש ממני תזכורות, למשל: תזכיר לי בשעה חמש להתפלל, ותקבלו צינתוק בזמן. ' +
  'רוצים יותר שאלות ביום? פתחו מערכת בוטי משלכם בשלוחה כוכבית בתפריט הראשי. ' +
  'רוצים לעדכן את השם שלכם? פשוט תגידו לי: אני רוצה לשנות את השם. ' +
  'ועוד טיפ: באמצע התשובה שלי אפשר להקיש סולמית, כדי לדלג ולשאול מיד שאלה חדשה.';

let ready = null;
export function ensureNotices() {
  if (!hasDb) return Promise.resolve();
  ready ||= (async () => {
    const [{ exists }] = await sql`select to_regclass('public.bot_notices') is not null as exists`;
    await sql`create table if not exists bot_notices (
      id serial primary key,
      kind text not null default 'say',
      target text not null default '*',
      text text not null default '',
      code text,
      once boolean not null default true,
      active boolean not null default true,
      label text not null default '',
      created_at timestamptz not null default now(),
      expires_at timestamptz
    )`;
    await sql`create table if not exists bot_notice_seen (
      notice_id int not null, phone text not null, at timestamptz not null default now(),
      primary key (notice_id, phone)
    )`;
    // max_plays: כמה פעמים לכל מתקשר (למשל 5), ואז להפסיק. audience: 'all' או 'no_personal' (רק מי שאין לו מספר אישי)
    await sql`alter table bot_notices add column if not exists max_plays int`.catch(() => {});
    await sql`alter table bot_notices add column if not exists audience text not null default 'all'`.catch(() => {});
    await sql`alter table bot_notice_seen add column if not exists plays int not null default 1`.catch(() => {});
    // פעם ראשונה: הודעת "מה חדש" על התכונות החדשות
    if (!exists) await sql`insert into bot_notices (kind, target, text, label) values ('say', '*', ${DEFAULT_NEWS}, 'מה חדש')`;
    // הודעה לכל המשתמשים על "הזמינו חבר" (פעם אחת לכל מתקשר)
    const INVITE = 'חדש בבוטי: הזמינו חבר וקבלו מתנה. חבר שמצטרף ומקיש בשיחה הראשונה שלו את מספר הטלפון שלכם, ושניכם מקבלים עוד עשר שאלות ביום לשבוע הקרוב. כל חבר נוסף מוסיף עוד שבוע.';
    const [inv] = await sql`select id, text from bot_notices where label = 'הזמנת חברים'`;
    if (!inv) await sql`insert into bot_notices (kind, target, text, label) values ('say', '*', ${INVITE}, 'הזמנת חברים')`;
    else if (inv.text.includes('עשרים')) {
      // תיקון: 10 שאלות (לא 20) לשבוע הקרוב - ומי ששמע את הגרסה הקודמת ישמע את המתוקנת
      await sql`update bot_notices set text = ${INVITE} where id = ${inv.id}`;
      await sql`delete from bot_notice_seen where notice_id = ${inv.id}`;
    }
    // "מה חדש": פתיחת מערכת בשלוחה כוכבית (לא אפס)
    await sql`update bot_notices set text = replace(text, 'בשלוחה אפס', 'בשלוחה כוכבית') where text like '%בשלוחה אפס%'`;
    // הגרסה הראשונה של "מה חדש" (בלי עדכון השם) - מעדכנים, וגם מי ששמע אותה ישמע שוב
    const old = await sql`select id from bot_notices where text = ${NEWS_V1}`;
    for (const o of old) {
      await sql`update bot_notices set text = ${DEFAULT_NEWS} where id = ${o.id}`;
      await sql`delete from bot_notice_seen where notice_id = ${o.id}`;
    }
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const normTarget = (t) => {
  const s = String(t ?? '*').trim();
  if (s === '*' || s === '' || s === 'all') return '*';
  // כל מי שמתקשר לבוטי דרך מערכת מסוימת (sys:<מספר מערכת>), או דרך הקו הראשי בלבד (sys:main)
  const m = s.match(/^sys:(main|\d{6,12})$/);
  if (m) return 'sys:' + m[1];
  let d = s.replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (!/^0\d{8,9}$/.test(d)) throw new Error('מספר טלפון לא תקין');
  return d;
};

// מחיקה אוטומטית של הודעות אישיות שכבר נשמעו: הודעה שנועדה למתקשר מסוים (לא לכולם / לא לקו),
// וכבר נשמעה על ידו (או הגיעה למספר ההשמעות שהוגדר) - נמחקת מעצמה מרשימת ההודעות.
export async function cleanupConsumedNotices() {
  if (!hasDb) return;
  await ensureNotices();
  const done = await sql`select n.id from bot_notices n
    where n.kind = 'say' and n.target ~ '^0[0-9]{8,9}$' and exists (
      select 1 from bot_notice_seen s where s.notice_id = n.id and s.phone = n.target
        and (n.max_plays is null or s.plays >= n.max_plays))`.catch(() => []);
  for (const r of done) {
    await sql`delete from bot_notice_seen where notice_id = ${r.id}`.catch(() => {});
    await sql`delete from bot_notices where id = ${r.id}`.catch(() => {});
  }
  return done.length;
}

export async function listNotices() {
  await ensureNotices();
  await cleanupConsumedNotices().catch(() => {});
  try {
    return await sql`select n.*, (select count(*)::int from bot_notice_seen s where s.notice_id = n.id) as seen,
      coalesce((select name from callers c where c.phone = n.target),
        (select 'מערכת של ' || coalesce(nullif(sy.owner_name, ''), sy.did) from systems sy where 'sys:' || sy.did = n.target),
        case when n.target = 'sys:main' then 'הקו הראשי בלבד' end) as target_name
      from bot_notices n order by n.active desc, n.id desc`;
  } catch {
    // אין עדיין טבלת מערכות
    return sql`select n.*, (select count(*)::int from bot_notice_seen s where s.notice_id = n.id) as seen,
      (select name from callers c where c.phone = n.target) as target_name
      from bot_notices n order by n.active desc, n.id desc`;
  }
}

export async function addNotice({ kind = 'say', target = '*', text = '', code = null, once = true, hours = null, label = '', maxPlays = null, audience = 'all' }) {
  await ensureNotices();
  if (!['say', 'prompt', 'code'].includes(kind)) throw new Error('סוג לא מוכר');
  const t = normTarget(target);
  const c = kind === 'code' ? String(code || '').replace(/\D/g, '') : null;
  if (kind === 'code' && (c.length < 2 || c.length > 8)) throw new Error('הקוד צריך להיות 2 עד 8 ספרות');
  if (kind !== 'code' && !String(text).trim()) throw new Error('חסר טקסט');
  const exp = Number(hours) > 0 ? new Date(Date.now() + Number(hours) * 3600e3) : null;
  const mp = Number(maxPlays) > 0 ? Math.min(99, Math.floor(Number(maxPlays))) : null;
  const aud = audience === 'no_personal' ? 'no_personal' : 'all';
  const [r] = await sql`insert into bot_notices (kind, target, text, code, once, label, expires_at, max_plays, audience)
    values (${kind}, ${t}, ${String(text).trim().slice(0, 1500)}, ${c}, ${once !== false}, ${String(label || '').slice(0, 60)}, ${exp}, ${mp}, ${aud}) returning *`;
  return r;
}

export async function updateNotice(id, patch = {}) {
  await ensureNotices();
  const cur = (await sql`select * from bot_notices where id = ${Number(id)}`)[0];
  if (!cur) throw new Error('לא נמצא');
  const next = {
    active: patch.active ?? cur.active,
    text: patch.text != null ? String(patch.text).slice(0, 1500) : cur.text,
    label: patch.label != null ? String(patch.label).slice(0, 60) : cur.label,
    once: patch.once ?? cur.once,
  };
  await sql`update bot_notices set active = ${next.active}, text = ${next.text}, label = ${next.label}, once = ${next.once} where id = ${cur.id}`;
  // "שלח שוב לכולם": מוחקים את מי ששמע
  if (patch.resend) await sql`delete from bot_notice_seen where notice_id = ${cur.id}`;
  return { ok: true };
}

export async function deleteNotice(id) {
  await ensureNotices();
  await sql`delete from bot_notice_seen where notice_id = ${Number(id)}`;
  await sql`delete from bot_notices where id = ${Number(id)}`;
  return { ok: true };
}

// ההודעות הפעילות למתקשר הזה (שלא פג תוקפן ושלא שמע, אם הן חד פעמיות)
async function activeFor(phone, kind) {
  if (!hasDb || !phone || phone.startsWith('hidden')) return [];
  await ensureNotices();
  // המערכת שדרכה הגיעה השיחה (או הקו הראשי)
  const { currentSystem } = await import('./systems.js');
  const sysT = 'sys:' + (currentSystem()?.did || 'main');
  return sql`select n.* from bot_notices n
    where n.kind = ${kind} and n.active and (n.expires_at is null or n.expires_at > now())
      and (n.target = '*' or n.target = ${phone} or n.target = ${sysT})
      -- מעקב שמיעה: לפי max_plays (עד N פעמים), אחרת לפי once (פעם אחת), אחרת תמיד
      and (
        case when n.max_plays is not null
             then coalesce((select s.plays from bot_notice_seen s where s.notice_id = n.id and s.phone = ${phone}), 0) < n.max_plays
             when n.once
             then not exists (select 1 from bot_notice_seen s where s.notice_id = n.id and s.phone = ${phone})
             else true end)
      -- קהל: 'no_personal' = רק למי שאין לו מספר אישי (לא בעל מערכת פעילה)
      and not (coalesce(n.audience, 'all') = 'no_personal' and exists (select 1 from systems sy where sy.owner_phone = ${phone} and sy.status = 'active'))
    order by (n.target = '*') desc, n.id`;
}
// מסמן שמיעה וסופר: בפעם הראשונה plays=1, ואחר כך מגדיל
const markSeen = (id, phone) => sql`insert into bot_notice_seen (notice_id, phone, plays) values (${id}, ${phone}, 1)
  on conflict (notice_id, phone) do update set plays = bot_notice_seen.plays + 1, at = now()`.catch(() => {});

// טקסט להשמעה בתחילת השיחה - הודעות כלליות בלבד (לא הודעה אישית מההנהלה, שמוכרזת בנפרד)
export async function greetingNotices(phone) {
  const rows = (await activeFor(phone, 'say').catch(() => [])).filter((r) => r.target !== phone);
  for (const r of rows) if (r.once || r.max_plays != null) await markSeen(r.id, phone);
  return rows.map((r) => r.text.trim()).filter(Boolean).join(' ');
}

// הודעה אישית מההנהלה למתקשר הזה (target = הטלפון). מוכרזת בבירור בכניסה, לפני הכול.
export async function managementMessages(phone) {
  const rows = (await activeFor(phone, 'say').catch(() => [])).filter((r) => r.target === phone);
  for (const r of rows) if (r.once || r.max_plays != null) await markSeen(r.id, phone);
  const txt = rows.map((r) => r.text.trim()).filter(Boolean).join('. ');
  if (!txt) return '';
  return rows.length > 1 ? `יש לכם הודעות מההנהלה. להלן ההודעות. ${txt}` : `יש לכם הודעה מההנהלה. להלן ההודעה. ${txt}`;
}

// הוראות מהמנהל ל-AI לשיחה עם המתקשר הזה
export async function promptNotices(phone) {
  const rows = await activeFor(phone, 'prompt').catch(() => []);
  if (!rows.length) return '';
  return '\n\nהוראות מיוחדות מהמנהל לשיחה הזו (חובה למלא אותן):\n' + rows.map((r) => '- ' + r.text.trim()).join('\n');
}

// שער קוד: מחזיר תשובה לימות (בקשת קוד / ניתוק), או null כשאפשר להמשיך
export async function codeGate(p, phone, sayFn) {
  const rows = await activeFor(phone, 'code').catch(() => []);
  if (!rows.length) return null;
  const gate = rows[0];
  const keys = Object.keys(p).filter((k) => /^cd\d+$/.test(k)).sort((a, b) => Number(a.slice(2)) - Number(b.slice(2)));

  // קוד נכון בשיחה הזו (גם בבקשות הבאות של אותה שיחה הקוד נשאר בפרמטרים)
  if (keys.some((k) => String(p[k] || '').replace(/\D/g, '') === gate.code)) {
    if (gate.once) await markSeen(gate.id, phone);
    return null;
  }
  if (keys.length >= 3) return `id_list_message=${await sayFn('הקוד שגוי. להתראות.', { cache: true })}&go_to_folder=hangup`;
  const ask = keys.length === 0
    ? (gate.text?.trim() || 'כדי לדבר עם בוטי, הקישו את הקוד, ובסיום סולמית.')
    : 'הקוד שגוי. נסו שוב, ובסיום הקישו סולמית.';
  return digitsRead([await sayFn(ask, { cache: true })], `cd${keys.length + 1}`, { min: 1, max: 8, secWait: 12 });
}
