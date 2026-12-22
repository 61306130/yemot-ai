// תפריט ראשי כשלוחת API (ניסיון): משמיע את התפריט, ומעביר לשלוחה לפי ההקשה.
// המטרה: לבדוק אם כך לא מושמעות הפרסומות של ימות בזמן בחירת שלוחה.
// מופעל כתפריט הראשי של הקו הראשי (השורש). הגדרות השורש הקודמות שמורות ב-main.rootIniBackup.
import { reply, readParams, digitsRead } from '../../../lib/yemot.js';
import { trackEntry } from '../../../lib/entries.js';
import { loadState, saveState } from '../../../lib/store.js';
import { resolveSystem, enterSystem, SERVICES } from '../../../lib/systems.js';

export const dynamic = 'force-dynamic';

// לאן כל מקש מוביל (כמו בתפריט הרגיל של המערכת הראשית)
// 9 = מערכת השירים המוסתרת של המנהל. סולמית = שלוחת ההסבר (Info). "חזרה למיקום אחרון" עברה ל-8 ואז סולמית.
const ROUTES = { 1: '/1', 2: '/2', 3: '/3', 4: '/4', 5: '/5', 6: '/6', 7: '/7', 8: '/8', 9: '/9', 0: '/0', '*': '/Star', '#': '/Hash' };
const MENU_FILE = 'f-/M1000'; // קובץ הקול של התפריט הראשי

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply('', 'תפריט'); }
  // מערכת אישית (קידומת שלה): רק השלוחות שיש לה (1-5 וכוכבית)
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  trackEntry(p, request, sys, 'menu');
  const routes = sys.did ? await systemRoutes(sys) : ROUTES;
  const keys = Object.keys(p).filter((k) => /^k\d+$/.test(k)).map((k) => +k.slice(1));
  const n = keys.length ? Math.max(...keys) : 0;
  const input = n ? String(p[`k${n}`]) : null;
  // חזרה לתפריט באמצע שיחה: ימות עלולה לשלוח שוב בחירה ישנה - בחירה שכבר טופלה = ביקור חדש בתפריט
  const key = `menu-${p.ApiCallId || 'x'}`;
  const st = (n && (await loadState(key).catch(() => null))) || { done: 0, idle: 0 };
  // סולמית לבד = ערך ריק (None), כמו כשנגמר הזמן. מבחינים לפי הזמן: זמן שנגמר מגיע רק אחרי כל התפריט + זמן ההמתנה
  if (n && n > st.done && routes['#'] && (!input || input === 'None' || input === '#') && st.at) {
    const dur = await menuSeconds(sys.token || process.env.YEMOT_TOKEN);
    if ((Date.now() - st.at) / 1000 < dur + SEC_WAIT - 1.5) {
      await saveState(key, { done: n, idle: 0 }).catch(() => {});
      return reply(`go_to_folder=${routes['#']}`);
    }
  }
  if (n && n > st.done && input && routes[input]) {
    await saveState(key, { done: n, idle: 0 }).catch(() => {});
    return reply(`go_to_folder=${routes[input]}`);
  }
  const idle = n > st.done ? (st.idle || 0) + 1 : 0;
  if (idle >= 3) return reply('go_to_folder=hangup'); // 3 פעמים בלי בחירה
  await saveState(key, { done: n, idle, at: Date.now() }).catch(() => {});
  return reply(digitsRead([MENU_FILE], `k${n + 1}`, { min: 1, max: 1, secWait: SEC_WAIT }));
}
const SEC_WAIT = 10;

// אורך קובץ התפריט בשניות (מכותרת ה-WAV), נשמר לשעה. אם לא ידוע - 60 (עדיף ש# יעבוד)
const durCache = globalThis.__menuDur || (globalThis.__menuDur = new Map());
async function menuSeconds(token) {
  const hit = durCache.get(token);
  if (hit && Date.now() - hit.at < 3600000) return hit.sec;
  let sec = 60;
  try {
    const r = await fetch(`https://www.call2all.co.il/ym/api/DownloadFile?token=${encodeURIComponent(token)}&path=${encodeURIComponent('ivr2:/M1000.wav')}`, { signal: AbortSignal.timeout(4000) });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF') {
      const byteRate = buf.readUInt32LE(28);
      if (byteRate > 0) sec = (buf.length - 44) / byteRate;
    }
  } catch {}
  durCache.set(token, { at: Date.now(), sec });
  return sec;
}

// במערכת אישית: כל שלוחה שקיימת אצלם (גם שלוחות שלהם, למשל 6 או 9), ולא רק שלנו. רשימה נשמרת לעשר דקות
const dirCache = globalThis.__sysDirs || (globalThis.__sysDirs = new Map());
async function systemRoutes(sys) {
  const hit = dirCache.get(sys.did);
  if (hit && Date.now() - hit.at < 600000) return hit.routes;
  const routes = { ...Object.fromEntries(SERVICES.map((x) => [x.ext, '/' + x.ext])), '*': '/Star' };
  try {
    const r = await fetch(`https://www.call2all.co.il/ym/api/GetIVR2Dir?token=${encodeURIComponent(sys.token)}&path=${encodeURIComponent('ivr2:/')}`, { signal: AbortSignal.timeout(4000) }).then((x) => x.json());
    for (const d of r.dirs || []) {
      const name = String(d.name || '');
      if (/^\d$/.test(name)) routes[name] = '/' + name;
      if (name === 'Hash') routes['#'] = '/Hash';
      if (name === 'Star') routes['*'] = '/Star';
    }
  } catch {}
  dirCache.set(sys.did, { at: Date.now(), routes });
  return routes;
}

export const GET = handle;
export const POST = handle;
