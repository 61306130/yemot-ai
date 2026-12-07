// תחבורה ציבורית: חיפוש מקומות ותכנון מסלול (Transitous), זמני הגעה (curlbus / לוח זמנים),
// שמירת נסיעה פעילה ומקומות שמורים במסד הנתונים.
import { hasDb, sql, ensureSchema } from './db.js';

const API = 'https://api.transitous.org/api';
const UA = 'yemot-ai-phone-bot/1.0 (+https://github.com/61306130/yemot-ai)';
const TZ = { timeZone: 'Asia/Jerusalem' };

async function getJson(url, ms = 12000, headers = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': UA, ...headers } });
  if (!res.ok) throw new Error(`${res.status} ${url.split('?')[0]}`);
  return res.json();
}

// ---------- מסד נתונים ----------
const mem = globalThis.__transitMem || (globalThis.__transitMem = { trips: new Map(), places: new Map() });

async function ensureTables() {
  if (!hasDb) return;
  await ensureSchema();
  await sql`create table if not exists transit_trips (
    phone text primary key, state jsonb not null, updated_at timestamptz not null default now())`;
  await sql`create table if not exists transit_log (
    id bigserial primary key, phone text, said text,
    from_name text, from_lat double precision, from_lon double precision,
    to_name text, to_lat double precision, to_lon double precision,
    best_minutes int, best_start timestamptz, best_end timestamptz, best_summary text, options_count int,
    created_at timestamptz not null default now())`;
  await sql`create table if not exists transit_places (
    phone text not null, name text not null, label text, lat double precision, lon double precision,
    primary key (phone, name))`;
}

export async function loadTrip(phone) {
  if (!hasDb) return mem.trips.get(phone) || null;
  await ensureTables();
  const [row] = await sql`select state, updated_at from transit_trips where phone = ${phone}`;
  if (!row) return null;
  // נסיעה שלא נגעו בה 12 שעות - נחשבת סגורה
  if (Date.now() - new Date(row.updated_at).getTime() > 12 * 3600 * 1000) return null;
  return row.state;
}

export async function saveTrip(phone, state) {
  if (!hasDb) return void mem.trips.set(phone, state);
  await ensureTables();
  await sql`insert into transit_trips (phone, state, updated_at) values (${phone}, ${sql.json(state)}, now())
    on conflict (phone) do update set state = excluded.state, updated_at = now()`;
}

export async function deleteTrip(phone) {
  if (!hasDb) return void mem.trips.delete(phone);
  await ensureTables();
  await sql`delete from transit_trips where phone = ${phone}`;
}

export async function listPlaces(phone) {
  if (!hasDb) return mem.places.get(phone) || [];
  await ensureTables();
  return sql`select name, label, lat, lon from transit_places where phone = ${phone} order by name`;
}

export async function savePlace(phone, name, place) {
  if (!hasDb) {
    const list = (mem.places.get(phone) || []).filter((p) => p.name !== name);
    list.push({ name, label: place.name, lat: place.lat, lon: place.lon });
    return void mem.places.set(phone, list);
  }
  await ensureTables();
  await sql`insert into transit_places (phone, name, label, lat, lon)
    values (${phone}, ${name}, ${place.name}, ${place.lat}, ${place.lon})
    on conflict (phone, name) do update set label = excluded.label, lat = excluded.lat, lon = excluded.lon`;
}

