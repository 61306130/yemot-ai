// API ציבורי לחיבור מערכת לבוטי דרך האתר (chetphone.site).
// המשתמש מזין את מספר המערכת והסיסמה שלו בימות, ובוחר: הקמה מלאה, או שילוב מודול בשלוחה.
import { checkLogin, provisionSystem, embedModule, SERVICES, CONNECT_DOMAIN } from '../../../lib/systems.js';
import { speakToPath } from '../../../lib/voice.js';
import { logError } from '../../../lib/store.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const json = (o, status = 200) => Response.json(o, { status, headers: { 'cache-control': 'no-store' } });
const MODULES = { yemot: 'בוטי העוזר החכם', news: 'מהדורת החדשות', transit: 'בוט התחבורה', search: 'מידע על חנויות ועסקים', translate: 'התרגומון', weather: 'מזג האוויר' };

export async function POST(request) {
  try {
    const b = await request.json().catch(() => ({}));
    const did = String(b.did || '').replace(/\D/g, '');
    const password = String(b.password || '').trim();
    const mode = b.mode === 'embed' ? 'embed' : 'full';
    if (!/^0\d{8,9}$/.test(did)) return json({ ok: false, error: 'מספר מערכת לא תקין. הזינו את מספר המערכת בימות (למשל 0733123456).' }, 400);
    if (!password) return json({ ok: false, error: 'נא להזין סיסמה.' }, 400);

    // אימות מול ימות לפני כל פעולה
    if (!(await checkLogin(did, password))) return json({ ok: false, error: 'מספר המערכת או הסיסמה שגויים. בדקו ונסו שוב.' }, 401);

    const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
    const ownerPhone = String(b.phone || '').replace(/\D/g, '') || null;
    const ownerName = (b.name ? String(b.name).trim().slice(0, 60) : null) || null;

    if (mode === 'embed') {
      const route = String(b.route || '');
      const slot = String(b.slot || '').replace(/\D/g, '');
      if (!SERVICES.find((s) => s.route === route)) return json({ ok: false, error: 'נא לבחור שירות לשילוב.' }, 400);
      if (!/^\d{1,2}$/.test(slot)) return json({ ok: false, error: 'נא להזין מספר שלוחה (למשל 6).' }, 400);
      await embedModule({ did, password, route, slot, ownerPhone, ownerName, baseUrl, preferDomain: CONNECT_DOMAIN });
      return json({ ok: true, mode, did, message: `${MODULES[route] || route} שולב בשלוחה ${slot} במערכת שלכם.` });
    }

    await provisionSystem({ did, password, ownerPhone, ownerName, baseUrl, speakMenu: speakToPath, preferDomain: CONNECT_DOMAIN });
    return json({ ok: true, mode, did, message: `המערכת ${did} חוברה לבוטי בהצלחה! התקשרו אליה ותשמעו את התפריט החדש.` });
  } catch (e) {
    logError('connect', e);
    return json({ ok: false, error: 'הייתה תקלה בחיבור. נסו שוב בעוד כמה דקות, או פנו לתמיכה.' }, 500);
  }
}
