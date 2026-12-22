// מודול הצבעה: ניהול מועמדים, הצבעה (הצבעה אחת לכל מספר טלפון), פתיחה/סגירה ותוצאות.
// עובד על אותו שרת, ואפשר לחבר אליו שלוחה גם ממערכת ימות אחרת (דרך הכתובת הציבורית).
import { hasDb, sql, ensureSchema } from './db.js';

export const MAX_CANDIDATES = 30;

let ready;
function ensure() {
  if (!hasDb) throw new Error('מודול ההצבעה דורש מסד נתונים');
  ready ||= ensureSchema()
    .then(
      () => sql`
    create table if not exists poll_config (
      id int primary key default 1,
      title text not null default 'המוכשר',
      is_open boolean not null default false,
      round int not null default 1,
      updated_at timestamptz not null default now());
    create table if not exists poll_candidates (
      num int primary key, name text not null);
    create table if not exists poll_votes (
      round int not null, phone text not null, candidate_num int not null,
      created_at timestamptz not null default now(),
      primary key (round, phone));
    create index if not exists poll_votes_idx on poll_votes(round, candidate_num);
    create table if not exists poll_judges (
      round int not null, num int not null, score int not null, updated_at timestamptz not null default now(),
      primary key (round, num));
    update poll_config set title = 'המוכשר' where title = 'הצבעה';
    -- שם המתמודד ברגע ההצבעה (כדי שגם אחרי שינוי שמות יהיה ברור למי הצביעו)
    do $$ begin
      if not exists (select 1 from information_schema.columns where table_name = 'poll_votes' and column_name = 'candidate_name') then
        alter table poll_votes add column candidate_name text;
      end if;
    end $$;
    -- אופן ההצבעה: names = הקראת רשימת השמות, numbers = רק "הקישו את מספר המתמודד" (יחס שווה לכולם)
    alter table poll_config add column if not exists mode text not null default 'names';
    -- משפט הפתיחה של ההצבעה (ניתן לעריכה דרך שלוחת הניהול). ריק = נוסח ברירת המחדל
    alter table poll_config add column if not exists intro text;
    -- תצוגה חיה לקהל: קישור סודי, ומה מציגים בו
    alter table poll_config add column if not exists live_token text;
    alter table poll_config add column if not exists live_mode text not null default 'votes';
    alter table poll_config add column if not exists live_cfg jsonb not null default '{}'::jsonb;
    -- תמונת מצב של כל סבב שנסגר (שם ההצבעה והמתמודדים באותו רגע) - להיסטוריה
    create table if not exists poll_rounds (
      round int primary key, title text, candidates jsonb, closed_at timestamptz not null default now());
  `.simple()
    )
    .catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}

export async function getConfig() {
  await ensure();
  const [cfg] = await sql`insert into poll_config (id) values (1) on conflict (id) do update set id = 1 returning *`;
  return cfg;
}

export async function getCandidates() {
  await ensure();
  return sql`select num, name from poll_candidates order by num`;
}

export async function setCandidate(num, name) {
  await ensure();
  num = Number(num);
  if (!(num >= 1 && num <= MAX_CANDIDATES)) throw new Error('מספר מתמודד לא חוקי');
  name = String(name || '').trim();
  if (!name) {
    await sql`delete from poll_candidates where num = ${num}`;
    return;
  }
  await sql`insert into poll_candidates (num, name) values (${num}, ${name})
    on conflict (num) do update set name = excluded.name`;
}

export async function clearCandidates() {
  await ensure();
  await sql`delete from poll_candidates`;
}

export async function setOpen(open) {
  await ensure();
  await sql`update poll_config set is_open = ${!!open}, updated_at = now() where id = 1`;
}

// משפט הפתיחה שהמצביעים שומעים בכניסה. ריק/null = חזרה לנוסח ברירת המחדל
export async function setIntro(intro) {
  await ensure();
  const v = String(intro || '').trim();
  await sql`update poll_config set intro = ${v || null}, updated_at = now() where id = 1`;
}

export async function setTitle(title) {
  await ensure();
  await sql`update poll_config set title = ${String(title || 'המוכשר').trim()}, updated_at = now() where id = 1`;
}

export async function setMode(mode) {
  await ensure();
  await sql`update poll_config set mode = ${mode === 'numbers' ? 'numbers' : 'names'}, updated_at = now() where id = 1`;
}