// ---------- חיפוש מקום ----------
// נרמול לשם השוואה: מקפים, גרשיים וקיצורים ("ת. מרכזית" = "תחנה מרכזית", "תל־אביב–יפו" = "תל אביב יפו")
const ABBR = { 'ת': 'תחנה', 'תחנת': 'תחנה', 'רח': 'רחוב', 'שד': 'שדרות', 'ביה': 'בית', 'שכ': 'שכונת' };
const norm = (x = '') =>
  String(x).replace(/[-־–—'"`״׳.,/()]/g, ' ').replace(/[\u0591-\u05BD\u05BF-\u05C7]/g, '').replace(/\s+/g, ' ').trim();
const toks = (x) => norm(x).split(' ').filter(Boolean).map((t) => ABBR[t] || t);
const cityOf = (r) => (r.areas || []).find((a) => a.default)?.name || '';
const cityMatch = (r, city) => {
  if (!city) return true;
  const c = norm(city), rc = norm(cityOf(r));
  return !!rc && (rc.includes(c) || c.includes(rc));
};
const BAD = ['מוניות', 'כיבוי', 'חניון', 'שירותים', 'כספומט', 'ספרייה'];

function score(r, name, city, houseNo, i) {
  const q = new Set([...toks(name), ...toks(city)]);
  const t = toks(r.name);
  let s = t.filter((x) => q.has(x)).length * 3 - t.filter((x) => !q.has(x)).length * 0.5;
  if (BAD.some((w) => r.name.includes(w) && !name.includes(w))) s -= 5;
  if (houseNo && r.type === 'ADDRESS' && new RegExp(`(^|\\s)${houseNo}($|\\s)`).test(norm(r.name))) s += 10;
  if (r.type === 'STOP' && (r.modes || []).length) s += 0.5;
  return s - i * 0.1;
}

async function geoQuery(text) {
  const list = await getJson(`${API}/v1/geocode?language=he&text=${encodeURIComponent(text)}`, 8000);
  return (list || []).filter((x) => !x.country || x.country === 'IL');
}

function toPlace(r) {
  const city = cityOf(r);
  return { name: cleanName(r.name) + (city && !norm(r.name).includes(norm(city)) ? `, ${city}` : ''), lat: r.lat, lon: r.lon };
}

const TYPE_HE = { STOP: 'תחנה', ADDRESS: 'כתובת', PLACE: 'מקום' };

// בחירת המועמד המתאים ע"י ה-AI (כשיש כמה אפשרויות סבירות)
async function aiPick(name, city, pool) {
  try {
    const { quickAnswer: answer } = await import('./ai.js');
    const list = pool.map((c, i) => `${i + 1}. ${c.r.name} (${TYPE_HE[c.r.type] || c.r.type}, ${cityOf(c.r)})`).join('\n');
    const { text } = await answer(
      'אתה עוזר לזהות מקום בישראל מתוך רשימת תוצאות חיפוש. החזר רק את המספר של התוצאה המתאימה ביותר לבקשה, בלי שום טקסט נוסף. ' +
        'העדף את המקום עצמו (שכונה, מוסד, קניון, תחנה מרכזית ראשית, כתובת מדויקת) על פני עסקים קטנים או מתקנים שרק מכילים את השם. החזר JSON: {"n": מספר}.',
      [{ role: 'user', text: `הבקשה: ${name}${city ? ', ' + city : ''}\nהתוצאות:\n${list}` }]
    );
    const k = parseInt(String(text).match(/\d+/)?.[0], 10);
    if (k >= 1 && k <= pool.length) return pool[k - 1].r;
  } catch (e) {
    console.error('תחבורה: בחירת מקום ע"י AI נכשלה', e.message);
  }
  return pool[0].r;
}

// q = { name, city } או מחרוזת. מחזיר את המקום הכי מתאים, בעיר הנכונה
const geoCache = globalThis.__geoCache || (globalThis.__geoCache = new Map());
export async function geocode(q) {
  const { name, city } = typeof q === 'string' ? { name: q, city: '' } : q;
  if (!name) return null;
  const ck = norm(name) + '|' + norm(city);
  const hit = geoCache.get(ck);
  if (hit && Date.now() - hit.at < 7 * 86400e3) return hit.place;
  const place = await geocodeRaw(name, city);
  if (place) { geoCache.set(ck, { at: Date.now(), place }); if (geoCache.size > 2000) geoCache.delete(geoCache.keys().next().value); }
  return place;
}
// שמות נוספים לאותה עיר ("קרית ספר" = מודיעין עילית)
const CITY_ALIAS = { 'קרית ספר': 'מודיעין עילית', 'קריית ספר': 'מודיעין עילית', 'מודיעין עלית': 'מודיעין עילית', 'ביתר': 'ביתר עילית', 'קרית יערים': 'טלז סטון', 'קריית יערים': 'טלז סטון' };
// גיבוי: החיפוש של OpenStreetMap עצמו (Nominatim). במאגר של התחבורה כמעט אין כתובות ביהודה ושומרון
// (מודיעין עילית, ביתר וכו' רשומות שם רק כ"שטח C"), וב-OSM הן קיימות עד רמת הבניין. לכל היותר בקשה לשנייה (כללי השימוש שלהם)
let nomiLast = 0;
async function nominatim(text) {
  const wait = nomiLast + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  nomiLast = Date.now();
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=il,ps&accept-language=he&limit=3&q=${encodeURIComponent(text)}`, {
      headers: { 'User-Agent': 'Boti-IVR/1.0 (free phone line; mivzak360@gmail.com)' }, signal: AbortSignal.timeout(6000),
    });
    return (await r.json()) || [];
  } catch { return []; }
}
async function nominatimPlace(name, city) {
  let list = await nominatim(city ? `${name} ${city}` : name);
  // "מחזון איש" / "לרחוב..." - אות היחס נדבקה לשם
  if (!list.length && /^[מלב]/.test(name)) { name = name.replace(/^[מלב](רחוב\s+)?/, ''); list = await nominatim(city ? `${name} ${city}` : name); }
  const hit = list.find((x) => !city || norm(x.display_name).includes(norm(city))) || (city ? null : list[0]);
  if (!hit) return null;
  return { name: cleanName(name) + (city && !norm(name).includes(norm(city)) ? `, ${city}` : ''), lat: Number(hit.lat), lon: Number(hit.lon) };
}

// ערים ביהודה ושומרון שבמאגר של התחבורה אין להן כתובות - אם העיר נאמרה בתוך שם המקום, מפרידים אותה
const JS_CITIES = ['מודיעין עילית', 'ביתר עילית', 'עמנואל', 'אלעד', 'קרית ארבע', 'מעלה אדומים', 'גבעת זאב', 'אפרת', 'אריאל'];
async function geocodeRaw(name, city) {
  city = CITY_ALIAS[norm(city)] || norm(city);
  for (const [a, b] of Object.entries(CITY_ALIAS)) if (norm(name).includes(a)) name = norm(name).replace(a, b);
  if (!city) {
    const c = JS_CITIES.find((x) => norm(name).includes(x));
    if (c) { city = c; name = norm(name).replace(new RegExp(`\\s*ב?${c}`), '').trim() || name; }
  }
  const houseNo = (String(name).match(/\b(\d{1,4})\b/) || [])[1];
  const lists = await Promise.all((city ? [`${name} ${city}`, name] : [name]).map(geoQuery));
  const seen = new Set();
  const cands = [];
  lists.flat().forEach((r, i) => {
    const k = r.id || r.name + r.lat;
    if (!seen.has(k)) seen.add(k), cands.push({ r, i });
  });
  const inCity = cands.filter((c) => cityMatch(c.r, city));
  const pool = inCity.length ? inCity : city ? [] : cands;
  // לא נמצא בעיר המבוקשת, או שביקשו כתובת עם מספר בית ואין כתובת כזו - OpenStreetMap
  const exactAddr = houseNo && pool.some((c) => c.r.type === 'ADDRESS' && new RegExp(`(^|\\s)${houseNo}($|\\s)`).test(norm(c.r.name)));
  if (!pool.length || (houseNo && !exactAddr)) {
    const n = await nominatimPlace(name, city);
    if (n) return n;
  }
  if (!pool.length) return null;
  pool.sort((a, b) => score(b.r, name, city, houseNo, b.i) - score(a.r, name, city, houseNo, a.i));
  const top = pool.slice(0, 6);
  // התאמה ודאית (כתובת מדויקת או ציון גבוה בהרבה מהשני) - בלי AI
  const s0 = score(top[0].r, name, city, houseNo, top[0].i);
  const s1 = top[1] ? score(top[1].r, name, city, houseNo, top[1].i) : -99;
  const best = top.length === 1 || s0 - s1 >= 4 ? top[0].r : await aiPick(name, city, top);
  return toPlace(best);
}

// ---------- תכנון מסלול ----------
const MODE = {
  BUS: 'bus', COACH: 'bus', TRAM: 'tram', SUBWAY: 'tram', RAIL: 'train', REGIONAL_RAIL: 'train',
  REGIONAL_FAST_RAIL: 'train', HIGHSPEED_RAIL: 'train', LONG_DISTANCE: 'train', NIGHT_RAIL: 'train',
  METRO: 'tram', CABLE_CAR: 'cable', FUNICULAR: 'cable', FERRY: 'ferry',
};

function legName(l) {
  const m = MODE[l.mode] || 'bus';
  const line = l.routeShortName || '';
  if (m === 'train') return 'רכבת' + (l.headsign ? ` לכיוון ${cleanName(l.headsign)}` : '');
  if (m === 'tram') return `רכבת קלה${line ? ' קו ' + line : ''}`;
  if (m === 'cable') return 'רכבל';
  return `קו ${line}`;
}

export function cleanName(s = '') {
  return String(s)
    .replace(/(^|\s)ת\.\s?/g, '$1תחנה ')
    .replace(/(^|\s)רח'\s?/g, '$1רחוב ')
    .replace(/(^|\s)שד'\s?/g, '$1שדרות ')
    .replace(/(^|\s)מ\.\s?/g, '$1מרכז ')
    .replace(/_/g, ' ').replace(/\//g, ' פינת ').replace(/''/g, '"').replace(/\s+/g, ' ').trim();
}

export function hhmm(iso) {
  return new Date(iso).toLocaleTimeString('he-IL', { ...TZ, hour: '2-digit', minute: '2-digit' });
}

// opts: { when?: Date|ISO, arriveBy?: boolean }
export async function planTrip(from, to, opts = {}) {
  let url =
    `${API}/v5/plan?fromPlace=${from.lat},${from.lon}&toPlace=${to.lat},${to.lon}` +
    `&numItineraries=6&language=he&directModes=WALK&maxDirectTime=3600`;
  if (opts.when) {
    const iso = opts.when instanceof Date ? opts.when.toISOString() : new Date(opts.when).toISOString();
    url += `&time=${encodeURIComponent(iso)}&arriveBy=${opts.arriveBy ? 'true' : 'false'}`;
  }
  const data = await getJson(url, 15000);
  const seen = new Set();
  const transitOpts = (data.itineraries || [])
    .map((it) => {
      const legs = it.legs.map((l) => ({
        mode: MODE[l.mode] ? l.mode : l.mode === 'WALK' ? 'WALK' : l.mode,
        kind: l.mode === 'WALK' ? 'walk' : MODE[l.mode] || 'bus',
        name: l.mode === 'WALK' ? 'הליכה' : legName(l),
        line: l.routeShortName || '',
        headsign: cleanName(l.headsign || ''),
        from: { name: cleanName(l.from?.name), stopId: l.from?.stopId, stopCode: l.from?.stopCode },
        to: { name: cleanName(l.to?.name), stopId: l.to?.stopId },
        start: l.startTime,
        end: l.endTime,
        minutes: Math.max(1, Math.round((l.duration || 0) / 60)),
        stops: (l.intermediateStops || []).length + 1,
        dirs: l.mode === 'WALK' && (l.duration || 0) >= 150 ? walkInstructions(l) : null,
      }));
      const transit = legs.filter((l) => l.kind !== 'walk');
      const walkMinutes = legs.filter((l) => l.kind === 'walk').reduce((a, l) => a + l.minutes, 0);
      return {
        legs,
        minutes: Math.round(it.duration / 60),
        transfers: Math.max(0, transit.length - 1),
        walkMinutes,
        start: it.startTime,
        end: it.endTime,
        summary: transit.map((l) => l.name).join(', ואז '),
        key: transit.map((l) => l.name).join('|'),
      };
    })
    .filter((it) => it.legs.some((l) => l.kind !== 'walk'))
    .filter((it) => (seen.has(it.key) ? false : seen.add(it.key)))
    // מיון: קודם זמן הגעה, אך עם קנס קל על ריבוי החלפות והליכה ארוכה,
    // כדי שמסלול פשוט ונוח יוצג לפני מסלול שמגיע דקה מוקדם יותר עם 3 החלפות
    .sort((a, b) => {
      const cost = (x) => new Date(x.end).getTime() / 60000 + x.transfers * 4 + x.walkMinutes * 0.5;
      return cost(a) - cost(b);
    })
    .slice(0, 4);
  // הליכה ברגל - אם זה פחות משעה. ראשונה אם היא מהירה מהתחבורה (או עד רבע שעה), אחרת אחרונה
  const walk = (data.direct || []).find((it) => it.legs?.length === 1 && it.legs[0].mode === 'WALK' && it.duration <= 3600);
  if (!walk) return transitOpts;
  const leg = walk.legs[0];
  const minutes = Math.max(1, Math.round(walk.duration / 60));
  const km = (leg.distance || 0) / 1000;
  const wopt = {
    walkOnly: true, minutes, transfers: 0, walkMinutes: minutes, start: walk.startTime, end: walk.endTime,
    summary: 'ברגל', distance: leg.distance || 0, km,
    walkSteps: walkInstructions(leg),
    legs: [{ kind: 'walk', minutes, to: { name: '' } }],
  };
  const best = transitOpts[0];
  const first = !best || minutes <= 15 || new Date(walk.endTime) <= new Date(best.end);
  const t3 = transitOpts.slice(0, 3); // עם הליכה - עד 3 מסלולי תחבורה, שלא יהיה ארוך מדי לשמוע
  return first ? [wopt, ...t3] : [...t3, wopt];
}

// ---------- הכוונה ברגל: רחוב אחרי רחוב, עם כיוון הפנייה (מחושב מהמסלול עצמו) ----------
function decodePolyline(str, precision = 6) {
  const f = 10 ** precision;
  let i = 0, lat = 0, lon = 0;
  const pts = [];
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, result = 0, b;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    pts.push([lat / f, lon / f]);
  }
  return pts;
}
function bearing(a, b) {
  const y = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), x = b[0] - a[0];
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
const meters = (m) => (m < 100 ? `${Math.max(10, Math.round(m / 10) * 10)} מטר` : m < 950 ? `${Math.round(m / 50) * 50} מטר` : `${(Math.round(m / 100) / 10).toString().replace('.', ' נקודה ')} קילומטר`);
export function walkInstructions(leg) {
  const steps = (leg.steps || []).map((s) => ({
    street: cleanName(s.streetName || ''), dist: s.distance || 0, stairs: s.relativeDirection === 'STAIRS',
    pts: s.polyline?.points ? decodePolyline(s.polyline.points, s.polyline.precision || 6) : [],
  }));
  // קבוצות לפי שם רחוב. קטע בלי שם מצטרף לרחוב שלפניו (או שאחריו), אלא אם הוא ארוך - "שביל"
  const groups = [];
  for (const s of steps) {
    const g = groups[groups.length - 1];
    if (g && (s.street === g.street || (!s.street && s.dist < 80))) { g.dist += s.dist; g.pts.push(...s.pts); g.stairs ||= s.stairs; continue; }
    if (g && !g.street && s.street && g.dist < 80) { g.street = s.street; g.dist += s.dist; g.pts.push(...s.pts); continue; }
    groups.push({ street: s.street, dist: s.dist, pts: [...s.pts], stairs: s.stairs });
  }
  // קבוצות קטנות מאוד (פחות מ-30 מטר) מתמזגות לקודמת
  const merged = [];
  for (const g of groups) {
    const prev = merged[merged.length - 1];
    if (prev && g.dist < 30) { prev.dist += g.dist; prev.pts.push(...g.pts); continue; }
    merged.push(g);
  }
  const head = (pts, fromEnd) => {
    if (pts.length < 2) return null;
    if (fromEnd) { const b = pts[pts.length - 1]; let a = pts[pts.length - 2]; for (let i = pts.length - 2; i >= 0; i--) { a = pts[i]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.0002) break; } return bearing(a, b); }
    const a = pts[0]; let b = pts[1]; for (let i = 1; i < pts.length; i++) { b = pts[i]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.0002) break; } return bearing(a, b);
  };
  const where = (g) => (g.street ? `ברחוב ${g.street}` : 'בשביל');
  return merged.map((g, i) => {
    const dist = meters(g.dist);
    if (i === 0) return `התחילו ללכת ${where(g)}, והמשיכו כ-${dist}.`;
    const b1 = head(merged[i - 1].pts, true), b2 = head(g.pts, false);
    let turn = 'המשיכו';
    if (b1 != null && b2 != null) {
      const d = ((b2 - b1 + 540) % 360) - 180;
      turn = Math.abs(d) < 30 ? 'המשיכו ישר' : Math.abs(d) > 150 ? 'הסתובבו' : d > 0 ? (Math.abs(d) < 60 ? 'פנו קלות ימינה' : 'פנו ימינה') : Math.abs(d) < 60 ? 'פנו קלות שמאלה' : 'פנו שמאלה';
    }
    return `${turn} ${g.street ? 'לרחוב ' + g.street : 'לשביל'}${g.stairs ? ', יש שם מדרגות' : ''}, ולכו כ-${dist}.`;
  });
}

// "תחנת תחנה מרכזית" -> "תחנה מרכזית"
const stopRef = (n = '') => (/^(ה?תחנה|ה?תחנת|רציף)/.test(n) ? n : `תחנת ${n}`);

// ---------- שלבי הניווט ----------
export function buildSteps(it, destName) {
  const steps = [];
  if (it.walkOnly) {
    (it.walkSteps || []).forEach((t, i, arr) => steps.push({ type: i === arr.length - 1 ? 'walk_end' : 'walk_dir', text: t }));
    if (!steps.length) steps.push({ type: 'walk_end', text: `לכו ברגל כ-${it.minutes} דקות אל ${destName}.` });
    steps.push({ type: 'arrived', text: `הגעתם אל ${destName}. יום טוב.` });
    return steps;
  }
  it.legs.forEach((l, i) => {
    const last = i === it.legs.length - 1;
    if (l.kind === 'walk') {
      if (l.minutes <= 1 && !last) return; // הליכה זניחה בין רציפים
      // הכוונה קולית רחוב אחרי רחוב עד התחנה (או עד היעד)
      if (l.dirs && l.dirs.length >= 2) {
        const target = last ? destName : stopRef(l.to.name);
        steps.push({ type: 'walk_dir', text: `עכשיו הולכים ברגל כ-${l.minutes} דקות אל ${target}. ${l.dirs[0]}` });
        l.dirs.slice(1).forEach((t, k, arr) => steps.push({
          type: k === arr.length - 1 ? (last ? 'walk_end' : 'walk') : 'walk_dir',
          text: k === arr.length - 1 ? `${t.replace(/\.$/, ',')} ${last ? 'ותגיעו ליעד' : 'ותגיעו ל' + stopRef(l.to.name)}.` : t,
        }));
        return;
      }
      steps.push(
        last
          ? { type: 'walk_end', text: `לכו ברגל כ-${l.minutes} דקות אל היעד, ${destName}.` }
          : { type: 'walk', text: `לכו ברגל כ-${l.minutes} דקות אל ${stopRef(l.to.name)}.` }
      );
      return;
    }
    steps.push({
      type: 'wait',
      leg: { kind: l.kind, line: l.line, name: l.name, headsign: l.headsign, stopId: l.from.stopId, stopCode: l.from.stopCode, planned: l.start },
      text: `ב${stopRef(l.from.name)}, עלו על ${l.name}${l.headsign && l.kind !== 'train' ? ` לכיוון ${l.headsign}` : ''}.`,
    });
    steps.push({
      type: 'ride',
      text: `רדו ב${stopRef(l.to.name)}, אחרי ${l.stops} תחנות, בערך בעוד ${l.minutes} דקות.`,
    });
  });
  steps.push({ type: 'arrived', text: `הגעתם ליעד. נסיעה טובה.` });
  return steps;
}

// ---------- זמן הגעה של הקו לתחנה ----------
const arrCache = globalThis.__arrCache || (globalThis.__arrCache = new Map());
export async function nextArrival(leg) {
  const ck = `${leg.stopId}|${leg.stopCode}|${leg.line}|${leg.headsign}`;
  const hit = arrCache.get(ck);
  if (hit && Date.now() - hit.at < 20000) return hit.v;
  const v = await nextArrivalRaw(leg);
  arrCache.set(ck, { at: Date.now(), v });
  if (arrCache.size > 500) arrCache.delete(arrCache.keys().next().value);
  return v;
}
async function nextArrivalRaw(leg) {
  // זמן אמת ולוח זמנים במקביל (במקום אחד אחרי השני) - חוסך עד 5 שניות
  const [live, sched] = await Promise.all([liveArrival(leg), schedArrival(leg)]);
  if (live) return live;
  if (sched) return sched;
  const t = new Date(leg.planned).getTime();
  return t > Date.now() - 60000 ? { live: false, times: [t] } : null;
}
async function liveArrival(leg) {
  const now = Date.now();
  // 1. זמן אמת מ-curlbus (אוטובוסים ורכבת קלה, לפי קוד התחנה)
  if (leg.stopCode && leg.kind !== 'train') {
    try {
      const j = await getJson(`https://curlbus.app/${encodeURIComponent(leg.stopCode)}`, 3000, { Accept: 'application/json' });
      const visits = Object.values(j.visits || {}).flat();
      const etas = visits
        .filter((v) => String(v.line_name) === String(leg.line))
        .map((v) => new Date(v.eta).getTime())
        .filter((t) => t > now - 60000)
        .sort((a, b) => a - b);
      if (etas.length) return { live: true, times: etas.slice(0, 2) };
    } catch (e) {
      console.error('תחבורה: curlbus', e.message);
    }
  }
  return null;
}
async function schedArrival(leg) {
  const now = Date.now();
  if (leg.stopId) {
    try {
      const j = await getJson(`${API}/v5/stoptimes?stopId=${encodeURIComponent(leg.stopId)}&n=30`, 4000);
      const times = (j.stopTimes || [])
        .filter((s) => (leg.kind === 'train' ? true : String(s.routeShortName) === String(leg.line)))
        .filter((s) => !leg.headsign || leg.kind !== 'train' || cleanName(s.headsign) === leg.headsign)
        .map((s) => new Date(s.place?.departure || s.place?.scheduledDeparture).getTime())
        .filter((t) => t > now - 60000)
        .sort((a, b) => a - b);
      if (times.length) return { live: false, times: times.slice(0, 2) };
    } catch (e) {
      console.error('תחבורה: stoptimes', e.message);
    }
  }
  return null;
}

