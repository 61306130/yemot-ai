// בניית מהדורת חדשות ברקע, פעם בשעה (בלילה רק לפי בקשה). נקרא כל חצי שעה מטריגר מתוזמן של Cloudflare (proxy/worker.js),
// עם הכותרת x-proxy-key. אפשר גם מ-Vercel Cron (CRON_SECRET).
import { refreshBulletin, bulletinText, isNight, israelNow, anyBulletin } from '../../../lib/news.js';
import { holyState } from '../../../lib/shabbat.js';
import { say } from '../../../lib/voice.js';
import { runPendingOps } from '../../../lib/ops.js';
import { waitUntil } from '@vercel/functions';

export const dynamic = 'force-dynamic';
export const maxDuration = 180;

function allowed(request) {
  const proxy = process.env.PROXY_SECRET;
  if (proxy && request.headers.get('x-proxy-key') === proxy) return true;
  const cron = process.env.CRON_SECRET;
  if (cron && request.headers.get('authorization') === `Bearer ${cron}`) return true;
  return false;
}

// העבודה הכבדה (רענון חדשות + הכנת הקול). רצה ברקע כדי שהטריגר יקבל 200 מיד -
// cron-job.org קוצב 30 שניות, אבל השרת ממשיך עד 180 שניות.
async function doRefresh(force) {
  try {
    await (await import('../../../lib/terms.js')).warmInfoAudio().catch(() => {}); // חימום אודות/פרטיות/תקנון (ממטמון אחרי הפעם הראשונה)
    const holy = (await holyState()).holy;
    const age = (await anyBulletin().catch(() => null))?.ageMs ?? Infinity;
    const skip = holy ? 'shabbat' : isNight() ? 'night' : age < 50 * 60e3 ? 'fresh' : null;
    if (!force && skip) { await runPendingOps().catch(() => []); return; }
    const b = await refreshBulletin();
    await (await import('../../../lib/voice.js')).sayChunks(bulletinText(b), { voice: 'he-IL-AvriNeural' }).catch(() => {}); // מכינים את מהדורת החדשות מראש בקטעים קצרים (אמין)
    await runPendingOps().catch(() => []);
  } catch (e) { console.error('news-refresh bg:', String(e?.message || e).slice(0, 200)); }
}

export async function GET(request) {
  if (!allowed(request)) return new Response('Not found', { status: 404 });
  const force = new URL(request.url).searchParams.get('force') === '1';
  waitUntil(doRefresh(force)); // מריצים ברקע ומחזירים מיד
  return Response.json({ ok: true, triggered: true });
}