// למי הצביע מספר מסוים בסבב הנוכחי (null = לא הצביע)
export async function voteOf(phone) {
  await ensure();
  const cfg = await getConfig();
  const [row] = await sql`select v.candidate_num as num, coalesce(v.candidate_name, c.name) as name, v.created_at
    from poll_votes v left join poll_candidates c on c.num = v.candidate_num
    where v.round = ${cfg.round} and v.phone = ${phone}`;
  return row ? { num: row.num, name: row.name || `מתמודד ${row.num}`, at: row.created_at } : null;
}

// איפוס ההצבעות: מתחילים סבב חדש, כך שההצבעות הקודמות נשמרות להיסטוריה אך לא נספרות
export async function resetVotes() {
  await ensure();
  const cfg = await getConfig();
  const cands = await getCandidates();
  await sql`insert into poll_rounds (round, title, candidates) values (${cfg.round}, ${cfg.title}, ${sql.json(cands)})
    on conflict (round) do update set title = excluded.title, candidates = excluded.candidates, closed_at = now()`;
  await sql`update poll_config set round = round + 1, is_open = false, updated_at = now() where id = 1`;
}

// איפוס מלא: מחיקת כל המתמודדים ואיפוס הקולות (סבב חדש, ההצבעה נסגרת)
export async function resetAll() {
  await clearCandidates();
  await resetVotes();
}

// החזרת קול. מחזיר: ok | already | closed | nocand | badnum
export async function castVote(phone, num) {
  await ensure();
  const cfg = await getConfig();
  if (!cfg.is_open) return { status: 'closed' };
  num = Number(num);
  const [cand] = await sql`select name from poll_candidates where num = ${num}`;
  if (!cand) return { status: 'badnum' };
  try {
    await sql`insert into poll_votes (round, phone, candidate_num) values (${cfg.round}, ${phone}, ${num})`;
    return { status: 'ok', candidate: cand.name };
  } catch (e) {
    if (String(e.message).includes('duplicate') || e.code === '23505') {
      const [prev] = await sql`select candidate_num from poll_votes where round = ${cfg.round} and phone = ${phone}`;
      const [pc] = await sql`select name from poll_candidates where num = ${prev?.candidate_num}`;
      return { status: 'already', candidate: pc?.name };
    }
    throw e;
  }
}

// הקול הנוכחי של מתקשר בסבב הנוכחי (או null)
export async function getMyVote(phone) {
  await ensure();
  const cfg = await getConfig();
  const [row] = await sql`
    select v.candidate_num as num, c.name from poll_votes v
    left join poll_candidates c on c.num = v.candidate_num
    where v.round = ${cfg.round} and v.phone = ${phone}`;
  return row ? { num: row.num, name: row.name || `מתמודד ${row.num}` } : null;
}

// הצבעה - קול אחד לכל טלפון, בלי אפשרות שינוי. מחזיר: ok | already | closed | badnum
export async function setVote(phone, num) {
  await ensure();
  const cfg = await getConfig();
  if (!cfg.is_open) return { status: 'closed' };
  num = Number(num);
  const [cand] = await sql`select name from poll_candidates where num = ${num}`;
  if (!cand) return { status: 'badnum' };
  const rows = await sql`insert into poll_votes (round, phone, candidate_num, candidate_name) values (${cfg.round}, ${phone}, ${num}, ${cand.name})
    on conflict (round, phone) do nothing returning candidate_num`;
  if (!rows.length) {
    const prev = await getMyVote(phone); // הצביע בינתיים (למשל בשיחה מקבילה)
    return { status: 'already', candidate: prev?.name };
  }
  return { status: 'ok', candidate: cand.name };
}

export async function hasVoted(phone) {
  await ensure();
  const cfg = await getConfig();
  const [row] = await sql`select 1 from poll_votes where round = ${cfg.round} and phone = ${phone}`;
  return !!row;
}

// תוצאות: כל המועמדים עם מספר הקולות, ממוין מהמוביל
export async function getResults() {
  await ensure();
  const cfg = await getConfig();
  const rows = await sql`
    select c.num, c.name, count(v.phone)::int as votes
    from poll_candidates c
    left join poll_votes v on v.candidate_num = c.num and v.round = ${cfg.round}
    group by c.num, c.name
    order by votes desc, c.num asc`;
  const [{ total }] = await sql`select count(*)::int as total from poll_votes where round = ${cfg.round}`;
  return { config: cfg, results: rows, total };
}