export function arrivalText(leg, arr) {
  if (!arr) return `לא מצאתי זמן הגעה ל${leg.name}.`;
  const mins = arr.times.map((t) => Math.max(0, Math.round((t - Date.now()) / 60000)));
  const first = mins[0] === 0 ? 'מגיע עכשיו' : `מגיע בעוד ${mins[0]} דקות, בשעה ${hhmm(arr.times[0])}`;
  const second = mins[1] != null ? `. הבא אחריו בעוד ${mins[1]} דקות` : '';
  return `${leg.name} ${first}${second}. ${arr.live ? 'לפי מיקום האוטובוס בזמן אמת' : 'לפי לוח הזמנים, לא בזמן אמת'}.`;
}

// לוג חיפושים (לאתר הניהול): מאיפה, לאן, והמסלול הראשון שהוצע
export async function logSearch(phone, r) {
  if (!hasDb || !r?.from || !r?.to) return;
  await ensureTables();
  const b = r.options?.[0] || {};
  await sql`insert into transit_log (phone, said, from_name, from_lat, from_lon, to_name, to_lat, to_lon,
      best_minutes, best_start, best_end, best_summary, options_count)
    values (${phone}, ${String(r.said || '').slice(0, 300)}, ${r.from.name}, ${r.from.lat ?? null}, ${r.from.lon ?? null},
      ${r.to.name}, ${r.to.lat ?? null}, ${r.to.lon ?? null}, ${b.minutes ?? null}, ${b.start || null}, ${b.end || null},
      ${b.summary || null}, ${r.options?.length || 0})`;
  await sql`delete from transit_log where created_at < now() - interval '60 days'`.catch(() => {});
}
export async function transitLog(limit = 60) {
  if (!hasDb) return [];
  await ensureTables();
  return sql`select t.*, coalesce(c.name, '') as caller_name from transit_log t
    left join callers c on c.phone = t.phone order by t.id desc limit ${limit}`;
}
