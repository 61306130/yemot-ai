// אתר הניהול נגיש רק בכתובת אחת: https://<ADMIN_HOST>/<ADMIN_PATH>
// (ברירת מחדל ADMIN_HOST = mivzak360.site). בכל דומיין אחר, ובכל נתיב אחר - "לא נמצא".
// גם ה-API של אתר הניהול (/api/admin) עונה רק מאותו דומיין.
// השלוחות של ימות (/api/yemot, /api/news ...) לא מושפעות.
// כל שאר הכתובות בדומיין הניהול (ו-www שלו) מציגות את אתר הבית של מבזק (Render).
import { NextResponse } from 'next/server';

export const config = { matcher: ['/((?!_next/|icon|favicon).*)'] };

const notFound = () => new NextResponse('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export function proxy(req) {
  const secret = String(process.env.ADMIN_PATH || '').replace(/^\/+|\/+$/g, '');
  const adminHost = String(process.env.ADMIN_HOST || 'mivzak360.site').toLowerCase();
  const host = String(req.headers.get('host') || '').toLowerCase().split(':')[0];
  const onAdminHost = host === adminHost;
  const p = req.nextUrl.pathname;

  // צפייה בלבד: בקשה מה-Worker של fixapp.site (עם המפתח הסודי וקוד הקישור). דף הבית = אתר הניהול
  const viewer = Boolean(req.headers.get('x-view-token')) && Boolean(process.env.PROXY_SECRET) && req.headers.get('x-proxy-key') === process.env.PROXY_SECRET;
  if (viewer) {
    if (p === '/api/admin') return NextResponse.next();
    if (p === '/' || p === '/admin') {
      const url = req.nextUrl.clone();
      url.pathname = '/admin';
      return NextResponse.rewrite(url);
    }
    return notFound();
  }

  // עמוד החיבור זמין תמיד (גם כשה-Worker מעביר אותו דרך דומיין אחר, ללא Host של chatphone.site)
  if (p === '/connect' || p.startsWith('/connect/') || p === '/api/connect') return NextResponse.next();

  // דומיין החיבור (chatphone.site): עמוד ציבורי לחיבור מערכת לבוטי
  const connectHost = String(process.env.CONNECT_HOST || 'chatphone.site').toLowerCase();
  if (host === connectHost || host === 'www.' + connectHost) {
    if (p.startsWith('/api/')) return NextResponse.next(); // /api/connect ושאר ה-API
    if (p === '/connect' || p.startsWith('/connect/')) return NextResponse.next();
    const url = req.nextUrl.clone(); url.pathname = '/connect'; // כל שאר הנתיבים -> עמוד החיבור
    return NextResponse.rewrite(url);
  }

  // ה-API של אתר הניהול - רק מהדומיין של הניהול
  if (p === '/api/admin' || p.startsWith('/api/admin/')) return secret && !onAdminHost ? notFound() : NextResponse.next();
  if (p.startsWith('/api/')) return NextResponse.next();
  if (!secret) return NextResponse.next();

  if (onAdminHost && (p === `/${secret}` || p.startsWith(`/${secret}/`))) {
    const url = req.nextUrl.clone();
    url.pathname = '/admin' + p.slice(secret.length + 1);
    return NextResponse.rewrite(url);
  }
  // תצוגה חיה של ההצבעה לקהל - דף ציבורי עם קוד סודי
  if (p.startsWith('/live/')) return NextResponse.next();
  // שאר הדומיין של הניהול (וגם www) = אתר הבית של מבזק ב-Render
  const site = String(process.env.HOME_SITE_URL || 'https://mivzak360-ydkd.onrender.com').replace(/\/+$/, '');
  if (site && (onAdminHost || host === 'www.' + adminHost)) {
    return NextResponse.rewrite(new URL(p + req.nextUrl.search, site));
  }
  if (p === '/' || p === '/admin' || p.startsWith('/admin/') || p === `/${secret}` || p.startsWith(`/${secret}/`)) return notFound();
  return NextResponse.next();
}