// ---------- ציוני שופטים ותוצאה משולבת ----------
export const JUDGE_MAX = 40;
export const JUDGE_WEIGHT = 60; // השופטים 60%, המאזינים 40%
export async function setJudgeScore(num, score) {
  await ensure();
  const cfg = await getConfig();
  const n = Number(num), s = Number(score);
  if (!Number.isInteger(s) || s < 0 || s > JUDGE_MAX) return 'badscore';
  const [c] = await sql`select 1 from poll_candidates where num = ${n}`;
  if (!c) return 'nocand';
  await sql`insert into poll_judges (round, num, score) values (${cfg.round}, ${n}, ${s})
    on conflict (round, num) do update set score = excluded.score, updated_at = now()`;
  return 'ok';
}
export async function clearJudgeScore(num) {
  await ensure();
  const cfg = await getConfig();
  await sql`delete from poll_judges where round = ${cfg.round} and num = ${Number(num)}`;
}
// משקל אמיתי של 60/40 - שני החלקים באותה שיטה, כחלק יחסי מהסך:
// שופטים = הציון / סך ציוני השופטים × 60, מאזינים = הקולות / סך המצביעים × 40. סך כל המתמודדים = 100.
export async function getCombined() {
  const { config, results, total } = await getResults();
  const js = await sql`select num, score from poll_judges where round = ${config.round}`;
  const jmap = new Map(js.map((r) => [r.num, r.score]));
  const jtotal = js.reduce((a, r) => a + r.score, 0);
  const lw = 100 - JUDGE_WEIGHT;
  const rows = results.map((r) => {
    const judge = jmap.has(r.num) ? jmap.get(r.num) : null;
    const jp = jtotal ? ((judge || 0) / jtotal) * JUDGE_WEIGHT : 0;
    const lp = total ? (r.votes / total) * lw : 0;
    return { num: r.num, name: r.name, votes: r.votes, judge, judgePts: +jp.toFixed(2), listenerPts: +lp.toFixed(2), final: +(jp + lp).toFixed(2) };
  }).sort((a, b) => b.final - a.final || b.judgePts - a.judgePts || a.num - b.num);
  const missing = rows.filter((r) => r.judge === null).map((r) => r.num);
  return { config, rows, totalVotes: total, judgeTotal: jtotal, missing, judgeWeight: JUDGE_WEIGHT };
}

