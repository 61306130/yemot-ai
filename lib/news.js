// שלוחת חדשות: מושך כותרות מאתרי חדשות, ה-AI מסכם למהדורה קצרה.
// המהדורה נבנית ברקע כל חצי שעה (טריגר מתוזמן ב-Cloudflare -> /api/news-refresh),
// כך שמתקשר לא מחכה לבנייה. אם הטריגר לא רץ - נבנית מחדש כשמישהו נכנס והיא ישנה.
import { hasDb, sql, ensureSchema } from './db.js';
import { newsAnswer, moderate } from './ai.js';
import { holyState } from './shabbat.js';
import { numberWords, speakablePlain } from './hebnum.js';

// חדשות כלליות (רוב המהדורה) + אתרים חרדיים. מכל אתר לוקחים מספר דומה של ידיעות, כדי שאף אחד לא ישתלט
const FEEDS = [
  { name: 'ynet', url: 'https://www.ynet.co.il/Integration/StoryRss1854.xml', take: 12 },
  { name: 'מעריב', url: 'https://www.maariv.co.il/Rss/RssFeedsMivzakiChadashot', take: 12 },
  { name: 'וואלה', url: 'https://rss.walla.co.il/feed/22', take: 12 },
  { name: 'כיכר השבת', url: 'https://www.kikar.co.il/feed', take: 7 },
  { name: 'JDN', url: 'https://www.jdn.co.il/feed/', take: 4 },
  { name: 'המחדש', url: 'https://www.hm-news.co.il/feed/', take: 4 },
];
// מהדורה חדשה נבנית פעם בשעה (בשעה עגולה). ישנה מ-75 דקות = הטריגר לא רץ, בונים בכניסה
const STALE_MS = 75 * 60 * 1000;
// לילה: לא בונים מהדורה לבד. רק כשמישהו נכנס לשלוחה, ואם המהדורה בת יותר משעה - בונים חדשה בשבילו
export const NIGHT = { from: 0, to: 5 }; // 00:00 עד 05:00 (שעון ישראל). מ-5 בבוקר מהדורה מוכנה כל שעה - קמים מוקדם לתפילה
export function israelNow(d = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).filter((x) => x.type !== 'literal').map((x) => [x.type, Number(x.value)]));
  return { hour: parts.hour, minute: parts.minute };
}
export function isNight(d = new Date()) {
  const { hour } = israelNow(d);
  return NIGHT.from <= NIGHT.to ? hour >= NIGHT.from && hour < NIGHT.to : hour >= NIGHT.from || hour < NIGHT.to;
}

// גיבוי בזיכרון למקרה שאין מסד נתונים
const mem = globalThis.__newsCache || (globalThis.__newsCache = { data: null, at: 0, building: null });

async function ensureTable() {
  if (!hasDb) return;
  await ensureSchema();
  await sql`create table if not exists news_cache (
    id int primary key, data jsonb not null, created_at timestamptz not null default now())`;
}

async function latest() {
  await ensureTable();
  let cached = mem.data && { data: mem.data, at: mem.at };
  if (hasDb) {
    const [row] = await sql`select data, created_at from news_cache where id = 1`;
    if (row) cached = { data: row.data, at: new Date(row.created_at).getTime() };
  }
  return cached || null;
}

// בנייה ושמירה של מהדורה חדשה (מהטריגר, מכפתור באתר, או כשאין מהדורה בכלל).
// בנייה אחת בכל פעם באותו שרת.
export async function refreshBulletin() {
  if (mem.building) return mem.building;
  mem.building = (async () => {
    const fresh = await buildBulletin();
    mem.data = fresh;
    mem.at = Date.now();
    if (hasDb) {
      await ensureTable();
      await sql`insert into news_cache (id, data, created_at) values (1, ${sql.json(fresh)}, now())
        on conflict (id) do update set data = excluded.data, created_at = now()`;
    }
    return fresh;
  })().finally(() => { mem.building = null; });
  return mem.building;
}

