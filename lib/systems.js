// מערכות ימות של משתמשים שהקימו אצלנו את השירותים (שלוחת "פתיחת מערכת").
// כל בקשה מימות מזוהה לפי מפתח סודי (k) שנשמר בהגדרות השלוחות של המערכת,
// וכל קבצי הקול וההקלטות עוברים דרך הטוקן של אותה מערכת.
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import { cfEnabled, createSystemWorker, deleteSystemWorker, redeploySystemWorker } from './cfworkers.js';
import { sql, hasDb, ensureSchema } from './db.js';

const als = globalThis.__systemAls || (globalThis.__systemAls = new AsyncLocalStorage());

// הטוקן של המערכת שממנה הגיעה הבקשה הנוכחית (או null = המערכת הראשית)
export function currentToken() {
  return als.getStore()?.token || null;
}
export function currentSystem() {
  return als.getStore() || null;
}
// לקרוא בתוך ה-handler עצמו (לא בתוך פונקציה עטופה) - כך ההקשר נשמר לכל ההמשך של הבקשה
export function enterSystem(ctx) {
  als.enterWith(ctx || {});
}

let ready = null;
function ensure() {
  if (!hasDb) return Promise.resolve();
  return (ready ||= (async () => {
    await ensureSchema();
    await sql`
      create table if not exists systems (
        did text primary key,
        password text not null,
        key text unique not null,
        owner_phone text,
        owner_name text,
        status text not null default 'active',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        last_seen timestamptz,
        calls int not null default 0,
        last_error text
      )`;
    // ניטור: שימוש יומי לפי שירות, ומצב בריאות של כל מערכת
    await sql`create table if not exists system_usage (
      did text not null, day date not null, service text not null,
      calls int not null default 0, errors int not null default 0,
      primary key (did, day, service))`;
    // עמודות חדשות - רק אם חסרות (alter table נועל את הטבלה גם כשאין מה לשנות)
    const cols = (await sql`select column_name from information_schema.columns where table_name = 'systems'`).map((r) => r.column_name);
    if (!cols.includes('worker_url')) {
      await sql`alter table systems add column if not exists worker_name text, add column if not exists worker_account text, add column if not exists worker_url text`;
    }
    if (!cols.includes('host_prefix')) {
      await sql`alter table systems add column if not exists host_prefix text unique, add column if not exists host_domain text`;
    }
    if (!cols.includes('health')) {
      await sql`alter table systems add column if not exists health text, add column if not exists health_at timestamptz, add column if not exists health_detail text`;
    }
    // שירותים מושבתים במערכת מסוימת, והערה של המנהל
    if (!cols.includes('orig_password')) {
      // הסיסמה שהמערכת הגיעה איתה (לפני שנתנו סיסמה חדשה משלנו), ומה שהוטמע במערכת של המשתמש
      await sql`alter table systems add column if not exists orig_password text, add column if not exists embeds jsonb, add column if not exists kind text not null default 'full'`;
    }
    if (!cols.includes('health_checks')) {
      await sql`alter table systems add column if not exists health_checks jsonb`;
    }
    if (!cols.includes('services_off')) {
      await sql`alter table systems add column if not exists services_off text[] not null default '{}', add column if not exists note text`;
    }
    // ארכיון מערכות שהוסרו: מתי, וסוג ההסרה (restored = הוחזר לבעלים, removed = נמחק מהמערכת שלנו)
    if (!cols.includes('deleted_at')) {
      await sql`alter table systems add column if not exists deleted_at timestamptz, add column if not exists deleted_kind text`;
    }
  })().catch((e) => ((ready = null), Promise.reject(e))));
}

// מזהה את המערכת לפי k. מחזיר הקשר לבקשה, או { denied: 'הודעה' } אם המערכת מושבתת/לא מוכרת
export async function resolveSystem(p, request) {
  let k = String(p?.k || '').trim();
  const h = String(p?.h || '').trim().toLowerCase();
  if ((!k && !h) || !hasDb) return {};
  // כשמוגדר PROXY_SECRET - מערכות משתמשים מתקבלות רק דרך כתובת הביניים (Cloudflare), לא ישירות
  const secret = process.env.PROXY_SECRET;
  if (secret && request?.headers?.get('x-proxy-key') !== secret) {
    return { denied: 'הגישה לשירות נחסמה. פנו למנהל הקו.' };
  }
  await ensure();
  // כתובת עם קידומת (x8k2p.domain.site): ה-Worker מעביר את הקידומת כ-h
  if (!k && h) {
    // קידומת של המערכת הראשית / מערכת ההצבעה - בלי מערכת משתמש
    const { getSettings } = await import('./store.js');
    const st = await getSettings().catch(() => ({}));
    if ((Array.isArray(st['main.prefixes']) ? st['main.prefixes'] : []).includes(h)) return {};
    const [byHost] = await sql`select key from systems where host_prefix = ${h}`;
    if (!byHost) return { denied: 'המערכת הזו אינה רשומה בשירות. אפשר להקים אותה מחדש דרך שלוחת פתיחת המערכת.' };
    k = byHost.key;
  }
  const [s] = await sql`select did, password, status, services_off from systems where key = ${k}`;
  if (!s) return { denied: 'המערכת הזו אינה רשומה בשירות. אפשר להקים אותה מחדש דרך שלוחת פתיחת המערכת.' };
  if (s.status !== 'active') return { denied: 'השירות במערכת הזו מושבת כרגע.' };
  // שיחה חדשה = בקשה בלי תשובות קודמות
  const fresh = !Object.keys(p).some((key) => /^[a-z]{1,3}\d+$/i.test(key));
  const service = serviceOf(request);
  if ((s.services_off || []).includes(service)) return { denied: 'השירות הזה אינו פעיל כרגע במערכת הזו. אפשר לבחור שירות אחר בתפריט.' };
  sql`update systems set last_seen = now(), calls = calls + ${fresh ? 1 : 0} where did = ${s.did}`.catch(() => {});
  if (fresh) {
    sql`insert into system_usage (did, day, service, calls) values (${s.did}, ${today()}, ${service}, 1)
      on conflict (did, day, service) do update set calls = system_usage.calls + 1`.catch(() => {});
  }
  return { did: s.did, token: `${s.did}:${s.password}`, service };
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
function serviceOf(request) {
  try { return new URL(request.url).pathname.replace(/^\/api\//, '').split('/')[0] || 'other'; } catch { return 'other'; }
}

// נקרא מיומן השגיאות: שגיאה בזמן בקשה של מערכת משתמש נספרת אצלה
export function countSystemError() {
  const ctx = als.getStore();
  if (!ctx?.did || !hasDb) return;
  sql`insert into system_usage (did, day, service, errors) values (${ctx.did}, ${today()}, ${ctx.service || 'other'}, 1)
    on conflict (did, day, service) do update set errors = system_usage.errors + 1`.catch(() => {});
}

const API = 'https://www.call2all.co.il/ym/api/';
async function yemot(cmd, params, method = 'GET') {
  const body = new URLSearchParams(params);
  const res = await fetch(method === 'POST' ? API + cmd : `${API}${cmd}?${body}`, {
    method,
    ...(method === 'POST' ? { body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } } : {}),
    signal: AbortSignal.timeout(20000),
  });
  return res.json().catch(() => ({}));
}

// בדיקה שמספר המערכת והסיסמה נכונים
export async function checkLogin(did, password) {
  const r = await yemot('Login', { username: did, password });
  return r.responseStatus === 'OK';
}

async function writeFile(token, what, contents) {
  const r = await yemot('UploadTextFile', { token, what, contents }, 'POST');
  if (r.responseStatus !== 'OK') throw new Error(`כתיבת ${what} נכשלה: ${r.message || r.responseStatus || 'אין תשובה'}`);
}

// שלוחת העברה אוטומטית לפתיחת מערכת חדשה: שלוחה 99 מנתבת למספר ימות שהוגדר (ברירת מחדל 0772222770).
// קיימת בכל המערכות, כדי שהקשה 2 בשלוחת הכוכבית (פתיחת מערכת) תעביר אוטומטית.
export const NEW_SYS_NUMBER = String(process.env.SETUP_ROUTING_NUMBER || '0772222770').replace(/\D/g, '');
const routingIni = () => `type=routing_yemot\nrouting_yemot_number=${NEW_SYS_NUMBER}`;
export async function writeRoutingExt(token) {
  await writeFile(token, 'ivr2:/99/ext.ini', routingIni());
}
// יצירת שלוחת ההעברה בקו הראשי ובכל המערכות המלאות שלנו
export async function setupRoutingEverywhere() {
  const out = { main: false, systems: 0, failed: 0 };
  try { if (process.env.YEMOT_TOKEN) { await writeRoutingExt(process.env.YEMOT_TOKEN); out.main = true; } } catch (e) { out.mainError = String(e?.message || e).slice(0, 150); }
  if (hasDb) {
    await ensure();
    const rows = await sql`select did, password from systems where status = 'active' and coalesce(kind,'full') = 'full'`.catch(() => []);
    for (const s of rows) { try { await writeRoutingExt(`${s.did}:${s.password}`); out.systems++; } catch { out.failed++; } }
  }
  return out;
}

// כל השלוחות של הקו הראשי (בלי שלוחת הניהול), באותם מספרים
export const SERVICES = [
  { ext: 1, title: 'בוטי', route: 'yemot' },
  { ext: 2, title: 'מהדורת חדשות', route: 'news' },
  { ext: 3, title: 'בוט התחבורה', route: 'transit' },
  { ext: 4, title: 'חנויות ועסקים', route: 'search' },
  { ext: 5, title: 'התרגומון', route: 'translate' },
  { ext: 6, title: 'מזג אוויר', route: 'weather' },
];

export const SYSTEM_MENU_TEXT =
  'שלום, הגעתם לְבּוֹטִי. לשיחה עם בּוֹטִי שעונה על כל שאלה, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. ' +
  'לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון, הקישו חמש. ' +
  'למזג האוויר לפי מיקום, הקישו שש. לפנייה או הודעה להנהלה, הקישו אפס. ' +
  'לפתיחת מערכת בּוֹטִי משלכם, או לחיבור שירות מִבּוֹטִי למערכת שלכם, הקישו כוכבית. ' +
  'לתקנון השימוש ולמידע נוסף, הקישו סולמית.';

// כתיבת כל ההגדרות למערכת של משתמש: תפריט ראשי (כולל כוכבית), שלוחות 1-4, שלוחת Star (פתיחת מערכת),
// והודעת התפריט בקול. בסוף בודקים שהודעת התפריט באמת קיימת במערכת.
// הודעת התפריט המוקלטת למערכות המשתמשים
export async function uploadSystemMenuAudio(token) {
  const { SYSTEM_MENU_AUDIO_B64 } = await import('./menu-audio-systems.js');
  const form = new FormData();
  form.append('token', token);
  form.append('path', 'ivr2:/M1000.wav');
  form.append('convertAudio', '1');
  form.append('file', new Blob([Buffer.from(SYSTEM_MENU_AUDIO_B64, 'base64')], { type: 'audio/wav' }), 'menu.wav');
  const r = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: form, signal: AbortSignal.timeout(30000) });
  const d = await r.json().catch(() => ({}));
  if (d.responseStatus !== 'OK') throw new Error('העלאת התפריט נכשלה: ' + JSON.stringify(d).slice(0, 160));
  return d;
}