// ---------- היסטוריה ----------
// כל הסבבים: מספר קולות, זמנים, מי ניצח
export async function listRounds() {
  await ensure();
  const cfg = await getConfig();
  const rows = await sql`
    select v.round, count(*)::int as votes, min(v.created_at) as first_at, max(v.created_at) as last_at,
      r.title, r.closed_at
    from poll_votes v left join poll_rounds r on r.round = v.round
    group by v.round, r.title, r.closed_at order by v.round desc`;
  const tops = await sql`
    select distinct on (round) round, candidate_num as num, coalesce(max(candidate_name), '') as name, count(*)::int as votes
    from poll_votes group by round, candidate_num order by round, count(*) desc`;
  const top = new Map(tops.map((t) => [t.round, t]));
  const cur = await getCandidates();
  const snaps = await sql`select round, candidates from poll_rounds`;
  const nameOf = (round, num) => {
    const list = round === cfg.round ? cur : (readLive(snaps.find((x) => x.round === round)?.candidates) || []);
    return (Array.isArray(list) ? list : []).find((c) => c.num === num)?.name || '';
  };
  return rows.map((r) => {
    const t = top.get(r.round);
    return { ...r, current: r.round === cfg.round, title: r.title || (r.round === cfg.round ? cfg.title : ''),
      leader: t ? { ...t, name: t.name || nameOf(r.round, t.num) || `מתמודד ${t.num}` } : null };
  });
}
// פירוט סבב: קולות לכל מתמודד, שופטים ותוצאה משולבת, נתונים וקצב הצבעה לאורך הזמן
export async function roundDetails(round) {
  await ensure();
  const cfg = await getConfig();
  const r = Number(round) || cfg.round;
  const [snap] = await sql`select title, candidates, closed_at from poll_rounds where round = ${r}`;
  const counts = await sql`select candidate_num as num, coalesce(max(candidate_name), '') as name, count(*)::int as votes
    from poll_votes where round = ${r} group by candidate_num`;
  const cands = new Map();
  const snapC = snap ? readLive(snap.candidates) : null;
  const base = Array.isArray(snapC) ? snapC : (r === cfg.round ? await getCandidates() : []);
  for (const c of base) cands.set(c.num, { num: c.num, name: c.name, votes: 0 });
  for (const c of counts) cands.set(c.num, { num: c.num, name: cands.get(c.num)?.name || c.name || `מתמודד ${c.num}`, votes: c.votes });
  const total = counts.reduce((a, c) => a + c.votes, 0);
  const js = await sql`select num, score from poll_judges where round = ${r}`;
  const jmap = new Map(js.map((x) => [x.num, x.score]));
  const jtotal = js.reduce((a, x) => a + x.score, 0);
  const rows = [...cands.values()].map((c) => {
    const judge = jmap.has(c.num) ? jmap.get(c.num) : null;
    const jp = jtotal ? ((judge || 0) / jtotal) * JUDGE_WEIGHT : 0;
    const lp = total ? (c.votes / total) * (100 - JUDGE_WEIGHT) : 0;
    return { ...c, pct: total ? +((c.votes / total) * 100).toFixed(1) : 0, judge, judgePts: +jp.toFixed(2), listenerPts: +lp.toFixed(2), final: +(jp + lp).toFixed(2) };
  }).sort((a, b) => b.votes - a.votes || a.num - b.num);
  rows.forEach((x, i) => (x.rank = i + 1));

  const [t] = await sql`select min(created_at) as first_at, max(created_at) as last_at,
      count(*) filter (where created_at > now() - interval '1 hour')::int as last_hour,
      count(*) filter (where created_at > now() - interval '10 minutes')::int as last_10m
    from poll_votes where round = ${r}`;
  const span = t?.first_at ? (new Date(t.last_at) - new Date(t.first_at)) / 1000 : 0;
  // קצב: חלונות של 5 דקות בהצבעה קצרה, 15 דקות עד יום, שעה מעבר לזה
  const step = span <= 3 * 3600 ? 300 : span <= 24 * 3600 ? 900 : 3600;
  const buckets = await sql`select to_timestamp(floor(extract(epoch from created_at) / ${step}::int) * ${step}::int) as at, candidate_num as num, count(*)::int as votes
    from poll_votes where round = ${r} group by 1, 2 order by 1`;
  const times = [...new Set(buckets.map((b) => +new Date(b.at)))].sort((a, b) => a - b);
  const timeline = times.map((ms) => ({ at: new Date(ms).toISOString(), votes: buckets.filter((b) => +new Date(b.at) === ms).reduce((a, b) => a + b.votes, 0) }));
  // מצטבר לכל מתמודד (גרף "מירוץ")
  const run = Object.fromEntries(rows.map((x) => [x.num, 0]));
  const race = times.map((ms) => {
    for (const b of buckets) if (+new Date(b.at) === ms) run[b.num] = (run[b.num] || 0) + b.votes;
    return { at: new Date(ms).toISOString(), ...Object.fromEntries(Object.entries(run).map(([k, v]) => ['c' + k, v])) };
  });
  const [{ named }] = await sql`select count(*)::int as named from poll_votes v join callers c on c.phone = v.phone
    where v.round = ${r} and coalesce(c.name, '') <> ''`.catch(() => [{ named: 0 }]);
  const [{ newcomers }] = await sql`select count(*)::int as newcomers from poll_votes v join callers c on c.phone = v.phone
    where v.round = ${r} and c.first_call_at >= v.created_at - interval '1 hour'`.catch(() => [{ newcomers: 0 }]);
  const peak = timeline.reduce((m, x) => (x.votes > (m?.votes || 0) ? x : m), null);
  const hours = Math.max(span / 3600, 1 / 60);
  return {
    round: r, current: r === cfg.round, isOpen: r === cfg.round && cfg.is_open, title: snap?.title || (r === cfg.round ? cfg.title : ''),
    closedAt: snap?.closed_at || null, total, hasJudges: js.length > 0, judgesMissing: rows.filter((x) => x.judge === null).length,
    rows, timeline, race, step,
    stats: {
      firstAt: t?.first_at || null, lastAt: t?.last_at || null, lastHour: t?.last_hour || 0, last10m: t?.last_10m || 0,
      perHour: total ? +(total / hours).toFixed(1) : 0, peak, named, newcomers,
      margin: rows.length > 1 ? rows[0].votes - rows[1].votes : rows[0]?.votes || 0,
      withVotes: rows.filter((x) => x.votes > 0).length, candidates: rows.length,
    },
  };
}