// המהדורה האחרונה שיש, גם אם ישנה. stale=true אם הגיע הזמן לבנות חדשה
export async function anyBulletin() {
  const cached = await latest().catch(() => null);
  return cached ? { data: cached.data, at: cached.at, stale: Date.now() - cached.at >= STALE_MS, ageMs: Date.now() - cached.at } : null;
}

// הטקסט המוקרא של המהדורה (משותף לשלוחה ולהכנה מראש של הקול)
export function bulletinText(b) {
  const ord = ['', 'אחת', 'שתיים', 'שלוש', 'ארבע', 'חמש', 'שש', 'שבע', 'שמונה', 'תשע'];
  // מהדורות ישנות (לפני השינוי) - עם הכותרת, כמו קודם
  const body = b.v >= 2
    ? b.items.map((x, i) => `ידיעה ${ord[i + 1] || i + 1}. ${x.summary}`)
    : b.items.map((x, i) => `ידיעה ${ord[i + 1] || i + 1}. ${x.title}. ${x.summary}`);
  // הפתיח (יום, תאריך ושעה) מחושב חי בזמן ההקראה - כדי שהשעה וחלק היום (בבוקר/בערב/בלילה)
  // יתאימו לרגע שבו המאזין שומע, ולא לזמן שבו נבנתה המהדורה (שאחרת גרם ל"10 בבוקר" בלילה).
  return [openingFor(new Date(), { after: b.after }), ...body, b.closing || CLOSING].filter(Boolean).join('\n');
}

const CLOSING = 'זו הייתה מהדורת החדשות של בוטי.';
// פתיחה קבועה: יום, תאריך עברי ושעה. למשל "מהדורת החדשות של בוטי. מוצאי שבת קודש, שמונה עשר בכסלו. השעה 20:30."
export function openingFor(d = new Date(), { after = false } = {}) {
  const tz = 'Asia/Jerusalem';
  const wd = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' }).format(d);
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
  const hour = Number(hm.slice(0, 2));
  const days = { Sun: 'יום ראשון', Mon: 'יום שני', Tue: 'יום שלישי', Wed: 'יום רביעי', Thu: 'יום חמישי', Fri: 'יום שישי, ערב שבת קודש', Sat: 'מוצאי שבת קודש' };
  let day = days[wd] || '';
  if (wd === 'Sat' && hour < 17) day = 'שבת קודש';
  if (after && wd !== 'Sat') day = 'מוצאי החג';
  // היום העברי מתחלף בשקיעה (בקירוב לפי עונת השנה, שעון ישראל): אחרי צאת הכוכבים - התאריך של מחר
  const doy = Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400e3);
  const nightfall = 18.2 + 1.55 * Math.sin((2 * Math.PI * (doy - 80)) / 365) + 0.35;
  const hourF = hour + Number(hm.slice(3)) / 60;
  const hebDay = hourF >= nightfall ? new Date(d.getTime() + 86400e3) : d;
  let heb = '';
  try {
    const [n, ...month] = new Intl.DateTimeFormat('he-u-ca-hebrew-nu-latn', { timeZone: tz, day: 'numeric', month: 'long' }).format(hebDay).split(' ');
    heb = `${speakablePlain(numberWords(Number(n), 'm'))} ${month.join(' ')}`;
  } catch {}
  // שעה כמו ברדיו: "שמונה וחצי בערב"
  const h12 = hour % 12 || 12;
  const part = hour < 5 ? 'בלילה' : hour < 12 ? 'בבוקר' : hour < 15 ? 'בצהריים' : hour < 18 ? 'אחר הצהריים' : hour < 22 ? 'בערב' : 'בלילה';
  // דקות מעוגלות ל-5 הקרובות - כדי שמחרוזת הפתיח תהיה יציבה ותישמר במטמון הקול במקום להיבנות כל דקה
  const mm = String(Math.floor(Number(hm.slice(3)) / 5) * 5).padStart(2, '0');
  return `מהדורת החדשות של בוטי. ${[day, heb].filter(Boolean).join(', ')}. השעה ${h12}:${mm} ${part}.`;
}