async function writeSystemSetup(token, key, baseUrl, speakMenu, sysUrl) {
  // תפריט ראשי כשלוחת API (כמו בקו הראשי). בלי כתובת עם קידומת - תפריט רגיל של ימות
  await writeFile(token, 'ivr2:/ext.ini', sysUrl
    ? `type=api\ntitle=תפריט ראשי\napi_link=${sysUrl}/menu`
    : 'type=menu\ntitle=תפריט ראשי\nstar_extension=yes');
  for (const s of SERVICES) {
    await writeFile(
      token,
      `ivr2:/${s.ext}/ext.ini`,
      (sysUrl
        ? [`type=api`, `title=${s.title}`, `api_link=${sysUrl}/${s.route}`] // כתובת נפרדת למערכת (Worker משלה)
        : process.env.PUBLIC_BASE_URL
        ? [`type=api`, `title=${s.title}`, `api_link=${baseUrl}/${key}/${s.route}`] // כתובת אישית למערכת
        : [`type=api`, `title=${s.title}`, `api_link=${baseUrl}/api/${s.route}`, `api_add_0=k=${key}`]
      ).join('\n')
    );
  }
  // שלוחה 0: הודעות להנהלה (אותו קישור של בוטי, עם box=1). ההודעות נשמרות אצלנו ונמחקות מהמערכת
  await writeFile(token, 'ivr2:/0/ext.ini', (sysUrl
    ? ['type=api', 'title=הודעות להנהלה', `api_link=${sysUrl}/yemot`, 'api_add_0=box=1']
    : process.env.PUBLIC_BASE_URL
    ? ['type=api', 'title=הודעות להנהלה', `api_link=${baseUrl}/${key}/yemot`, 'api_add_0=box=1']
    : ['type=api', 'title=הודעות להנהלה', `api_link=${baseUrl}/api/yemot`, `api_add_0=k=${key}`, 'api_add_1=box=1']
  ).join('\n'));

  // שלוחת כוכבית: פתיחת מערכת. אותו ניתוב כמו שאר השלוחות (setup נמצא ברשימת ROUTES של ה-Worker).
  await writeFile(token, 'ivr2:/Star/ext.ini', (sysUrl
    ? ['type=api', 'title=פתיחת מערכת', `api_link=${sysUrl}/setup`]
    : process.env.PUBLIC_BASE_URL
    ? ['type=api', 'title=פתיחת מערכת', `api_link=${baseUrl}/${key}/setup`]
    : ['type=api', 'title=פתיחת מערכת', `api_link=${baseUrl}/api/setup`, `api_add_0=k=${key}`]
  ).join('\n'));

  // שלוחה 99: העברה אוטומטית לפתיחת מערכת חדשה (כדי שגם מתקשרי המערכת הזו יוכלו לפתוח מערכת)
  await writeRoutingExt(token).catch(() => {});

  // שלוחת סולמית: תקנון ומידע (אותו שירות כמו בקו הראשי)
  await writeFile(token, 'ivr2:/Hash/ext.ini', (sysUrl
    ? ['type=api', 'title=תקנון ומידע', `api_link=${sysUrl}/info`]
    : process.env.PUBLIC_BASE_URL
    ? ['type=api', 'title=תקנון ומידע', `api_link=${baseUrl}/${key}/info`]
    : ['type=api', 'title=תקנון ומידע', `api_link=${baseUrl}/api/info`, `api_add_0=k=${key}`]
  ).join('\n'));

  if (speakMenu === null) return {}; // רק החלפת כתובות - התפריט נשאר כמו שהוא
  // הודעת התפריט כקובץ קול (לא TTS של ימות). עד 3 ניסיונות, ובכל ניסיון בודקים שהקובץ באמת נשמר במערכת.
  let spoken = false, lastErr = null;
  for (let attempt = 0; attempt < 3 && speakMenu && !spoken; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 2000));
    try {
      await uploadSystemMenuAudio(token); // הודעה מוקלטת (במקום הקראה של SYSTEM_MENU_TEXT)
      const dir = await yemot('GetIVR2Dir', { token, path: 'ivr2:/' }).catch(() => ({}));
      const names = (dir.files || []).map((f) => String(f.name || '').toLowerCase());
      spoken = dir.responseStatus !== 'OK' || names.includes('m1000.wav');
      if (!spoken) lastErr = new Error('קובץ הקול של התפריט לא נמצא במערכת אחרי ההעלאה');
    } catch (e) {
      lastErr = e;
      console.error('תפריט בקול נכשל:', String(e?.message || e).slice(0, 150));
    }
  }
  if (spoken) {
    // קובץ TTS ישן של התפריט עלול לגבור על קובץ הקול - מוחקים אותו
    await yemot('FileAction', { token, action: 'delete', what0: 'ivr2:/M1000.tts' }).catch(() => {});
  } else {
    // שלא יישאר תפריט שקט: זמנית טקסט, ומסמנים שגיאה כדי לעדכן שוב מהאתר ("עדכון תפריט בכל המערכות")
    await writeFile(token, 'ivr2:/M1000.tts', SYSTEM_MENU_TEXT);
    return { menuWarning: 'הודעת התפריט לא הועלתה כקובץ קול (נשמרה זמנית כטקסט): ' + String(lastErr?.message || lastErr || '').slice(0, 150) };
  }
  return {};
}

