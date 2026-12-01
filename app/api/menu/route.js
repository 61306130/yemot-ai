// תפריט ראשי כשלוחת API (ניסיון): משמיע את התפריט, ומעביר לשלוחה לפי ההקשה.
// המטרה: לבדוק אם כך לא מושמעות הפרסומות של ימות בזמן בחירת שלוחה.
// מופעל כתפריט הראשי של הקו הראשי (השורש). הגדרות השורש הקודמות שמורות ב-main.rootIniBackup.
import { reply, readParams, digitsRead } from '../../../lib/yemot.js';
import { trackEntry } from '../../../lib/entries.js';
import { loadState, saveState } from '../../../lib/store.js';
import { resolveSystem, enterSystem, SERVICES } from '../../../lib/systems.js';

export const dynamic = 'force-dynamic';

// לאן כל מקש מוביל (כמו בתפריט הרגיל של המערכת הראשית)
const ROUTES = { 1: '/1', 2: '/2', 3: '/3', 4: '/4', 5: '/5', 7: '/7', 8: '/8', 9: '/9', 0: '/0', '*': '/Star', '#': '/Hash' };
const MENU_FILE = 'f-/M1000'; // קובץ הקול של התפריט הראשי

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') return reply('', 'תפריט');
  // מערכת אישית (קידומת שלה): רק השלוחות שיש לה (1-5 וכוכבית)
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  trackEntry(p, request, sys, 'menu');
  const routes = sys.did ? { ...Object.fromEntries(SERVICES.map((x) => [x.ext, '/' + x.ext])), '*': '/Star' } : ROUTES;
  const keys = Object.keys(p).filter((k) => /^k\d+$/.test(k)).map((k) => +k.slice(1));
  const n = keys.length ? Math.max(...keys) : 0;
  const input = n ? String(p[`k${n}`]) : null;
  // חזרה לתפריט באמצע שיחה: ימות עלולה לשלוח שוב בחירה ישנה - בחירה שכבר טופלה = ביקור חדש בתפריט
  const key = `menu-${p.ApiCallId || 'x'}`;
  const st = (n && (await loadState(key).catch(() => null))) || { done: 0, idle: 0 };
  if (n && n > st.done && input && routes[input]) {
    await saveState(key, { done: n, idle: 0 }).catch(() => {});
    return reply(`go_to_folder=${routes[input]}`);
  }
  const idle = n > st.done ? (st.idle || 0) + 1 : 0;
  if (idle >= 3) return reply('go_to_folder=hangup'); // 3 פעמים בלי בחירה
  await saveState(key, { done: n, idle }).catch(() => {});
  return reply(digitsRead([MENU_FILE], `k${n + 1}`, { min: 1, max: 1, secWait: 10 }));
}

export const GET = handle;
export const POST = handle;