// ---------- תצוגה חיה לקהל ----------
export const LIVE_DEFAULTS = {
  mode: 'votes', // votes | percent | combined | count
  order: 'rank', // rank (לפי מיקום) | number (לפי מספר מתמודד - בלי לחשוף מי מוביל)
  theme: 'aurora', // aurora | midnight | gold | light
  headline: '', subtitle: '', phone: '', // כותרת (ריק = שם ההצבעה), שורת משנה, "להצבעה חייגו ..."
  showTotal: true, showCrown: true, showNums: true, showLive: true, showValues: true,
  topN: 0, // 0 = כולם
  blackout: false, // מסתירים תוצאות (רק "ההצבעה בעיצומה")
  reveal: false, revealStep: 0, // חשיפה דרמטית: מהמקום האחרון לראשון, לחיצה אחרי לחיצה
  scale: 1,
};
// הגדרות שנשמרו פעם כטקסט (באג ישן) - מפענחים
const readLive = (v) => { let x = v; for (let i = 0; i < 3 && typeof x === 'string'; i++) { try { x = JSON.parse(x); } catch { x = {}; } } return x && typeof x === 'object' ? x : {}; };
export async function liveSettings({ regen = false, patch = null } = {}) {
  await ensure();
  let cfg = await getConfig();
  if (regen || !cfg.live_token) {
    const tok = (await import('node:crypto')).randomBytes(12).toString('base64url');
    await sql`update poll_config set live_token = ${tok} where id = 1`;
  }
  if (patch && typeof patch === 'object') {
    const cur = { ...LIVE_DEFAULTS, ...readLive(cfg.live_cfg) };
    for (const k of Object.keys(LIVE_DEFAULTS)) if (k in patch) cur[k] = patch[k];
    cur.revealStep = Math.max(0, Number(cur.revealStep) || 0);
    cur.topN = Math.max(0, Math.min(30, Number(cur.topN) || 0));
    cur.scale = Math.max(0.6, Math.min(1.6, Number(cur.scale) || 1));
    await sql`update poll_config set live_cfg = ${sql.json(cur)} where id = 1`;
  }
  cfg = await getConfig();
  return { token: cfg.live_token, cfg: { ...LIVE_DEFAULTS, ...readLive(cfg.live_cfg) } };
}
// הנתונים לדף החי - רק עם הקישור הסודי, ובלי שום מספר טלפון
export async function liveData(token) {
  await ensure();
  const cfg = await getConfig();
  if (!token || !cfg.live_token || token !== cfg.live_token) return null;
  const L = { ...LIVE_DEFAULTS, ...readLive(cfg.live_cfg) };
  const d = await roundDetails(cfg.round);
  const score = (x) => (L.mode === 'combined' ? x.final : L.mode === 'votes' ? x.votes : x.pct);
  let ranked = [...d.rows].sort((a, b) => score(b) - score(a) || a.num - b.num);
  ranked.forEach((x, i) => (x.place = i + 1));
  if (L.topN) ranked = ranked.slice(0, L.topN);
  const n = ranked.length;
  // חשיפה: רואים רק את revealStep האחרונים (מהמקום ה-n ומעלה); השאר "?"
  const revealed = (x) => !L.reveal || x.place > n - L.revealStep;
  let rows = ranked.map((x) => revealed(x)
    ? { key: x.num, num: x.num, name: x.name, place: x.place, votes: x.votes, pct: x.pct, final: x.final, hidden: false }
    : { key: 'h' + x.place, place: x.place, hidden: true });
  if (L.order === 'number' && !L.reveal) rows = [...rows].sort((a, b) => a.num - b.num);
  return {
    title: L.headline || cfg.title, subtitle: L.subtitle, phone: L.phone, isOpen: cfg.is_open, cfg: L,
    total: d.total, last10m: d.stats.last10m, at: Date.now(),
    rows: L.blackout || L.mode === 'count' ? [] : rows,
    revealDone: L.reveal && L.revealStep >= n, revealLeft: L.reveal ? Math.max(0, n - L.revealStep) : 0,
  };
}

// מי הצביע למי, לפי סבב. השם של המצביע - מהרישום אצל בוטי (אם הקליט שם)
export async function getVoters(round) {
  await ensure();
  const cfg = await getConfig();
  const rounds = await sql`select round, count(*)::int as votes, min(created_at) as first_at, max(created_at) as last_at
    from poll_votes group by round order by round desc`;
  const r = Number(round) || cfg.round;
  const voters = await sql`select v.phone, v.candidate_num, coalesce(v.candidate_name, c.name, '') as candidate_name,
      coalesce(cl.name, '') as voter_name, v.created_at
    from poll_votes v
    left join poll_candidates c on c.num = v.candidate_num
    left join callers cl on cl.phone = v.phone
    where v.round = ${r} order by v.created_at`;
  return { round: r, currentRound: cfg.round, rounds, voters };
}
