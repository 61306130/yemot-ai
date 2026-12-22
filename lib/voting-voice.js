// הטקסטים של קו ההצבעה במקום אחד, כדי שגם השלוחה וגם ההכנה מראש (warmVoting) ישתמשו בדיוק באותו נוסח.
// הקלטה = לפי הטקסט המדויק, אז נוסח זהה = הקובץ שהוכן מראש הוא זה שיושמע.
import { say } from './voice.js';
import { getConfig, getCandidates } from './voting.js';

export const BYE = 'ובהצלחה לכל המתמודדים!';
export function voteTexts(show, candidates, mode = 'names', customIntro = '') {
  const twoDigits = candidates.length ? Math.max(...candidates.map((c) => c.num)) > 9 : false;
  const numbers = mode === 'numbers';
  return {
    twoDigits,
    numbers,
    // משפט פתיחה מותאם (נערך בשלוחת הניהול), ואם אין - נוסח ברירת המחדל
    intro: String(customIntro || '').trim() || `ברוכים הבאים להצבעה של ${show}, תוכנית הכישרונות של הישיבה! עכשיו זה בידיים שלכם: מי הכי מוכשר?`,
    // הצבעה בהקשה: בלי הקראת שמות - כל המתמודדים באותו יחס
    listLines: numbers
      ? [twoDigits ? 'אנא הקישו את מספר המתמודד שבחרתם, ובסיום סולמית.' : 'אנא הקישו את מספר המתמודד שבחרתם.']
      : [
          ...candidates.map((c) => `ל${c.name}, הקישו ${c.num}.`),
          (twoDigits ? 'הקישו את מספר המתמודד, ובסיום סולמית.' : 'הקישו את מספר המתמודד.') + ' לשמיעת הרשימה שוב, הקישו אפס.',
        ],
    chose: (name, num) => `בחרת ב${numbers && num ? `מתמודד מספר ${num}, ` : ''}${name}. לאישור הקישו 1. לבחירה מחדש הקישו 2.`,
    choseAgain: (name, num) => `לא שמעתי. בחרת ב${numbers && num ? `מתמודד מספר ${num}, ` : ''}${name}. לאישור הקישו 1. לבחירה מחדש הקישו 2.`,
    done: (name) => `הקול שלך ל${name} נקלט! תודה שהשתתפת בהצבעה של ${show}, ${BYE}`,
    already: (name) => `כבר הצבעת ל${name}. אפשר להצביע רק פעם אחת. תודה, ${BYE}`,
    alreadyEntry: (name) => `שלום, כבר הצבעת ל${name} בהצבעה של ${show}. אפשר להצביע רק פעם אחת. תודה שהשתתפת, ${BYE}`,
    fixed: [
      numbers ? 'לא שמעתי בחירה.' : 'לא שמעתי בחירה. הנה הרשימה שוב.',
      'בסדר, בחרו מחדש.',
      'המתמודד הזה כבר לא ברשימה. בחרו שוב.',
      'לא אישרת את הבחירה, ולכן הקול לא נקלט. אפשר להתקשר שוב ולהצביע. להתראות!',
      'לא נקלטה בחירה. אפשר להתקשר שוב ולהצביע. להתראות!',
    ],
  };
}

// הקלטה מראש של כל ההודעות של ההצבעה (אחרי שינוי מתמודדים/שם/פתיחה), כדי שאף מצביע לא יחכה.
// הודעות שכבר מוקלטות לא מוקלטות שוב. מריצים 3 במקביל.
export async function warmVoting({ budgetMs = 50000 } = {}) {
  const until = Date.now() + budgetMs;
  const VT = process.env.VOTE_YEMOT_TOKEN;
  if (!VT) return { warmed: 0 };
  const cfg = await getConfig();
  const candidates = await getCandidates();
  const show = cfg.title || 'המוכשר';
  const T = voteTexts(show, candidates, cfg.mode, cfg.intro);
  const texts = [
    T.intro,
    ...T.listLines,
    ...T.fixed,
    ...candidates.flatMap((c) => [T.chose(c.name, c.num), T.choseAgain(c.name, c.num), T.done(c.name), T.already(c.name), T.alreadyEntry(c.name)]),
  ];
  let ok = 0, done = 0;
  for (let i = 0; i < texts.length && Date.now() < until; i += 3) {
    const res = await Promise.all(texts.slice(i, i + 3).map((t) => say(t, { cache: true, token: VT, long: true }).catch(() => 't-')));
    ok += res.filter((r) => r.startsWith('f-')).length;
    done += res.length;
  }
  return { warmed: ok, checked: done, total: texts.length };
}