// build=false: רק מהדורה שמורה ועדכנית (או null), בלי לבנות.
// build=true: מהדורה עדכנית אם יש; אחרת בונים (ואם הבנייה נכשלת - הקודמת עדיפה מכלום)
export async function getBulletin({ build = true } = {}) {
  const cached = await latest();
  if (cached && Date.now() - cached.at < STALE_MS) return cached.data;
  if (!build) return null;
  try {
    return await refreshBulletin();
  } catch (err) {
    console.error('חדשות: בניית מהדורה נכשלה:', err);
    if (cached) return cached.data;
    throw err;
  }
}

async function fetchFeed(feed) {
  const res = await fetch(feed.url, {
    signal: AbortSignal.timeout(8000),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; YemotNewsBot/1.0)' },
  });
  if (!res.ok) throw new Error(`${feed.name}: ${res.status}`);
  const xml = await res.text();
  return xml
    .split(/<item[\s>]/)
    .slice(1)
    .map((it) => ({
      source: feed.name,
      title: clean(it.match(/<title>([\s\S]*?)<\/title>/)?.[1]),
      desc: clean(it.match(/<description>([\s\S]*?)<\/description>/)?.[1]).slice(0, 400),
      date: new Date(clean(it.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]) || 0).getTime() || 0,
    }))
    .filter((x) => x.title);
}