// ---------- כתובות עם קידומת על הדומיינים שלנו ----------
// כל מערכת מקבלת קידומת אקראית על אחד הדומיינים (https://x8k2p4m.fixapp.site/yemot).
// הדומיינים ב-Cloudflare, עם רשומת * ו-Route של ה-Worker (kav) על *.domain/*.
// לפעמים (סיכוי 1 מתוך מספר הדומיינים+1) המערכת מקבלת את הכתובת הרגילה של Cloudflare (kav.../<מפתח>/<שירות>).
export const DEFAULT_DOMAINS = ['fixapp.site', 'weinreich.site', 'mivzak360.site'];
// הדומיין של האתר (chatphone.site): מערכות שמתחברות דרך האתר מקבלות כתובת עליו.
// לא נכנס למאגר ההקצאה האקראית (systemDomains) - רק מערכות-אתר מופנות אליו דרך prefer.
// השורש משרת את האתר (Vercel), ו-*.chatphone.site את ה-Worker (HOSTS).
export const CONNECT_DOMAIN = String(process.env.CONNECT_HOST || 'chatphone.site').toLowerCase();
async function systemDomains() {
  const { getSettings } = await import('./store.js');
  const st = await getSettings().catch(() => ({}));
  const list = Array.isArray(st['systems.domains']) ? st['systems.domains'] : DEFAULT_DOMAINS;
  const off = Array.isArray(st['systems.domainsOff']) ? st['systems.domainsOff'] : [];
  return list.filter((d) => !off.includes(d));
}
// הדומיין פעיל? (ה-Worker עונה ok על /__ping דרך קידומת כלשהי, כולל תעודת SSL)
const domainOk = globalThis.__domainOk || (globalThis.__domainOk = new Map());
export async function checkDomain(domain) {
  const c = domainOk.get(domain);
  if (c && Date.now() - c.at < 10 * 60 * 1000) return c.ok;
  let ok = false;
  try {
    const r = await fetch(`https://zz${randomBytes(3).toString('hex')}.${domain}/__ping`, { signal: AbortSignal.timeout(6000) });
    ok = r.ok && (await r.text()).trim() === 'ok';
  } catch {}
  domainOk.set(domain, { ok, at: Date.now() });
  return ok;
}
const newPrefix = () => {
  const a = 'abcdefghijkmnpqrstuvwxyz', b = 'abcdefghijkmnpqrstuvwxyz23456789';
  const r = randomBytes(8);
  return a[r[0] % a.length] + Array.from(r.slice(1), (x) => b[x % b.length]).join('');
};
// מחזיר כתובת בסיס למערכת (https://prefix.domain), או null = הכתובת הרגילה של Cloudflare
// הכתובת הרגילה של Cloudflare מותרת רק אם אין בה מילים אסורות (למשל 6130, שמזהה את בעל הקו)
export const KAV_BANNED = ['6130'];
export function kavAllowed() {
  const u = String(process.env.PUBLIC_BASE_URL || '').toLowerCase();
  return Boolean(u) && !KAV_BANNED.some((w) => u.includes(w));
}
async function ensureHost(did, { renew = false, domain: forceDomain, prefer } = {}) {
  const [row] = await sql`select host_prefix, host_domain from systems where did = ${did}`;
  if (row?.host_domain === 'kav' && !renew && kavAllowed()) return null;
  if (row?.host_prefix && row?.host_domain && !renew && (await checkDomain(row.host_domain))) return `https://${row.host_prefix}.${row.host_domain}`;
  // העדפת דומיין (אתר chatphone): אם הדומיין המועדף חי - מקבעים אליו; אחרת ממשיכים כרגיל
  if (prefer && !forceDomain && (await checkDomain(prefer))) forceDomain = prefer;
  const live = [];
  for (const d of forceDomain ? [forceDomain] : await systemDomains()) if (await checkDomain(d)) live.push(d);
  // בחירה: אחד הדומיינים הפעילים, או (לפעמים) הכתובת הרגילה
  const slots = forceDomain || !kavAllowed() ? live : [...live, 'kav'];
  const pick = slots.length ? slots[randomBytes(1)[0] % slots.length] : 'kav';
  if (pick === 'kav') {
    await sql`update systems set host_prefix = null, host_domain = 'kav', worker_url = null where did = ${did}`;
    return null;
  }
  const prefix = newPrefix();
  const url = `https://${prefix}.${pick}`;
  await sql`update systems set host_prefix = ${prefix}, host_domain = ${pick}, worker_url = ${url} where did = ${did}`;
  return url;
}
// העברת כל המערכות מדומיין (למשל אחרי חסימה) - כל אחת מקבלת קידומת חדשה על דומיין אחר
export async function moveOffDomain(domain, { baseUrl, speakMenu } = {}) {
  await ensure();
  const rows = await sql`select did, password, key from systems where host_domain = ${domain} and status = 'active'`;
  const out = [];
  for (const r of rows) {
    try {
      const url = await ensureHost(r.did, { renew: true });
      await writeSystemSetup(`${r.did}:${r.password}`, r.key, baseUrl, null, url);
      out.push({ did: r.did, ok: true, url });
    } catch (e) { out.push({ did: r.did, ok: false, error: String(e?.message || e).slice(0, 200) }); }
  }
  return out;
}
export async function domainsStatus() {
  await ensure();
  const all = await systemDomains().catch(() => DEFAULT_DOMAINS);
  const counts = await sql`select coalesce(host_domain, 'kav') as d, count(*)::int as c from systems where status = 'active' group by 1`;
  const out = [];
  for (const d of [...new Set([...DEFAULT_DOMAINS, ...all])]) out.push({ domain: d, on: all.includes(d), live: await checkDomain(d), systems: counts.find((x) => x.d === d)?.c || 0 });
  // דומיין האתר (chatphone): כתובת למערכות שמתחברות דרך האתר
  out.push({ domain: CONNECT_DOMAIN, on: true, live: await checkDomain(CONNECT_DOMAIN), systems: counts.find((x) => x.d === CONNECT_DOMAIN)?.c || 0, connect: true });
  out.push({ domain: 'kav', on: kavAllowed(), live: true, systems: counts.find((x) => x.d === 'kav')?.c || 0 });
  return out;
}

// כתובת נפרדת למערכת (Worker ב-Cloudflare). renew=true - כתובת חדשה (למשל אחרי חסימה)
async function ensureWorker(did, key, { renew = false, redeploy = false } = {}) {
  if (!cfEnabled) return null;
  const [row] = await sql`select worker_name, worker_account, worker_url from systems where did = ${did}`;
  if (row?.worker_url && !renew) {
    // פריסה מחדש של הקוד הנוכחי ל-Worker הקיים (למשל כדי להוסיף נתיב setup ל-Worker ישן)
    if (redeploy && row.worker_name && row.worker_account) {
      await redeploySystemWorker(row.worker_account, row.worker_name, key).catch((e) => console.error('redeploy worker:', e.message));
    }
    return row.worker_url;
  }
  const w = await createSystemWorker(key);
  await sql`update systems set worker_name = ${w.name}, worker_account = ${w.account}, worker_url = ${w.url} where did = ${did}`;
  if (row?.worker_name) await deleteSystemWorker(row.worker_account, row.worker_name);
  return w.url;
}

// החלפת הכתובת של מערכת אחת (למשל אם נחסמה)
export async function renewSystemAddress(did, { baseUrl, speakMenu } = {}) {
  await ensure();
  const [r] = await sql`select did, password, key from systems where did = ${did}`;
  if (!r) throw new Error('מערכת לא נמצאה');
  const url = (await ensureHost(r.did, { renew: true }).catch(() => null)) || (await ensureWorker(r.did, r.key, { renew: true }));
  await writeSystemSetup(`${r.did}:${r.password}`, r.key, baseUrl, speakMenu, url);
  return { did, url };
}

// עדכון ההגדרות והתפריט בכל המערכות הפעילות (למשל אחרי שינוי בתפריט)
export async function refreshAllSystems({ baseUrl, speakMenu, limit = 100 } = {}) {
  if (!hasDb) return [];
  await ensure();
  // קודם פורסים מחדש את ה-HOSTS worker (הקידומות) עם הקוד המעודכן - מתקן מערכות במצב host
  let hosts = 'דולג';
  try {
    const { setupDomains } = await import('./cfworkers.js');
    const { getSettings } = await import('./store.js');
    const st = await getSettings().catch(() => ({}));
    const domains = Array.isArray(st['systems.domains']) ? st['systems.domains'] : DEFAULT_DOMAINS;
    // כולל את דומיין האתר (chatphone) כדי שיוקמו לו רשומת * ו-Route ל-Worker
    const rep = await setupDomains([...new Set([...domains, CONNECT_DOMAIN])]);
    const okSteps = (rep || []).filter((x) => x.ok !== false).length;
    hosts = `עודכן (${okSteps} שלבים)`;
  } catch (e) { hosts = 'נכשל: ' + String(e?.message || e).slice(0, 120); console.error('HOSTS redeploy:', hosts); }
  const rows = await sql`select did, password, key from systems where status = 'active' order by did limit ${limit}`;
  const out = [];
  for (const r of rows) {
    try {
      const sysUrl = (await ensureHost(r.did).catch((e) => { console.error('כתובת:', e.message); return null; }))
        || (await ensureWorker(r.did, r.key, { redeploy: true }).catch((e) => { console.error('Worker:', e.message); return null; }));
      const { menuWarning } = await writeSystemSetup(`${r.did}:${r.password}`, r.key, baseUrl, speakMenu, sysUrl);
      await sql`update systems set updated_at = now(), last_error = ${menuWarning || null} where did = ${r.did}`;
      out.push(menuWarning ? { did: r.did, ok: false, error: menuWarning } : { did: r.did, ok: true });
    } catch (e) {
      const msg = String(e?.message || e).slice(0, 300);
      await sql`update systems set last_error = ${msg} where did = ${r.did}`.catch(() => {});
      out.push({ did: r.did, ok: false, error: msg });
    }
  }
  return { hosts, results: out };
}

