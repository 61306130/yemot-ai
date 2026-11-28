// רץ פעם אחת כשהשרת עולה.
// הסיומת של workers.dev בחשבון Cloudflare הוחלפה (6130-ivr -> nx4v8q) כדי שלא יופיע בה 6130.
// עד שמעדכנים את PUBLIC_BASE_URL ב-Vercel - מתקנים את הכתובת כאן.
export function register() {
  const u = process.env.PUBLIC_BASE_URL || '';
  if (u.includes('.6130-ivr.workers.dev')) process.env.PUBLIC_BASE_URL = u.replace('.6130-ivr.workers.dev', '.nx4v8q.workers.dev');
}
