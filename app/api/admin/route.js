// API לאתר הניהול. כל הנתיבים (למעט login) מוגנים בסיסמה שנשלחת בכותרת x-admin-key.
// הסיסמה מוגדרת במשתנה הסביבה ADMIN_PASSWORD ב-Vercel.
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  overview, recentCalls, callMessages, listCallers, updateCaller,
  recentErrors, clearErrors, usageToday, podcastHistory, searchCallers, callerProfile } from '../../../lib/admin.js';
import { getSettings, setSettings, logError } from '../../../lib/store.js';
import { runPodcast } from '../../../lib/podcast.js';
import { getBulletin, refreshBulletin } from '../../../lib/news.js';
import {
  getConfig, getCandidates, setCandidate, clearCandidates, setOpen, setTitle, resetVotes, resetAll, getResults,
  getVoters, setMode, setJudgeScore, clearJudgeScore, getCombined, listRounds, roundDetails, liveSettings,
} from '../../../lib/voting.js';
import { say, speakToPath, previewVoice, cloudTtsUsage } from '../../../lib/voice.js';
import { runCleanup } from '../../../lib/cleanup.js';
import { warmVoting } from '../../../lib/voting-voice.js';
import { bg } from '../../../lib/bg.js';
import { geminiKeyCount, groqKeyCount, diagnose } from '../../../lib/ai.js';
import { listSystems, setSystemStatus, deleteSystem, systemsMonitor, checkSystem, checkAllSystems, refreshAllSystems, renewSystemAddress, systemUsers, SYSTEM_MENU_TEXT } from '../../../lib/systems.js';
import { hasDb as dbOn, sql } from '../../../lib/db.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const PASSWORD = process.env.ADMIN_PASSWORD || '';

function json(data, status = 200) {
  return Response.json(data, { status });
}