// הקמה: שמירה במסד, הגדרת התפריט הראשי ו-4 השלוחות במערכת של המשתמש
export async function provisionSystem({ did, password, ownerPhone, ownerName, baseUrl, speakMenu, preferDomain }) {
  await ensure();
  const [existing] = await sql`select key, orig_password from systems where did = ${did}`;
  const key = existing?.key || randomBytes(12).toString('hex');
  // שומרים את הסיסמה שהמערכת הגיעה איתה, ונותנים סיסמה חדשה רנדומלית משלנו (כך רק אנחנו מנהלים את המערכת)
  const origPassword = existing?.orig_password || password;
  let active = password;
  try {
    const newPw = randomPassword();
    await setYemotPassword(did, password, newPw);
    active = newPw;
  } catch (e) {
    console.error('שינוי סיסמה בהקמה:', String(e?.message || e).slice(0, 150));
  }
  password = active;
  const token = `${did}:${password}`;
  await sql`
    insert into systems (did, password, key, owner_phone, owner_name, status, orig_password, kind)
    values (${did}, ${password}, ${key}, ${ownerPhone || null}, ${ownerName || null}, 'active', ${origPassword}, 'full')
    on conflict (did) do update set password = excluded.password, owner_phone = excluded.owner_phone,
      owner_name = coalesce(excluded.owner_name, systems.owner_name), status = 'active', updated_at = now(), last_error = null,
      orig_password = coalesce(systems.orig_password, excluded.orig_password), kind = 'full', embeds = null`;
  try {
    // אם רק הודעת התפריט לא הועלתה כקול - ההקמה עדיין מצליחה, והבעיה נרשמת לתיקון מהאתר
    const sysUrl = (await ensureHost(did, { prefer: preferDomain }).catch((e) => { console.error('כתובת:', e.message); return null; }))
      || (await ensureWorker(did, key).catch((e) => { console.error('Worker:', e.message); return null; }));
    const { menuWarning } = await writeSystemSetup(token, key, baseUrl, speakMenu, sysUrl);
    if (menuWarning) await sql`update systems set last_error = ${menuWarning} where did = ${did}`.catch(() => {});
  } catch (e) {
    await sql`update systems set last_error = ${String(e?.message || e).slice(0, 300)} where did = ${did}`.catch(() => {});
    throw e;
  }
  return { key, password };
}

// ----- לאתר הניהול -----
export async function listSystems() {
  if (!hasDb) return [];
  await ensure();
  // שם הבעלים: מה שנרשם בהקמה, ואם אין - השם שהקליט אצל בוטי (מתעדכן אוטומטית)
  return sql`select s.did, s.password, s.owner_phone, coalesce(nullif(c.name,''), nullif(s.owner_name,''), '') as owner_name, s.status, s.created_at,
    s.updated_at, s.last_seen, s.calls, coalesce(s.last_error,'') as last_error
    from systems s left join callers c on c.phone = s.owner_phone where s.status <> 'deleted' order by s.created_at desc`;
}

// רשימת כל המשתמשים שהשתמשו במערכת מסוימת (לפי שיחות), עם השם העדכני מכרטיס המשתמש.
// כך אם מערכת נחסמת אפשר לראות מי משתמש בה וליצור קשר. השם מתעדכן אוטומטית כשמשנים אותו.
export async function systemUsers(did) {
  if (!hasDb || !did) return [];
  await ensure();
  return sql`
    select e.phone,
      coalesce(nullif(c.name, ''), '') as name,
      count(*)::int as calls,
      max(e.created_at) as last_at,
      coalesce(c.blocked, false) as blocked
    from call_entries e left join callers c on c.phone = e.phone
    where e.system_did = ${did} and e.phone is not null and e.phone <> '' and e.phone not like 'hidden%'
    group by e.phone, c.name, c.blocked
    order by max(e.created_at) desc
    limit 500`;
}
export async function setSystemStatus(did, status) {
  await ensure();
  await sql`update systems set status = ${status === 'active' ? 'active' : 'disabled'}, updated_at = now() where did = ${did}`;
}
export async function deleteSystem(did) {
  await ensure();
  await sql`delete from systems where did = ${did}`;
}
export async function systemTokens() {
  if (!hasDb) return [];
  await ensure();
  return (await sql`select did, password from systems where status = 'active'`).map((s) => `${s.did}:${s.password}`);
}

// ----- ניטור -----
// בדיקת בריאות: אפשר להתחבר עם הסיסמה, והשלוחות עדיין מצביעות אלינו עם המפתח של המערכת
// כל בדיקה נשמרת בנפרד: {label, state: ok/warn/bad, info}
export async function checkSystem(did) {
  await ensure();
  const [s] = await sql`select did, password, key, worker_url, host_prefix, host_domain from systems where did = ${did}`;
  if (!s) throw new Error('מערכת לא נמצאה');
  const checks = [];
  const add = (label, state, info = '', part = null) => checks.push({ label, state, info, part });
  const t0 = Date.now();
  const login = await yemot('Login', { username: s.did, password: s.password }).catch(() => ({}));
  if (login.responseStatus !== 'OK') {
    add('התחברות לימות המשיח', 'bad', login.message ? `נכשלה: ${login.message}` : 'נכשלה - הסיסמה שונתה או שהמערכת לא קיימת');
  } else {
    add('התחברות לימות המשיח', 'ok', `הצליחה (${Date.now() - t0} מ״ש)`);
    const token = `${s.did}:${s.password}`;
    const host = s.host_prefix && s.host_domain ? `${s.host_prefix}.${s.host_domain}` : '';
    const mine = (txt) => txt.includes(s.key) || (s.worker_url && txt.includes(s.worker_url)) || (host && txt.includes(host));
    const [root, rootIni] = await Promise.all([
      yemot('GetIVR2Dir', { token, path: 'ivr2:/' }).catch(() => ({})),
      yemot('GetTextFile', { token, what: 'ivr2:/ext.ini' }).catch(() => ({})),
    ]);
    if (root.responseStatus === 'OK') {
      const files = (root.files || []).map((f) => String(f.name || '').toLowerCase());
      const dirs = (root.dirs || []).map((f) => String(f.name || ''));
      const menu = files.find((n) => n.startsWith('m1000.'));
      add('הודעת התפריט הראשי', menu ? (menu.endsWith('.tts') ? 'warn' : 'ok') : 'warn', menu ? (menu.endsWith('.tts') ? 'קיימת רק כטקסט (לא קובץ קול)' : `קיימת (${menu})`) : 'חסרה', menu && !menu.endsWith('.tts') ? null : 'menu');
      add('שלוחת כוכבית (פתיחת מערכת)', dirs.includes('Star') ? 'ok' : 'warn', dirs.includes('Star') ? 'קיימת' : 'חסרה', dirs.includes('Star') ? null : 'star');
      add('שלוחה 0 - הודעות להנהלה', dirs.includes('0') ? 'ok' : 'warn', dirs.includes('0') ? 'קיימת' : 'חסרה', dirs.includes('0') ? null : 'inbox');
    } else add('קריאת תיקיות המערכת', 'warn', root.message || 'לא הצלחתי לקרוא');
    if (rootIni.responseStatus === 'OK') {
      const txt = String(rootIni.contents || '');
      const type = (txt.match(/^type=(.*)$/m) || [])[1] || '';
      add('התפריט הראשי', type === 'api' ? (mine(txt) ? 'ok' : 'bad') : 'ok', type === 'api' ? (mine(txt) ? 'מחובר אלינו' : 'מחובר לכתובת אחרת') : `תפריט רגיל של ימות (${type || 'ללא סוג'})`, type === 'api' && !mine(txt) ? 'menu' : null);
    }
    const res = await Promise.all(SERVICES.map((sv) => yemot('GetTextFile', { token, what: `ivr2:/${sv.ext}/ext.ini` }).catch(() => ({}))));
    SERVICES.forEach((sv, i) => {
      const r = res[i];
      const label = `שלוחה ${sv.ext} - ${sv.title}`;
      if (r.responseStatus !== 'OK') return add(label, 'warn', 'לא ניתן לקרוא את ההגדרות (אולי נמחקה)', sv.route);
      const txt = String(r.contents || '');
      if (mine(txt)) add(label, 'ok', 'מחוברת אלינו');
      else add(label, 'bad', /type=api/.test(txt) ? 'מחוברת לכתובת אחרת' : `שונתה לסוג אחר (${(txt.match(/^type=(.*)$/m) || [])[1] || 'לא ידוע'})`, sv.route);
    });
  }
  const health = checks.some((c) => c.state === 'bad') ? 'bad' : checks.some((c) => c.state === 'warn') ? 'warn' : 'ok';
  const detail = checks.filter((c) => c.state !== 'ok').map((c) => `${c.label}: ${c.info}`).join(' · ') || 'הכול תקין';
  await sql`update systems set health = ${health}, health_at = now(), health_detail = ${detail}, health_checks = ${sql.json(checks)} where did = ${did}`;
  return { did, health, detail, checks };
}

export async function checkAllSystems({ limit = 200 } = {}) {
  if (!hasDb) return [];
  await ensure();
  const rows = await sql`select did from systems where status = 'active' order by health_at asc nulls first limit ${limit}`;
  const out = [];
  for (let i = 0; i < rows.length; i += 5) {
    out.push(...(await Promise.all(rows.slice(i, i + 5).map((r) => checkSystem(r.did).catch((e) => ({ did: r.did, health: 'unknown', detail: String(e.message) }))))));
  }
  return out;
}

