// תפריט ראשי כשלוחת API (ניסיון): משמיע את התפריט, ומעביר לשלוחה לפי ההקשה.
// המטרה: לבדוק אם כך לא מושמעות הפרסומות של ימות בזמן בחירת שלוחה.
// בניסיון: שלוחה 6 (נסתרת) במערכת הראשית. אם יעבוד - אפשר להפוך אותו לתפריט הראשי.
import { reply, readParams, digitsRead } from '../../../lib/yemot.js';
import { trackEntry } from '../../../lib/entries.js';

export const dynamic = 'force-dynamic';

// לאן כל מקש מוביל (כמו בתפריט הרגיל של המערכת הראשית)
const ROUTES = { 1: '/1', 2: '/2', 3: '/3', 4: '/4', 5: '/5', 7: '/7', 8: '/8', 9: '/9', '*': '/Star', '#': '/Hash' };
const MENU_FILE = 'f-/M1000'; // קובץ הקול של התפריט הראשי

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') return reply('', 'תפריט');
  trackEntry(p, request, {}, 'menu');
  const keys = Object.keys(p).filter((k) => /^k\d+$/.test(k)).map((k) => +k.slice(1));
  const n = keys.length ? Math.max(...keys) : 0;
  const input = n ? String(p[`k${n}`]) : null;
  if (input && ROUTES[input]) return reply(`go_to_folder=${ROUTES[input]}`);
  if (n >= 3) return reply('go_to_folder=hangup'); // 3 פעמים בלי בחירה
  return reply(digitsRead([MENU_FILE], `k${n + 1}`, { min: 1, max: 1, secWait: 10 }));
}

export const GET = handle;
export const POST = handle;
