// שבת וחג (ירושלים): מתי נכנסים ויוצאים, לפי Hebcal. נשמר בזיכרון ל-6 שעות.
// בשבת/חג לא בונים מהדורות חדשות; במוצאי שבת/חג המהדורה הראשונה מסכמת את מה שקרה.
const GEO = 281184; // ירושלים
let cache = { at: 0, windows: [] };

async function load() {
  if (Date.now() - cache.at < 6 * 3600e3 && cache.windows.length) return cache.windows;
  const start = new Date(Date.now() - 3 * 86400e3).toISOString().slice(0, 10);
  const end = new Date(Date.now() + 10 * 86400e3).toISOString().slice(0, 10);
  const url = `https://www.hebcal.com/hebcal?v=1&cfg=json&maj=on&c=on&M=on&i=on&geo=geonameid&geonameid=${GEO}&start=${start}&end=${end}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
  const d = await r.json();
  const ev = (d.items || []).filter((x) => x.category === 'candles' || x.category === 'havdalah')
    .map((x) => ({ c: x.category, t: new Date(x.date).getTime() })).sort((a, b) => a.t - b.t);
  // חלון = הדלקת נרות ראשונה עד ההבדלה שאחריה (שבת+חג צמודים = חלון אחד)
  const windows = [];
  let open = null;
  for (const e of ev) {
    if (e.c === 'candles' && open === null) open = e.t;
    if (e.c === 'havdalah' && open !== null) { windows.push({ from: open, to: e.t }); open = null; }
  }
  cache = { at: Date.now(), windows };
  return windows;
}

// גיבוי אם Hebcal לא זמין: שישי מ-15:30 עד מוצאי שבת 18:30 (שעון ישראל)
function roughShabbat(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  return (p.weekday === 'Fri' && m >= 15 * 60 + 30) || (p.weekday === 'Sat' && m < 18 * 60 + 30);
}

// { holy: עכשיו שבת/חג, after: מוצאי שבת/חג (עד 6 שעות אחרי ההבדלה), since: מתי נכנסה השבת האחרונה }
export async function holyState(now = Date.now()) {
  try {
    const w = await load();
    const cur = w.find((x) => now >= x.from - 10 * 60e3 && now < x.to); // 10 דקות לפני הדלקת נרות כבר לא בונים
    if (cur) return { holy: true, after: false };
    const last = w.filter((x) => x.to <= now).pop();
    if (last && now - last.to < 6 * 3600e3) return { holy: false, after: true, since: last.from };
    return { holy: false, after: false };
  } catch {
    return { holy: roughShabbat(new Date(now)), after: false };
  }
}
