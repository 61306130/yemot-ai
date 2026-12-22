// מייצר את הודעת התפריט הראשי בקול טבעי ומעלה אותה לימות (קובץ M1000 בשלוחה הראשית).
// כדי לשנות את התפריט: לעדכן את הטקסט כאן, להעלות, ולפתוח את הכתובת /api/setup-menu בדפדפן.
import { speakToPath } from '../../../lib/voice.js';
import { setSettings } from '../../../lib/store.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MENU_PATH = '/M1000';
const MENU_TEXT =
  'שלום, הגעתם לבוטי, העוזר החכם שבטלפון. לשיחה עם בוטי שעונה על כל שאלה, הקישו אחת. למהדורת חדשות עדכנית, הקישו שתיים. לבוט התחבורה החכם, הקישו שלוש. למידע על חנויות ועסקים, הקישו ארבע. לתרגומון, הקישו חמש. למזג האוויר לפי מיקום, הקישו שש. לפודקאסטים, הקישו שמונה. לפנייה או הודעה להנהלה, הקישו אפס. לפתיחת מערכת בוטי משלכם, או לחיבור שירות מבוטי למערכת שלכם, הקישו כוכבית. לתקנון השימוש ולמידע נוסף, הקישו סולמית. המערכת הוקמה על ידי שמעיה.';

export async function GET() {
  try {
    const result = await speakToPath(MENU_TEXT, MENU_PATH);
    // קובץ TTS ישן של התפריט עלול לגבור על קובץ הקול - מוחקים אותו אם יש
    await fetch('https://www.call2all.co.il/ym/api/FileAction?' + new URLSearchParams({ token: process.env.YEMOT_TOKEN || '', action: 'delete', what0: 'ivr2:/M1000.tts' })).catch(() => {});
    await setSettings({ 'menu.text': MENU_TEXT }).catch(() => {}); // שהאתר יציג את הטקסט העדכני
    return Response.json({ status: 'ok', path: MENU_PATH, yemot: result, text: MENU_TEXT });
  } catch (err) {
    return Response.json({ status: 'error', error: String(err?.message || err) }, { status: 500 });
  }
}
