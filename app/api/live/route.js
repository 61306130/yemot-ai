// נתוני התצוגה החיה לקהל (דף /live/<קוד>). רק עם הקוד הסודי, בלי מספרי טלפון
import { liveData } from '../../../lib/voting.js';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const t = new URL(request.url).searchParams.get('t') || '';
  const d = await liveData(t).catch(() => null);
  if (!d) return Response.json({ error: 'not found' }, { status: 404 });
  return Response.json(d, { headers: { 'cache-control': 'no-store' } });
}
