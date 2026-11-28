// בדיקת השוואה של מנועי תמלול על הקלטות אמיתיות של בוטי (מתיקיית השלוחה בימות)
import { sttEngines, judgeTranscripts } from './ai.js';
import { normalizeWav } from './audio.js';

const API = 'https://www.call2all.co.il/ym/api/';

export async function sttAB({ folder = '1', n = 8, skip = 0, engines = Object.keys(sttEngines) } = {}) {
  const token = process.env.YEMOT_TOKEN;
  const dir = await fetch(API + 'GetIVR2Dir?' + new URLSearchParams({ token, path: `ivr2:/${folder}`, filesLimit: '3000' })).then((r) => r.json());
  const files = (dir.files || [])
    .filter((f) => /\.wav$/i.test(f.name || '') && Number(f.size || 99999) > 4000)
    .sort((a, b) => String(b.mtime || b.date || b.name).localeCompare(String(a.mtime || a.date || a.name)))
    .slice(skip, skip + n);
  const one = async (f) => {
    const url = API + 'DownloadFile?' + new URLSearchParams({ token, path: `ivr2:/${folder}/${f.name}` });
    const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
    const audio = normalizeWav(raw);
    const res = {};
    await Promise.all(engines.map(async (e) => {
      const t = Date.now();
      try { res[e] = { text: await sttEngines[e](audio), ms: Date.now() - t }; }
      catch (err) { res[e] = { error: String(err.message).slice(0, 200), ms: Date.now() - t }; }
    }));
    let judge = null;
    try { judge = await judgeTranscripts(audio, Object.fromEntries(engines.map((e) => [e, res[e].text || '']))); }
    catch (err) { judge = { error: String(err.message).slice(0, 150) }; }
    return { file: f.name, date: f.mtime || f.date, secs: Math.round(raw.length / 16000), res, judge };
  };
  const items = [];
  for (let i = 0; i < files.length; i += 4) items.push(...(await Promise.all(files.slice(i, i + 4).map(one))));
  const total = {};
  for (const e of engines) {
    const sc = items.map((x) => x.judge?.scores?.[e]).filter((v) => Number.isFinite(v));
    total[e] = { avgScore: sc.length ? +(sc.reduce((a, b) => a + b, 0) / sc.length).toFixed(2) : null, errors: items.filter((x) => x.res[e]?.error).length,
      avgMs: Math.round(items.reduce((a, x) => a + (x.res[e]?.ms || 0), 0) / Math.max(1, items.length)) };
  }
  return { folder, listed: (dir.files || []).length, tested: items.length, total, items, dirKeys: Object.keys((dir.files || [])[0] || {}) };
}
