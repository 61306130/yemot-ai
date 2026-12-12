// שלוחה 5 - התרגומון: בוחרים שפה, מדברים, ושומעים את התרגום מיד.
// מקשים 1-9: תרגום בין עברית לשפה אחרת. מקש 0: כל שתי שפות, בדיבור ("מאנגלית לרוסית").
// מתאים לשיחה בין שני אנשים: מעבירים את הטלפון, וכל אחד מדבר בשפה שלו - המערכת מזהה מי דיבר באיזו שפה.
// להגדרה בימות:
//   type=api
//   api_link=https://<הדומיין>/api/translate
import { reply, readParams, digitsRead, recordRead, downloadRecording } from '../../../lib/yemot.js';
import { say } from '../../../lib/voice.js';
import { transcribeAny, transcribe, answer, quickAnswer, moderate } from '../../../lib/ai.js';
import { loadState, saveState, logError, getSettings } from '../../../lib/store.js';
import { resolveSystem, enterSystem } from '../../../lib/systems.js';
import { trackEntry, isBlocked, BLOCKED_REPLY } from '../../../lib/entries.js';
import { hasDb, sql } from '../../../lib/db.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const HE = { he: 'עברית', en: 'Hebrew', code: 'he' };

// קול טבעי לכל שפה (Microsoft). יידיש - בקול העברי (אין קול ביידיש)
const VOICES = {
  en: 'en-US-GuyNeural', ar: 'ar-SA-HamedNeural', ru: 'ru-RU-DmitryNeural', fr: 'fr-FR-HenriNeural',
  es: 'es-ES-AlvaroNeural', am: 'am-ET-AmehaNeural', de: 'de-DE-ConradNeural', uk: 'uk-UA-OstapNeural',
  it: 'it-IT-DiegoNeural', yi: 'he-IL-AvriNeural', pl: 'pl-PL-MarekNeural', zh: 'zh-CN-YunxiNeural',
  hu: 'hu-HU-TamasNeural', pt: 'pt-BR-AntonioNeural', ro: 'ro-RO-EmilNeural', tr: 'tr-TR-AhmetNeural',
  nl: 'nl-NL-MaartenNeural', ja: 'ja-JP-KeitaNeural', ko: 'ko-KR-InJoonNeural', hi: 'hi-IN-MadhurNeural',
  fa: 'fa-IR-FaridNeural', cs: 'cs-CZ-AntoninNeural', el: 'el-GR-NestorasNeural', sv: 'sv-SE-MattiasNeural',
  ka: 'ka-GE-GiorgiNeural', th: 'th-TH-NiwatNeural', vi: 'vi-VN-NamMinhNeural', bg: 'bg-BG-BorislavNeural',
  hr: 'hr-HR-SreckoNeural', sk: 'sk-SK-LukasNeural', fi: 'fi-FI-HarriNeural', da: 'da-DK-JeppeNeural',
  no: 'nb-NO-FinnNeural', lt: 'lt-LT-LeonasNeural', lv: 'lv-LV-NilsNeural', et: 'et-EE-KertNeural',
  uz: 'uz-UZ-SardorNeural', kk: 'kk-KZ-DauletNeural', az: 'az-AZ-BabekNeural', hy: 'hy-AM-HaykNeural',
  id: 'id-ID-ArdiNeural', ms: 'ms-MY-OsmanNeural', tl: 'fil-PH-AngeloNeural', sr: 'sr-RS-NicholasNeural',
  so: 'so-SO-MuuseNeural', sw: 'sw-KE-RafikiNeural', ur: 'ur-PK-AsadNeural', bn: 'bn-BD-PradeepNeural',
};

// השפות לפי מקש (תרגום עם עברית), לפי מה שהכי שימושי. hint = הוראה קצרה לדובר השפה (בקול שלו)
const LANGS = {
  1: { he: 'אנגלית', en: 'English', code: 'en', hint: 'Speak after the tone, then press the pound key.' },
  2: { he: 'יידיש', en: 'Yiddish', code: 'yi', hint: 'רעדט נאָכן טאָן, און דערנאָך דריקט די ראָמבל.' },
  3: { he: 'ערבית', en: 'Arabic', code: 'ar', hint: 'تحدث بعد سماع النغمة، ثم اضغط على مفتاح المربع.' },
  4: { he: 'רוסית', en: 'Russian', code: 'ru', hint: 'Говорите после сигнала, затем нажмите решётку.' },
  5: { he: 'צרפתית', en: 'French', code: 'fr', hint: 'Parlez après le bip, puis appuyez sur la touche dièse.' },
  6: { he: 'ספרדית', en: 'Spanish', code: 'es', hint: 'Hable después del tono y luego pulse la tecla almohadilla.' },
  7: { he: 'אמהרית', en: 'Amharic', code: 'am', hint: 'ከድምፁ በኋላ ይናገሩ፣ ከዚያ የመስቀለኛውን ቁልፍ ይጫኑ።' },
  8: { he: 'אוקראינית', en: 'Ukrainian', code: 'uk', hint: 'Говоріть після сигналу, потім натисніть решітку.' },
  9: { he: 'גרמנית', en: 'German', code: 'de', hint: 'Sprechen Sie nach dem Ton und drücken Sie dann die Rautetaste.' },
};
const HINT_BY_CODE = Object.fromEntries(Object.values(LANGS).map((l) => [l.code, l.hint]));