export async function systemsMonitor() {
  if (!hasDb) return { systems: [], totals: {} };
  await ensure();
  const t = today();
  const systems = await sql`select s.did, s.password, s.owner_phone, coalesce(nullif(c.name,''), nullif(s.owner_name,''), '') as owner_name, s.status, s.created_at,
    s.updated_at, s.last_seen, s.calls, coalesce(s.last_error,'') as last_error, s.health, s.health_at, coalesce(s.health_detail,'') as health_detail,
    coalesce(s.worker_url, '') as worker_url, coalesce(s.host_prefix || '.' || s.host_domain, '') as host,
    coalesce(s.services_off, '{}') as services_off, coalesce(s.note, '') as note, s.health_checks, s.host_domain,
    coalesce(s.orig_password, '') as orig_password, coalesce(s.kind, 'full') as kind, s.embeds,
    c.calls_count as owner_calls, c.last_call_at as owner_last_call, coalesce(c.blocked, false) as owner_blocked
    from systems s left join callers c on c.phone = s.owner_phone
    where s.status <> 'deleted'
    order by s.last_seen desc nulls last, s.created_at desc`;
  // מתקשרים שונים לכל מערכת (7 ימים / סה"כ)
  const uniq = await sql`select system_did as did, count(distinct phone) filter (where created_at > now() - interval '7 days')::int as week,
    count(distinct phone)::int as total from call_entries where system_did is not null group by system_did`.catch(() => []);
  const usage = await sql`select did, day::text as day, service, calls, errors from system_usage
    where day >= (${t}::date - 13) order by day`;
  const errs = await sql`select did, source, left(message, 300) as message, created_at from error_log
    where did is not null and created_at > now() - interval '7 days' order by created_at desc limit 300`.catch(() => []);
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 13 + i);
    return d.toISOString().slice(0, 10);
  });
  const totals = { systems: systems.length, active: 0, today: 0, week: 0, errors24h: 0, problems: 0, byDay: days.map(() => 0) };
  const weekStart = days[7];
  for (const sy of systems) {
    const u = usage.filter((x) => x.did === sy.did);
    sy.today = u.filter((x) => x.day === t).reduce((a, x) => a + x.calls, 0);
    sy.week = u.filter((x) => x.day >= weekStart).reduce((a, x) => a + x.calls, 0);
    sy.byDay = days.map((d) => u.filter((x) => x.day === d).reduce((a, x) => a + x.calls, 0));
    sy.services = {};
    for (const x of u.filter((x) => x.day >= weekStart)) sy.services[x.service] = (sy.services[x.service] || 0) + x.calls;
    sy.errorsWeek = u.filter((x) => x.day >= weekStart).reduce((a, x) => a + x.errors, 0);
    sy.recentErrors = errs.filter((e) => e.did === sy.did).slice(0, 5);
    const un = uniq.find((x) => x.did === sy.did);
    sy.callersWeek = un?.week || 0; sy.callersTotal = un?.total || 0;
    sy.errors24h = errs.filter((e) => e.did === sy.did && Date.now() - new Date(e.created_at) < 864e5).length;
    totals.today += sy.today; totals.week += sy.week; totals.errors24h += sy.errors24h;
    sy.byDay.forEach((v, i) => (totals.byDay[i] += v));
    if (sy.status === 'active' && sy.last_seen && Date.now() - new Date(sy.last_seen) < 7 * 864e5) totals.active++;
    if (sy.status === 'active' && (sy.health === 'bad' || sy.errors24h >= 3 || sy.last_error)) totals.problems++;
  }
  totals.days = days;
  // ספירת מערכות לפי סיווג
  totals.full = systems.filter((s) => (s.kind || 'full') !== 'embed').length;
  totals.embed = systems.filter((s) => s.kind === 'embed').length;
  // דומיינים שכובו: מערכת עם כתובת עליהם צריכה כתובת חדשה
  const { getSettings } = await import('./store.js');
  const st = await getSettings().catch(() => ({}));
  const domainsOff = Array.isArray(st['systems.domainsOff']) ? st['systems.domainsOff'] : [];
  const base = process.env.PUBLIC_BASE_URL || '';
  for (const sy of systems) {
    const root = sy.host ? `https://${sy.host}` : sy.worker_url || '';
    sy.address = {
      kind: sy.host ? 'domain' : sy.worker_url ? 'worker' : 'shared',
      root,
      domainOff: Boolean(sy.host_domain && domainsOff.includes(sy.host_domain)),
      urls: SERVICES.map((sv) => ({ ext: sv.ext, title: sv.title, url: root ? `${root}/${sv.route}` : base ? `${base}/api/${sv.route}` : `/api/${sv.route}` })),
    };
    const bySrc = {};
    for (const e of errs.filter((e) => e.did === sy.did)) bySrc[e.source] = (bySrc[e.source] || 0) + 1;
    sy.errorsBySource = bySrc;
  }
  const mainLine = await mainLineEntry().catch(() => null);
  return { systems, totals, mainLine };
}

// האם המספר הזה פתח מערכת (פעילה) - מקבל מגבלת שאלות גבוהה יותר אצל בוטי
const ownerCache = globalThis.__ownerCache || (globalThis.__ownerCache = new Map());
export async function isSystemOwner(phone) {
  if (!hasDb || !phone) return false;
  const c = ownerCache.get(phone);
  if (c && Date.now() - c.at < 5 * 60 * 1000) return c.v;
  let v = false;
  try {
    await ensure();
    const [r] = await sql`select 1 from systems where owner_phone = ${phone} and status = 'active' limit 1`;
    v = Boolean(r);
  } catch {}
  ownerCache.set(phone, { v, at: Date.now() });
  return v;
}

// מעבר של כל המערכות לכתובות החדשות (בלי לגעת בתפריט)
export async function assignHostsAll({ baseUrl } = {}) {
  await ensure();
  const rows = await sql`select did, password, key from systems where status = 'active' order by did`;
  const out = [];
  for (const r of rows) {
    try {
      const url = (await ensureHost(r.did)) || null;
      await writeSystemSetup(`${r.did}:${r.password}`, r.key, baseUrl, null, url);
      out.push({ did: r.did, ok: true, url: url || 'kav' });
    } catch (e) { out.push({ did: r.did, ok: false, error: String(e?.message || e).slice(0, 200) }); }
  }
  return out;
}

// אבחון: כל קישורי ה-API בשלוחות של מערכת (רק השורות של api_link, בלי סיסמאות)
export async function readLinks(token) {
  const dir = await yemot('GetIVR2Dir', { token, path: 'ivr2:/' }).catch((e) => ({ error: e.message }));
  const exts = (dir.dirs || []).map((d) => d.name).filter(Boolean);
  const out = {};
  for (const e of ['', ...exts]) {
    const r = await yemot('GetTextFile', { token, what: `ivr2:/${e ? e + '/' : ''}ext.ini` }).catch(() => ({}));
    const lines = String(r.contents || '').split('\n').filter((l) => /^(type|api_link|api_add|title)/.test(l.trim()));
    if (lines.length) out['/' + e] = lines;
  }
  return out;
}

// התפריט הראשי של הקו הראשי כשלוחת API (בלי פרסומות של ימות בבחירת שלוחה - בבדיקה).
// ההגדרות הקודמות נשמרות, כדי שאפשר יהיה לחזור.
export async function rootMenuApi(on = true) {
  const { getSettings, setSettings } = await import('./store.js');
  const token = process.env.YEMOT_TOKEN;
  const st = await getSettings();
  if (!on) {
    if (!st['main.rootIniBackup']) throw new Error('אין גיבוי של התפריט הקודם');
    await writeFile(token, 'ivr2:/ext.ini', st['main.rootIniBackup']);
    return { restored: true };
  }
  const cur = await yemot('GetTextFile', { token, what: 'ivr2:/ext.ini' }).catch(() => ({}));
  const old = String(cur.contents || '');
  if (!/type=api/.test(old)) await setSettings({ 'main.rootIniBackup': old || 'type=menu' });
  const live = [];
  for (const d of await systemDomains()) if (await checkDomain(d)) live.push(d);
  if (!live.length) throw new Error('אין דומיין פעיל');
  const prefix = newPrefix();
  const url = `https://${prefix}.${live[randomBytes(1)[0] % live.length]}/menu`;
  await setSettings({ 'main.prefixes': [...new Set([...(Array.isArray(st['main.prefixes']) ? st['main.prefixes'] : []), prefix])] });
  // שומרים הגדרות אחרות של השורש (למשל כוכבית), ומחליפים רק את הסוג והקישור
  const keep = (old || '').split('\n').map((l) => l.trim()).filter((l) => l && !/^(type|api_link|title)=/.test(l));
  await writeFile(token, 'ivr2:/ext.ini', ['type=api', 'title=תפריט ראשי', `api_link=${url}`, ...keep].join('\n'));
  return { url, kept: keep };
}

// מחיקת שלוחה במערכת הראשית
export async function deleteMainExtension(ext) {
  const r = await yemot('FileAction', { token: process.env.YEMOT_TOKEN, action: 'delete', what0: `ivr2:/${ext}` });
  return { ext, status: r.responseStatus || r };
}

// מערכות משתמשים: הסרת שלוחת הפודקאסטים שנוספה (רק אם אין בה קבצים שלהם)
export async function removeSystemPodcastExt() {
  if (!hasDb) return [];
  const rows = await sql`select did, password from systems where status = 'active'`;
  const out = [];
  for (const r of rows) {
    const token = `${r.did}:${r.password}`;
    const dir = await yemot('GetIVR2Dir', { token, path: 'ivr2:/8' }).catch(() => ({}));
    const files = (dir.files || []).map((f) => f.name).filter((n) => n && n !== 'ext.ini');
    if (files.length || (dir.dirs || []).length) { out.push({ did: r.did, kept: true }); continue; }
    await yemot('FileAction', { token, action: 'delete', what0: 'ivr2:/8' }).catch(() => {});
    out.push({ did: r.did, removed: true });
  }
  return out;
}

