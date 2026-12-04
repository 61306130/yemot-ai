// שליחת התזכורות שהגיע זמנן. נקרא כל דקה מהטריגר המתוזמן של ה-Worker ב-Cloudflare (boti-hosts), עם x-proxy-key
import { runDue } from '../../../lib/reminders.js';
import { logError } from '../../../lib/store.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request) {
  const secret = process.env.PROXY_SECRET;
  if (!secret || request.headers.get('x-proxy-key') !== secret) return new Response('Not found', { status: 404 });
  try {
    const sent = await runDue();
    for (const s of sent) if (!s.ok) logError('reminder', `תזכורת ${s.id}: ${s.error}`);
    return Response.json({ ok: true, sent });
  } catch (e) {
    logError('reminder', e);
    return Response.json({ ok: false, error: String(e?.message || e) }, { status: 500 });
  }
}