function clean(s = '') {
  return s
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&lt;|&gt;|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function buildBulletin() {
  const st = await holyState();
  const results = await Promise.allSettled(FEEDS.map(fetchFeed));
  results.forEach((r, i) => r.status === 'rejected' && console.error('חדשות: פיד נכשל', FEEDS[i].name, String(r.reason)));
  // במוצאי שבת/חג: כל מה שהתפרסם מאז כניסת השבת (וקצת לפני). אחרת: הכי חדשות
  const since = st.after && st.since ? st.since - 2 * 3600e3 : 0;
  const items = results
    .flatMap((r, i) => (r.status === 'fulfilled'
      ? r.value.filter((x) => !since || !x.date || x.date >= since).sort((a, b) => b.date - a.date).slice(0, FEEDS[i].take * (st.after ? 2 : 1))
      : []))
    .sort((a, b) => b.date - a.date);
  if (!items.length) throw new Error('לא התקבלו ידיעות מאף אתר');

  const list = items
    .map((x, i) => `${i + 1}. [${x.source}] ${x.title}${x.desc ? ' — ' + x.desc : ''}`)
    .join('\n');

  const system = `אתה עורך חדשות בקו טלפון שמאזינים לו בעיקר חרדים. תכתוב מהדורת חדשות כללית וקצרה שתוקרא בקול בטלפון.
זו מהדורה כללית: רוב הידיעות הן החדשות הגדולות של היום (ביטחון, מדיני, פוליטיקה, כלכלה, עולם, חיי היום-יום). ידיעה מהציבור החרדי - רק אם היא באמת חשובה, ולכל היותר אחת או שתיים.
${st.after ? 'זו מהדורת מוצאי שבת (או מוצאי חג): סכם את הדברים החשובים שקרו מאז כניסת השבת, לפי הרשימה.\n' : ''}
בחירת ידיעות (5 עד 7):
- פתח בידיעה החשובה ביותר.
- גוון: לא רק ביטחון ופוליטיקה. ידיעה שנוגעת לחיי היום-יום (מחירים, תחבורה, בריאות, מזג אוויר) וידיעה מהעולם.
- הידיעה האחרונה: קלה ונעימה אם יש כזו (תחבורה, מזג אוויר, משהו אנושי וטוב). אם אין - ידיעה רגילה.
- אותו אירוע מכמה אתרים = ידיעה אחת.
- דלג לגמרי על ידיעות שלא מתאימות לציבור החרדי: צניעות, רכילות, ידוענים, ספורט, תרבות חילונית, פשיעה מינית, ופרטים מזעזעים.

איך לכתוב כל ידיעה:
- title: כותרת קצרה (עד 7 מילים) שאומרת בדיוק מה קרה, ותואמת את התוכן. לא מוקראת במהדורה.
- summary: שניים או שלושה משפטים קצרים עם העובדות בלבד: מי, מה, איפה, ומספרים אם יש. המשפט הראשון אומר מה קרה.
- details: שלושה עד חמישה משפטים עם כל הפרטים שיש ברשימה (נשמע רק למי שמבקש פרטים).
- רק עובדות שמופיעות ברשימה. בלי משפטי מילוי, בלי מסקנות ובלי פרשנות (לא "האירוע צפוי לשנות", לא "המשקיעים מנסים להבין"). אם משהו לא ודאי - "לפי הדיווחים".
- שמות רבנים ואדמו"רים במלואם, בלי ראשי תיבות: "הגאון רבי דב לנדו" (לא הגר"ד), "האדמו"ר מבעלז". בלי תוספות כמו זיע"א, שליט"א, זצ"ל - במקומן "זכר צדיק לברכה" על מי שנפטר, אם צריך.
- עברית תקנית ונכונה דקדוקית (התאמה בזכר ונקבה, בעבר והווה), משפטים קצרים, בלי סימנים מיוחדים, בלי סוגריים ובלי מקפים. בלי מרכאות של ציטוט; ראשי תיבות מקובלים כתוב עם הסימן ״ (גרשיים עבריים, לא מרכאות רגילות), למשל צה״ל, אדמו״ר, ארה״ב, ואל תוריד מהם אותיות.
- מינוח מקובל בעיתונות החרדית: יהודה ושומרון (לא הגדה המערבית), "נרצח" על יהודי שנהרג בפיגוע, "מחבל" (לא חמוש). בלי ביטויים חילוניים או גסים.
- ידיעות קשות (פיגועים, תאונות, אסונות): רציני ומכבד, בלי פרטים קשים. על פצועים אפשר לסיים ב"מאחלים החלמה מהירה" פעם אחת לכל היותר במהדורה.
- טון ניטרלי בנושאים שנויים במחלוקת. מדווחים, לא מביעים דעה.

החזר JSON בלבד: {"items":[{"title":"","summary":"","details":""}]}`;

  const { text, provider } = await newsAnswer(system, [{ role: 'user', text: list }], Date.now() + 50000, 3500);
  // ראשי תיבות עם מרכאות רגילות שוברים את ה-JSON (צה"ל) - מחליפים לגרשיים עבריים
  const raw = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1).replace(/([א-ת])"([א-ת])/g, '$1״$2');
  const json = JSON.parse(raw);
  // Gemini מכניס לפעמים מילים בערבית באמצע ("الدولية") - מוחקים אותיות לא עבריות/לטיניות
  const fix = (t) => String(t || '').replace(/[\u0600-\u06FF\u0750-\u077F]+/g, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,])/g, '$1').trim();
  let out = (json.items || []).map((x) => ({ title: fix(x.title), summary: fix(x.summary), details: fix(x.details) })).filter((x) => x.title && x.summary).slice(0, 8);
  // סינון תוכן: כל ידיעה עוברת את אותה בדיקה חכמה של הבוט (רק תוכן ממש לא מתאים יורד)
  const checks = await Promise.all(out.map((x) => moderate(`${x.title}. ${x.summary} ${x.details || ''}`).catch(() => ({ ok: null }))));
  const DROP = new Set(['immodest', 'profanity', 'forbidden', 'loshon_hara', 'secular_culture', 'dangerous']);
  const dropped = out.filter((_, i) => checks[i]?.ok === false && DROP.has(checks[i].cat));
  out = out.filter((_, i) => !(checks[i]?.ok === false && DROP.has(checks[i].cat)));
  if (dropped.length) console.log('חדשות: ירדו בסינון', dropped.map((x) => x.title));
  if (!out.length) throw new Error('ה-AI לא החזיר ידיעות');
  const now = new Date();
  console.log(`חדשות: מהדורה חדשה (${out.length} ידיעות, ${items.length} כותרות, ${provider})`);
  return { v: 2, opening: openingFor(now, { after: st.after }), closing: CLOSING, items: out, createdAt: now.toISOString(), provider, after: st.after || false };
}