// קישורים חבויים במערכת הראשית ובמערכת ההצבעה: כל שלוחת API מקבלת קידומת אקראית על דומיין אקראי
// (https://x8k2p4m.fixapp.site/yemot) במקום הכתובת של Vercel. שאר ההגדרות בשלוחה לא משתנות.
const OUR_ROUTES = ['yemot', 'search', 'news', 'transit', 'translate', 'setup', 'vote', 'vote-admin', 'manage', 'menu'];
export async function hideMainLinks() {
  const { getSettings, setSettings } = await import('./store.js');
  const live = [];
  for (const d of await systemDomains()) if (await checkDomain(d)) live.push(d);
  if (!live.length) throw new Error('אין דומיין פעיל');
  const plan = [];
  for (const [label, token] of [['ראשית', process.env.YEMOT_TOKEN], ['הצבעה', process.env.VOTE_YEMOT_TOKEN]]) {
    if (!token) continue;
    const dir = await yemot('GetIVR2Dir', { token, path: 'ivr2:/' });
    for (const e of (dir.dirs || []).map((d) => d.name).filter(Boolean)) {
      const r = await yemot('GetTextFile', { token, what: `ivr2:/${e}/ext.ini` }).catch(() => ({}));
      const text = String(r.contents || '');
      const m = text.match(/^api_link=(.+)$/m);
      if (!m) continue;
      const svc = m[1].trim().replace(/\/+$/, '').split('/').pop();
      // רק קישורים שלנו (Vercel / kav / קידומת קודמת) - קישורים חיצוניים לא נוגעים
      const ours = /vercel\.app|workers\.dev/.test(m[1]) || [...DEFAULT_DOMAINS, ...live].some((d) => m[1].includes('.' + d + '/'));
      if (!ours || !OUR_ROUTES.includes(svc)) continue;
      const prefix = newPrefix();
      const domain = live[randomBytes(1)[0] % live.length];
      plan.push({ label, token, ext: e, svc, text, old: m[1].trim(), url: `https://${prefix}.${domain}/${svc}`, prefix });
    }
  }
  // שומרים את הקידומות לפני שמשנים את השלוחות, כדי שהשיחות יזוהו מיד
  const st = await getSettings();
  const prev = Array.isArray(st['main.prefixes']) ? st['main.prefixes'] : [];
  await setSettings({ 'main.prefixes': [...new Set([...prev, ...plan.map((x) => x.prefix)])] });
  const out = [];
  for (const x of plan) {
    try {
      await writeFile(x.token, `ivr2:/${x.ext}/ext.ini`, x.text.replace(/^api_link=.+$/m, `api_link=${x.url}`));
      out.push({ system: x.label, ext: x.ext, svc: x.svc, url: x.url, ok: true });
    } catch (e) { out.push({ system: x.label, ext: x.ext, ok: false, error: String(e?.message || e).slice(0, 150) }); }
  }
  // הקידומות הישנות כבר לא בשימוש - משאירים רק את החדשות
  await setSettings({ 'main.prefixes': plan.map((x) => x.prefix) });
  return out;
}

// הוספת שלוחת API חדשה למערכת הראשית, עם קישור חבוי משלה
export async function addMainExtension(ext, svc, title) {
  const { getSettings, setSettings } = await import('./store.js');
  const token = process.env.YEMOT_TOKEN;
  const live = [];
  for (const d of await systemDomains()) if (await checkDomain(d)) live.push(d);
  if (!live.length) throw new Error('אין דומיין פעיל');
  const prefix = newPrefix();
  const url = `https://${prefix}.${live[randomBytes(1)[0] % live.length]}/${svc}`;
  const st = await getSettings();
  await setSettings({ 'main.prefixes': [...new Set([...(Array.isArray(st['main.prefixes']) ? st['main.prefixes'] : []), prefix])] });
  await writeFile(token, `ivr2:/${ext}/ext.ini`, `type=api\ntitle=${title}\napi_link=${url}\n`);
  return { ext, url };
}

// ---------- ניהול מערכת אחת (אתר + ניהול טלפוני) ----------
export const SERVICE_NAMES = Object.fromEntries(SERVICES.map((s) => [s.route, s.title]));

// חיפוש מערכת לפי מספר מערכת, טלפון של הבעלים, או שם
export async function findSystem(q) {
  if (!hasDb) return null;
  await ensure();
  const raw = String(q || '').trim();
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('972')) d = '0' + d.slice(3);
  if (d.length >= 7) {
    const [r] = await sql`select did from systems where did = ${d} or did = ${d.replace(/^0/, '')} or owner_phone = ${d} order by (did = ${d}) desc, last_seen desc nulls last limit 1`;
    if (r) return r.did;
  }
  if (raw.length >= 2 && !/^\d+$/.test(raw)) {
    const [r] = await sql`select s.did from systems s left join callers c on c.phone = s.owner_phone
      where s.owner_name ilike ${'%' + raw + '%'} or c.name ilike ${'%' + raw + '%'} order by s.last_seen desc nulls last limit 1`;
    if (r) return r.did;
  }
  return null;
}

export async function systemDetail(did) {
  const { systems } = await systemsMonitor();
  return systems.find((s) => s.did === did) || null;
}

export async function setSystemServices(did, off) {
  await ensure();
  const ok = new Set(SERVICES.map((s) => s.route));
  const list = [...new Set((off || []).filter((x) => ok.has(x)))];
  await sql`update systems set services_off = ${list}, updated_at = now() where did = ${did}`;
  return list;
}
export async function toggleSystemService(did, route, on) {
  await ensure();
  const [r] = await sql`select coalesce(services_off, '{}') as off from systems where did = ${did}`;
  if (!r) throw new Error('מערכת לא נמצאה');
  const off = new Set(r.off);
  if (on) off.delete(route); else off.add(route);
  return setSystemServices(did, [...off]);
}
export async function setSystemNote(did, note) {
  await ensure();
  await sql`update systems set note = ${String(note || '').slice(0, 500)}, updated_at = now() where did = ${did}`;
}

// עדכון התפריט והשלוחות במערכת אחת
export async function refreshSystem(did, { baseUrl, speakMenu = true } = {}) {
  await ensure();
  const [r] = await sql`select did, password, key from systems where did = ${did}`;
  if (!r) throw new Error('מערכת לא נמצאה');
  try {
    const sysUrl = (await ensureHost(r.did).catch(() => null)) || (await ensureWorker(r.did, r.key).catch(() => null));
    if (!sysUrl && !baseUrl) throw new Error('אין כתובת לשרת - לא עודכן כדי לא לשבור את השלוחות');
    const { menuWarning } = await writeSystemSetup(`${r.did}:${r.password}`, r.key, baseUrl, speakMenu, sysUrl);
    await sql`update systems set updated_at = now(), last_error = ${menuWarning || null} where did = ${r.did}`;
    return { did, ok: !menuWarning, warning: menuWarning || null };
  } catch (e) {
    const msg = String(e?.message || e).slice(0, 300);
    await sql`update systems set last_error = ${msg} where did = ${r.did}`.catch(() => {});
    throw new Error(msg);
  }
}

// מידע חי מימות: פרטי החשבון, יחידות, שיחות עכשיו, וכל השלוחות (סוג, כותרת, למי מחוברת)
export async function systemLive(did) {
  await ensure();
  const [s] = await sql`select did, password, key, worker_url, host_prefix, host_domain from systems where did = ${did}`;
  if (!s) throw new Error('מערכת לא נמצאה');
  const token = `${s.did}:${s.password}`;
  const host = s.host_prefix && s.host_domain ? `${s.host_prefix}.${s.host_domain}` : '';
  const mine = (txt) => txt.includes(s.key) || (s.worker_url && txt.includes(s.worker_url)) || (host && txt.includes(host));
  const sess = await yemot('GetSession', { token }).catch(() => ({}));
  if (sess.responseStatus !== 'OK') return { ok: false, error: sess.message || 'אין גישה למערכת (ייתכן שהסיסמה שונתה)' };
  const [calls, root] = await Promise.all([
    yemot('GetIncomingCalls', { token }).catch(() => ({})),
    yemot('GetIVR2Dir', { token, path: 'ivr2:/' }).catch(() => ({})),
  ]);
  const dirNames = (root.dirs || []).map((x) => String(x.name || '')).filter(Boolean)
    .sort((a, b) => (/^\d+$/.test(a) ? Number(a) : 999) - (/^\d+$/.test(b) ? Number(b) : 999) || a.localeCompare(b)).slice(0, 20);
  const TYPE_HE = { api: 'API (שרת חיצוני)', menu: 'תפריט', playfile: 'השמעת קבצים', record: 'הקלטה', voting: 'הצבעה', queue: 'תור', routing: 'הפניית שיחה', ivr: 'תפריט', tzintuk: 'צינתוקים', '': 'ללא סוג' };
  const SVC_BY_ROUTE = Object.fromEntries(SERVICES.map((x) => [x.route, x.title]));
  const inis = await Promise.all(['', ...dirNames].map((d) => yemot('GetTextFile', { token, what: `ivr2:/${d ? d + '/' : ''}ext.ini` }).catch(() => ({}))));
  const parse = (r, name) => {
    const txt = r.responseStatus === 'OK' ? String(r.contents || '') : '';
    const get = (k) => ((txt.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1] || '').trim();
    const type = get('type');
    const link = get('api_link');
    const route = (link.match(/\/(yemot|news|transit|search|translate|setup|menu)(?:[/?]|$)/) || [])[1];
    const ours = Boolean(txt) && mine(txt);
    return {
      name: name || 'ראשי', title: get('title') || '', type: TYPE_HE[type] ?? type, readable: Boolean(txt),
      owner: ours ? 'בוטי' : type === 'api' ? 'שרת אחר' : 'הבעלים',
      service: ours ? (route === 'setup' ? 'פתיחת מערכת' : route === 'menu' ? 'התפריט של בוטי' : SVC_BY_ROUTE[route] || '') : '',
    };
  };
  const extensions = [parse(inis[0], ''), ...dirNames.map((d, i) => parse(inis[i + 1], d))];
  const files = (root.files || []).map((f) => ({ name: String(f.name || ''), size: Number(f.size) || null, date: f.mtime || f.date || f.uploadDate || null, dur: f.durationStr || f.duration || null }))
    .filter((f) => f.name).slice(0, 15);
  const pick = (k) => (sess[k] != null && sess[k] !== '' ? sess[k] : null);
  return {
    ok: true,
    account: { name: pick('name'), organization: pick('organization'), contact: pick('contactName'), units: pick('units'), unitsExpire: pick('unitsExpireDate') },
    callsNow: calls.responseStatus === 'OK' ? Number(calls.callsCount ?? (calls.calls || []).length) || 0 : null,
    extensions,
    files,
    menuFile: files.find((f) => /^m1000\./i.test(f.name)) || null,
    checkedAt: new Date().toISOString(),
  };
}