function eq(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function authed(request) {
  if (!PASSWORD) return false;
  const key = request.headers.get('x-admin-key') || '';
  return eq(key, PASSWORD);
}

async function body(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

// בקשה מצופה: מגיעה מה-Worker (עם המפתח הסודי שלו) ועם קוד הקישור
function viewerToken(request) {
  const t = request.headers.get('x-view-token') || '';
  const pk = request.headers.get('x-proxy-key') || '';
  return t && process.env.PROXY_SECRET && eq(pk, process.env.PROXY_SECRET) ? t : '';
}
// גם בקריאה בלבד - לא מריצים בדיקות שעולות כסף / מפעילות דברים
// systems/monitor מותר בצפייה (נתוני DB בלבד) כדי שהצופה יראה את עמוד המערכות. systems/cf חסום (קריאות Cloudflare יקרות).
const VIEW_BLOCKED = new Set(['aitest', 'systems/cf', 'viewlinks']);

async function handle(request, ctx, internal = false) {
  const path = new URL(request.url).searchParams.get('p') || '';
  const method = request.method;

  // התחברות: בודקים סיסמה בלבד
  if (path === 'login' && method === 'POST') {
    if (!PASSWORD) return json({ ok: false, error: 'ADMIN_PASSWORD לא הוגדר בשרת' }, 500);
    const { password } = await body(request);
    return eq(password, PASSWORD) ? json({ ok: true }) : json({ ok: false }, 401);
  }

  // ----- צפייה בלבד (קישור חד-פעמי מ-fixapp.site, דרך ה-Worker) -----
  const viewToken = viewerToken(request);
  if (viewToken) {
    const vl = await import('../../../lib/viewlinks.js');
    if (path === 'view-open' && method === 'POST') {
      const r = await vl.openViewLink(viewToken);
      return r ? json({ ok: true, session: r.session, until: r.until, name: r.note }) : json({ ok: false, error: 'הקישור כבר נוצל או שפג תוקפו' }, 410);
    }
    const sess = await vl.checkViewSession(viewToken, request.headers.get('x-view-key'));
    if (!sess) return json({ ok: false, error: 'זמן הצפייה הסתיים', expired: true }, 401);
    if (path === 'view-status') return json({ ok: true, until: sess.until, name: sess.note });
    if (method !== 'GET' || VIEW_BLOCKED.has(path)) return json({ ok: false, error: 'מצב צפייה בלבד - אי אפשר לשנות כלום' }, 403);
    // השמעת שירים: תגובת אודיו (לא JSON) - מעבירים כמו שהיא, בלי redact
    if (path === 'songs/audio') {
      return handle(new Request(request.url, { method: 'GET', headers: { 'x-admin-key': PASSWORD } }), ctx, true);
    }
    const res = await handle(new Request(request.url, { method: 'GET', headers: { 'x-admin-key': PASSWORD } }), ctx, true);
    let data = await res.json().catch(() => ({}));
    // בעמוד משתמשי הבוט - לא מציגים לצופה את המשתמשים המנהלים
    if (path === 'users' && data && Array.isArray(data.users)) {
      data = { ...data, users: data.users.filter((u) => !u.is_admin) };
    }
    return json(vl.redact(data), res.status);
  }

  if (!authed(request)) return json({ ok: false, error: 'לא מורשה' }, 401);

  try {
    // ----- נתונים -----
    if (path === 'viewlinks' && method === 'GET') return json({ links: await (await import('../../../lib/viewlinks.js')).listViewLinks() });
    if (path === 'viewlinks' && method === 'POST') return json(await (await import('../../../lib/viewlinks.js')).createViewLink((await body(request)).note || ''));
    if (path === 'viewlinks/revoke' && method === 'POST') {
      await (await import('../../../lib/viewlinks.js')).revokeViewLink((await body(request)).id);
      return json({ ok: true });
    }
    if (path === 'services') return json({ services: await (await import('../../../lib/entries.js')).serviceStats(Number(new URL(request.url).searchParams.get('days')) || 7) });
    if (path === 'overview') return json(await overview());
    // מי בקו עכשיו: השיחות הפעילות אצלנו, ובנוסף השיחות בקו הראשי לפי ימות (גם בשלוחות שלא עוברות דרכנו, כמו הפודקאסט)
    if (path === 'live-now' && method === 'GET') {
      const { liveNow } = await import('../../../lib/entries.js');
      const calls = await liveNow().catch(() => []);
      let yemot = null;
      if (process.env.YEMOT_TOKEN) {
        try {
          const r = await fetch('https://www.call2all.co.il/ym/api/GetIncomingCalls?' + new URLSearchParams({ token: process.env.YEMOT_TOKEN }), { signal: AbortSignal.timeout(6000) });
          const d = await r.json();
          if (d.responseStatus === 'OK') {
            const list = Array.isArray(d.calls) ? d.calls : [];
            const val = (c, ks) => { for (const k of ks) if (c?.[k] != null && c[k] !== '') return c[k]; return null; };
            yemot = {
              count: Number(d.callsCount ?? list.length) || 0,
              calls: list.slice(0, 200).map((c) => ({
                phone: String(val(c, ['callerIdNum', 'CallerIdNum', 'phone', 'callerId', 'ApiPhone', 'caller']) || ''),
                path: String(val(c, ['path', 'folder', 'extension', 'ivrPath', 'currentPath', 'ext']) || ''),
                seconds: Number(val(c, ['duration', 'callDuration', 'seconds', 'time'])) || null,
                did: String(val(c, ['did', 'DID', 'dnis']) || ''),
              })),
            };
          }
        } catch {}
      }
      return json({ calls, yemot, at: new Date().toISOString() });
    }
    if (path === 'pulse') { const { pulse } = await import('../../../lib/admin.js'); return json(await pulse()); }
    if (path === 'systems' && method === 'GET') return json({ systems: await listSystems() });
    if (path === 'systems/users' && method === 'GET') return json({ users: await systemUsers(new URL(request.url).searchParams.get('did')) });
    if (path === 'reminders' && method === 'GET') { const R = await import('../../../lib/reminders.js'); return json({ reminders: await R.allActive() }); }
    if (path === 'reminders/cancel' && method === 'POST') { const R = await import('../../../lib/reminders.js'); const { id } = await body(request); return json({ ok: (await R.cancelById(id)) > 0 }); }
    if (path === 'reminders/block' && method === 'POST') { const R = await import('../../../lib/reminders.js'); const { phone, blocked } = await body(request); await R.setReminderBlocked(phone, !!blocked); return json({ ok: true }); }
    if (path === 'blocked' && method === 'GET') { const B = await import('../../../lib/blocked.js'); return json({ blocked: await B.listBlocked(200) }); }
    if (path === 'blocked/delete' && method === 'POST') { const B = await import('../../../lib/blocked.js'); const { id } = await body(request); await B.deleteBlocked(id); return json({ ok: true }); }
    if (path === 'blocked/audio' && method === 'GET') {
      const B = await import('../../../lib/blocked.js');
      const ref = await B.blockedAudioRef(new URL(request.url).searchParams.get('id')).catch(() => null);
      if (!ref) return json({ ok: false, error: 'אין הקלטה' }, 404);
      const { sql } = await import('../../../lib/db.js');
      const [did, fpath] = String(ref).split('|');
      const main = String(process.env.YEMOT_TOKEN || '');
      let tok = main.split(':')[0] === did ? main : '';
      if (!tok) { const [s] = await sql`select password from systems where did = ${did}`.catch(() => []); if (s?.password) tok = `${did}:${s.password}`; }
      if (!tok) return json({ ok: false, error: 'אין גישה למערכת' }, 404);
      const yr = await fetch(`https://www.call2all.co.il/ym/api/DownloadFile?token=${encodeURIComponent(tok)}&path=${encodeURIComponent('ivr2:' + fpath)}`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!yr || !yr.ok || /json/.test(yr.headers.get('content-type') || '')) return json({ ok: false, error: 'ההקלטה כבר לא נמצאת בימות' }, 404);
      return new Response(yr.body, { headers: { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' } });
    }
    if (path === 'systems/status' && method === 'POST') {
      const { did, status } = await body(request);
      await setSystemStatus(String(did), status);
      return json({ ok: true });
    }
    if (path === 'systems/monitor' && method === 'GET') return json(await systemsMonitor());
    if (path === 'systems/live' && method === 'GET') {
      const { systemLive } = await import('../../../lib/systems.js');
      return json(await systemLive(String(new URL(request.url).searchParams.get('did') || '')));
    }
    if (path === 'systems/refresh' && method === 'POST') {
      const { did } = await body(request);
      const { refreshSystem } = await import('../../../lib/systems.js');
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      return json(await refreshSystem(String(did), { baseUrl, speakMenu: speakToPath }));
    }
    if (path === 'systems/restore' && method === 'POST') {
      const { did, part } = await body(request);
      const { restorePart } = await import('../../../lib/systems.js');
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      return json(await restorePart(String(did), String(part), { baseUrl }));
    }
    if (path === 'systems/rotate-password' && method === 'POST') {
      const { did } = await body(request);
      const { rotateSystemPassword } = await import('../../../lib/systems.js');
      const r = await rotateSystemPassword(String(did), 8);
      return json({ ok: true, newPw: r.newPw });
    }
    if (path === 'systems/services' && method === 'POST') {
      const { did, off } = await body(request);
      const { setSystemServices } = await import('../../../lib/systems.js');
      return json({ ok: true, off: await setSystemServices(String(did), Array.isArray(off) ? off : []) });
    }
    if (path === 'systems/note' && method === 'POST') {
      const { did, note } = await body(request);
      const { setSystemNote } = await import('../../../lib/systems.js');
      await setSystemNote(String(did), note);
      return json({ ok: true });
    }
    // הודעה לבעל המערכת: בוטי יגיד לו אותה בשיחה הבאה שלו
    if (path === 'systems/message-owner' && method === 'POST') {
      const { did, text } = await body(request);
      const [s] = await sql`select owner_phone from systems where did = ${String(did)}`;
      if (!s?.owner_phone) return json({ error: 'לבעל המערכת אין מספר מזוהה' }, 400);
      if (!String(text || '').trim()) return json({ error: 'חסר טקסט' }, 400);
      const { addNotice } = await import('../../../lib/notices.js');
      const r = await addNotice({ kind: 'say', target: s.owner_phone, text: String(text).trim(), once: true, label: `לבעל מערכת ${did}` });
      return json({ ok: true, id: r.id, phone: s.owner_phone });
    }
    if (path === 'systems/check' && method === 'POST') {
      const { did } = await body(request);
      return json(did ? await checkSystem(String(did)) : { results: await checkAllSystems({ limit: 40 }) });
    }
    if (path === 'systems/refresh-all' && method === 'POST') {
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      return json(await refreshAllSystems({ baseUrl, speakMenu: speakToPath, limit: 30 }));
    }
    if (path === 'systems/renew' && method === 'POST') {
      const { did } = await body(request);
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      return json(await renewSystemAddress(String(did), { baseUrl, speakMenu: speakToPath }));
    }
    if (path === 'systems/domains' && method === 'GET') {
      const { domainsStatus } = await import('../../../lib/systems.js');
      return json({ domains: await domainsStatus() });
    }
    if (path === 'systems/domains/move' && method === 'POST') {
      const { moveOffDomain } = await import('../../../lib/systems.js');
      const { domain } = await body(request);
      const st = await getSettings();
      const off = new Set(Array.isArray(st['systems.domainsOff']) ? st['systems.domainsOff'] : []);
      if (domain !== 'kav') { off.add(domain); await setSettings({ 'systems.domainsOff': [...off] }); }
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      return json({ results: await moveOffDomain(domain, { baseUrl }) });
    }
    if (path === 'systems/domains/toggle' && method === 'POST') {
      const { domain, on } = await body(request);
      const st = await getSettings();
      const off = new Set(Array.isArray(st['systems.domainsOff']) ? st['systems.domainsOff'] : []);
      if (on) off.delete(domain); else off.add(domain);
      await setSettings({ 'systems.domainsOff': [...off] });
      return json({ ok: true });
    }
    if (path === 'systems/domains/setup' && method === 'POST') {
      const { setupDomains } = await import('../../../lib/cfworkers.js');
      const { DEFAULT_DOMAINS } = await import('../../../lib/systems.js');
      const st = await getSettings();
      return json({ report: await setupDomains(Array.isArray(st['systems.domains']) ? st['systems.domains'] : DEFAULT_DOMAINS) });
    }
    if (path === 'systems/domains/hidemain' && method === 'POST') {
      const { hideMainLinks } = await import('../../../lib/systems.js');
      return json({ results: await hideMainLinks() });
    }
    if (path === 'systems/domains/assign' && method === 'POST') {
      const { assignHostsAll } = await import('../../../lib/systems.js');
      const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
      return json({ results: await assignHostsAll({ baseUrl }) });
    }
    if (path === 'systems/cf' && method === 'GET') {
      const { cfAccounts, cfEnabled } = await import('../../../lib/cfworkers.js');
      const accs = cfEnabled ? await cfAccounts(true).catch((e) => ({ error: e.message })) : [];
      return json({ enabled: cfEnabled, accounts: Array.isArray(accs) ? accs.map(({ token, ...a }) => a) : [], error: accs.error });
    }
    if (path === 'systems/delete' && method === 'POST') {
      await deleteSystem(String((await body(request)).did));
      return json({ ok: true });
    }
    // הסרת מערכת (שחזור לבעלים / מחיקה) - מחזיר סיסמה מקורית, מוחק שלוחות בוטי ו-Worker, ושומר בארכיון
    if (path === 'systems/offboard' && method === 'POST') {
      const { archiveSystem } = await import('../../../lib/systems.js');
      const b = await body(request);
      const kind = b.kind === 'restored' ? 'restored' : 'removed';
      return json({ report: await archiveSystem(String(b.did), kind) });
    }
    // עדכון הסיסמה השמורה של מערכת (סנכרון עם ימות)
    if (path === 'systems/password' && method === 'POST') {
      const { updateSystemPassword } = await import('../../../lib/systems.js');
      const b = await body(request);
      return json(await updateSystemPassword(String(b.did), String(b.password || '')));
    }
    // ארכיון המערכות שהוסרו
    if (path === 'systems/deleted' && method === 'GET') {
      const { listDeletedSystems } = await import('../../../lib/systems.js');
      return json({ systems: await listDeletedSystems() });
    }
    // הגדרת שלוחת העברה אוטומטית (99) בקו הראשי ובכל המערכות - לפתיחת מערכת חדשה
    if (path === 'systems/routing' && method === 'POST') {
      const { setupRoutingEverywhere } = await import('../../../lib/systems.js');
      return json(await setupRoutingEverywhere());
    }
    // סיווג מחדש של מערכת (embed / full)
    if (path === 'systems/kind' && method === 'POST') {
      const { setSystemKind } = await import('../../../lib/systems.js');
      const b = await body(request);
      return json(await setSystemKind(String(b.did), String(b.kind)));
    }
    // צינתוקים/תזכורות: רשימת כל הבקשות + הרשומים
    if (path === 'tz/list' && method === 'GET') {
      const { allActive, listRegistered } = await import('../../../lib/reminders.js');
      const [reminders, registered] = await Promise.all([allActive().catch(() => []), listRegistered().catch(() => [])]);
      return json({ reminders, registered });
    }
    // ביטול תזכורת
    if (path === 'tz/cancel' && method === 'POST') {
      const { cancelById } = await import('../../../lib/reminders.js');
      return json({ ok: (await cancelById((await body(request)).id)) > 0 });
    }
    // הפעלת צינתוק ידנית למספר
    if (path === 'tz/send' && method === 'POST') {
      const { sendManual } = await import('../../../lib/reminders.js');
      return json(await sendManual(String((await body(request)).phone || '')));
    }
    // הפעלת צינתוק למספרים רבים (רשימה, או 'all' לכל הרשומים)
    if (path === 'tz/send-bulk' && method === 'POST') {
      const { sendManualMany } = await import('../../../lib/reminders.js');
      const b = await body(request);
      return json(await sendManualMany(b.all ? 'all' : (b.phones || [])));
    }
    if (path === 'users' && method === 'GET') {
      const u = new URL(request.url);
      const phone = u.searchParams.get('phone');
      if (phone) {
        const { nameHistory, nameBadOf } = await import('../../../lib/names.js');
        const prof = await callerProfile(phone);
        const { listGrants, bonusToday } = await import('../../../lib/grants.js');
        const { referralStats } = await import('../../../lib/referrals.js');
        const refs = await referralStats(phone).catch(() => null);
        const invitedList = await sql`select r.new_phone as phone, coalesce(c.name, '') as name, r.at from referrals r left join callers c on c.phone = r.new_phone where r.ref_phone = ${phone} order by r.at desc limit 30`.catch(() => []);
        const invitedByName = refs?.invitedBy ? (await sql`select name from callers where phone = ${refs.invitedBy}`.catch(() => []))[0]?.name || '' : '';
        const { nameRecordings } = await import('../../../lib/names.js');
        const profileData = await (await import('../../../lib/profiles.js')).getProfile(phone).catch(() => null);
        return json({ profile: prof && { ...prof, caller: { ...prof.caller, name_bad: await nameBadOf(phone).catch(() => false) }, names: await nameHistory(phone).catch(() => []),
          nameRecs: await nameRecordings(phone).catch(() => []),
          grants: await listGrants(phone).catch(() => []), bonus: await bonusToday(phone).catch(() => ({ daily: 0, pool: 0 })),
          profileData,
          referral: refs && { ...refs, invitedByName, invitedList } } });
      }
      const { callerCounts } = await import('../../../lib/admin.js');
      return json({ users: await searchCallers(u.searchParams.get('q') || '', 60, u.searchParams.get('f') || 'all', u.searchParams.get('s') || 'recent'), counts: await callerCounts() });
    }
    if (path === 'calls') {
      const u = new URL(request.url);
      const id = u.searchParams.get('id');
      if (id) return json({ messages: await callMessages(id) });
      return json({ calls: await recentCalls(60) });
    }
    // עריכת פרופיל מאזין (מגדר, גיל, עיר, קטגוריות, הערה, מחיקת נתון)
    if (path === 'profiles/set' && method === 'POST') {
      const { adminSetProfile } = await import('../../../lib/profiles.js');
      const { phone, ...patch } = await body(request);
      if (!phone) return json({ ok: false, error: 'חסר טלפון' }, 400);
      return json({ ok: true, profile: await adminSetProfile(String(phone), patch) });
    }
    // סטטיסטיקות וסינון לפי גיל/מגדר/קטגוריה
    if (path === 'profiles/stats' && method === 'GET') {
      const { profileStats } = await import('../../../lib/profiles.js');
      const u = new URL(request.url);
      return json(await profileStats({
        gender: u.searchParams.get('gender') || null,
        ageMin: u.searchParams.get('ageMin'), ageMax: u.searchParams.get('ageMax'),
        interest: u.searchParams.get('interest') || null,
      }));
    }
    // ייצוא: מי שמתקשר רק דרך קו מסוים (main או מספר מערכת)
    if (path === 'callers/by-line' && method === 'GET') {
      const { callersByLine } = await import('../../../lib/admin.js');
      return json({ callers: await callersByLine(new URL(request.url).searchParams.get('line') || 'main') });
    }
    if (path === 'callers' && method === 'GET') return json({ callers: await listCallers() });
    if (path === 'callers' && method === 'POST') {
      const { phone, ...fields } = await body(request);
      await updateCaller(phone, fields);
      return json({ ok: true });
    }
    if (path === 'cleanup' && method === 'GET') return json({ last: (await getSettings())['cleanup.last'] || null });
    if (path === 'cleanup/run' && method === 'POST') return json({ report: await runCleanup() });
    if (path === 'errors' && method === 'GET') {
      // יומן הסינון בנפרד, כדי ששגיאות רבות לא ידחקו אותו החוצה
      const fl = await sql`select source, message, created_at from error_log where source in ('filter', 'filter-ok') order by created_at desc limit 300`.catch(() => []);
      const rest = (await recentErrors()).filter((x) => !['filter', 'filter-ok'].includes(x.source));
      return json({ errors: [...rest, ...fl] });
    }
    // "חסימה שגויה": השאלה נכנסת לרשימת הדוגמאות המותרות, והפסילה של המתקשר מהיום מתבטלת
    if (path === 'filter/allow' && method === 'GET') {
      const st = await getSettings();
      return json({ allow: Array.isArray(st['bot.filterAllow']) ? st['bot.filterAllow'] : [] });
    }
    if (path === 'filter/allow' && method === 'POST') {
      const { message, text: t0, remove } = await body(request);
      const st = await getSettings();
      let list = Array.isArray(st['bot.filterAllow']) ? st['bot.filterAllow'] : [];
      if (remove != null) {
        list = list.filter((x) => x !== remove);
        await setSettings({ 'bot.filterAllow': list });
        return json({ ok: true, allow: list });
      }
      const parts = String(message || '').split(' · ');
      const pi = parts.findIndex((x) => /^(0\d{8,9}|hidden.*|\d{9,12})$/.test(x.trim()));
      const phone = pi >= 0 ? parts[pi].trim() : '';
      const q = String(t0 || (pi >= 0 ? parts.slice(pi + 1).join(' · ') : parts.slice(-1)[0]) || '').trim().slice(0, 160);
      if (!q) return json({ error: 'לא נמצאה שאלה ברשומה' }, 400);
      list = [...list.filter((x) => x !== q), q].slice(-40);
      await setSettings({ 'bot.filterAllow': list });
      let unstruck = false;
      if (/^0\d{8,9}$/.test(phone) && !/בלי פסילה/.test(message)) {
        const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
        const r = await sql`update filter_strikes set n = greatest(n - 1, 0) where phone = ${phone} and day = ${day} returning n`.catch(() => []);
        unstruck = r.length > 0;
      }
      await logError('filter-ok', `סומן כחסימה שגויה באתר · ${phone || 'לא ידוע'} · ${q}`);
      return json({ ok: true, q, phone, unstruck, allow: list });
    }
    // קו השירים: מתווך לשרת של קו השירים. המפתח נשאר בשרת (SONGS_API_KEY) ולא מגיע לדפדפן.
    // רק נתיבים מוגדרים: סיכום, מספרים מורשים (צפייה ועריכה) וספריית השירים
    if (path.startsWith('songs/')) {
      const base = String(process.env.SONGS_API_URL || '').trim().replace(/\/+$/, '');
      const key = String(process.env.SONGS_API_KEY || '').trim();
      if (!base || !key) return json({ ok: false, error: 'חסרים SONGS_API_URL או SONGS_API_KEY ב-Vercel' }, 400);
      const sub = path.slice(6);
      // השמעת שיר באתר: הקובץ נמשך מימות (מערכת קו השירים) ומוזרם לדפדפן
      if (sub === 'audio' && method === 'GET') {
        const file = String(new URL(request.url).searchParams.get('file') || '');
        if (!/^\d{1,6}$/.test(file)) return json({ ok: false, error: 'מספר קובץ לא תקין' }, 400);
        const ov = await fetch(`${base}/api/admin/overview`, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(20000) }).then((r) => r.json()).catch(() => ({}));
        const folder = String(process.env.SONGS_YEMOT_FOLDER || ov?.settings?.folder || '9').replace(/^\/+|\/+$/g, '');
        const tok = String(process.env.SONGS_YEMOT_TOKEN || process.env.YEMOT_TOKEN || '').trim();
        const yr = await fetch(`https://www.call2all.co.il/ym/api/DownloadFile?token=${encodeURIComponent(tok)}&path=${encodeURIComponent(`ivr2:/${folder}/${file}.wav`)}`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
        if (!yr || !yr.ok || /json/.test(yr.headers.get('content-type') || '')) {
          const t = yr ? await yr.text().catch(() => '') : '';
          return json({ ok: false, error: `הקובץ לא נמצא בימות (${folder}/${file}.wav). אם קו השירים במערכת ימות אחרת - הוסיפו SONGS_YEMOT_TOKEN ב-Vercel. ${t.slice(0, 120)}` }, 404);
        }
        return new Response(yr.body, { headers: { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' } });
      }
      const allowed = { 'GET overview': 1, 'GET phones': 1, 'POST phones': 1, 'GET songs': 1 };
      if (!allowed[`${method} ${sub}`]) return json({ ok: false, error: 'נתיב לא נתמך' }, 404);
      const qs = new URL(request.url).searchParams;
      const fwd = new URLSearchParams();
      if (sub === 'songs') { if (qs.get('q')) fwd.set('q', qs.get('q').slice(0, 80)); fwd.set('limit', String(Math.min(500, Number(qs.get('limit')) || 200))); }
      const url = `${base}/api/admin/${sub}${fwd.toString() ? '?' + fwd : ''}`;
      let r;
      try {
        r = await fetch(url, {
          method, signal: AbortSignal.timeout(25000),
          headers: { 'x-api-key': key, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) },
          ...(method === 'POST' ? { body: JSON.stringify(await body(request)) } : {}),
        });
      } catch (e) { return json({ ok: false, error: 'שרת קו השירים לא עונה (אולי מתעורר משינה - נסו שוב בעוד חצי דקה)' }, 502); }
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) return json({ ok: false, error: 'המפתח לא תואם: SONGS_API_KEY צריך להיות זהה ל-ADMIN_API_KEY בשרת של קו השירים' }, 502);
      if (!r.ok) return json({ ok: false, error: data.error || `שגיאה ${r.status} משרת קו השירים` }, r.status >= 500 ? 502 : r.status);
      // לא מעבירים לדפדפן מידע טכני על עקיפת חסימות ועל הפודקאסט
      if (sub === 'overview') { delete data.youtube; delete data.podcast; }
      return json({ ok: true, ...data });
    }
    if (path === 'ai/questions' && method === 'GET') {
      const { hasDb, sql } = await import('../../../lib/db.js');
      const rows = hasDb ? await sql`select distinct on (text) text, created_at from messages where role = 'user' and length(text) between 8 and 300
        and created_at > now() - interval '14 days' order by text, created_at desc` : [];
      // בלי בקשות תזכורת: בשיחה אמיתית בוטי מטפל בהן בעצמו ולא שולח ל-AI
      const { TRIGGER } = await import('../../../lib/reminder-bot.js');
      const pick = rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).filter((r) => !TRIGGER.test(r.text)).slice(0, 2).map((r) => r.text);
      const { mistralOn, githubOn, nvidiaOn } = await import('../../../lib/ai.js');
      return json({ questions: pick, mistral: mistralOn || githubOn || nvidiaOn });
    }
    if (path === 'ai/nvidia-models' && method === 'GET') {
      const key = String(process.env.NVIDIA_API_KEY || '').trim();
      if (!key) return json({ ok: false, error: 'אין NVIDIA_API_KEY' }, 400);
      const r = await fetch('https://integrate.api.nvidia.com/v1/models', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10000) }).then((x) => x.json()).catch(() => ({}));
      const st = await getSettings();
      return json({ ok: true, chosen: st['ai.nvidiaModels'] || [], models: (r.data || []).map((m) => m.id).filter((id) => !/translate|decider|embed|rerank|guard|safety|reward|parse|ocr|asr|tts|clip|detector|cosmos|synthetic/i.test(id)).sort() });
    }
    if (path === 'ai/nvidia-models' && method === 'POST') {
      const { models } = await body(request);
      await setSettings({ 'ai.nvidiaModels': (Array.isArray(models) ? models : []).map(String).slice(0, 3) });
      return json({ ok: true });
    }
    if (path === 'ai/compare' && method === 'POST') {
      const { q } = await body(request);
      const { compareOne } = await import('../../../lib/ai.js');
      const { SYSTEM_PROMPT } = await import('../yemot/route.js');
      return json(await compareOne(SYSTEM_PROMPT, String(q || '').slice(0, 400)));
    }
    // השמעת ההקלטה של שאלה מאתר הניהול: הקובץ נמשך מימות (מהמערכת שממנה התקשרו) ומוזרם
    // הודעות להנהלה (שלוחה 0)
    if (path === 'inbox' && method === 'GET') {
      const ib = await import('../../../lib/inbox.js');
      return json({ messages: await ib.listInbox({ limit: 200 }), counts: await ib.inboxCounts() });
    }
    if (path === 'inbox/audio' && method === 'GET') {
      const ib = await import('../../../lib/inbox.js');
      const id = new URL(request.url).searchParams.get('id');
      const a = await ib.inboxAudio(id).catch(() => null);
      if (!a) return json({ ok: false, error: 'ההודעה לא נמצאה' }, 404);
      await ib.markInbox(id, true).catch(() => {}); // נשמעה
      const h = { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' };
      return new Response(a.stream || a.wav, { headers: h });
    }
    if (path === 'inbox/mark' && method === 'POST') {
      const { id, heard, remove } = await body(request);
      const ib = await import('../../../lib/inbox.js');
      if (remove) await ib.deleteInbox(id); else await ib.markInbox(id, heard !== false);
      return json({ ok: true });
    }
    // פעולות מהירות על המאזין ששלח הודעה
    if (path === 'inbox/action' && method === 'POST') {
      const { phone, action, text } = await body(request);
      if (!/^0\d{8,9}$/.test(String(phone || ''))) return json({ error: 'אין מספר מזוהה' }, 400);
      const { updateCaller } = await import('../../../lib/admin.js');
      const { grantQuestions } = await import('../../../lib/grants.js');
      const dayIL = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      let msg = 'בוצע';
      if (action === 'q10today') { await grantQuestions({ phone, amount: 10, kind: 'daily', days: 1, note: 'מהודעת הנהלה' }); msg = 'נוספו 10 שאלות להיום'; }
      else if (action === 'q20week') { await grantQuestions({ phone, amount: 20, kind: 'daily', days: 7, note: 'מהודעת הנהלה' }); msg = 'נוספו 20 שאלות ביום לשבוע'; }
      else if (action === 'pack20') { await grantQuestions({ phone, amount: 20, kind: 'once', days: 0, note: 'מהודעת הנהלה' }); msg = 'נוספה חבילה של 20 שאלות'; }
      else if (action === 'reduce') { const { callerProfile } = await import('../../../lib/admin.js'); const pr = await callerProfile(phone).catch(() => null); const cur = pr?.caller?.daily_limit; const base = cur != null ? cur : 40; await updateCaller(phone, { daily_limit: Math.max(0, base - 10) }); msg = `המגבלה היומית הורדה ל-${Math.max(0, base - 10)}`; }
      else if (action === 'block') { await updateCaller(phone, { blocked: true }); msg = 'המאזין נחסם'; }
      else if (action === 'unblock') { await updateCaller(phone, { blocked: false }); msg = 'חסימת המאזין בוטלה'; }
      else if (action === 'liftstrikes') { await sql`delete from filter_strikes where phone = ${phone} and day = ${dayIL}`.catch(() => {}); msg = 'החסימה היומית שוחררה'; }
      else if (action === 'reply') {
        const t = String(text || '').trim(); if (!t) return json({ error: 'חסר טקסט' }, 400);
        const { addNotice } = await import('../../../lib/notices.js');
        await addNotice({ kind: 'say', target: phone, text: `הודעה מהנהלת בוטי: ${t}`, once: true, hours: 336, label: 'תגובה להודעה' });
        msg = 'ההודעה תושמע למאזין בשיחה הבאה שלו';
      } else return json({ error: 'פעולה לא מוכרת' }, 400);
      return json({ ok: true, msg });
    }
    if (path === 'users/name-audio' && method === 'GET') {
      const { nameRecordingWav } = await import('../../../lib/names.js');
      const a = await nameRecordingWav(new URL(request.url).searchParams.get('id')).catch(() => null);
      if (!a) return json({ ok: false, error: 'ההקלטה לא נמצאה' }, 404);
      return new Response(a.stream || a.wav, { headers: { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' } });
    }
    if (path === 'users/audio' && method === 'GET') {
      const id = Number(new URL(request.url).searchParams.get('id'));
      const { hasDb, sql } = await import('../../../lib/db.js');
      const [m] = hasDb && id ? await sql`select audio from messages where id = ${id}` : [];
      if (!m?.audio) return json({ ok: false, error: 'אין הקלטה לשאלה הזו' }, 404);
      const [did, fpath] = String(m.audio).split('|');
      const main = String(process.env.YEMOT_TOKEN || '');
      let tok = main.split(':')[0] === did ? main : '';
      if (!tok) { const [s] = await sql`select password from systems where did = ${did}`.catch(() => []); if (s?.password) tok = `${did}:${s.password}`; }
      if (!tok) return json({ ok: false, error: 'אין גישה למערכת שממנה התקשרו' }, 404);
      const yr = await fetch(`https://www.call2all.co.il/ym/api/DownloadFile?token=${encodeURIComponent(tok)}&path=${encodeURIComponent('ivr2:' + fpath)}`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
      if (!yr || !yr.ok || /json/.test(yr.headers.get('content-type') || '')) return json({ ok: false, error: 'ההקלטה כבר לא נמצאת בימות' }, 404);
      return new Response(yr.body, { headers: { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=3600' } });
    }
    // שאלות נוספות זמניות למשתמש
    if (path === 'users/grant' && method === 'POST') {
      const { phone, kind, amount, days, note, tell } = await body(request);
      const { grantQuestions, grantText } = await import('../../../lib/grants.js');
      const g = await grantQuestions({ phone, kind, amount, days, note });
      if (tell) {
        const { addNotice } = await import('../../../lib/notices.js');
        const t = kind === 'once' ? `קיבלתם מתנה: עוד ${g.amount} שאלות לבוטי, מעבר למגבלה היומית.`
          : Number(days) === 1 ? `קיבלתם מתנה: עוד ${g.amount} שאלות לבוטי היום.` : `קיבלתם מתנה: עוד ${g.amount} שאלות לבוטי בכל יום, ב-${days} הימים הקרובים.`;
        await addNotice({ kind: 'say', target: g.phone, text: t, once: true, hours: 24 * Math.max(1, Number(days) || 7), label: 'שאלות במתנה' }).catch(() => {});
      }
      return json({ ok: true, grant: g, text: grantText({ kind, amount: g.amount, days }) });
    }
    if (path === 'users/grant/cancel' && method === 'POST') {
      const { id } = await body(request);
      const { cancelGrant } = await import('../../../lib/grants.js');
      await cancelGrant(id);
      return json({ ok: true });
    }
    // חבר מביא חבר: סיכום, הממליצים המובילים, ההצטרפויות האחרונות, וגרף של 30 יום
    if (path === 'referrals' && method === 'GET') {
      const { REF_BONUS } = await import('../../../lib/referrals.js');
      await sql`create table if not exists referrals (new_phone text primary key, ref_phone text not null, at timestamptz not null default now())`.catch(() => {});
      await sql`create table if not exists ref_bonus (phone text primary key, until timestamptz not null)`.catch(() => {});
      const [t] = await sql`select count(*)::int as total,
          count(*) filter (where at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem')::int as today,
          count(*) filter (where at > now() - interval '7 days')::int as week,
          count(*) filter (where at > now() - interval '30 days')::int as month,
          count(distinct ref_phone)::int as referrers from referrals`;
      const [b] = await sql`select count(*)::int as n from ref_bonus where until > now()`;
      const top = await sql`select r.ref_phone as phone, coalesce(c.name, '') as name, count(*)::int as n, max(r.at) as last,
          (select until from ref_bonus b where b.phone = r.ref_phone) as bonus_until
        from referrals r left join callers c on c.phone = r.ref_phone group by 1, 2 order by 3 desc, 4 desc limit 15`;
      const recent = await sql`select r.new_phone, coalesce(cn.name, '') as new_name, r.ref_phone, coalesce(cr.name, '') as ref_name, r.at,
          (select count(*)::int from messages m where m.phone = r.new_phone and m.role = 'user') as questions,
          cn.last_call_at
        from referrals r left join callers cn on cn.phone = r.new_phone left join callers cr on cr.phone = r.ref_phone order by r.at desc limit 40`;
      const days = await sql`select to_char(at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day, count(*)::int as n from referrals
        where at > now() - interval '30 days' group by 1 order by 1`;
      // כמה מהמצטרפים המשיכו להתקשר (חזרו אחרי היום שבו הצטרפו)
      const [act] = await sql`select count(*) filter (where c.last_call_at > r.at + interval '1 day')::int as returned from referrals r join callers c on c.phone = r.new_phone`;
      return json({ totals: { ...t, activeBonuses: b.n, returned: act?.returned || 0, bonus: REF_BONUS }, top, recent, days });
    }
    if (path === 'users/name-bad' && method === 'POST') {
      const b = await body(request);
      const { markNameBad } = await import('../../../lib/names.js');
      await markNameBad(String(b.phone || ''), b.on !== false);
      return json({ ok: true });
    }
    if (path === 'notices/update' && method === 'POST') { const N = await import('../../../lib/notices.js'); const b = await body(request); return json(await N.updateNotice(b.id, b)); }
    if (path === 'notices') {
      const N = await import('../../../lib/notices.js');
      if (method === 'GET') return json({ notices: await N.listNotices() });
      if (method === 'POST') return json({ notice: await N.addNotice(await body(request)) });

      if (method === 'DELETE') return json(await N.deleteNotice(new URL(request.url).searchParams.get('id')));
    }
    if (path === 'errors' && method === 'DELETE') {
      await clearErrors();
      return json({ ok: true });
    }
    if (path === 'usage') return json({ usage: await usageToday(), geminiKeys: geminiKeyCount, groq: groqKeyCount, tts: await cloudTtsUsage().catch(() => null) });
    if (path === 'aitest') return json(await diagnose());

    // ----- הגדרות -----
    if (path === 'settings' && method === 'GET') return json({ settings: await getSettings() });
    if (path === 'settings' && method === 'POST') {
      await setSettings(await body(request));
      return json({ ok: true, settings: await getSettings() });
    }

    // ----- טקסטים של התפריטים (לתצוגה והעתקה בלשונית תפריט האתר) -----
    if (path === 'menu/texts' && method === 'GET') {
      const s = await getSettings().catch(() => ({}));
      return json({
        main: s['menu.text'] || '',
        system: s['systems.menuText'] || SYSTEM_MENU_TEXT,
        path: s['menu.path'] || '/M1000',
        customAudio: s['menu.customAudio'] !== false, // true = הודעה מוקלטת ידנית (ברירת מחדל)
      });
    }
    // שמירת טקסט התפריט הראשי (בלי להפיק אודיו - רק הטקסט לעיון/העתקה)
    if (path === 'menu/texts' && method === 'POST') {
      const b = await body(request);
      const patch = {};
      if (typeof b.main === 'string') patch['menu.text'] = b.main.trim();
      if (typeof b.system === 'string') patch['systems.menuText'] = b.system.trim();
      if (Object.keys(patch).length) await setSettings(patch);
      return json({ ok: true });
    }

    // ----- העלאת קובץ קול לתפריט (הקלטה של המשתמש) -----
    if (path === 'menu/audio' && method === 'POST') {
      const fd = await request.formData().catch(() => null);
      const file = fd && fd.get('file');
      const scope = (fd && String(fd.get('scope') || 'main')) || 'main'; // main | all
      if (!file || typeof file.arrayBuffer !== 'function') return json({ error: 'לא נשלח קובץ קול' }, 400);
      const buf = Buffer.from(await file.arrayBuffer());
      if (!buf.length) return json({ error: 'הקובץ ריק' }, 400);
      if (buf.length > 15 * 1024 * 1024) return json({ error: 'הקובץ גדול מדי (מקסימום 15 מגהבייט)' }, 400);
      const s = await getSettings().catch(() => ({}));
      const menuPath = 'ivr2:' + String(s['menu.path'] || '/M1000').replace(/^ivr2:/, '') + '.wav';
      const mime = file.type || 'audio/wav';
      const uploadWav = async (token) => {
        const form = new FormData();
        form.append('token', token);
        form.append('path', menuPath);
        form.append('convertAudio', '1'); // ימות ממירה לבד לפורמט שלה
        form.append('file', new Blob([buf], { type: mime }), 'menu.wav');
        const r = await fetch('https://www.call2all.co.il/ym/api/UploadFile', { method: 'POST', body: form, signal: AbortSignal.timeout(45000) })
          .then((x) => x.json()).catch((e) => ({ responseStatus: 'ERROR', message: String(e.message) }));
        if (r.responseStatus === 'OK') {
          // מוחקים את קובץ ה-TTS הישן כדי שהקלטת הקול תגבר
          await fetch('https://www.call2all.co.il/ym/api/FileAction', {
            method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ token, action: 'delete', what0: menuPath.replace(/\.wav$/, '.tts') }),
          }).catch(() => {});
        }
        return r;
      };
      const mainToken = process.env.YEMOT_TOKEN;
      const out = { main: null, systems: null };
      const doMain = scope === 'main' || scope === 'all';
      const doSystems = scope === 'systems' || scope === 'all';
      if (doMain) {
        if (!mainToken) return json({ error: 'אין טוקן ראשי מוגדר' }, 500);
        const r = await uploadWav(mainToken);
        out.main = r.responseStatus === 'OK' ? 'ok' : (r.message || 'כשל');
      }
      if (doSystems && dbOn) {
        const rows = await sql`select did, password from systems where status = 'active' and coalesce(kind,'full') = 'full'`.catch(() => []);
        let ok = 0, fail = 0;
        for (const row of rows) {
          const rr = await uploadWav(`${row.did}:${row.password}`).catch(() => ({ responseStatus: 'ERROR' }));
          if (rr.responseStatus === 'OK') ok++; else fail++;
        }
        out.systems = { ok, fail, total: rows.length };
      }
      // מסמנים שיש הקלטה מותאמת (רק אם נגענו בקו הראשי)
      if (doMain && out.main === 'ok') await setSettings({ 'menu.customAudio': true }).catch(() => {});
      const ok = (!doMain || out.main === 'ok') && (!doSystems || !!out.systems);
      return json({ ok, ...out });
    }

    // ----- תפריט ראשי (יצירת קובץ קול) -----
    // יצירה מחדש של כל ההודעות בקול הנוכחי: step=cache (בסבבים, עד left=0), אחר כך step=menus
    if (path === 'voice/regen' && method === 'POST') {
      const { step, before } = await body(request);
      if (step === 'menus') {
        const st = await getSettings();
        const main = st['menu.text'] ? await speakToPath(st['menu.text'], st['menu.path'] || '/M1000').catch((e) => ({ error: e.message })) : null;
        const baseUrl = process.env.PUBLIC_BASE_URL || new URL(request.url).origin;
        const systems = await refreshAllSystems({ baseUrl, speakMenu: speakToPath, limit: 30 });
        return json({ main, systems });
      }
      const { regenAll } = await import('../../../lib/voice.js');
      return json(await regenAll({ budgetMs: 45000, before: before || null }));
    }
    if (path === 'menu/publish' && method === 'POST') return json({ ok: false, error: 'הודעת התפריט היא קובץ מוקלט, ואי אפשר להחליף אותה מהאתר' }, 403);
    if (path === 'menu/publish-disabled' && method === 'POST') {
      const s = await getSettings();
      const text = (await body(request)).text || s['menu.text'];
      if (!text) return json({ ok: false, error: 'אין טקסט לתפריט' }, 400);
      await setSettings({ 'menu.text': text });
      const result = await speakToPath(text, s['menu.path'] || '/M1000', undefined, { force: true });
      await setSettings({ 'menu.customAudio': false }); // פרסום מהאתר מחליף את ההודעה המוקלטת
      return json({ ok: true, yemot: result });
    }

    // ----- פודקאסט -----
    if (path === 'podcast' && method === 'GET') return json({ history: await podcastHistory() });
    if (path === 'podcast/run' && method === 'POST') {
      const result = await runPodcast({ force: !!(await body(request)).force });
      return json(result);
    }

    // ----- חדשות -----
    if (path === 'news' && method === 'GET') {
      const b = await getBulletin({ build: false }).catch(() => null);
      return json({ bulletin: b });
    }
    if (path === 'news/refresh' && method === 'POST') {
      const b = await refreshBulletin(); // תמיד מהדורה חדשה, גם אם הקודמת עדכנית
      return json({ bulletin: b });
    }

    if (path === 'news/stats' && method === 'GET') {
      const { newsStats } = await import('../../../lib/newsstats.js');
      const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 14));
      return json({ stats: await newsStats(days) });
    }
    // חיפושים: מזג אוויר + חנויות ועסקים
    if (path === 'lookups' && method === 'GET') {
      const { recentLookups } = await import('../../../lib/store.js');
      const [weather, search] = await Promise.all([recentLookups('weather', 100), recentLookups('search', 100)]);
      return json({ weather, search });
    }
    if (path === 'transit/log' && method === 'GET') {
      const { transitLog } = await import('../../../lib/transit.js');
      return json({ log: await transitLog() });
    }
    // ----- הצבעה -----
    if (path === 'voting' && method === 'GET') {
      const { config, results, total } = await getResults();
      return json({ config, candidates: await getCandidates(), results, total, combined: await getCombined() });
    }
    if (path === 'voting/rounds' && method === 'GET') return json({ rounds: await listRounds() });
    if (path === 'voting/round' && method === 'GET') return json(await roundDetails(new URL(request.url).searchParams.get('r')));
    if (path === 'voting/live' && method === 'GET') return json(await liveSettings());
    if (path === 'voting/live' && method === 'POST') {
      const b = await body(request);
      return json(await liveSettings({ regen: !!b.regen, patch: b.patch || null }));
    }
    if (path === 'voting/judges' && method === 'POST') {
      // { scores: [{num, score}] } - score ריק = מחיקה
      const { scores = [] } = await body(request);
      const bad = [];
      for (const s of scores) {
        if (s.score === '' || s.score === null || s.score === undefined) { await clearJudgeScore(s.num); continue; }
        const r = await setJudgeScore(s.num, s.score);
        if (r !== 'ok') bad.push(s.num);
      }
      if (bad.length) return json({ error: `ציון לא תקין (0-40) למתמודדים: ${bad.join(', ')}` }, 400);
      return json({ ok: true, combined: await getCombined() });
    }
    if (path === 'voting/voters' && method === 'GET') {
      return json(await getVoters(new URL(request.url).searchParams.get('round')));
    }
    if (path === 'voting/candidates' && method === 'POST') {
      const { candidates } = await body(request); // [{num,name}] - מחליף את כל הרשימה
      await clearCandidates();
      for (const c of candidates || []) {
        if (c.name && String(c.name).trim()) await setCandidate(c.num, c.name);
      }
      bg(() => warmVoting().catch(() => {})); // הקלטת כל ההודעות מראש, ברקע
      return json({ ok: true, candidates: await getCandidates() });
    }
    if (path === 'voting/title' && method === 'POST') {
      await setTitle((await body(request)).title);
      bg(() => warmVoting().catch(() => {}));
      return json({ ok: true });
    }
    if (path === 'voting/open' && method === 'POST') {
      await setOpen(!!(await body(request)).open);
      bg(() => warmVoting().catch(() => {}));
      return json({ ok: true, config: await getConfig() });
    }
    if (path === 'voting/mode' && method === 'POST') {
      await setMode((await body(request)).mode);
      bg(() => warmVoting().catch(() => {}));
      return json({ ok: true, config: await getConfig() });
    }
    if (path === 'voting/reset' && method === 'POST') {
      const { all } = await body(request).catch(() => ({}));
      if (all) await resetAll();
      else await resetVotes();
      return json({ ok: true });
    }

    // ----- תצוגה מקדימה של קול -----
    if (path === 'voice/preview' && method === 'POST') {
      const { text, voice, rate } = await body(request);
      const s = await getSettings();
      const r = await previewVoice(String(text || 'שלום, זאת דוגמה לקול').slice(0, 300), voice || s['voice.name'], rate ?? s['voice.rate'] ?? 0);
      return json({ ok: true, engine: r.engine, error: r.error, audio: r.audio.toString('base64') });
    }

    return json({ ok: false, error: 'נתיב לא נמצא' }, 404);
  } catch (err) {
    logError('admin-api:' + path, err);
    return json({ ok: false, error: String(err?.message || err) }, 500);
  }
}

export async function GET(request, ctx) {
  return handle(request, ctx);
}
export async function POST(request, ctx) {
  return handle(request, ctx);
}
export async function DELETE(request, ctx) {
  return handle(request, ctx);
}
