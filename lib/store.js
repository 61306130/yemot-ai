// תשתית משותפת: הגדרות שנערכות מאתר הניהול, מצב זמני של שיחות, יומן שגיאות וסטטיסטיקת שימוש.
import { hasDb, sql, ensureSchema } from './db.js';
import { currentSystem, countSystemError } from './systems.js';

let ready;
export function ensureStore() {
  if (!hasDb) return Promise.resolve();
  ready ||= ensureSchema()
    .then(
      () => sql`
    create table if not exists settings (
      key text primary key, value jsonb, updated_at timestamptz not null default now());
    create table if not exists ivr_state (
      key text primary key, state jsonb not null, updated_at timestamptz not null default now());
    create table if not exists error_log (
      id bigserial primary key, source text, message text, created_at timestamptz not null default now());
    create index if not exists error_log_time_idx on error_log(created_at desc);
    -- הוספת עמודה רק אם חסרה: alter table נועל את הטבלה גם כשהעמודה קיימת, ובכל הפעלה זה תוקע בקשות
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'error_log' and column_name = 'did') then
        set local lock_timeout = '3s';
        alter table error_log add column did text;
      end if;
    end $$;
    -- מגבלת שאלות יומית אישית למתקשר (ריק = ברירת המחדל, 0 = בלי הגבלה)
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'callers' and column_name = 'daily_limit') then
        set local lock_timeout = '3s';
        alter table callers add column daily_limit int;
      end if;
    end $$;
    -- מתקשרים בלי סינון תכנים (נקבע בכרטיס המשתמש באתר)
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'callers' and column_name = 'no_filter') then
        set local lock_timeout = '3s';
        alter table callers add column no_filter boolean not null default false;
      end if;
    end $$;
    -- מנהלים: מזוהים רק לפי מספר הטלפון שסומן באתר (לא לפי מה שאומרים בשיחה)
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'callers' and column_name = 'is_admin') then
        set local lock_timeout = '3s';
        alter table callers add column is_admin boolean not null default false;
      end if;
    end $$;
    -- אישור תנאי שימוש: הגרסה האחרונה שהמתקשר אישר, ומתי (0/ריק = לא אישר)
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'callers' and column_name = 'terms_version') then
        set local lock_timeout = '3s';
        alter table callers add column terms_version int not null default 0;
      end if;
    end $$;
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'callers' and column_name = 'terms_at') then
        set local lock_timeout = '3s';
        alter table callers add column terms_at timestamptz;
      end if;
    end $$;
    create table if not exists usage_daily (
      day date not null, kind text not null, provider text not null, count int not null default 0,
      primary key (day, kind, provider));
    -- חזרה חד-פעמית לקול של אברי בכל המודולים (אפשר להחליף באתר)
    insert into settings (key, value) values ('voice.migrated_google', 'true') on conflict (key) do nothing;
    insert into settings (key, value)
      select 'voice.name', '"he-IL-AvriNeural"' where not exists (select 1 from settings where key = 'voice.migrated_avri')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('voice.migrated_avri', 'true') on conflict (key) do nothing;
    insert into settings (key, value)
      select 'bot.dailyLimit', '20' where not exists (select 1 from settings where key = 'bot.limit_migrated_20')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('bot.limit_migrated_20', 'true') on conflict (key) do nothing;
    -- כיבוי חד-פעמי של נקדן דיקטה (הניקוד שלו נשמע רע בקול Chirp)
    insert into settings (key, value) select 'voice.nakdan', 'false' where not exists (select 1 from settings where key = 'voice.nakdan_off_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('voice.nakdan_off_migrated', 'true') on conflict (key) do nothing;
    -- מהירות התשובות: 8 (חד-פעמי, למקרה שנשמר 0 באתר)
    insert into settings (key, value) select 'voice.answerRate', '8' where not exists (select 1 from settings where key = 'voice.answer_rate_migrated_8')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('voice.answer_rate_migrated_8', 'true') on conflict (key) do nothing;
    -- תפריט ראשי חדש (חד-פעמי): "לחצו" במקום "הקישו" (הקול קרא "היקישו"), "ששמעתם", פודקאסטים, הקרדיט בסוף
    insert into settings (key, value) select 'menu.text', to_jsonb('שלום, הגעתם לבוטי. לבוטי העוזר החכם, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון החכם, הקישו חמש. לפודקאסטים, הקישו שמונה. לפתיחת מערכת משלכם עם כל השירותים האלה, הקישו כוכבית. לחזרה למקום האחרון ששמעתם, הקישו סולמית. המערכת הוקמה על ידי שמעיה.'::text) where not exists (select 1 from settings where key = 'menu.v5_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('menu.v5_migrated', 'true') on conflict (key) do nothing;
    -- תפריט v6 (חד-פעמי): שלוחה 4 = מידע על חנויות ועסקים
    insert into settings (key, value) select 'menu.text', to_jsonb('שלום, הגעתם לבוטי. לבוטי העוזר החכם, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון החכם, הקישו חמש. לפודקאסטים, הקישו שמונה. לפתיחת מערכת משלכם עם כל השירותים האלה, הקישו כוכבית. לחזרה למקום האחרון ששמעתם, הקישו סולמית. המערכת הוקמה על ידי שמעיה.'::text) where not exists (select 1 from settings where key = 'menu.v6_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('menu.v6_migrated', 'true') on conflict (key) do nothing;
    -- תפריט v7 (חד-פעמי): מזג אוויר (שש), פנייה להנהלה (אפס), תקנון (סולמית), ניסוח משופר
    insert into settings (key, value) select 'menu.text', to_jsonb('שלום, הגעתם לבוטי, העוזר החכם שבטלפון. לשיחה עם בוטי שעונה על כל שאלה, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון, הקישו חמש. למזג האוויר לפי מיקום, הקישו שש. לפודקאסטים, הקישו שמונה. לפנייה או הודעה להנהלה, הקישו אפס. לפתיחת מערכת בוטי משלכם, או לחיבור שירות מבוטי למערכת שלכם, הקישו כוכבית. לתקנון השימוש ולמידע נוסף, הקישו סולמית. המערכת הוקמה על ידי שמעיה.'::text) where not exists (select 1 from settings where key = 'menu.v7_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('menu.v7_migrated', 'true') on conflict (key) do nothing;
    -- תפריט v8 (חד-פעמי): בלי "העוזר החכם שבטלפון" ובלי שורת הקרדיט
    insert into settings (key, value) select 'menu.text', to_jsonb('שלום, הגעתם לבוטי. לשיחה עם בוטי שעונה על כל שאלה, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון, הקישו חמש. למזג האוויר לפי מיקום, הקישו שש. לפודקאסטים, הקישו שמונה. לפנייה או הודעה להנהלה, הקישו אפס. לפתיחת מערכת בוטי משלכם, או לחיבור שירות מבוטי למערכת שלכם, הקישו כוכבית. לתקנון השימוש ולמידע נוסף, הקישו סולמית.'::text) where not exists (select 1 from settings where key = 'menu.v8_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('menu.v8_migrated', 'true') on conflict (key) do nothing;
    -- תפריט v9 (חד-פעמי): ניקוד השם "בוטי" בטקסט
    insert into settings (key, value) select 'menu.text', to_jsonb('שלום, הגעתם לְבּוֹטִי. לשיחה עם בּוֹטִי שעונה על כל שאלה, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון, הקישו חמש. למזג האוויר לפי מיקום, הקישו שש. לפודקאסטים, הקישו שמונה. לפנייה או הודעה להנהלה, הקישו אפס. לפתיחת מערכת בּוֹטִי משלכם, או לחיבור שירות מִבּוֹטִי למערכת שלכם, הקישו כוכבית. לתקנון השימוש ולמידע נוסף, הקישו סולמית.'::text) where not exists (select 1 from settings where key = 'menu.v9_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('menu.v9_migrated', 'true') on conflict (key) do nothing;
    -- הודעת הפתיחה של בוטי (חד-פעמי)
    insert into settings (key, value) select 'bot.greeting', to_jsonb('שלום, כאן בוטי העוזר החכם! שאלו אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.'::text) where not exists (select 1 from settings where key = 'bot.greeting_v4_migrated')
      on conflict (key) do update set value = excluded.value, updated_at = now();
    insert into settings (key, value) values ('bot.greeting_v4_migrated', 'true') on conflict (key) do nothing;
    -- המערכת הוקמה על ידי שמעיה (במקום 6130)
    update settings set value = to_jsonb(replace(value #>> '{}', 'המערכת הוקמה באמצעות שש, אחת, שלוש, אפס. מערכות טלפוניה.', 'המערכת הוקמה על ידי שמעיה.')), updated_at = now()
      where key in ('menu.text', 'systems.menuText') and value #>> '{}' like '%שש, אחת, שלוש, אפס%';
    update settings set value = '"שלום, כאן בוטי. שאל אותי כל שאלה אחרי הצליל, ובסיום הקש סולמית"', updated_at = now()
      where key = 'bot.greeting' and value::text = '"שלום. אני העוזר החכם. שאל אותי כל שאלה אחרי הצליל, ובסיום הקש סולמית"';
    update settings set value = to_jsonb(replace(value #>> '{}', 'לעוזר החכם, הקישו אחת', 'לבוטי, העוזר החכם, הקישו אחת')), updated_at = now()
      where key = 'menu.text' and value #>> '{}' like '%לעוזר החכם, הקישו אחת%';
    -- הסרת אופציית "חיבור שירות למערכת שלכם" מהתפריט (לא רלוונטי יותר - רק מספר אישי מלא)
    update settings set value = to_jsonb(replace(value #>> '{}', ', או לחיבור שירות מִבּוֹטִי למערכת שלכם', '')), updated_at = now()
      where key in ('menu.text', 'systems.menuText') and value #>> '{}' like '%או לחיבור שירות מִבּוֹטִי למערכת שלכם%';
    update settings set value = to_jsonb(replace(value #>> '{}', ', או לחיבור שירות מבוטי למערכת שלכם', '')), updated_at = now()
      where key in ('menu.text', 'systems.menuText') and value #>> '{}' like '%או לחיבור שירות מבוטי למערכת שלכם%';
  `.simple()
    )
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

// ---------- הגדרות ----------
const DEFAULTS = {
  'bot.prompt': '',
  'bot.greeting': 'שלום, כאן בוטי העוזר החכם! שאלו אותי כל שאלה אחרי הצליל, ובסיום הקישו סולמית.',
  'bot.search': true,
  'bot.dailyLimit': 20, // מקסימום שאלות לבוט לכל מתקשר ביום (0 = בלי הגבלה)
  'bot.dailyLimitOwner': 40, // מי שפתח מערכת אישית
  'bot.upgradeFolder': '/Star', // לאן מעבירים מי שרוצה לפתוח מערכת (שלוחת הכוכבית)
  'bot.filter': true, // סינון תכנים (הוראה ל-AI + מילים חסומות)
  'bot.filterSmart': true, // בדיקה חכמה של כל שאלה ותשובה (מודל קטן ב-Groq)
  'bot.filterWords': 'סקס, פורנו, פורנוגרפיה, קזינו',
  'bot.filterReply': '',
  'bot.music': false, // מנגינה בזמן שבוטי חושב (כבויה עד שתיבחר מנגינה)
  'bot.niqqud': true, // ניקוד מלא של ה-AI בתשובות הבוט, לשיפור ההגייה
  'voice.nakdan': false, // נקדן דיקטה - כבוי (נשמע רע עם Chirp). ה-AI מנקד את התשובות בעצמו
  'voice.answerRate': 8, // מהירות ההקראה של התשובות של בוטי (0 נשמע ישנוני, 15 מהיר מדי)
  'voice.rate': 15, // מהירות דיבור באחוזים (0 = רגיל)
  'voice.name': process.env.VOICE_NAME || 'he-IL-AvriNeural',
  'voice.enabled': process.env.VOICE_OFF !== '1',
  'news.refreshMinutes': 15,
  'news.feeds': null, // null = ברירת המחדל שבקוד
  'menu.text': 'שלום, הגעתם לְבּוֹטִי. לשיחה עם בּוֹטִי שעונה על כל שאלה, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון, הקישו חמש. למזג האוויר לפי מיקום, הקישו שש. לפודקאסטים, הקישו שמונה. לפנייה או הודעה להנהלה, הקישו אפס. לפתיחת מערכת בּוֹטִי משלכם, הקישו כוכבית. לתקנון השימוש ולמידע נוסף, הקישו סולמית.',
  'menu.path': '/M1000',
  'transit.enabled': true,
  'podcast.enabled': true,
};
const cache = globalThis.__settingsCache || (globalThis.__settingsCache = { at: 0, map: {} });

export async function getSettings() {
  if (!hasDb) return { ...DEFAULTS };
  if (Date.now() - cache.at < 20000) return { ...DEFAULTS, ...cache.map };
  try {
    await ensureStore();
    const rows = await sql`select key, value from settings`;
    cache.map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    cache.at = Date.now();
  } catch (e) {
    console.error('הגדרות: קריאה נכשלה', e.message);
  }
  return { ...DEFAULTS, ...cache.map };
}

export async function getSetting(key) {
  return (await getSettings())[key];
}

export async function setSettings(obj) {
  if (!hasDb) throw new Error('אין מסד נתונים');
  await ensureStore();
  for (const [key, value] of Object.entries(obj)) {
    await sql`insert into settings (key, value, updated_at) values (${key}, ${sql.json(value)}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
  cache.at = 0;
}

export { DEFAULTS as SETTING_DEFAULTS };

// ---------- מצב זמני (למשל מצב שיחה בשלוחת ניהול) ----------
const memState = globalThis.__ivrState || (globalThis.__ivrState = new Map());

export async function loadState(key) {
  if (!hasDb) return memState.get(key) || null;
  await ensureStore();
  const [row] = await sql`select state from ivr_state where key = ${key}`;
  return row?.state || null;
}

export async function saveState(key, state) {
  if (!hasDb) return void memState.set(key, state);
  await ensureStore();
  await sql`insert into ivr_state (key, state, updated_at) values (${key}, ${sql.json(state)}, now())
    on conflict (key) do update set state = excluded.state, updated_at = now()`;
}

// ---------- יומן שגיאות ----------
export function logError(source, err) {
  const message = String(err?.stack || err?.message || err).slice(0, 2000);
  console.error(`[${source}]`, message);
  if (!hasDb) return;
  const did = currentSystem()?.did || null; // שגיאה במערכת של משתמש - נרשמת עליה
  // חסימות סינון, ותקלות קול שהיה להן גיבוי (הושמע קול אחר), הן לא תקלות של המערכת
  if (did && !['filter', 'filter-ok', 'voice-late', 'voice-fail', 'chirp-fail', 'voice-pause', 'voice-fallback', 'reminder-sent'].includes(source)) countSystemError();
  ensureStore()
    .then(() => sql`insert into error_log (source, message, did) values (${source}, ${message}, ${did})`)
    .catch(() => {});
}

// ---------- תיעוד חיפושים (מזג אוויר, חנויות ועסקים) ----------
let lookupsReady = null;
function ensureLookups() {
  return (lookupsReady ||= sql`create table if not exists lookups (
    id serial primary key, kind text not null, phone text, text text, sys text,
    created_at timestamptz not null default now())`.then(() => sql`create index if not exists lookups_kind_at on lookups (kind, created_at desc)`.catch(() => {})))
    .catch((e) => { lookupsReady = null; throw e; });
}
export function logLookup(kind, phone, text, sys = '') {
  if (!hasDb || !phone || String(phone).startsWith('hidden') || !String(text || '').trim()) return Promise.resolve();
  return ensureLookups()
    .then(() => sql`insert into lookups (kind, phone, text, sys) values (${kind}, ${String(phone)}, ${String(text).slice(0, 120)}, ${String(sys || '')})`)
    .then(() => { if (Math.random() < 0.02) return sql`delete from lookups where created_at < now() - interval '60 days'`; })
    .catch(() => {});
}
export async function recentLookups(kind, limit = 80) {
  if (!hasDb) return [];
  await ensureLookups();
  return sql`select l.kind, l.text, l.sys, l.created_at, coalesce(c.name, '') as name, l.phone
    from lookups l left join callers c on c.phone = l.phone
    where (${kind || ''} = '' or l.kind = ${kind || ''}) order by l.id desc limit ${Math.min(300, limit)}`.catch(() => []);
}

// ---------- סטטיסטיקת שימוש (כמה פעמים כל ספק עבד היום) ----------
export function countUsage(kind, provider) {
  if (!hasDb) return;
  ensureStore()
    .then(
      () => sql`insert into usage_daily (day, kind, provider, count)
        values ((now() at time zone 'Asia/Jerusalem')::date, ${kind}, ${provider}, 1)
        on conflict (day, kind, provider) do update set count = usage_daily.count + 1`
    )
    .catch(() => {});
}