// שלוחה 0 (הודעות להנהלה) במערכת קיימת: לוקחים את הקישור של שלוחה 1 (בוטי) ומוסיפים box=1.
// מה שהיה בשלוחה 0 קודם נשמר בחזרה (מחזירים את הטקסט הישן)
export async function addInboxExt(token) {
  const one = await yemot('GetTextFile', { token, what: 'ivr2:/1/ext.ini' }).catch(() => ({}));
  const txt = String(one.contents || '');
  const link = (txt.match(/^api_link=(.+)$/m) || [])[1];
  if (!link || !/\/yemot\/?$/.test(link.trim())) throw new Error('שלוחה 1 אינה מחוברת לבוטי');
  const adds = [...txt.matchAll(/^api_add_\d+=(.+)$/gm)].map((m) => m[1].trim()).filter((x) => !x.startsWith('box='));
  const old = await yemot('GetTextFile', { token, what: 'ivr2:/0/ext.ini' }).catch(() => ({}));
  const lines = ['type=api', 'title=הודעות להנהלה', `api_link=${link.trim()}`, ...[...adds, 'box=1'].map((a, i) => `api_add_${i}=${a}`)];
  await writeFile(token, 'ivr2:/0/ext.ini', lines.join('\n'));
  return { previous: old.responseStatus === 'OK' ? String(old.contents || '') : null };
}

// ---------- סיסמה חדשה משלנו למערכת ----------
// סיסמה רנדומלית של 6 ספרות (ימות דורשת סיסמה מספרית, ולא "קלה מדי")
export function randomPassword(len = 8) {
  const lo = 10 ** (len - 1), span = 9 * lo;
  let pw;
  do { pw = String(lo + (randomBytes(6).readUIntBE(0, 6) % span)); }
  while (/^(\d)\1+$/.test(pw) || /^(012345678|123456789|987654321)/.test(pw));
  return pw;
}
// החלפת סיסמת מערכת שכבר מחוברת אלינו לסיסמה רנדומלית חדשה (שומר את הישנה). רק למערכות שלנו (full)
export async function rotateSystemPassword(did, len = 8) {
  await ensure();
  const [s] = await sql`select password, orig_password, coalesce(kind,'full') as kind from systems where did = ${did}`;
  if (!s) throw new Error('מערכת לא נמצאה');
  if (s.kind === 'embed') throw new Error('מערכת של משתמש - לא מחליפים סיסמה');
  const newPw = randomPassword(len);
  await setYemotPassword(did, s.password, newPw);
  await sql`update systems set password = ${newPw}, orig_password = coalesce(orig_password, ${s.orig_password || s.password}), updated_at = now() where did = ${did}`;
  return { did, newPw };
}
// שינוי סיסמת הניהול בימות: token = מערכת:סיסמה נוכחית
export async function setYemotPassword(did, currentPw, newPw) {
  const r = await yemot('SetPassword', { token: `${did}:${currentPw}`, password: currentPw, newPassword: newPw });
  if (r.responseStatus !== 'OK') throw new Error('שינוי הסיסמה נכשל: ' + (r.message || JSON.stringify(r).slice(0, 120)));
  return true;
}

// עדכון הסיסמה השמורה של מערכת, לסנכרון עם הסיסמה האמיתית בימות (כשהסיסמה יצאה מסנכרון וגורמת לתקלות).
// המנהל מזין את הסיסמה הנכונה, מאמתים מול ימות, ורק אם ההתחברות מצליחה - שומרים.
export async function updateSystemPassword(did, newPassword) {
  await ensure();
  const [s] = await sql`select did from systems where did = ${did}`;
  if (!s) throw new Error('מערכת לא נמצאה');
  const pw = String(newPassword || '').trim();
  if (!pw) throw new Error('סיסמה ריקה');
  if (!(await checkLogin(did, pw))) throw new Error('הסיסמה שגויה - ההתחברות לימות נכשלה');
  await sql`update systems set password = ${pw}, updated_at = now(), last_error = null where did = ${did}`;
  return { did, ok: true };
}

// מחיקת השלוחות שבוטי יצר במערכת (מחזיר את הקו למצב נקי). המקוריות לא גובו, אז רק מוחקים את של בוטי.
async function deleteBotiExtensions(token) {
  const paths = [
    'ivr2:/ext.ini', 'ivr2:/0/ext.ini', 'ivr2:/Star/ext.ini', 'ivr2:/Hash/ext.ini',
    'ivr2:/1/ext.ini', 'ivr2:/2/ext.ini', 'ivr2:/3/ext.ini', 'ivr2:/4/ext.ini', 'ivr2:/5/ext.ini', 'ivr2:/6/ext.ini',
    'ivr2:/M1000.wav', 'ivr2:/M1000.tts',
  ];
  let ok = 0;
  for (const p of paths) {
    const r = await yemot('FileAction', { token, action: 'delete', what0: p }).catch(() => null);
    if (r && r.responseStatus === 'OK') ok++;
  }
  return ok;
}

// הסרת מערכת: מחזיר את הסיסמה המקורית לבעלים, מוחק את שלוחות בוטי, מוחק את ה-Worker, ושומר בארכיון עם כל הפרטים.
// kind: 'restored' = הוחזר לבעלים, 'removed' = נמחק מהמערכת שלנו. שתי האופציות מבצעות אותו דבר, עם תיוג שונה בארכיון.
export async function archiveSystem(did, kind = 'removed') {
  await ensure();
  const [s] = await sql`select did, password, orig_password, worker_name, worker_account, embeds, coalesce(kind,'full') as sys_kind from systems where did = ${did}`;
  if (!s) throw new Error('מערכת לא נמצאה');
  const report = { did, extensions: 0, password: 'דולג', worker: 'דולג' };
  const token = `${s.did}:${s.password}`;
  const isEmbed = s.sys_kind === 'embed';
  // מערכת embed = מודולים בתוך המערכת של המשתמש עצמו. מוחקים רק את שלוחות המודול של בוטי (לא נוגעים בשאר ובסיסמה).
  if (isEmbed) {
    for (const e of (Array.isArray(s.embeds) ? s.embeds : [])) {
      const r = await yemot('FileAction', { token, action: 'delete', what0: `ivr2:/${e.slot}/ext.ini` }).catch(() => null);
      if (r && r.responseStatus === 'OK') report.extensions++;
    }
    report.password = 'מערכת משתמש - לא שונתה';
  }
  if (!isEmbed) {
    // 1. מחיקת שלוחות בוטי (בזמן שעדיין יש גישה עם הסיסמה הנוכחית)
    report.extensions = await deleteBotiExtensions(token).catch(() => 0);
    // 2. החזרת הסיסמה המקורית לבעלים (אם נשמרה ושונה מהנוכחית)
    if (s.orig_password && s.orig_password !== s.password) {
      try { await setYemotPassword(s.did, s.password, s.orig_password); report.password = 'הוחזרה'; }
      catch (e) { report.password = 'נכשל: ' + String(e?.message || e).slice(0, 80); }
    } else report.password = 'אין סיסמה מקורית';
  } else { report.password = 'מערכת משתמש - לא שונתה'; }
  // 3. מחיקת ה-Worker (בוטי מפסיק להתחבר)
  if (s.worker_name && s.worker_account) {
    try { await deleteSystemWorker(s.worker_account, s.worker_name); report.worker = 'נמחק'; }
    catch (e) { report.worker = 'נכשל: ' + String(e?.message || e).slice(0, 80); }
  } else report.worker = 'אין Worker';
  // 4. ארכיון: שומר את כל הפרטים (בעלים, טלפון, שימוש, סיסמה מקורית), רק מסמן כמחוק ומנקה שדות תשתית
  await sql`update systems set status = 'deleted', deleted_at = now(), deleted_kind = ${kind},
    worker_name = null, worker_account = null, worker_url = null, host_prefix = null, updated_at = now() where did = ${did}`;
  return report;
}

