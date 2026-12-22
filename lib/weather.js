// מזג אוויר דרך Open-Meteo (חינם, בלי מפתח, בלי יחידות). גיוקודינג + תחזית נוכחית ולימים הקרובים.
const WMO = {
  0: 'בהיר', 1: 'בהיר בעיקר', 2: 'מעונן חלקית', 3: 'מעונן', 45: 'ערפילי', 48: 'ערפל כפור',
  51: 'טפטוף קל', 53: 'טפטוף', 55: 'טפטוף חזק', 56: 'טפטוף קפוא', 57: 'טפטוף קפוא חזק',
  61: 'גשם קל', 63: 'גשם', 65: 'גשם חזק', 66: 'גשם קפוא', 67: 'גשם קפוא חזק',
  71: 'שלג קל', 73: 'שלג', 75: 'שלג כבד', 77: 'גרגרי שלג',
  80: 'ממטרים קלים', 81: 'ממטרים', 82: 'ממטרים עזים', 85: 'ממטרי שלג', 86: 'ממטרי שלג כבדים',
  95: 'סופת רעמים', 96: 'סופת רעמים עם ברד', 99: 'סופת רעמים עם ברד כבד',
};
export const wmoHe = (c) => WMO[c] ?? 'מזג אוויר משתנה';

const DOW = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

// מאתר יישוב לפי שם (עברית/אנגלית). מחזיר {name, lat, lon} או null
export async function geocodePlace(q) {
  const clean = String(q || '').trim();
  if (!clean) return null;
  for (const lang of ['he', 'en']) {
    const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=5&language=${lang}&format=json`;
    const r = await fetch(u, { signal: AbortSignal.timeout(8000) }).then((x) => x.json()).catch(() => null);
    const list = r?.results || [];
    if (!list.length) continue;
    // הטיה לישראל: שם עמום (למשל "שדרות") לא יתמפה בטעות לעיר בחו"ל
    const g = list.find((x) => x.country_code === 'IL') || list[0];
    return { name: g.name, lat: g.latitude, lon: g.longitude, admin: g.admin1 || '', country: g.country || '' };
  }
  return null;
}

export async function getWeather(lat, lon) {
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code,precipitation' +
    '&hourly=temperature_2m,precipitation_probability,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=Asia%2FJerusalem&forecast_days=4';
  return fetch(u, { signal: AbortSignal.timeout(9000) }).then((x) => x.json()).catch(() => null);
}

// תשובה קולית: מזג אוויר נוכחי + תחזית גשם לשעות הקרובות
export function currentText(place, d) {
  const c = d?.current;
  if (!c) return `לא הצלחתי לקבל את מזג האוויר ב${place}.`;
  const t = Math.round(c.temperature_2m);
  const feels = Math.round(c.apparent_temperature);
  let s = `מזג האוויר ב${place} עכשיו: ${wmoHe(c.weather_code)}, ${t} מעלות`;
  if (Math.abs(feels - t) >= 3) s += `, מרגיש כמו ${feels}`;
  s += '. ';
  // תחזית גשם לשעות הקרובות
  const H = d.hourly;
  if (H?.time?.length) {
    const now = Date.now();
    const idx = H.time.map((x) => new Date(x).getTime());
    const start = idx.findIndex((x) => x >= now);
    const next = [];
    for (let i = Math.max(0, start); i < idx.length && next.length < 12; i++) next.push(i);
    const rainy = next.filter((i) => (H.precipitation_probability?.[i] ?? 0) >= 40);
    if (!rainy.length) s += 'בשעות הקרובות לא צפוי גשם. ';
    else {
      const first = rainy[0];
      const hr = new Date(H.time[first]).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
      const p = H.precipitation_probability[first];
      s += `צפוי גשם בשעות הקרובות, סביב ${hr}, בסיכוי של כ-${p} אחוז. `;
    }
  }
  return s;
}

export function daysText(place, d) {
  const D = d?.daily;
  if (!D?.time?.length) return `אין לי תחזית לימים הקרובים ב${place}.`;
  const out = [];
  for (let i = 0; i < D.time.length && i < 4; i++) {
    const date = new Date(D.time[i] + 'T12:00:00');
    const label = i === 0 ? 'היום' : i === 1 ? 'מחר' : `יום ${DOW[date.getDay()]}`;
    const max = Math.round(D.temperature_2m_max[i]);
    const min = Math.round(D.temperature_2m_min[i]);
    const rain = D.precipitation_probability_max?.[i] ?? 0;
    out.push(`${label}: ${wmoHe(D.weather_code[i])}, בין ${min} ל-${max} מעלות${rain >= 30 ? `, סיכוי גשם ${rain} אחוז` : ''}.`);
  }
  return `התחזית ב${place}: ` + out.join(' ');
}
