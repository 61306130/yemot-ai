import { trackEntry, isBlocked, BLOCKED_REPLY } from '../../../lib/entries.js';
import { resolveSystem, enterSystem } from '../../../lib/systems.js';
// שלוחת חדשות (ימות פונה לכאן). מקריא מהדורה בקול טבעי, ואפשר להקיש מספר ידיעה בכל רגע.
import { getBulletin, anyBulletin, refreshBulletin, bulletinText as makeText, isNight } from '../../../lib/news.js';
import { holyState } from '../../../lib/shabbat.js';
import { bg } from '../../../lib/bg.js';
import { waitUntil } from '@vercel/functions';
import { say, sayChunks } from '../../../lib/voice.js';
import { logError } from '../../../lib/store.js';
import { trackListen } from '../../../lib/newsstats.js';

// החדשות בקול של מייקרוסופט (חינמי בלי הגבלה), כדי שהתווים של Chirp יישארו לתשובות של בוטי
const NEWS_VOICE = 'he-IL-AvriNeural';

export const dynamic = 'force-dynamic';
export const maxDuration = 180;

function reply(text) {
  console.log('חדשות -> ימות:', text.slice(0, 300));
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

// קבלת הקשה אחת. msgs = הודעות מוכנות לימות. ההקשה נקלטת גם באמצע ההקראה.
// secWait = כמה שניות לחכות להקשה בסוף. אם לא הקישו - מוחזר None
function tapRead(msgs, name, secWait = 8) {
  const ops = [name, 'no', '1', '1', String(secWait), 'No', 'no', 'no', '', '', '', 'Ok', 'None'];
  return `read=${msgs.filter(Boolean).join('.')}=${ops.join(',')}`;
}

const MENU = 'לפרטים על ידיעה, הקישו את מספרה. לחזרה לתפריט הראשי, הקישו אפס.';
const MENU_AFTER_ITEM = 'לידיעה אחרת, הקישו את מספרה. לחזרה לתפריט הראשי, הקישו אפס.';
const WAIT = 'אנא המתינו, בזמן שאנו מכינים עבורכם את המהדורה';

async function handle(request) {
  const url = new URL(request.url);
  const p = Object.fromEntries(url.searchParams);
  if (request.method === 'POST') {
    try {
      for (const [k, v] of await request.formData()) p[k] = v;
    } catch {}
  }
  if (p.hangup === 'yes') {
    (await import('../../../lib/entries.js')).liveEnd(p);
    if (p.ApiCallId) bg(() => trackListen(p, null, 'end'));
    return reply('');
  }
  // אבחון זמני של נעילות במסד - רק דרך כתובת הביניים (עם המפתח הסודי שלה)
  if (p.dbdiag && process.env.PROXY_SECRET && request.headers.get('x-proxy-key') === process.env.PROXY_SECRET) {
    const { dbDiag } = await import('../../../lib/dbdiag.js');
    return Response.json(await dbDiag(p.dbdiag === 'fix'));
  }
  if (p.aidiag && process.env.PROXY_SECRET && request.headers.get('x-proxy-key') === process.env.PROXY_SECRET) {
    const ai = await import('../../../lib/ai.js');
    if (p.aidiag === 'mainlinks') {
      const sy = await import('../../../lib/systems.js');
      if (String(p.tok || '').startsWith('sys:')) {
        const { sql } = await import('../../../lib/db.js');
        const [r] = await sql`select did, password, host_prefix, host_domain from systems where did = ${p.tok.slice(4)}`;
        if (!r) return Response.json({ error: 'לא נמצא' });
        return Response.json({ host: r.host_prefix && r.host_domain !== 'kav' ? `${r.host_prefix}.${r.host_domain}` : null, links: await sy.readLinks(`${r.did}:${r.password}`) });
      }
      return Response.json(await sy.readLinks(p.tok === 'vote' ? process.env.VOTE_YEMOT_TOKEN : process.env.YEMOT_TOKEN));
    }
    if (p.aidiag === 'feeds') {
      const urls = String(p.u || '').split('|').filter(Boolean);
      const out = await Promise.all(urls.map(async (u) => {
        try {
          const r = await fetch(u, { signal: AbortSignal.timeout(9000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; YemotNewsBot/1.0)' } });
          const t = await r.text();
          const items = t.split(/<item[\s>]/).length - 1;
          const first = (t.split(/<item[\s>]/)[1] || '').match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '').slice(0, 90);
          const date = (t.split(/<item[\s>]/)[1] || '').match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1];
          return { u, status: r.status, type: r.headers.get('content-type'), items, first, date };
        } catch (e) { return { u, error: String(e.message).slice(0, 100) }; }
      }));
      return Response.json(out);
    }
    if (p.aidiag === 'newsbuild') {
      const nw = await import('../../../lib/news.js');
      const t = Date.now();
      const b = await nw.refreshBulletin().catch((e) => ({ error: String(e.message) }));
      if (b.error) return Response.json(b);
      const v = await import('../../../lib/voice.js');
      const t2 = Date.now();
      const file = await v.say(nw.bulletinText(b), { cache: true, voice: 'he-IL-AvriNeural', long: true }).catch((e) => ({ error: String(e.message) }));
      return Response.json({ buildMs: t2 - t, voiceMs: Date.now() - t2, file, provider: b.provider, text: nw.bulletinText(b), items: b.items });
    }
    if (p.aidiag === 'report') {
      const { sql } = await import('../../../lib/db.js');
      const q = (x) => x.catch((e) => ({ error: String(e.message).slice(0, 120) }));
      const days = Number(p.days) || 7;
      const out = {
        calls: await q(sql`select (started_at at time zone 'Asia/Jerusalem')::date as d, count(*)::int as calls, count(distinct phone)::int as people from calls where started_at > now() - make_interval(days => ${days}) group by 1 order by 1`),
        questions: await q(sql`select (created_at at time zone 'Asia/Jerusalem')::date as d, count(*)::int as n from messages where role = 'user' and created_at > now() - make_interval(days => ${days}) group by 1 order by 1`),
        newCallers: await q(sql`select (first_call_at at time zone 'Asia/Jerusalem')::date as d, count(*)::int as n from callers where first_call_at > now() - make_interval(days => ${days}) group by 1 order by 1`),
        services: await q(sql`select service, count(*)::int as n, count(distinct phone)::int as people from call_entries group by 1 order by 2 desc`),
        sysUsage: await q(sql`select service, sum(calls)::int as calls, sum(errors)::int as errors from system_usage where day > (now() - make_interval(days => ${days}))::date group by 1 order by 2 desc`),
        systems: await q(sql`select did, coalesce(owner_name,'') as owner, status, calls, last_seen, last_error, health, host_domain from systems order by did`),
        usage: await q(sql`select kind, provider, sum(count)::int as n from usage_daily where day > (now() - make_interval(days => ${days}))::date group by 1, 2 order by 1, 3 desc`),
        errors: await q(sql`select source, count(*)::int as n from error_log where created_at > now() - interval '24 hours' group by 1 order by 2 desc`),
        errors7: await q(sql`select source, count(*)::int as n from error_log where created_at > now() - make_interval(days => ${days}) group by 1 order by 2 desc`),
        newsListens: await q(sql`select (started_at at time zone 'Asia/Jerusalem')::date as d, count(*)::int as n, count(distinct phone)::int as people from news_listens where started_at > now() - make_interval(days => ${days}) group by 1 order by 1`),
        tts: await (await import('../../../lib/voice.js')).cloudTtsUsage().catch((e) => ({ error: e.message })),
        credit: await (await import('../../../lib/credit.js')).creditStatus().catch(() => null),
        settings: await (async () => { const st = await (await import('../../../lib/store.js')).getSettings(); return Object.fromEntries(Object.entries(st).filter(([k]) => /^(voice\.(name|answerRate|enabled|chars)|bot\.(dailyLimit|search|vertex|filter|filterSmart|music)|cloud)/.test(k))); })().catch(() => null),
        podcast: await q(sql`select title, status, finished_at from podcast_log order by id desc limit 3`),
        bulletin: await (async () => { const nw = await import('../../../lib/news.js'); const h = await nw.anyBulletin(); return h ? { at: new Date(h.at), items: h.data.items.length, provider: h.data.provider } : null; })().catch(() => null),
      };
      return Response.json(out);
    }
    if (p.aidiag === 'ops') return Response.json(await (await import('../../../lib/ops.js')).runPendingOps());
    if (p.aidiag === 'admin') {
      const ag = await import('../../../lib/adminagent.js');
      const t = Date.now();
      const r = await ag.adminTurn({ transcript: String(p.q || ''), callId: 'diag-' + (p.c || '1'), phone: 'diag', contextPhone: p.ctx || undefined }).catch((e) => ({ error: e.message }));
      return Response.json({ ms: Date.now() - t, r });
    }
    if (p.aidiag === 'tr') {
      const ai = await import('../../../lib/ai.js');
      const t = Date.now();
      const [A, B] = String(p.pair || 'Hebrew,English').split(',');
      const sysP = `You are a professional interpreter between ${A} and ${B}. The user's text is in one of these two languages - detect which, and translate it into the other one. ` +
        'The text is transcribed speech and may contain small transcription errors - translate the intended meaning, natural and spoken-style. ' +
        'Hebrew output: full spelling (כתיב מלא), no niqqud. Yiddish output: standard Yiddish in Hebrew letters. Return JSON only: {"from":"code","translation":"..."}';
      const [r, m] = await Promise.all([ai.answer(sysP, [{ role: 'user', text: String(p.q || '') }]), ai.moderate(String(p.q || ''))]);
      const pk = p.pick ? await ai.quickAnswer('The user said (in Hebrew) which two languages they want to translate between. Return JSON only: {"a":{"he":"","en":"","code":""},"b":{...}}. If only one language was said, the other is Hebrew (code he).', [{ role: 'user', text: String(p.pick) }]) : null;
      return Response.json({ ms: Date.now() - t, out: r.text, by: r.provider, mod: m, pick: pk?.text });
    }
    if (p.aidiag === 'geo') {
      const tl = await import('../../../lib/transit.js');
      return Response.json(await tl.geocode({ name: String(p.name || ''), city: String(p.city || '') }).catch((e) => ({ error: String(e.message) })));
    }
    if (p.aidiag === 'transit') {
      const t = Date.now();
      const tr = await import('../transit/route.js');
      const r = await tr.searchText(String(p.q || ''), 'diag').catch((e) => ({ error: String(e.message) }));
      const tl = await import('../../../lib/transit.js');
      const pick = r.options?.[Number(p.pick || 1) - 1];
      return Response.json({ ms: Date.now() - t, from: r.from, to: r.to, say: r.say, error: r.error,
        options: r.options?.map((o) => ({ summary: o.summary, minutes: o.minutes, walkOnly: !!o.walkOnly, transfers: o.transfers })),
        steps: pick ? tl.buildSteps(pick, r.to.name).map((x) => x.text) : null });
    }
    if (p.aidiag === 'tapi') {
      const t = Date.now();
      const r = await fetch('https://api.transitous.org/api/' + String(p.q || '').replace(/^\/+/, ''), { headers: { 'User-Agent': 'yemot-ai-phone-bot/1.0' }, signal: AbortSignal.timeout(20000) });
      const j = await r.json().catch(() => null);
      return Response.json({ status: r.status, ms: Date.now() - t, data: j });
    }
    if (p.aidiag === 'bulletin') {
      const nw = await import('../../../lib/news.js');
      const h = await nw.anyBulletin();
      return Response.json(h ? { at: new Date(h.at), text: nw.bulletinText(h.data), items: h.data.items } : null);
    }
    if (p.aidiag === 'errors') {
      const { sql } = await import('../../../lib/db.js');
      return Response.json(await sql`select source, message, created_at from error_log where created_at > now() - interval '26 hours' order by created_at desc limit 400`);
    }
    if (p.aidiag === 'cfsub') {
      const cw = await import('../../../lib/cfworkers.js');
      if (p.do === 'rename' && p.acc && p.to) return Response.json(await cw.renameSubdomain(p.acc, p.to).catch((e) => ({ error: e.message })));
      return Response.json({ base: String(process.env.PUBLIC_BASE_URL || '').replace(/^https?:\/\//, ''), accounts: await cw.listWorkers().catch((e) => ({ error: e.message })) });
    }
    if (p.aidiag === 'viewlink') {
      const vl = await import('../../../lib/viewlinks.js');
      if (p.do === 'revoke') { await vl.revokeViewLink(p.id); return Response.json({ ok: true }); }
      if (p.do === 'list') return Response.json(await vl.listViewLinks());
      return Response.json(await vl.createViewLink(p.note || 'בדיקה'));
    }
    if (p.aidiag === 'hosts') {
      const sy = await import('../../../lib/systems.js');
      if (p.do === 'addsearch') return Response.json(await sy.addMainExtension(4, 'search', 'חיפוש בגוגל').catch((e) => ({ error: e.message })));
      if (p.do === 'status') return Response.json({ kavAllowed: sy.kavAllowed(), domains: await sy.domainsStatus() });
      if (p.do === 'move' && p.domain) return Response.json(await sy.moveOffDomain(p.domain, { baseUrl: process.env.PUBLIC_BASE_URL || new URL(request.url).origin }).catch((e) => ({ error: e.message })));
      if (p.do === 'hidemain') return Response.json(await sy.hideMainLinks().catch((e) => ({ error: e.message })));
      if (p.do === 'test') {
        const { sql } = await import('../../../lib/db.js');
        const rows = await sql`select did, worker_url from systems where status = 'active'`;
        const urls = [...rows.filter((r) => r.worker_url).map((r) => r.worker_url + '/__ping'), 'https://weinreich.site', 'https://www.weinreich.site', 'https://mivzak360.site', 'https://www.mivzak360.site', 'https://fixapp.site'];
        const out = await Promise.all(urls.map(async (u) => {
          const t = Date.now();
          try { const r = await fetch(u, { signal: AbortSignal.timeout(9000), redirect: 'manual' }); const txt = await r.text(); return { u, status: r.status, ms: Date.now() - t, loc: r.headers.get('location'), body: txt.replace(/\s+/g, ' ').slice(0, 100) }; }
          catch (e) { return { u, error: String(e?.message || e).slice(0, 150) }; }
        }));
        return Response.json(out);
      }
      if (p.do === 'setup') { const cw = await import('../../../lib/cfworkers.js'); return Response.json(await cw.setupDomains(sy.DEFAULT_DOMAINS).catch((e) => ({ error: e.message }))); }
      if (p.do === 'assign') return Response.json(await sy.assignHostsAll({ baseUrl: process.env.PUBLIC_BASE_URL || 'https://yemot-ai-dusky.vercel.app' }));
      return Response.json(await sy.domainsStatus());
    }
    if (p.aidiag === 'regenmenus') {
      const v = await import('../../../lib/voice.js');
      const { getSettings } = await import('../../../lib/store.js');
      const { refreshAllSystems } = await import('../../../lib/systems.js');
      const st = await getSettings();
      const main = st['menu.text'] ? await v.speakToPath(st['menu.text'], st['menu.path'] || '/M1000').catch((e) => ({ error: e.message })) : null;
      const baseUrl = process.env.PUBLIC_BASE_URL || 'https://yemot-ai-dusky.vercel.app';
      const systems = await refreshAllSystems({ baseUrl, speakMenu: v.speakToPath, limit: 30 });
      return Response.json({ menuText: st['menu.text'], main, systems });
    }
    if (p.aidiag === 'ab') {
      const v = await import('../../../lib/voice.js');
      const { stripNiqqud, nakdan } = await import('../../../lib/nakdan.js');
      const nq = 'רִאשׁוֹנָה, ירוּשָׁלַיִם מְאֻחֶדֶת תַּחַת רְשׁוּת אַחַת מֵאָז שְׁנַת 1967. שֵׁנִית, שְׁמוֹ הָעַתִּיק שֶׁל הַר הַבַּיִת הוּא הַר מֹרִיָּה. שְׁלִישִׁית, בָּעִיר פּוֹעֵל קַו הָרַכֶּבֶת הַקַּלָּה מֵאָז שְׁנַת 2011.';
      const plain = stripNiqqud(nq);
      const dicta = await nakdan(plain, 5000);
      if (p.set === 'custom') {
        const list = String(p.q || '').split('|').filter(Boolean).map((t, i) => ({ name: String(i + 1), text: t, rate: Number(p.rate) || 0 }));
        return Response.json(await v.ttsAB(list, p.voice || 'he-IL-Chirp3-HD-Charon', p.nq ? ai.transcribeNiqqud : ai.transcribeMp3));
      }
      if (p.set === 'voices') {
        const t = 'שלום, כאן בוטי. מחר בבוקר צפוי גשם בצפון, והטמפרטורות ירדו מעט. כדאי לצאת מוקדם, ולקחת מטריה. רוצה שאבדוק גם את זמני התפילות?';
        const names = String(p.list || 'Charon,Orus,Fenrir,Puck,Zephyr,Kore').split(',');
        const vs = [];
        for (const n of names) for (const r of [0, 15]) {
          const [res] = await v.ttsAB([{ name: `${n} ${r}`, text: t, rate: r }], `he-IL-Chirp3-HD-${n}`, ai.transcribeMp3);
          vs.push(res);
        }
        return Response.json({ text: t, results: vs });
      }
      if (p.set === 'num') {
        const { speakable } = await import('../../../lib/hebnum.js');
        const a = 'מחר בירושלים 22 מעלות, ובתל אביב 27 מעלות. הרכבת יוצאת בשעה 10:30 והכרטיס עולה 35 שקלים.';
        return Response.json(await v.ttsAB([
          { name: 'ספרות', text: a, rate: 15 },
          { name: 'מילים בלי ניקוד', text: stripNiqqud(speakable(a)), rate: 15 },
        ], p.voice || 'he-IL-Chirp3-HD-Charon', ai.transcribeMp3));
      }
      const variants = [
        { name: 'בלי ניקוד, מהירות 15', text: plain, rate: 15 },
        { name: 'בלי ניקוד, מהירות רגילה', text: plain, rate: 0 },
        { name: 'ניקוד AI, מהירות 15', text: nq, rate: 15 },
        { name: 'ניקוד AI, מהירות רגילה', text: nq, rate: 0 },
        { name: 'ניקוד דיקטה, מהירות 15', text: dicta, rate: 15 },
      ];
      return Response.json(await v.ttsAB(variants, p.voice || 'he-IL-Chirp3-HD-Charon', ai.transcribeMp3));
    }
    if (p.aidiag === 'last') {
      const { sql } = await import('../../../lib/db.js');
      const msgs = await sql`select role, text, created_at from messages order by id desc limit ${Number(p.n) || 16}`;
      const errs = await sql`select source, message, created_at from error_log where created_at > now() - interval '3 hours' order by created_at desc limit 30`;
      const { getSettings } = await import('../../../lib/store.js');
      const st = await getSettings();
      return Response.json({ settings: { niqqud: st['bot.niqqud'], nakdan: st['voice.nakdan'], voice: st['voice.name'], rate: st['voice.rate'], vertex: st['bot.vertex'] },
        msgs: msgs.reverse(), errs: errs.map((e) => ({ ...e, message: e.message.split('\n')[0].slice(0, 300) })) });
    }
    if (p.aidiag === 'nakdan') {
      const { nakdanTest } = await import('../../../lib/nakdan.js');
      return Response.json(await nakdanTest(p.q || undefined));
    }
    if (p.aidiag === 'rem') {
      // בדיקת תזכורות: פענוח בקשה (בלי לשמור), או שליחה עכשיו (run=1)
      const R = await import('../../../lib/reminders.js');
      if (p.run === '1') return Response.json(await R.runDue());
      if (p.cron) {
        const { hostsSchedules } = await import('../../../lib/cfworkers.js');
        return Response.json(await hostsSchedules(p.cron === 'install'));
      }
      if (p.tz) {
        // רשימות הצינתוקים במערכת הראשית + שלוחת רישום
        const tok = process.env.YEMOT_TOKEN;
        const api = (cmd, q) => fetch('https://www.call2all.co.il/ym/api/' + cmd, { method: 'POST', body: new URLSearchParams({ token: tok, ...q }) }).then((r) => r.json()).catch((e) => ({ error: String(e) }));
        return Response.json({
          lists: await api('TzintukimListManagement', { action: 'getlists' }),
          entries: p.tz !== '1' ? await api('TzintukimListManagement', { action: 'getlistEnteres', TzintukimList: p.tz }) : null,
          log: p.tz !== '1' ? await api('TzintukimListManagement', { action: 'getLogList', TzintukimList: p.tz }) : null,
          dir: await api('GetIVR2Dir', { path: 'ivr2:/9875' }),
        });
      }
      if (p.list === '1') {
        const { sql } = await import('../../../lib/db.js');
        return Response.json({
          reminders: await sql`select id, right(phone, 4) as phone, sys, caller_id, text, at, daily, active, last_sent, heard, last_error from reminders order by id desc limit 20`,
          registered: await sql`select right(phone, 4) as phone, sys, created_at from tz_registered order by created_at desc limit 20`,
        });
      }
      if (p.list === '1') {
        const { sql } = await import('../../../lib/db.js');
        return Response.json({
          reminders: await sql`select id, phone, sys, caller_id, text, at, daily, active, last_sent, heard, last_error, created_at from reminders order by id desc limit 20`,
          registered: await sql`select * from tz_registered order by created_at desc limit 20`,
          msgs: await sql`select phone, role, text, created_at from messages where created_at > now() - interval '30 minutes' order by created_at desc limit 12`,
        });
      }
      const { parseReminder } = await import('../../../lib/reminder-bot.js');
      const now = R.israelNowParts();
      const out = [];
      for (const t of String(p.q || '').split('|').filter(Boolean)) { const t0 = Date.now(); out.push({ t, ...(await parseReminder(t)), ms: Date.now() - t0 }); }
      return Response.json({ now, out });
    }
    if (p.aidiag === 'mod') {
      const tests = String(p.q || '').split('|').filter(Boolean);
      const out = [];
      for (const t of tests) { const t0 = Date.now(); out.push({ t, ...(await ai.moderate(t)), ms: Date.now() - t0 }); }
      return Response.json(out);
    }
    if (p.aidiag === 'regen') {
      const v = await import('../../../lib/voice.js');
      return Response.json(await v.regenAll({ budgetMs: 45000, before: p.before || null }));
    }
    if (p.aidiag === 'sttab') return Response.json(await (await import('../../../lib/sttab.js')).sttAB({ folder: p.folder || '1', n: Math.min(20, Number(p.n) || 8), skip: Number(p.skip) || 0, ...(p.eng ? { engines: p.eng.split(',') } : {}) }));
    if (p.aidiag === 'maps') return Response.json(await ai.mapsProbe(p.q || undefined));
    if (p.aidiag === 'bot') {
      const v = await import('../../../lib/voice.js');
      const { getSettings } = await import('../../../lib/store.js');
      const { creditStatus } = await import('../../../lib/credit.js');
      const cfg = await getSettings();
      const before = await creditStatus();
      const ai1 = await ai.vertexProbe();
      const text = ai1.text || 'זו בדיקה של הקול. כוכב מאיר באור של עצמו, וכוכב לכת מחזיר את האור של השמש. כדור הארץ הוא כוכב לכת.';
      const t = Date.now();
      const file = await v.say(text, { name: 'diag-bot-voice' });
      const ttsMs = Date.now() - t;
      const t2 = Date.now();
      const syn = await v.previewVoice(text, cfg['voice.name'], Number(cfg['voice.rate']) || 0).catch((e) => ({ error: String(e) }));
      return Response.json({ voice: cfg['voice.name'], rate: cfg['voice.rate'], ai: ai1, sayMs: ttsMs, file,
        synthOnlyMs: Date.now() - t2, engine: syn.engine, synthError: syn.error, creditBefore: before, creditAfter: await creditStatus() });
    }
    if (p.aidiag === 'tts') {
      const v = await import('../../../lib/voice.js');
      return Response.json({ tts: await v.testCloudTts(), vertex: (await ai.diagnose()).vertex });
    }
    return Response.json(p.aidiag === 'groq' ? { keys: await ai.groqKeysCheck(), ...(await ai.groqLimits()) } : await ai.diagnose());
  }
  // מערכת של משתמש (k) - הקבצים וההקלטות עוברים דרך הטוקן שלה
  const sys = await resolveSystem(p, request).catch(() => ({}));
  if (sys.denied) return reply(`id_list_message=t-${sys.denied.replace(/[.,]/g, ' ')}&go_to_folder=hangup`);
  enterSystem(sys);
  trackEntry(p, request, sys);
  if (p.hangup !== 'yes' && (await isBlocked(p.ApiPhone))) return reply(BLOCKED_REPLY);

  const sels = Object.keys(p)
    .filter((k) => /^sel\d+$/.test(k))
    .map((k) => Number(k.slice(3)))
    .sort((a, b) => a - b);
  const n = sels.length ? sels[sels.length - 1] : 0;
  const choice = n ? String(p[`sel${n}`]) : null;

  // יש מהדורה (גם אם קצת ישנה) - מקריאים מיד. אם ישנה, בונים חדשה ברקע אחרי התשובה.
  // אין מהדורה בכלל - קודם הודעת המתנה, ומיד אחריה ימות חוזרת לכאן (wait=None) ואז בונים
  let bulletin;
  let have = await anyBulletin();
  // בשבת ובחג לא בונים מהדורות בכלל - משמיעים את האחרונה שיש
  const holy = have ? (await holyState()).holy : false;
  // בלילה לא נבנות מהדורות לבד: אם המהדורה בת יותר משעה - בונים חדשה עכשיו בשביל המאזין (עם הודעת המתנה)
  if (have && !holy && !choice && isNight() && have.ageMs > 60 * 60 * 1000) have = null;
  if (have) {
    bulletin = have.data;
    // רענון ברקע + הכנת הקול מראש, כדי שהמאזין הבא יקבל את המהדורה החדשה מיד בלי להמתין להקראה.
    // waitUntil (ולא bg) כדי שהעבודה תסתיים ב-Vercel גם אחרי שהתשובה נשלחה
    if (have.stale && !holy) waitUntil((async () => {
      try { const b = await refreshBulletin(); await sayChunks(makeText(b), { voice: NEWS_VOICE }); await say(MENU, { cache: true, voice: NEWS_VOICE }); }
      catch (e) { console.error('חדשות ברקע:', e); }
    })());
  } else {
    if (!choice && !p.wait) return reply(tapRead([await say(WAIT, { cache: true, voice: NEWS_VOICE })], 'wait', 1));
    try {
      bulletin = isNight() ? await refreshBulletin() : await getBulletin();
    } catch (err) {
      logError('news', err);
      return reply(`id_list_message=${await say('סליחה, לא ניתן לטעון את החדשות כרגע. נסו שוב בעוד כמה דקות', { cache: true, voice: NEWS_VOICE })}&go_to_folder=/`);
    }
  }
  const items = bulletin.items;
  const bulletinText = makeText(bulletin);
  // מעקב האזנות (ברקע, לא מעכב את ההקראה)
  {
    const ev = !choice ? 'start' : choice === '0' ? 'back' : choice === 'None' ? 'end' : 'item';
    bg(() => trackListen(p, sys, ev, { item: choice, bulletinAt: have?.at ? new Date(have.at) : null }));
  }

  // כניסה לשלוחה, או בקשה לשמיעה חוזרת
  if (choice === '0') return reply(`id_list_message=${await say('חוזרים לתפריט הראשי.', { cache: true, voice: NEWS_VOICE })}&go_to_folder=/`);
  if (!choice) {
    // מהדורה בקטעים קצרים (אמין - כל קטע נשמר בנפרד, בלי כשל של הקראה ארוכה אחת)
    const [bChunks, m] = await Promise.all([sayChunks(bulletinText, { voice: NEWS_VOICE }), say(MENU, { cache: true, voice: NEWS_VOICE })]);
    return reply(tapRead([...bChunks, m], `sel${n + 1}`));
  }

  // לא הקישו כלום - יוצאים לתפריט הראשי
  if (choice === 'None') {
    return reply(`id_list_message=${await say('תודה שהאזנתם', { cache: true, voice: NEWS_VOICE })}&go_to_folder=/`);
  }

  const item = items[Number(choice) - 1];
  if (!item) {
    const [a, m] = await Promise.all([say(`אין ידיעה מספר ${choice}`, { cache: true, voice: NEWS_VOICE }), say(MENU, { cache: true, voice: NEWS_VOICE })]);
    return reply(tapRead([a, m], `sel${n + 1}`));
  }
  const [d, m] = await Promise.all([
    say(`${item.title}. ${item.details || item.summary}`, { cache: true, voice: NEWS_VOICE }),
    say(MENU_AFTER_ITEM, { cache: true, voice: NEWS_VOICE }),
  ]);
  return reply(tapRead([d, m], `sel${n + 1}`));
}

export const GET = handle;
export const POST = handle;