// סיווג מחדש של מערכת (embed = מודול במערכת של משתמש, full = בוטי השתלט על כל המערכת).
// לתיקון מצב לא עקבי, למשל מערכת שרשומה embed אבל בוטי נמצא בכל השלוחות.
export async function setSystemKind(did, kind) {
  await ensure();
  const k = kind === 'embed' ? 'embed' : 'full';
  const r = await sql`update systems set kind = ${k}, updated_at = now() where did = ${did}`;
  if (!r.count) throw new Error('מערכת לא נמצאה');
  return { did, kind: k };
}

// רשימת המערכות שבארכיון (הוסרו), עם כל הפרטים לתצוגה
export async function listDeletedSystems() {
  if (!hasDb) return [];
  await ensure();
  return sql`select s.did, s.owner_phone, coalesce(nullif(s.owner_name,''),'') as owner_name,
    s.deleted_at, coalesce(s.deleted_kind,'') as deleted_kind, s.created_at, s.calls,
    coalesce(s.orig_password,'') as orig_password, coalesce(s.note,'') as note
    from systems s where s.status = 'deleted' order by s.deleted_at desc nulls last`;
}

// ---------- הטמעת מודול בודד במערכת של משתמש אחר ----------
// במקום לקחת את כל המערכת: מחברים שלוחה אחת (בוטי / חדשות / תחבורה / חנויות / תרגומון) לנתיב שהמשתמש בוחר,
// בתוך המערכת שלו, בלי לגעת בשאר השלוחות ובלי לשנות את הסיסמה.
export async function embedModule({ did, password, route, slot, ownerPhone, ownerName, baseUrl, preferDomain }) {
  await ensure();
  const svc = SERVICES.find((s) => s.route === route);
  if (!svc) throw new Error('מודול לא מוכר');
  if (!/^[0-9]{1,2}$/.test(String(slot))) throw new Error('נתיב לא תקין');
  const token = `${did}:${password}`;
  if (!(await checkLogin(did, password))) throw new Error('מספר המערכת או הסיסמה שגויים');
  const [existing] = await sql`select key, embeds from systems where did = ${did}`;
  const key = existing?.key || randomBytes(12).toString('hex');
  // כתובת: אם יש למערכת כתובת נפרדת (Worker/קידומת) משתמשים בה, אחרת כתובת אישית לפי המפתח
  const sysUrl = (await ensureHost(did, { prefer: preferDomain }).catch(() => null)) || (await ensureWorker(did, key).catch(() => null));
  const link = sysUrl
    ? [`type=api`, `title=${svc.title}`, `api_link=${sysUrl}/${svc.route}`]
    : process.env.PUBLIC_BASE_URL
    ? [`type=api`, `title=${svc.title}`, `api_link=${baseUrl}/${key}/${svc.route}`]
    : [`type=api`, `title=${svc.title}`, `api_link=${baseUrl}/api/${svc.route}`, `api_add_0=k=${key}`];
  await writeFile(token, `ivr2:/${slot}/ext.ini`, link.join('\n'));
  // מסירים רישום קודm של אותה שלוחה (מניעת כפילות כמו "בשלוחה 8, בשלוחה 8"), ומוסיפים מחדש
  const embeds = (Array.isArray(existing?.embeds) ? existing.embeds : []).filter((e) => String(e.slot) !== String(slot));
  embeds.push({ route: svc.route, slot: String(slot), at: new Date().toISOString() });
  // נשמר כ"מערכת מוטמעת": לא מאפסים אותה, רק רושמים מה חובר
  await sql`insert into systems (did, password, key, owner_phone, owner_name, status, embeds, kind)
      values (${did}, ${password}, ${key}, ${ownerPhone || null}, ${ownerName || null}, 'active', ${sql.json(embeds)}, 'embed')
    on conflict (did) do update set key = ${key}, embeds = ${sql.json(embeds)},
      owner_phone = coalesce(systems.owner_phone, excluded.owner_phone),
      owner_name = coalesce(systems.owner_name, excluded.owner_name), updated_at = now()`
    .catch(async () => {
      // אם אין עמודת kind - בלי זה
      await sql`insert into systems (did, password, key, owner_phone, owner_name, status, embeds)
          values (${did}, ${password}, ${key}, ${ownerPhone || null}, ${ownerName || null}, 'active', ${sql.json(embeds)})
        on conflict (did) do update set key = ${key}, embeds = ${sql.json(embeds)}, updated_at = now()`;
    });
  return { slot: String(slot), route: svc.route, title: svc.title };
}

// ---------- תיקון חלק בודד במערכת (שלוחה שנמחקה/שונתה) ----------
// part: 'menu' | 'star' | 'inbox' | route של שירות (yemot/news/transit/search/translate)
function partSpec(part) {
  if (part === 'menu') return { path: 'ivr2:/ext.ini', route: 'menu', title: 'תפריט ראשי' };
  if (part === 'star') return { path: 'ivr2:/Star/ext.ini', route: 'setup', title: 'פתיחת מערכת' };
  if (part === 'inbox' || part === '0') return { path: 'ivr2:/0/ext.ini', route: 'yemot', title: 'הודעות להנהלה', extra: ['box=1'] };
  const sv = SERVICES.find((x) => x.route === part || String(x.ext) === String(part));
  if (sv) return { path: `ivr2:/${sv.ext}/ext.ini`, route: sv.route, title: sv.title };
  return null;
}
function apiLines(spec, sysUrl, baseUrl, key) {
  const extra = spec.extra || [];
  if (sysUrl) return ['type=api', `title=${spec.title}`, `api_link=${sysUrl}/${spec.route}`, ...extra.map((e, i) => `api_add_${i}=${e}`)];
  if (process.env.PUBLIC_BASE_URL) return ['type=api', `title=${spec.title}`, `api_link=${baseUrl}/${key}/${spec.route}`, ...extra.map((e, i) => `api_add_${i}=${e}`)];
  return ['type=api', `title=${spec.title}`, `api_link=${baseUrl}/api/${spec.route}`, `api_add_0=k=${key}`, ...extra.map((e, i) => `api_add_${i + 1}=${e}`)];
}
export async function restorePart(did, part, { baseUrl = process.env.PUBLIC_BASE_URL || '' } = {}) {
  await ensure();
  const [s] = await sql`select password, key, coalesce(kind,'full') as kind from systems where did = ${did}`;
  if (!s) throw new Error('מערכת לא נמצאה');
  if (s.kind === 'embed') throw new Error('מערכת של משתמש - לא נוגעים בה');
  const spec = partSpec(part);
  if (!spec) throw new Error('חלק לא מוכר');
  const token = `${did}:${s.password}`;
  const sysUrl = (await ensureHost(did).catch(() => null)) || (await ensureWorker(did, s.key).catch(() => null));
  if (part === 'menu' && !sysUrl) {
    // תפריט בלי כתובת נפרדת = תפריט רגיל של ימות עם שלוחת כוכבית
    await writeFile(token, 'ivr2:/ext.ini', 'type=menu\ntitle=תפריט ראשי\nstar_extension=yes');
  } else {
    await writeFile(token, spec.path, apiLines(spec, sysUrl, baseUrl, s.key).join('\n'));
  }
  if (part === 'menu') await uploadSystemMenuAudio(token).catch(() => {});
  await sql`update systems set updated_at = now() where did = ${did}`;
  return { did, part, title: spec.title };
}

// ---------- נתוני הקו הראשי לניטור (להשוואה מול המערכות) ----------
export async function mainLineEntry() {
  if (!hasDb) return null;
  const did = String(process.env.YEMOT_TOKEN || '').split(':')[0] || 'main';
  const t = today();
  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(t + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - 13 + i); return d.toISOString().slice(0, 10); });
  const weekStart = days[7];
  const rows = await sql`select (created_at at time zone 'Asia/Jerusalem')::date::text as day, service, phone from call_entries where system_did is null and created_at > now() - interval '14 days'`.catch(() => []);
  const byDay = days.map((d) => rows.filter((r) => r.day === d).length);
  const services = {};
  for (const r of rows.filter((r) => r.day >= weekStart)) services[r.service] = (services[r.service] || 0) + 1;
  const errs = await sql`select source, left(message,300) as message, created_at from error_log where did is null and created_at > now() - interval '7 days' order by created_at desc limit 300`.catch(() => []);
  const [tot] = await sql`select count(*)::int as n from call_entries where system_did is null`.catch(() => [{ n: 0 }]);
  return {
    did, isMain: true, kind: 'main', owner_name: 'הקו הראשי', status: 'active',
    today: rows.filter((r) => r.day === t).length,
    week: rows.filter((r) => r.day >= weekStart).length,
    calls: tot?.n || 0,
    byDay, services,
    callersWeek: new Set(rows.filter((r) => r.day >= weekStart).map((r) => r.phone)).size,
    callersTotal: null,
    errorsWeek: errs.length, errors24h: errs.filter((e) => Date.now() - new Date(e.created_at) < 864e5).length,
    recentErrors: errs.slice(0, 5),
    last_seen: rows.length ? new Date().toISOString() : null,
  };
}
