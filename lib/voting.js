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
// כל מתמודד בפני עצמו, מתוך 100: שופטים = הציון / 40 × 60 (40 מלא = 60 נקודות),
// מאזינים = הקולות / הקולות של המוביל × 40 (המוביל במאזינים = 40 נקודות, השאר ביחס אליו).
export async function getCombined() {
  const { config, results, total } = await getResults();
  const js = await sql`select num, score from poll_judges where round = ${config.round}`;
  const jmap = new Map(js.map((r) => [r.num, r.score]));
  const jtotal = js.reduce((a, r) => a + r.score, 0);
  const lw = 100 - JUDGE_WEIGHT;
  const maxVotes = Math.max(0, ...results.map((r) => r.votes));
  const rows = results.map((r) => {
    const judge = jmap.has(r.num) ? jmap.get(r.num) : null;
    const jp = ((judge || 0) / JUDGE_MAX) * JUDGE_WEIGHT;
    const lp = maxVotes ? (r.votes / maxVotes) * lw : 0;
    return { num: r.num, name: r.name, votes: r.votes, judge, judgePts: +jp.toFixed(2), listenerPts: +lp.toFixed(2), final: +(jp + lp).toFixed(2) };
  }).sort((a, b) => b.final - a.final || b.judgePts - a.judgePts || a.num - b.num);
  const missing = rows.filter((r) => r.judge === null).map((r) => r.num);
  return { config, rows, totalVotes: total, judgeTotal: jtotal, missing, judgeWeight: JUDGE_WEIGHT };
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
