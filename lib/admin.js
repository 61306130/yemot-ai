// שאילתות עבור אתר הניהול: סטטיסטיקה, שיחות, מתקשרים, שגיאות ושימוש.
import { hasDb, sql } from './db.js';
import { ensureStore, getSettings } from './store.js';
import { isSystemOwner } from './systems.js';

export async function overview() {
  if (!hasDb) return { ok: false };
  await ensureStore();
  const [calls] = await sql`select count(*)::int as c from calls`;
  const [today] = await sql`select count(*)::int as c from calls where started_at >= (now() at time zone 'Asia/Jerusalem')::date`;
  const [callers] = await sql`select count(*)::int as c from callers`;
  const [blocked] = await sql`select count(*)::int as c from callers where blocked`;
  const [msgs] = await sql`select count(*)::int as c from messages`;
  const [errs] = await sql`select count(*)::int as c from error_log where created_at > now() - interval '24 hours'`;
  const byDay = await sql`
    select to_char(started_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day, count(*)::int as c
    from calls where started_at > now() - interval '14 days'
    group by day order by day`;
  const topCallers = await sql`
    select phone, coalesce(name,'') as name, calls_count from callers
    order by calls_count desc limit 5`;
  return {
    ok: true,
    totals: { calls: calls.c, today: today.c, callers: callers.c, blocked: blocked.c, messages: msgs.c, errors24h: errs.c },
    byDay, topCallers,
  };
}

export async function recentCalls(limit = 40) {
  if (!hasDb) return [];
  await ensureStore();
  const calls = await sql`
    select c.id, c.phone, coalesce(ca.name,'') as name, c.started_at, c.ended_at,
      (select count(*)::int from messages m where m.call_id = c.id) as turns
    from calls c left join callers ca on ca.phone = c.phone
    order by c.started_at desc limit ${limit}`;
  return calls;
}

export async function callMessages(callId) {
  if (!hasDb) return [];
  await ensureStore();
  await sql`alter table messages add column if not exists audio text`.catch(() => {});
  return sql`select id, role, text, created_at, (audio is not null) as has_audio from messages where call_id = ${callId} order by id`;
}

export async function listCallers(limit = 200) {
  if (!hasDb) return [];
  await ensureStore();
  return sql`
    select phone, coalesce(name,'') as name, blocked, coalesce(notes,'') as notes,
      calls_count, first_call_at, last_call_at
    from callers order by last_call_at desc limit ${limit}`;
}

export async function updateCaller(phone, fields) {
  if (!hasDb) throw new Error('אין מסד נתונים');
  await ensureStore();
  const sets = {};
  if ('name' in fields) { const { setCallerName } = await import('./names.js'); await setCallerName(phone, fields.name, fields.nameSource || 'admin'); }
  if ('notes' in fields) sets.notes = String(fields.notes || '').slice(0, 500) || null;
  if ('blocked' in fields) { sets.blocked = !!fields.blocked; globalThis.__blockCache?.delete(phone); }
  if ('no_filter' in fields) sets.no_filter = !!fields.no_filter;
  if ('is_admin' in fields) sets.is_admin = !!fields.is_admin;
  if ('daily_limit' in fields) {
    const v = fields.daily_limit;
    sets.daily_limit = v === null || v === '' || v === undefined ? null : Math.max(0, Math.min(1000, Math.round(Number(v)) || 0));
  }
  if (!Object.keys(sets).length) return;
  await sql`update callers set ${sql(sets)} where phone = ${phone}`;
}

export async function recentErrors(limit = 300) {
  if (!hasDb) return [];
  await ensureStore();
  return sql`select source, message, created_at from error_log order by created_at desc limit ${limit}`;
}

export async function clearErrors() {
  if (!hasDb) return;
  await ensureStore();
  await sql`delete from error_log`;
}

export async function usageToday() {
  if (!hasDb) return [];
  await ensureStore();
  return sql`
    select kind, provider, count from usage_daily
    where day = (now() at time zone 'Asia/Jerusalem')::date
    order by kind, count desc`;
}

export async function podcastHistory(limit = 10) {
  if (!hasDb) return [];
  await ensureStore();
  try {
    return await sql`select title, status, bytes, seconds, started_at from podcast_log order by id desc limit ${limit}`;
  } catch {
    return [];
  }
}

// ----- משתמשי הבוט: חיפוש ופרופיל -----
// כל מי שמתקשר רק דרך קו מסוים (ואף פעם לא דרך קו אחר). line = 'main' לקו הראשי, או מספר מערכת.
export async function callersByLine(line) {
  if (!hasDb) return [];
  await ensureStore();
  const isMain = !line || line === 'main';
  const cond = isMain ? sql`(ce.system_did is null or ce.system_did = '')` : sql`ce.system_did = ${String(line)}`;
  return sql`select ce.phone, coalesce(c.name, '') as name, count(*)::int as calls,
      max(ce.created_at) as last_call, min(ce.created_at) as first_call
    from call_entries ce left join callers c on c.phone = ce.phone
    where ce.phone is not null and ce.phone <> '' and ce.phone not like 'hidden%'
    group by ce.phone, c.name
    having bool_and(${cond}) order by max(ce.created_at) desc limit 5000`.catch(() => []);
}