const MENU =
  'ברוכים הבאים לתרגומון החכם. לתרגום בין עברית לשפה אחרת: ' +
  Object.entries(LANGS).map(([k, l]) => `ל${l.he}, הקישו ${k}.`).join(' ') +
  ' לבחירת כל שתי שפות שתרצו, הקישו אפס.';
const PICK = 'אמרו מאיזו שפה לאיזו שפה, למשל: מאנגלית לרוסית, או מיידיש לצרפתית. דברו אחרי הצליל, ובסיום הקישו סולמית.';

const voiceOf = (l) => (l.code === 'he' ? undefined : VOICES[l.code] || null);

async function handle(request) {
  const p = await readParams(request);
  // מערכת של משתמש (k) - הקבצים וההקלטות עוברים דרך הטוקן שלה
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  if (p.hangup === 'yes') { (await import('../../../lib/entries.js')).liveEnd(p); return reply('', 'תרגומון'); }
  trackEntry(p, request, sys);
  if (await isBlocked(p.ApiPhone)) return reply(BLOCKED_REPLY);
  const callId = p.ApiCallId || 'x';
  const phone = /^\d{5,}$/.test(p.ApiPhone || '') ? p.ApiPhone : '';
  const key = `tr-${callId}`;
  const idx = Object.keys(p).filter((k) => /^x\d+$/.test(k)).map((k) => +k.slice(1));
  const n = idx.length ? Math.max(...idx) : 0;
  const input = n ? String(p[`x${n}`]) : null;
  const next = `x${n + 1}`;

  // עברית: הקול והמהירות של בוטי. שפות זרות: קצב רגיל (נוח למי שזו לא שפת האם)
  const R = (await getSettings().catch(() => ({})))['voice.answerRate'] ?? 8;
  const heb = (text) => say(text, { cache: true, rate: R });
  const foreign = (text, voice, name) => say(text, { ...(name ? { name } : { cache: true }), voice, rate: 0 });

  const askLang = async (pre = []) =>
    reply(digitsRead([...pre, await heb(MENU)], next, { min: 1, max: 1, secWait: 15 }));

  // פתיחת שיחת תרגום בין שתי שפות
  const startTalk = async (a, b, pre = []) => {
    await saveState(key, { stage: 'talk', a, b, empty: 0 });
    const msgs = [...pre, await heb(
      `תרגום בין ${a.he} ל${b.he}. דברו אחרי הצליל, ב${a.he} או ב${b.he}, ובסיום הקישו סולמית. התרגום יושמע מיד, ואפשר להמשיך לדבר. כדי להחליף שפה, הקישו סולמית בלי לדבר.`
    )];
    for (const l of [a, b]) {
      if (l.code !== 'he' && HINT_BY_CODE[l.code] && voiceOf(l)) msgs.push(await foreign(HINT_BY_CODE[l.code], voiceOf(l)));
    }
    return reply(recordRead(msgs, next));
  };

  try {
    let st = (n && (await loadState(key))) || null;

    // ---------- כניסה ----------
    if (!n || !st) {
      await saveState(key, { stage: 'lang', silent: 0 });
      return askLang();
    }

    // ---------- בחירת שפה ----------
    if (st.stage === 'lang') {
      if (input === 'None') {
        st.silent = (st.silent || 0) + 1;
        await saveState(key, st);
        if (st.silent >= 3) return reply(`id_list_message=${await heb('לא נבחרה שפה. להתראות!')}&go_to_folder=/`);
        return askLang([await heb('לא שמעתי בחירה.')]);
      }
      if (input === '0') {
        await saveState(key, { stage: 'pick' });
        return reply(recordRead([await heb(PICK)], next));
      }
      const lang = LANGS[input];
      if (!lang) return askLang([await heb('אין שפה במקש הזה. נסו שוב.')]);
      return startTalk(HE, lang);
    }

    // ---------- בחירת שתי שפות בדיבור ----------
    if (st.stage === 'pick') {
      let said = '';
      if (input && input !== 'None') {
        const audio = await downloadRecording(input, p.ApiExtension);
        said = (await transcribe(audio, 'מאיזו שפה לאיזו שפה, שמות של שפות')).text?.trim() || '';
      }
      if (!said) {
        await saveState(key, { stage: 'lang', silent: 0 });
        return askLang([await heb('לא שמעתי. חוזרים לבחירת שפה.')]);
      }
      const { text: raw } = await quickAnswer(
        'The user said (in Hebrew) which two languages they want to translate between. Return JSON only: ' +
          '{"a":{"he":"שם השפה בעברית","en":"English name","code":"ISO 639-1 code"},"b":{...}}. ' +
          'If only one language was said, the other is Hebrew (code he). If you cannot tell, return {"error":true}.',
        [{ role: 'user', text: said }]
      );
      let pair = {};
      try { pair = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)); } catch {}
      const ok = (l) => l && l.he && l.en && l.code;
      if (pair.error || !ok(pair.a) || !ok(pair.b) || pair.a.code === pair.b.code) {
        return reply(recordRead([await heb('לא הבנתי אילו שפות. ' + PICK)], next));
      }
      const norm = (l) => (l.code === 'he' ? HE : { he: l.he, en: l.en, code: String(l.code).toLowerCase().slice(0, 3) });
      const a = norm(pair.a), b = norm(pair.b);
      const pre = [];
      const noVoice = [a, b].filter((l) => l.code !== 'he' && !VOICES[l.code]);
      if (noVoice.length) pre.push(await heb(`אין לי קול ב${noVoice.map((l) => l.he).join(' וב')}, אז התרגום לשפה הזו יוקרא בקול באנגלית.`));
      return startTalk(a, b, pre);
    }

    // ---------- תרגום ----------
    if (st.stage === 'talk') {
      const a = st.a || HE;
      const b = st.b || LANGS[st.lang] || LANGS[1]; // תאימות לשיחות ישנות
      let text = '';
      if (input && input !== 'None') {
        try {
          const audio = await downloadRecording(input, p.ApiExtension);
          text = (await transcribeAny(audio, `${a.en} or ${b.en}`)).text?.trim() || '';
        } catch (e) {
          if (e?.busy) throw e;
          console.error('תרגומון - הקלטה:', String(e?.message || e).slice(0, 200));
        }
      }

      // הקלטה ריקה = מעבר לבחירת שפה
      if (!text || text.replace(/[^\p{L}]/gu, '').length < 2) {
        await saveState(key, { stage: 'lang', silent: 0 });
        return askLang([await heb('בסדר, בחירת שפה.')]);
      }

      // סינון תוכן במקביל לתרגום (בלי עיכוב): משפט לא מתאים - לא מקריאים את התרגום
      const noFilter = phone && hasDb
        ? sql`select no_filter from callers where phone = ${phone}`.then((r) => !!r[0]?.no_filter).catch(() => false)
        : Promise.resolve(false);
      const mod = moderate(text).catch(() => ({ ok: true }));

      const system =
        `You are a professional interpreter between ${a.en} and ${b.en}. ` +
        `The user's text is in one of these two languages - detect which, and translate it into the other one. ` +
        'The text is transcribed speech and may contain small transcription errors - translate the intended meaning, natural and spoken-style. ' +
        'Hebrew output: full spelling (כתיב מלא), no niqqud. Yiddish output: standard Yiddish in Hebrew letters. ' +
        `Return JSON only: {"from":"${a.code}" or "${b.code}","translation":"..."}`;
      const [{ text: out }, m, exempt] = await Promise.all([answer(system, [{ role: 'user', text }]), mod, noFilter]);

      if (m && m.ok === false && !['unclear', 'media'].includes(m.cat) && !exempt) {
        logError('filter', `תרגומון: ${m.cat} · ${phone || 'חסוי'} · ${text.slice(0, 150)}`);
        return reply(recordRead([await heb('את זה אני לא מתרגם. אפשר לומר משפט אחר אחרי הצליל.')], next));
      }

      let res = {};
      try { res = JSON.parse(String(out).slice(String(out).indexOf('{'), String(out).lastIndexOf('}') + 1)); } catch {}
      // המודל החזיר טקסט רגיל במקום JSON - משתמשים בו כתרגום
      if (!res.translation && out && !String(out).includes('{')) res = { translation: String(out).trim() };
      const translation = String(res.translation || '').trim();
      if (!translation) throw new Error('תרגום ריק');
      const target = res.from === b.code ? a : b;

      console.log(`תרגומון ${res.from}→${target.code}: ${text.slice(0, 80)} => ${translation.slice(0, 80)}`);
      // שם קובץ קבוע לכל שיחה (מתחלף בין שני קבצים) - תרגומים לא חוזרים על עצמם, אין טעם לשמור במטמון
      const name = `tr-${callId}-${n % 2}`;
      const audioRef = target.code === 'he'
        ? await say(translation, { name, rate: R })
        : await foreign(translation, voiceOf(target) || VOICES.en, name);
      return reply(recordRead([audioRef], next));
    }

    await saveState(key, { stage: 'lang', silent: 0 });
    return askLang();
  } catch (err) {
    if (err?.busy) {
      logError('ai-busy', err);
      return reply(`id_list_message=${await heb('יש כרגע עומס גדול על המערכת. נסו שוב בעוד כמה דקות. תודה על הסבלנות!')}&go_to_folder=/`);
    }
    logError('translate', err);
    return reply(recordRead([await heb('סליחה, הייתה תקלה בתרגום. נסו לומר את המשפט שוב אחרי הצליל.')], next));
  }
}

export const GET = handle;
export const POST = handle;
