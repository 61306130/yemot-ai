// בניית מהדורת חדשות ברקע, פעם בשעה (בלילה רק לפי בקשה). נקרא כל חצי שעה מטריגר מתוזמן של Cloudflare (proxy/worker.js),
// עם הכותרת x-proxy-key. אפשר גם מ-Vercel Cron (CRON_SECRET).
import { refreshBulletin, bulletinText, isNight, israelNow } from '../../../lib/news.js';
import { say } from '../../../lib/voice.js';
import { getSettings } from '../../../lib/store.js';
import { runPendingOps } from '../../../lib/ops.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function allowed(request) {
  const proxy = process.env.PROXY_SECRET;
  if (proxy && request.headers.get('x-proxy-key') === proxy) return true;
  const cron = process.env.CRON_SECRET;
  if (cron && request.headers.get('authorization') === `Bearer ${cron}`) return true;
  return false;
}

export async function GET(request) {
  if (!allowed(request)) return new Response('Not found', { status: 404 });
  try {
    // מהדורה פעם בשעה (הטריגר רץ כל חצי שעה - בחצי השעה השנייה רק הפעולות החד-פעמיות). בלילה - רק לפי בקשה
    const force = new URL(request.url).searchParams.get('force') === '1';
    const { minute } = israelNow();
    if (!force && (isNight() || minute >= 30)) {
      const ops = await runPendingOps().catch(() => []);
      return Response.json({ ok: true, skipped: isNight() ? 'night' : 'half-hour', ops });
    }
    const b = await refreshBulletin();
    // הכנת הקול מראש במערכת הראשית, כדי שהמתקשר הראשון לא יחכה.
    // לא בקול Chirp - שם כל הקראה עולה מהמכסה, אז מקריאים רק כשמישהו באמת מאזין
    const st = await getSettings().catch(() => ({}));
    await say(bulletinText(b), { cache: true, voice: 'he-IL-AvriNeural', long: true }).catch(() => {}); // מקליטים מראש בקול של מייקרוסופט (כמו בשלוחה)
    const ops = await runPendingOps().catch(() => []);
    return Response.json({ ok: true, items: b.items.length, createdAt: b.createdAt, ops });
  } catch (e) {
    console.error('news-refresh:', e);
    return Response.json({ ok: false, error: String(e?.message || e).slice(0, 200) }, { status: 500 });
  }
}