export async function searchCallers(q, limit = 60, filter = 'all', sort = 'recent') {
  if (!hasDb) return [];
  await ensureStore();
  const t = String(q || '').trim();
  const like = `%${t}%`;
  const today = sql`(now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem'`;
  const f = {
    all: sql`true`, today: sql`last_call_at >= ${today}`, new: sql`first_call_at > now() - interval '7 days'`,
    blocked: sql`blocked`, admins: sql`coalesce(is_admin, false)`, nofilter: sql`coalesce(no_filter, false)`, named: sql`coalesce(name, '') <> ''`,
    // התקשרו רק דרך הקו הראשי (אף פעם לא דרך מערכת מחוברת)
    mainonly: sql`exists (select 1 from call_entries ce where ce.phone = c.phone)
      and not exists (select 1 from call_entries ce2 where ce2.phone = c.phone and ce2.system_did is not null and ce2.system_did <> '')`,
  }[filter] || sql`true`;
  const o = { recent: sql`last_call_at desc`, calls: sql`calls_count desc`, name: sql`coalesce(nullif(name, ''), 'תתת') asc`, new: sql`first_call_at desc` }[sort] || sql`last_call_at desc`;
  return sql`
    select phone, coalesce(name,'') as name, calls_count, first_call_at, last_call_at, blocked,
      coalesce(is_admin, false) as is_admin, coalesce(no_filter, false) as no_filter,
      (select count(*)::int from messages m where m.phone = c.phone and m.role = 'user') as questions
    from callers c
    where (${t} = '' or coalesce(name,'') ilike ${like} or phone like ${like}) and ${f}
    order by ${o} limit ${limit}`;
}
export async function callerCounts() {
  if (!hasDb) return {};
  await ensureStore();
  const [r] = await sql`select count(*)::int as all,
      count(*) filter (where last_call_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem')::int as today,
      count(*) filter (where first_call_at > now() - interval '7 days')::int as new,
      count(*) filter (where blocked)::int as blocked, count(*) filter (where coalesce(is_admin, false))::int as admins,
      count(*) filter (where coalesce(no_filter, false))::int as nofilter, count(*) filter (where coalesce(name, '') <> '')::int as named
    from callers`;
  return r;
}

export async function callerProfile(phone) {
  if (!hasDb) return null;
  await ensureStore();
  const [caller] = await sql`select phone, coalesce(name,'') as name, coalesce(notes,'') as notes, blocked, daily_limit, no_filter, is_admin,
    coalesce(terms_version,0) as terms_version, terms_at, calls_count, first_call_at, last_call_at from callers where phone = ${phone}`;
  if (!caller) return null;
  const [q] = await sql`select count(*)::int as c from messages where phone = ${phone} and role = 'user'`;
  const [t] = await sql`select count(*)::int as c from messages where phone = ${phone} and role = 'user'
    and created_at > date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'`;
  const cfg = await getSettings().catch(() => ({}));
  const owner = await isSystemOwner(phone).catch(() => false);
  const base = Number(cfg['bot.dailyLimit']) || 0;
  const defaultLimit = base > 0 ? (owner ? Math.max(base, Number(cfg['bot.dailyLimitOwner']) || 40) : base) : 0;
  const limit = { today: t.c, owner, defaultLimit, custom: caller.daily_limit,
    effective: caller.daily_limit ?? defaultLimit };
  const hours = await sql`
    select extract(hour from started_at at time zone 'Asia/Jerusalem')::int as h, count(*)::int as c
    from calls where phone = ${phone} group by h`;
  const days = await sql`
    select extract(dow from started_at at time zone 'Asia/Jerusalem')::int as d, count(*)::int as c
    from calls where phone = ${phone} group by d`;
  const calls = await sql`
    select c.id, c.started_at, c.ended_at,
      (select count(*)::int from messages m where m.call_id = c.id) as turns
    from calls c where c.phone = ${phone} order by c.started_at desc limit 40`;
  const byHour = Array(24).fill(0);
  hours.forEach((r) => (byHour[r.h] = r.c));
  const byDay = Array(7).fill(0);
  days.forEach((r) => (byDay[r.d] = r.c));
  const { entriesOf } = await import('./entries.js');
  const entries = await entriesOf(phone).catch(() => []);
  const { consentLog, TERMS_VERSION } = await import('./terms.js');
  const consent = await consentLog(phone).catch(() => []);
  return { caller, questions: q.c, byHour, byDay, calls, limit, entries, consent, termsVersion: TERMS_VERSION };
}

