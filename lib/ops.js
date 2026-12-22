// פעולות חד-פעמיות שרצות לבד בפעם הבאה שהטריגר של החדשות (כל חצי שעה) מגיע לשרת.
// כל פעולה נרשמת ב-settings כשהיא מצליחה, ולא רצה שוב.
import { getSettings, setSettings, logError } from './store.js';

// כתובת הייצור: קודם PUBLIC_BASE_URL, אחרת הדומיין של Vercel, אחרת הדומיין הקבוע - כדי שלא "נדלג" בטעות
const SITE_BASE = () =>
  process.env.PUBLIC_BASE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '') ||
  'https://yemot-ai-dusky.vercel.app';

// כתובת Vercel ישירה (לא דרך ה-Worker). הקו הראשי לא צריך את ה-Worker (resolveSystem מחזיר הקשר ראשי
// בלי k, בלי בדיקת proxy), אז שלוחות הקו הראשי מצביעות ישירות - גם מתקן 404 וגם מקצר את זמן הכניסה.
const DIRECT = () =>
  process.env.PROXY_ORIGIN ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '') ||
  'https://yemot-ai-dusky.vercel.app';

const OPS = [
  {
    // שחזור שלוחה 9 = מערכת השירים המוסתרת של המנהל (שירות חיצוני ב-Render). נפגעה בטעות בפעולות קודמות.
    id: 'ops.restore_songs_ext_v2',
    async run() {
      const token = process.env.YEMOT_TOKEN;
      if (!token) return { skip: 'אין טוקן ראשי' };
      const r = await fetch('https://www.call2all.co.il/ym/api/UploadTextFile', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token, what: 'ivr2:/9/ext.ini', contents: 'type=api\napi_link=https://yemot-song.onrender.com/yemot' }),
        signal: AbortSignal.timeout(15000),
      }).then((x) => x.json()).catch((e) => ({ responseStatus: 'ERROR', message: String(e.message) }));
      if (r.responseStatus !== 'OK') throw new Error('שחזור שלוחה 9: ' + (r.message || 'כשל'));
      return { ok: true };
    },
  },
  {
    // שלוחת הסבר ומידע בקו הראשי, בשלוחת Hash (ימות ממפה את מקש סולמית לשלוחה בשם Hash). שלוחה 9 = מערכת השירים!
    id: 'ops.info_ext_v5',
    async run() {
      const token = process.env.YEMOT_TOKEN;
      const base = DIRECT();
      if (!token || !base) return { skip: 'אין טוקן/כתובת' };
      const contents = `type=api\ntitle=הסבר ומידע\napi_link=${base}/api/info`;
      const put = (what) => fetch('https://www.call2all.co.il/ym/api/UploadTextFile', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token, what, contents }), signal: AbortSignal.timeout(15000),
      }).then((x) => x.json()).catch((e) => ({ responseStatus: 'ERROR', message: String(e.message) }));
      // שלוחת Hash (מקש #) וגם Info (גיבוי, אם התפריט מנתב אליה)
      const r1 = await put('ivr2:/Hash/ext.ini');
      if (r1.responseStatus !== 'OK') throw new Error('Hash: ' + (r1.message || 'כשל'));
      await put('ivr2:/Info/ext.ini');
      return { ok: true };
    },
  },
  {
    // שלוחת מזג אוויר (6): יוצרים אותה בקו הראשי ובמערכות שלנו (full). מערכות מוטמעות לא נוגעים בהן.
    id: 'ops.weather_ext_v3',
    async run() {
      const token = process.env.YEMOT_TOKEN;
      const base = DIRECT(); // הקו הראשי - ישירות ל-Vercel
      if (!token || !base) return { skip: 'אין טוקן/כתובת' };
      const r = await fetch('https://www.call2all.co.il/ym/api/UploadTextFile', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token, what: 'ivr2:/6/ext.ini', contents: `type=api\ntitle=מזג אוויר\napi_link=${base}/api/weather` }),
        signal: AbortSignal.timeout(15000),
      }).then((x) => x.json()).catch((e) => ({ responseStatus: 'ERROR', message: String(e.message) }));
      if (r.responseStatus !== 'OK') throw new Error('קו ראשי: ' + (r.message || 'כשל'));
      // מערכות שלנו בלבד
      const { sql, hasDb } = await import('./db.js');
      const { restorePart } = await import('./systems.js');
      let ok = 0, fail = 0;
      if (hasDb) {
        const rows = await sql`select did from systems where status = 'active' and coalesce(kind,'full') = 'full'`.catch(() => []);
        for (const s of rows) { try { await restorePart(s.did, 'weather', { baseUrl: base }); ok++; } catch { fail++; } }
      }
      return { ok: true, main: true, systems: ok, failed: fail };
    },
  },
  {
    // הסרת שלוחות הבדיקה לחיוג יוצא (dt1..dt5) והשלוחות הישנות /9 ו-/9/3 מהקו הראשי - לבקשת המנהל
    id: 'ops.dialtest_remove_v1',
    async run() {
      const token = process.env.YEMOT_TOKEN;
      if (!token) return { skip: 'אין טוקן ראשי' };
      const del = (what) => fetch(`https://www.call2all.co.il/ym/api/FileAction?token=${encodeURIComponent(token)}&action=delete&what0=${encodeURIComponent(what)}`, { signal: AbortSignal.timeout(12000) }).then((x) => x.json()).catch(() => ({}));
      // שים לב: לא נוגעים ב-/9 - זו מערכת השירים המוסתרת של המנהל!
      const paths = [];
      for (const d of ['dt1', 'dt2', 'dt3', 'dt4', 'dt5']) paths.push(`ivr2:/${d}/ext.ini`, `ivr2:/${d}`);
      for (const p of paths) await del(p); // מוחקים קודם את ה-ext.ini ואז את התיקייה
      return { ok: true, removed: paths.length };
    },
  },
  {
    // שלוחות בדיקה לחיוג יוצא: 5 שיטות שונות, כדי לראות איזו מציגה את זהות המערכת ואיזו חינמית.
    // נוצרות בקו הראשי בלבד, כשלוחות נפרדות (dt1..dt5). נגישות דרך שלוחת הניהול 7 ואז 5.
    id: 'ops.dialtest_v2',
    async run() {
      return { skip: 'בוטל - שלוחות הבדיקה הוסרו' };
      // eslint-disable-next-line no-unreachable
      const token = process.env.YEMOT_TOKEN;
      if (!token) return { skip: 'אין טוקן ראשי' };
      const did = String(token).split(':')[0];
      const put = async (what, contents) => {
        const r = await fetch('https://www.call2all.co.il/ym/api/UploadTextFile', {
          method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token, what, contents }), signal: AbortSignal.timeout(15000),
        }).then((x) => x.json()).catch((e) => ({ responseStatus: 'ERROR', message: String(e.message) }));
        if (r.responseStatus !== 'OK') throw new Error(`${what}: ${r.message || 'כשל'}`);
      };
      // 1: ניתוביה (ברירת מחדל - זיהוי יוצא = מספר המערכת, חינם לכל מספר בישראל מאז 7/2025)
      await put('ivr2:/dt1/ext.ini', 'type=nitoviya');
      // 2: ניתוביה עם dial_to ריק (אותה שיטה, ניסוח מפורש - המתקשר מקיש את המספר)
      await put('ivr2:/dt2/ext.ini', 'type=nitoviya\nnitoviya_dial_to=');
      // 3: ניתוב רגיל עם זיהוי המערכת עצמה (PSTN - עולה יחידות, מסווה בוודאות)
      await put('ivr2:/dt3/ext.ini', 'type=routing\nrouting_any_phone=yes\nrouting_your_id=did');
      // 4: ניתוב רגיל עם זיהוי המספר הראשי במפורש (PSTN - עולה יחידות)
      await put('ivr2:/dt4/ext.ini', `type=routing\nrouting_any_phone=yes\nrouting_your_id=special.${did}`);
      // 5: ניתוב פנימי בין מערכות ימות (חינם - בקרה, כנראה משאיר את זיהוי המתקשר)
      await put('ivr2:/dt5/ext.ini', 'type=menu\ndigits=10\n10_digits_routing_yemot=yes');
      return { ok: true, did };
    },
  },
  {
    // שלוחה 9 ואז 3 בקו הראשי = חיוג יוצא בזהות המערכת (למנהלים). נכתב רק בקו הראשי
    id: 'ops.dialout_ext_v1',
    async run() {
      return { skip: 'בוטל - שלוחת החיוג היוצא הוסרה' };
      // eslint-disable-next-line no-unreachable
      const token = process.env.YEMOT_TOKEN;
      const base = process.env.PUBLIC_BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '');
      if (!token || !base) return { skip: 'אין טוקן ראשי או כתובת בסיס' };
      const put = async (what, contents) => {
        const r = await fetch('https://www.call2all.co.il/ym/api/UploadTextFile', {
          method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token, what, contents }), signal: AbortSignal.timeout(15000),
        }).then((x) => x.json()).catch((e) => ({ responseStatus: 'ERROR', message: String(e.message) }));
        if (r.responseStatus !== 'OK') throw new Error(`${what}: ${r.message || 'כשל'}`);
      };
      await put('ivr2:/9/ext.ini', 'type=menu\ntitle=ניהול');
      await put('ivr2:/9/3/ext.ini', `type=api\ntitle=חיוג יוצא\napi_link=${base}/api/dialout`);
      return { ok: true, base };
    },
  },
  {
    // שלוחה 0 = הודעות להנהלה: בקו הראשי ובכל המערכות הקיימות. מה שהיה בשלוחה 0 של הקו הראשי נשמר בהגדרות
    id: 'ops.inbox_ext_v1',
    async run() {
      const { hasDb, sql } = await import('./db.js');
      const sy = await import('./systems.js');
      const st = await getSettings();
      if (!st['ops.inbox_main_done'] && process.env.YEMOT_TOKEN) {
        const r = await sy.addInboxExt(process.env.YEMOT_TOKEN);
        await setSettings({ 'ops.inbox_main_done': true, 'main.ext0Backup': r.previous || '' });
      }
      if (!hasDb) return { main: true };
      const done = new Set(st['ops.inbox_ext_done'] || []);
      // רק מערכות שלנו (full) - לא מערכות של משתמשים (embed), שם לא נוגעים בתפריט
      const rows = await sql`select did, password from systems where status = 'active' and coalesce(kind,'full') <> 'embed' order by did`;
      const deadline = Date.now() + 40000;
      const failed = [];
      for (const r of rows) {
        if (done.has(r.did)) continue;
        if (Date.now() > deadline) break;
        try { await sy.addInboxExt(`${r.did}:${r.password}`); } catch (e) { failed.push(`${r.did}: ${String(e.message).slice(0, 80)}`); }
        done.add(r.did);
      }
      await setSettings({ 'ops.inbox_ext_done': [...done] });
      const left = rows.filter((r) => !done.has(r.did)).length;
      if (left) throw new Error(`נשארו ${left} מערכות - ממשיך בהרצה הבאה`);
      if (failed.length) await logError('ops', `שלוחה 0 לא נוספה ב-${failed.length} מערכות: ${failed.join(' | ')}`.slice(0, 900));
      return { systems: rows.length, failed };
    },
  },
  {
    // החלפת הסיסמה בכל המערכות שלנו (full) לסיסמה רנדומלית בת 8 ספרות; הישנה נשמרת בפרופיל
    id: 'ops.rotate_pw_v1',
    async run() {
      const { hasDb, sql } = await import('./db.js');
      if (!hasDb) return { skip: true };
      const sy = await import('./systems.js');
      const st = await getSettings();
      const done = new Set(st['ops.rotate_pw_done'] || []);
      const rows = await sql`select did from systems where status = 'active' and coalesce(kind,'full') <> 'embed' order by did`;
      const deadline = Date.now() + 40000;
      const failed = [];
      for (const r of rows) {
        if (done.has(r.did)) continue;
        if (Date.now() > deadline) break;
        try { await sy.rotateSystemPassword(r.did, 8); } catch (e) { failed.push(`${r.did}: ${String(e.message).slice(0, 80)}`); }
        done.add(r.did);
      }
      await setSettings({ 'ops.rotate_pw_done': [...done] });
      const left = rows.filter((r) => !done.has(r.did)).length;
      if (left) throw new Error(`נשארו ${left} מערכות להחלפת סיסמה - ממשיך בהרצה הבאה`);
      if (failed.length) await logError('ops', `החלפת סיסמה נכשלה ב-${failed.length} מערכות: ${failed.join(' | ')}`.slice(0, 900));
      return { rotated: rows.length, failed };
    },
  },
  {
    // מודלי החירום של NVIDIA לפי ההשוואה: Nemotron Super (איכות), Bolt (מהיר), Lightning (גיבוי)
    id: 'ops.nvidia_models_v1',
    async run() {
      await setSettings({ 'ai.nvidiaModels': ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia/nemotron-3.5-bolt-e4b', 'nvidia/nemotron-3.5-lightning-30b-a3b'] });
      return { ok: true };
    },
  },
  {
    // הודעת התפריט הראשי: קובץ שמע שהמנהל הביא (במקום הקראה של הטקסט)
    id: 'ops.menu_custom_audio_v2',
    async run() {
      const { MENU_AUDIO_B64 } = await import('./menu-audio.js');
      const st = await getSettings();
      const path = `ivr2:${String(st['menu.path'] || '/M1000').replace(/\.wav$/, '')}.wav`;
      const form = new FormData();
      form.append('token', process.env.YEMOT_TOKEN);
      form.append('path', path);
      form.append('convertAudio', '1');
      form.append('file', new Blob([Buffer.from(MENU_AUDIO_B64, 'base64')], { type: 'audio/wav' }), 'menu.wav');
      const r = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: form, signal: AbortSignal.timeout(30000) });
      const d = await r.json().catch(() => ({}));
      if (d.responseStatus !== 'OK') throw new Error('העלאה נכשלה: ' + JSON.stringify(d).slice(0, 200));
      await setSettings({ 'menu.customAudio': true });
      return { path, ok: true };
    },
  },
  {
    // הודעת התפריט המוקלטת לכל המערכות הקיימות. ממשיך בהרצות הבאות עד שכולן עודכנו
    id: 'ops.systems_menu_audio_v2',
    async run() {
      const { hasDb, sql } = await import('./db.js');
      const sy = await import('./systems.js');
      if (!hasDb) return { skipped: true };
      const st = await getSettings();
      const done = new Set(st['ops.systems_menu_audio_done_v2'] || []);
      const rows = await sql`select did, password from systems where status = 'active' order by did`;
      const deadline = Date.now() + 45000;
      const failed = [];
      for (const r of rows) {
        if (done.has(r.did)) continue;
        if (Date.now() > deadline) break;
        try {
          await sy.uploadSystemMenuAudio(`${r.did}:${r.password}`);
          await fetch(`https://www.call2all.co.il/ym/api/FileAction?token=${encodeURIComponent(`${r.did}:${r.password}`)}&action=delete&what0=${encodeURIComponent('ivr2:/M1000.tts')}`).catch(() => {});
          done.add(r.did);
        } catch (e) { failed.push(`${r.did}: ${String(e.message).slice(0, 80)}`); done.add(r.did); }
      }
      await setSettings({ 'ops.systems_menu_audio_done_v2': [...done] });
      const left = rows.filter((r) => !done.has(r.did)).length;
      if (left) throw new Error(`נשארו ${left} מערכות - ממשיך בהרצה הבאה`);
      return { systems: rows.length, failed };
    },
  },
  {
    id: 'ops.search_ext_v1',
    async run() {
      const { setupDomains } = await import('./cfworkers.js');
      const sy = await import('./systems.js');
      const v = await import('./voice.js');
      await setupDomains(sy.DEFAULT_DOMAINS); // ה-Worker של הקידומות מכיר עכשיו גם את "search"
      const ext = await sy.addMainExtension(4, 'search', 'חיפוש בגוגל');
      const st = await getSettings();
      const menu = await v.speakToPath(st['menu.text'], st['menu.path'] || '/M1000'); // התפריט הראשי עם "לחיפוש מידע בגוגל, הקישו ארבע"
      return { ext, menu: menu?.success ?? menu };
    },
  },
  {
    id: 'ops.menu_v6',
    async run() {
      const v = await import('./voice.js');
      const st = await getSettings();
      if (!String(st['menu.text'] || '').includes('חנויות ועסקים')) throw new Error('טקסט התפריט עוד לא עודכן');
      const menu = await v.speakToPath(st['menu.text'], st['menu.path'] || '/M1000'); // רק התפריט הראשי
      return { menu: menu?.success ?? menu };
    },
  },
  {
    // שלוחת ניהול נסתרת למנהלים: 7 במערכת הראשית (לא מוזכרת בתפריט)
    id: 'ops.manage_ext_v1',
    async run() {
      const { setupDomains } = await import('./cfworkers.js');
      const sy = await import('./systems.js');
      await setupDomains(sy.DEFAULT_DOMAINS); // ה-Worker מכיר עכשיו גם את "manage"
      return { ext: await sy.addMainExtension(7, 'manage', 'ניהול') };
    },
  },
  {
    // ניסיון: תפריט ראשי כשלוחת API (6, נסתרת) - לבדוק אם כך אין פרסומות של ימות
    id: 'ops.menu_api_v1',
    async run() {
      const { setupDomains } = await import('./cfworkers.js');
      const sy = await import('./systems.js');
      await setupDomains(sy.DEFAULT_DOMAINS);
      return { ext: await sy.addMainExtension(6, 'menu', 'תפריט ניסיון') };
    },
  },
  {
    // כל השלוחות במערכות של המשתמשים (חנויות ועסקים 4, תרגומון 5, פודקאסטים 8) + תפריט חדש בקול
    id: 'ops.systems_all_services_v1',
    async run() {
      const sy = await import('./systems.js');
      const v = await import('./voice.js');
      const baseUrl = process.env.PUBLIC_BASE_URL;
      return { results: await sy.refreshAllSystems({ baseUrl, speakMenu: v.speakToPath, limit: 50 }) };
    },
  },
  {
    // מערכות משתמשים: בלי פודקאסטים (עומס), תפריט בקול בלי "שמונה"
    id: 'ops.systems_no_podcast_v1',
    async run() {
      const sy = await import('./systems.js');
      const v = await import('./voice.js');
      const removed = await sy.removeSystemPodcastExt();
      const results = await sy.refreshAllSystems({ baseUrl: process.env.PUBLIC_BASE_URL, speakMenu: v.speakToPath, limit: 50 });
      return { removed, results };
    },
  },
  {
    // התפריט הראשי של הקו הראשי כשלוחת API
    id: 'ops.root_menu_api_v1',
    async run() {
      const sy = await import('./systems.js');
      return sy.rootMenuApi(true);
    },
  },
  {
    // שלוחת הניסיון של התפריט (6) כבר לא נחוצה - התפריט הראשי עצמו הוא API
    id: 'ops.remove_menu_test_ext_v1',
    async run() {
      const sy = await import('./systems.js');
      return sy.deleteMainExtension(6);
    },
  },
  {
    // תפריט ראשי כשלוחת API גם במערכות האישיות (בלי להקריא מחדש את הודעת התפריט)
    id: 'ops.systems_root_api_v1',
    async run() {
      const { setupDomains } = await import('./cfworkers.js');
      const sy = await import('./systems.js');
      await setupDomains(sy.DEFAULT_DOMAINS); // ה-Worker מעביר את הקידומת גם ל-menu
      return { results: await sy.refreshAllSystems({ baseUrl: process.env.PUBLIC_BASE_URL, speakMenu: null, limit: 50 }) };
    },
  },
  {
    // ה-Worker מקבל טריגר כל דקה לשליחת תזכורות בצינתוק
    id: 'ops.reminders_cron_v2',
    async run() {
      const { setupDomains } = await import('./cfworkers.js');
      const sy = await import('./systems.js');
      return { report: await setupDomains(sy.DEFAULT_DOMAINS) };
    },
  },
  {
    // רישום שסומן בטעות (פנייה של המנגינה נחשבה כחזרה מהרישום) - מאפסים, כדי שיתבקשו לאשר שוב
    id: 'ops.tzreg_reset_v1',
    async run() {
      const { sql } = await import('./db.js');
      const rows = await sql`delete from tz_registered returning phone`;
      return { reset: rows.length };
    },
  },
];

export async function runPendingOps() {
  const st = await getSettings().catch(() => ({}));
  const out = [];
  for (const op of OPS) {
    if (st[op.id]) continue;
    try {
      const r = await op.run();
      await setSettings({ [op.id]: { at: new Date().toISOString(), result: r } });
      out.push({ id: op.id, ok: true });
    } catch (e) {
      logError('ops', `${op.id}: ${String(e?.message || e).slice(0, 300)}`);
      out.push({ id: op.id, ok: false });
    }
  }
  return out;
}
