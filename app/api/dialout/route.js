// חיוג יוצא בזהות המערכת (שלוחה 9 ואז 3 בקו הראשי, למנהלים בלבד).
// היעדים הם מערכות ימות, אז מנתבים בניתוב פנימי (routing_yemot) - אמור להיות בלי יחידות.
// שלב א' (בדיקה): ניתוב ישיר מהקו הראשי ליעד, כדי לבדוק איזה זיהוי היעד רואה והאם יורדות יחידות.
// שלב ב' (אחרי שהבדיקה תאשר): סיבוב בין מערכות ה"שלנו" כך שכל שיחה תצא בזהות של מערכת אחרת.
import { reply, readParams, digitsRead } from '../../../lib/yemot.js';
import { say } from '../../../lib/voice.js';
import { loadState, saveState, getSettings, setSettings } from '../../../lib/store.js';
import { hasDb, sql } from '../../../lib/db.js';
import { trackEntry } from '../../../lib/entries.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const spell = (d) => String(d).split('').join(' ');

async function handle(request) {
  const p = await readParams(request);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply(''); }
  trackEntry(p, request, {}, 'dialout');
  const callId = p.ApiCallId || 'x';
  const me = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : '';
  const key = `dial-${callId}`;
  const idx = Object.keys(p).filter((k) => /^d\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`d${n}`]) : null;
  const next = `d${n + 1}`;
  const S = (t) => say(t, { cache: true });
  const D = (t, tag) => say(t, { name: `dial-${callId}-${tag}` });
  const digits = (msgs, min, max) => reply(digitsRead(msgs, next, { min, max, secWait: 15 }));

  // הרשאה: מנהל בלבד
  const [role] = me && hasDb ? await sql`select is_admin from callers where phone = ${me}`.catch(() => []) : [];
  if (!role?.is_admin) return reply(`id_list_message=${await S('השלוחה הזו למנהלים בלבד.')}&go_to_folder=/`);

  const st2 = await getSettings().catch(() => ({}));
  const st = st2;
  const favs = (Array.isArray(st['dialout.favorites']) ? st['dialout.favorites'] : []).slice(0, 8);

  const dialTo = async (target) => {
    // זהות יוצאת מאחת המערכות שלנו בסבב + enter_id כדי שהיעד יראה את מספר המערכת (ניתוב פנימי, בלי יחידות)
    let idNum = '';
    try {
      const pool = (await sql`select did from systems where status = 'active' and coalesce(kind,'full') <> 'embed' order by did`).map((r) => r.did);
      const main = String(process.env.YEMOT_TOKEN || '').split(':')[0];
      const all = [...new Set([...(pool || []), main].filter(Boolean))];
      if (all.length) { const i = Number(st2['dialout.rotIdx'] || 0); idNum = all[i % all.length]; await setSettings({ 'dialout.rotIdx': i + 1 }).catch(() => {}); }
    } catch {}
    const idArgs = idNum ? `&enter_id=yes&enter_id_type=other_did&enter_id_other_did=${idNum}&enter_id_other_did_type=phone` : '';
    return reply(`id_list_message=${await S('מעבירים אתכם עכשיו למערכת. בהצלחה.')}&routing_yemot=${target}${idArgs}`);
  };

  try {
    let s = (n && (await loadState(key))) || null;
    const save = (x) => saveState(key, (s = { ...s, ...x }));

    // פתיחה
    if (!n || !s) {
      await save({ stage: favs.length ? 'pick' : 'num' });
      if (favs.length) {
        const list = favs.map((f, i) => `לחיוג ל${f.name || spell(f.num)}, הקישו ${i + 1}.`).join(' ');
        return digits([await D(`חיוג יוצא בזהות המערכת. ${list} לחיוג למספר אחר, הקישו 0.`, 'f')], 1, 1);
      }
      return digits([await S('חיוג יוצא בזהות המערכת. הקישו את מספר המערכת שאליה לחייג, ובסיום הקישו סולמית.')], 7, 12);
    }
    if (input === 'None') return reply(`id_list_message=${await S('לא נקלטה בחירה. להתראות.')}&go_to_folder=/`);

    // בחירת מועדף או מספר חדש
    if (s.stage === 'pick') {
      if (input === '0') { await save({ stage: 'num' }); return digits([await S('הקישו את מספר המערכת שאליה לחייג, ובסיום הקישו סולמית.')], 7, 12); }
      const f = favs[Number(input) - 1];
      if (!f) return digits([await S('בחירה לא תקינה. נסו שוב.')], 1, 1);
      return dialTo(f.num);
    }

    // הקשת מספר יעד
    if (s.stage === 'num') {
      if (!/^0?\d{6,11}$/.test(input || '')) { await save({}); return digits([await S('המספר לא תקין. הקישו שוב את מספר המערכת, ובסיום הקישו סולמית.')], 7, 12); }
      await save({ stage: 'confirm', target: input });
      return digits([await D(`הקשתם ${spell(input)}. לחיוג, הקישו 1. לחיוג ולשמירת המספר למועדפים, הקישו 2. לתיקון, הקישו 3.`, 'c')], 1, 1);
    }

    if (s.stage === 'confirm') {
      if (input === '3') { await save({ stage: 'num' }); return digits([await S('הקישו שוב את מספר המערכת, ובסיום הקישו סולמית.')], 7, 12); }
      if (input === '2') {
        const list = (Array.isArray(st['dialout.favorites']) ? st['dialout.favorites'] : []).filter((f) => f.num !== s.target);
        list.push({ num: s.target });
        await setSettings({ 'dialout.favorites': list.slice(-20) }).catch(() => {});
      }
      if (input === '1' || input === '2') return dialTo(s.target);
      return digits([await S('לחיוג הקישו 1, לחיוג ושמירה 2, לתיקון 3.')], 1, 1);
    }

    await saveState(key, { stage: 'num' });
    return digits([await S('הקישו את מספר המערכת שאליה לחייג, ובסיום הקישו סולמית.')], 7, 12);
  } catch (e) {
    const { logError } = await import('../../../lib/store.js');
    logError('dialout', e);
    return reply(`id_list_message=${await S('סליחה, הייתה תקלה. נסו שוב.')}&go_to_folder=/`);
  }
}

export const GET = handle;
export const POST = handle;
