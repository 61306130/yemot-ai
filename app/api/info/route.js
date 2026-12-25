// שלוחת הסבר ומידע: מה זה בוטי, מדיניות פרטיות, ותנאי שימוש. מקש 0 = חזרה לתפריט הראשי.
// הגדרה בימות: type=api, api_link=https://<דומיין>/api/info
import { reply, readParams, digitsRead } from '../../../lib/yemot.js';
import { say } from '../../../lib/voice.js';
import { loadState, saveState, getSettings } from '../../../lib/store.js';
import { resolveSystem, enterSystem } from '../../../lib/systems.js';
import { trackEntry } from '../../../lib/entries.js';
import { ABOUT_TEXT as ABOUT, PRIVACY_TEXT as PRIVACY, TERMS_TEXT as TERMS } from '../../../lib/terms.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MENU = 'מידע על בוטי. למה זה בוטי ומה אפשר לעשות, הקישו 1. למדיניות הפרטיות, הקישו 2. לתנאי השימוש המלאים, הקישו 3. לחזרה לתפריט הראשי, הקישו 0.';

async function handle(request) {
  const p = await readParams(request);
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply('', 'מידע'); }
  trackEntry(p, request, sys, 'info');
  const callId = p.ApiCallId || 'x';
  const key = `info-${callId}`;
  const idx = Object.keys(p).filter((k) => /^i\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`i${n}`]) : null;
  const next = `i${n + 1}`;
  const R = (await getSettings().catch(() => ({})))['voice.answerRate'] ?? 8;
  const V = (t) => say(t, { cache: true, rate: R });
  const ask = async (pre = '') => reply(digitsRead([await V((pre ? pre + ' ' : '') + MENU)], next, { min: 1, max: 1, secWait: 12 }));

  if (!n) { await saveState(key, { silent: 0 }); return ask(); }
  if (input === '0') return reply('go_to_folder=/');
  // טקסטים ארוכים (פרטיות, תקנון) בקול מיקרוסופט, עם long כדי שלא ייכשלו בטיימאאוט ויישמעו שקט
  const VL = (t) => say(t, { cache: true, voice: 'he-IL-AvriNeural', long: true });
  if (input === '1') return reply(digitsRead([await V(ABOUT), await V(MENU)], next, { min: 1, max: 1, secWait: 12 }));
  if (input === '2') return reply(digitsRead([await VL(PRIVACY), await V(MENU)], next, { min: 1, max: 1, secWait: 12 }));
  if (input === '3') return reply(digitsRead([await VL(TERMS), await V(MENU)], next, { min: 1, max: 1, secWait: 12 }));
  if (input === 'None' || !input) {
    const silent = (Number((await loadState(key).catch(() => null))?.silent) || 0) + 1;
    await saveState(key, { silent });
    if (silent >= 3) return reply('go_to_folder=/');
    return ask('לא שמעתי.');
  }
  return ask();
}
export const GET = handle;
export const POST = handle;
