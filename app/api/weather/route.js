// שלוחת מזג אוויר: אומרים מקום בדיבור, שומעים מזג אוויר נוכחי ותחזית גשם לשעות הקרובות,
// ואפשר לשמוע תחזית לימים הקרובים. מקש 0 = חזרה לתפריט הראשי.
// הגדרה בימות: type=api, api_link=https://<דומיין>/api/weather
import { reply, readParams, digitsRead, recordRead, downloadRecording } from '../../../lib/yemot.js';
import { say } from '../../../lib/voice.js';
import { transcribe } from '../../../lib/ai.js';
import { loadState, saveState, logError, getSettings, logLookup } from '../../../lib/store.js';
import { resolveSystem, enterSystem } from '../../../lib/systems.js';
import { trackEntry, isBlocked, BLOCKED_REPLY } from '../../../lib/entries.js';
import { geocodePlace, getWeather, currentText, daysText } from '../../../lib/weather.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ASK = 'לאיזה מקום לבדוק את מזג האוויר? אמרו את שם היישוב או העיר אחרי הצליל, ובסיום הקישו סולמית.';
const MENU = 'לתחזית לימים הקרובים, הקישו 1. למקום אחר, הקישו 2. לחזרה לתפריט הראשי, הקישו 0.';

async function handle(request) {
  const p = await readParams(request);
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply('', 'מזג אוויר'); }
  trackEntry(p, request, sys);
  if (await isBlocked(p.ApiPhone)) return reply(BLOCKED_REPLY);
  const callId = p.ApiCallId || 'x';
  const key = `wx-${callId}`;
  const idx = Object.keys(p).filter((k) => /^w\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`w${n}`]) : null;
  const next = `w${n + 1}`;
  const R = (await getSettings().catch(() => ({})))['voice.answerRate'] ?? 8;
  const V = (t, nm) => say(t, nm ? { name: nm, rate: R } : { cache: true, rate: R });

  try {
    let st = (n && (await loadState(key))) || null;

    if (!n || !st) { await saveState(key, { stage: 'ask', silent: 0 }); return reply(recordRead([await V(ASK)], next)); }

    if (st.stage === 'ask') {
      if (input === '0') return reply('go_to_folder=/');
      if (!input || input === 'None') {
        const silent = (st.silent || 0) + 1;
        await saveState(key, { stage: 'ask', silent });
        if (silent >= 3) return reply(`id_list_message=${await V('לא נקלט מקום. להתראות.')}&go_to_folder=/`);
        return reply(recordRead([await V('לא שמעתי. ' + ASK)], next));
      }
      const said = (await transcribe(await downloadRecording(input, p.ApiExtension), 'שם של עיר או יישוב').catch(() => ({}))).text?.trim() || '';
      if (!said) { await saveState(key, { stage: 'ask', silent: (st.silent || 0) + 1 }); return reply(recordRead([await V('לא שמעתי. אמרו את שם המקום אחרי הצליל, ובסיום סולמית.')], next)); }
      const place = await geocodePlace(said);
      if (!place) { await saveState(key, { stage: 'ask', silent: 0 }); return reply(recordRead([await V(`לא מצאתי מקום בשם ${said}. נסו שוב, ואמרו את שם היישוב ברור, אחרי הצליל ובסיום סולמית.`)], next)); }
      const data = await getWeather(place.lat, place.lon);
      if (!data?.current) { await saveState(key, { stage: 'ask', silent: 0 }); return reply(recordRead([await V('סליחה, לא הצלחתי לקבל את מזג האוויר כרגע. נסו שוב בעוד רגע, אחרי הצליל ובסיום סולמית.')], next)); }
      await saveState(key, { stage: 'menu', place: place.name, lat: place.lat, lon: place.lon });
      logLookup('weather', p.ApiPhone, place.name);
      return reply(digitsRead([await V(currentText(place.name, data), `wx-${callId}-${n}`), await V(MENU)], next, { min: 1, max: 1, secWait: 12 }));
    }

    if (st.stage === 'menu') {
      if (input === '0' || input === 'None' || !input) return reply('go_to_folder=/');
      if (input === '2') { await saveState(key, { stage: 'ask', silent: 0 }); return reply(recordRead([await V(ASK)], next)); }
      if (input === '1') {
        const data = await getWeather(st.lat, st.lon);
        return reply(digitsRead([await V(daysText(st.place, data), `wx-${callId}-${n}`), await V(MENU)], next, { min: 1, max: 1, secWait: 12 }));
      }
      return reply(digitsRead([await V(MENU)], next, { min: 1, max: 1, secWait: 12 }));
    }

    await saveState(key, { stage: 'ask', silent: 0 });
    return reply(recordRead([await V(ASK)], next));
  } catch (err) {
    logError('weather', err);
    return reply(recordRead([await V('סליחה, הייתה תקלה. אמרו שוב את שם המקום אחרי הצליל, ובסיום הקישו סולמית.')], next));
  }
}
export const GET = handle;
export const POST = handle;