// ---------- דופק חי: לסרגל העליון וללוח הסקירה החדש ----------
// הכל במכה אחת: היום מול אתמול, שיחות עכשיו, שעות, שירותים, פעילות אחרונה, מכסות ומצב השירותים
export async function pulse() {
  if (!hasDb) return { ok: false };
  await ensureStore();
  const q = (p) => p.catch(() => []);
  const [k] = await q(sql`select
      count(*) filter (where started_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem')::int as today,
      count(*) filter (where started_at >= ((now() at time zone 'Asia/Jerusalem')::date - 1) at time zone 'Asia/Jerusalem'
        and started_at < (now() - interval '1 day'))::int as yesterday_same,
      count(*) filter (where ended_at is null and started_at > now() - interval '15 minutes')::int as live,
      count(distinct phone) filter (where started_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem')::int as people_today,
      count(distinct phone) filter (where started_at > now() - interval '7 days')::int as people_week
    from calls where started_at > now() - interval '8 days'`);
  // כל השיחות הפעילות בכל השירותים (לא רק בבוטי)
  const [la] = await q(sql`select count(*)::int as n from live_calls where ended_at is null and last_at > now() - interval '6 minutes'`);
  const liveAll = la?.n || 0;
  const [m] = await q(sql`select
      count(*) filter (where created_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem')::int as today,
      count(*) filter (where created_at >= ((now() at time zone 'Asia/Jerusalem')::date - 1) at time zone 'Asia/Jerusalem' and created_at < now() - interval '1 day')::int as yesterday_same
    from messages where role = 'user' and created_at > now() - interval '2 days'`);
  const [nc] = await q(sql`select
      count(*) filter (where first_call_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem')::int as today,
      count(*) filter (where first_call_at > now() - interval '7 days')::int as week,
      count(*)::int as total from callers`);
  const [er] = await q(sql`select count(*) filter (where source not in ('filter', 'filter-ok'))::int as errors, count(*) filter (where source = 'filter')::int as blocked
    from error_log where created_at > now() - interval '24 hours'`);
  const hours = await q(sql`select extract(hour from started_at at time zone 'Asia/Jerusalem')::int as h,
      ((started_at at time zone 'Asia/Jerusalem')::date = (now() at time zone 'Asia/Jerusalem')::date) as is_today, count(*)::int as c
    from calls where started_at > now() - interval '2 days'
      and (started_at at time zone 'Asia/Jerusalem')::date >= (now() at time zone 'Asia/Jerusalem')::date - 1
    group by 1, 2`);
  const today = Array(24).fill(0), yest = Array(24).fill(0);
  for (const r of hours) (r.is_today ? today : yest)[r.h] = r.c;
  const days = await q(sql`select to_char(started_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD') as day, count(*)::int as c, count(distinct phone)::int as p
    from calls where started_at > now() - interval '30 days' group by 1 order by 1`);
  const services = await q(sql`select service, count(*)::int as n, count(distinct phone)::int as people from call_entries
    where created_at >= (now() at time zone 'Asia/Jerusalem')::date at time zone 'Asia/Jerusalem' group by 1 order by 2 desc`);
  const services7 = await q(sql`select service, count(*)::int as n from call_entries where created_at > now() - interval '7 days' group by 1 order by 2 desc`);
  const feed = await q(sql`select m.id, m.phone, coalesce(c.name, '') as name, m.role, left(m.text, 220) as text, m.created_at
    from messages m left join callers c on c.phone = m.phone order by m.id desc limit 24`);
  const usage = await q(sql`select kind, provider, sum(count)::int as n from usage_daily where day = (now() at time zone 'Asia/Jerusalem')::date group by 1, 2 order by 3 desc`);
  const top = await q(sql`select c.phone, coalesce(ca.name, '') as name, count(*)::int as calls from calls c left join callers ca on ca.phone = c.phone
    where c.started_at > now() - interval '7 days' group by 1, 2 order by 3 desc limit 6`);
  const [podcast] = await q(sql`select title, status, finished_at from podcast_log order by id desc limit 1`);
  const [vote] = await q(sql`select c.title, c.is_open, c.round, (select count(*)::int from poll_votes v where v.round = c.round) as votes from poll_config c where id = 1`);
  const [rem] = await q(sql`select count(*) filter (where active)::int as active, count(*) filter (where last_sent > now() - interval '24 hours')::int as sent24 from reminders`);
  const errs = await q(sql`select source, left(message, 160) as message, created_at from error_log where source not in ('filter', 'filter-ok') order by id desc limit 8`);
  let tts = null, bulletin = null;
  try { const v = await import('./voice.js'); tts = (await v.cloudTtsUsage()) || null; } catch {}
  try { const n = await import('./news.js'); const b = await n.getBulletin?.({ build: false }); bulletin = b ? { at: b.at, items: (b.items || []).length } : null; } catch {}
  return {
    ok: true, at: Date.now(),
    kpi: {
      callsToday: k?.today || 0, callsYesterdaySame: k?.yesterday_same || 0, live: Math.max(k?.live || 0, liveAll),
      peopleToday: k?.people_today || 0, peopleWeek: k?.people_week || 0,
      questionsToday: m?.today || 0, questionsYesterdaySame: m?.yesterday_same || 0,
      newToday: nc?.today || 0, newWeek: nc?.week || 0, callersTotal: nc?.total || 0,
      errors24h: er?.errors || 0, blocked24h: er?.blocked || 0,
    },
    hours: { today, yesterday: yest }, days, services, services7, feed, usage, top, errs,
    status: { podcast: podcast || null, vote: vote || null, reminders: rem || null, bulletin, tts },
  };
}
