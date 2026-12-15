// שמירת הקלטות בשרת ימות (במערכת הראשית), במקום בתוך מסד הנתונים - כדי לחסוך מקום.
// כל קובץ נשמר בתיקייה חבויה במערכת הראשית. במסד הנתונים נשמר רק הנתיב (טקסט קצר).
// השמעה בטלפון: הפניה ישירה (f-<path>) - בלי הורדה. השמעה באתר: הורדה מימות לפי דרישה.
const API = 'https://www.call2all.co.il/ym/api';
const token = () => process.env.YEMOT_TOKEN || '';
const rand = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

// sub = סוג ההקלטה (inbox / name). מחזיר נתיב בסיס בלי סיומת, למשל "/_rec/inbox/ab12cd34"
export async function storeAudio(wav, sub = 'misc') {
  if (!token() || !wav) return null;
  const base = `/_rec/${sub}/${rand()}`;
  const form = new FormData();
  form.append('token', token());
  form.append('path', `ivr2:${base}.wav`);
  form.append('convertAudio', '1');
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'a.wav');
  const r = await fetch(`${API}/UploadFile`, { method: 'POST', body: form, signal: AbortSignal.timeout(20000) }).then((x) => x.json()).catch(() => ({}));
  if (r.responseStatus !== 'OK') throw new Error('העלאת הקלטה לשרת נכשלה: ' + JSON.stringify(r).slice(0, 120));
  return base;
}

// הורדת ההקלטה מימות (לאתר) - מחזיר Response לזרימה, או null
export async function fetchAudioResponse(base) {
  if (!token() || !base) return null;
  const r = await fetch(`${API}/DownloadFile?token=${encodeURIComponent(token())}&path=${encodeURIComponent('ivr2:' + base + '.wav')}`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (!r || !r.ok || /json/.test(r.headers.get('content-type') || '')) return null;
  return r;
}

// הפניה להשמעה בטלפון (במערכת הראשית בלבד)
export const audioRef = (base) => (base ? `f-${base}` : null);

export async function deleteAudio(base) {
  if (!token() || !base) return;
  await fetch(`${API}/FileAction?token=${encodeURIComponent(token())}&action=delete&what0=${encodeURIComponent('ivr2:' + base + '.wav')}`, { signal: AbortSignal.timeout(10000) }).catch(() => {});
}
