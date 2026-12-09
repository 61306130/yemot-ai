'use client';
// מסך ההצבעה לקהל (מקרן / טלוויזיה). מתעדכן כל 3 שניות. ההגדרות - מאתר הניהול, לשונית "תצוגה לקהל"
import { useEffect, useRef, useState, use } from 'react';

const THEMES = {
  aurora: { bg: '#05060f', glow1: '#7c5cff', glow2: '#19d3ff', glow3: '#ff5c9d', text: '#f4f6ff', muted: 'rgba(244,246,255,.62)', card: 'rgba(255,255,255,.055)', line: 'rgba(255,255,255,.10)',
    bars: [['#7c5cff', '#19d3ff'], ['#ff5c9d', '#ff9f5c'], ['#19d3ff', '#2ee6a8'], ['#ffd166', '#ff8a5c'], ['#a78bfa', '#f472b6'], ['#2ee6a8', '#19d3ff']] },
  midnight: { bg: '#020617', glow1: '#1d4ed8', glow2: '#0ea5e9', glow3: '#312e81', text: '#e2e8f0', muted: 'rgba(226,232,240,.6)', card: 'rgba(148,163,184,.07)', line: 'rgba(148,163,184,.14)',
    bars: [['#3b82f6', '#22d3ee'], ['#6366f1', '#a78bfa'], ['#0ea5e9', '#38bdf8'], ['#14b8a6', '#2dd4bf'], ['#8b5cf6', '#c084fc'], ['#0284c7', '#7dd3fc']] },
  gold: { bg: '#0b0905', glow1: '#b45309', glow2: '#f59e0b', glow3: '#7c2d12', text: '#fff8e7', muted: 'rgba(255,248,231,.6)', card: 'rgba(255,214,120,.06)', line: 'rgba(255,214,120,.16)',
    bars: [['#f59e0b', '#fde68a'], ['#d97706', '#fbbf24'], ['#b45309', '#f59e0b'], ['#ca8a04', '#fde047'], ['#c2410c', '#fb923c'], ['#a16207', '#facc15']] },
  light: { bg: '#f6f7fb', glow1: '#c7d2fe', glow2: '#a5f3fc', glow3: '#fbcfe8', text: '#0f172a', muted: 'rgba(15,23,42,.55)', card: 'rgba(255,255,255,.8)', line: 'rgba(15,23,42,.08)',
    bars: [['#6366f1', '#06b6d4'], ['#ec4899', '#f97316'], ['#0ea5e9', '#10b981'], ['#f59e0b', '#ef4444'], ['#8b5cf6', '#ec4899'], ['#14b8a6', '#3b82f6']] },
};

// מספר שרץ בעדינות לערך החדש
function useCount(v, ms = 900) {
  const [x, setX] = useState(v || 0);
  const from = useRef(v || 0);
  useEffect(() => {
    const a = from.current, b = Number(v) || 0, t0 = performance.now();
    if (a === b) return;
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      const cur = a + (b - a) * e;
      setX(cur);
      if (k < 1) raf = requestAnimationFrame(step); else from.current = b;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v, ms]);
  return x;
}
const Num = ({ v, dec = 0 }) => { const x = useCount(v); return <>{dec ? x.toFixed(dec) : Math.round(x).toLocaleString('he-IL')}</>; };

function Confetti({ T }) {
  const pieces = Array.from({ length: 140 }, (_, i) => i);
  const cols = T.bars.flat();
  return (
    <div style={{ position: 'fixed', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 5 }}>
      {pieces.map((i) => {
        const left = (i * 37) % 100, delay = (i % 20) * 0.12, dur = 3.2 + (i % 7) * 0.35, size = 8 + (i % 5) * 3;
        return <i key={i} style={{ position: 'absolute', top: -30, left: `${left}%`, width: size, height: size * 0.45, background: cols[i % cols.length], borderRadius: 2,
          animation: `fall ${dur}s ${delay}s cubic-bezier(.3,.6,.4,1) infinite`, transform: `rotate(${i * 23}deg)` }} />;
      })}
    </div>
  );
}

export default function Live({ params }) {
  const { t } = use(params);
  const [d, setD] = useState(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/live?t=${encodeURIComponent(t)}`, { cache: 'no-store' });
        if (r.status === 404) { setErr(true); return; }
        const j = await r.json();
        if (!stop) { setD(j); setErr(false); }
      } catch {}
    };
    tick();
    const id = setInterval(tick, 3000);
    return () => { stop = true; clearInterval(id); };
  }, [t]);

  const T = THEMES[d?.cfg?.theme] || THEMES.aurora;
  const S = d?.cfg?.scale || 1;
  const fs = (px) => `calc(${px * S}px + ${px * S * 0.04}vw)`;

  if (err || !d) {
    return <Shell T={T}><div style={{ margin: 'auto', fontSize: 30, color: T.muted }}>{err ? 'הקישור לא תקין או שהוחלף' : 'טוען…'}</div></Shell>;
  }
  const c = d.cfg;
  const val = (r) => (c.mode === 'combined' ? r.final : c.mode === 'votes' ? r.votes : r.pct);
  const max = Math.max(1, ...d.rows.filter((r) => !r.hidden).map(val));
  const rowH = d.rows.length > 10 ? 64 : d.rows.length > 6 ? 82 : 100;
  const winner = c.reveal && d.revealDone;

  return (
    <Shell T={T}>
      {winner && <Confetti T={T} />}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, marginBottom: '3.5vh' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: fs(54), fontWeight: 900, letterSpacing: '-.02em', lineHeight: 1.05,
            background: `linear-gradient(90deg, ${T.text}, ${T.bars[0][1]})`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>{d.title}</h1>
          {d.subtitle && <div style={{ marginTop: 10, fontSize: fs(24), color: T.muted, fontWeight: 500 }}>{d.subtitle}</div>}
        </div>
        {c.showLive && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 20px', borderRadius: 999, background: T.card, border: `1px solid ${T.line}`, fontSize: fs(18), fontWeight: 700, whiteSpace: 'nowrap', backdropFilter: 'blur(12px)' }}>
            <span style={{ width: 13, height: 13, borderRadius: 99, background: d.isOpen ? '#ff3b5c' : T.muted, boxShadow: d.isOpen ? '0 0 0 0 rgba(255,59,92,.7)' : 'none', animation: d.isOpen ? 'ping 1.6s infinite' : 'none' }} />
            {d.isOpen ? 'שידור חי' : 'ההצבעה נסגרה'}
          </div>)}
      </header>

      {(c.showTotal || d.phone) && (
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginBottom: '4vh' }}>
          {c.showTotal && <Pill T={T} big={<Num v={d.total} />} small="מצביעים" fs={fs} />}
          {c.showTotal && d.isOpen && d.last10m > 0 && <Pill T={T} big={<>+<Num v={d.last10m} /></>} small="ב-10 הדקות האחרונות" fs={fs} />}
          {d.phone && <Pill T={T} big={d.phone} small="להצבעה חייגו" fs={fs} accent />}
        </div>)}

      {c.blackout || c.mode === 'count' ? (
        <div style={{ margin: 'auto', textAlign: 'center' }}>
          {c.mode === 'count' && !c.blackout ? <>
            <div style={{ fontSize: fs(200), fontWeight: 900, lineHeight: 1, letterSpacing: '-.04em' }}><Num v={d.total} /></div>
            <div style={{ fontSize: fs(34), color: T.muted, marginTop: 12 }}>מצביעים עד עכשיו</div>
          </> : <>
            <div style={{ fontSize: fs(64), fontWeight: 900 }}>ההצבעה בעיצומה</div>
            <div style={{ fontSize: fs(28), color: T.muted, marginTop: 14 }}>התוצאות ייחשפו בקרוב…</div>
          </>}
        </div>
      ) : (
        <div style={{ position: 'relative', height: d.rows.length * (rowH * S + 14) }}>
          {d.rows.map((r, i) => {
            const [g1, g2] = T.bars[(r.place - 1) % T.bars.length];
            const top = i * (rowH * S + 14);
            const lead = r.place === 1 && !r.hidden && val(r) > 0;
            return (
              <div key={r.key} style={{ position: 'absolute', insetInline: 0, top, height: rowH * S, transition: 'top .9s cubic-bezier(.2,.8,.2,1)',
                display: 'grid', gridTemplateColumns: `${c.showNums ? `${rowH * S * 0.78}px ` : ''}minmax(180px, 26%) 1fr ${c.showValues ? 'minmax(150px, 13%)' : ''}`, alignItems: 'center', gap: '1.4vw',
                padding: '0 1.4vw', borderRadius: 22, background: lead && winner ? `linear-gradient(90deg, ${g1}33, transparent)` : T.card, border: `1px solid ${lead ? g1 + '88' : T.line}`,
                boxShadow: lead ? `0 0 40px ${g1}44` : 'none', backdropFilter: 'blur(10px)', animation: r.hidden ? 'none' : 'rise .7s both' }}>
                {c.showNums && <div style={{ width: rowH * S * 0.62, height: rowH * S * 0.62, borderRadius: 16, display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: fs(24),
                  background: r.hidden ? T.line : `linear-gradient(135deg, ${g1}, ${g2})`, color: '#fff' }}>{r.hidden ? r.place : r.num}</div>}
                <div style={{ fontSize: fs(30), fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {r.hidden ? <span style={{ color: T.muted, letterSpacing: '.3em' }}>? ? ?</span> : <>{lead && c.showCrown ? '👑 ' : ''}{r.name}</>}
                </div>
                <div style={{ height: '42%', borderRadius: 999, background: T.line, overflow: 'hidden' }}>
                  {!r.hidden && <div style={{ width: `${Math.max(2, (val(r) / max) * 100)}%`, height: '100%', borderRadius: 999, background: `linear-gradient(90deg, ${g1}, ${g2})`,
                    boxShadow: `0 0 24px ${g1}66`, transition: 'width 1s cubic-bezier(.2,.8,.2,1)', position: 'relative', overflow: 'hidden' }}>
                    <span style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent)', animation: 'shine 2.8s infinite' }} />
                  </div>}
                </div>
                {c.showValues && <div style={{ textAlign: 'left', fontSize: fs(30), fontWeight: 900, fontVariantNumeric: 'tabular-nums' }}>
                  {r.hidden ? '' : c.mode === 'combined' ? <><Num v={r.final} dec={1} /><small style={{ fontSize: '.55em', color: T.muted }}> נק'</small></>
                    : c.mode === 'votes' ? <><Num v={r.votes} /><small style={{ fontSize: '.5em', color: T.muted }}> · {r.pct}%</small></> : <><Num v={r.pct} dec={1} />%</>}
                </div>}
              </div>);
          })}
        </div>
      )}

      {winner && d.rows[0] && !d.rows[0].hidden && (
        <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', zIndex: 4, background: 'radial-gradient(circle at 50% 45%, rgba(0,0,0,.25), rgba(0,0,0,.7))', animation: 'fade 1s both, fadeout 1.2s 9s forwards', pointerEvents: 'none' }}>
          <div style={{ textAlign: 'center', animation: 'pop 1.1s cubic-bezier(.2,1.4,.4,1) both' }}>
            <div style={{ fontSize: fs(120) }}>🏆</div>
            <div style={{ fontSize: fs(34), color: '#fff', opacity: 0.85, fontWeight: 600 }}>המקום הראשון</div>
            <div style={{ fontSize: fs(96), fontWeight: 900, color: '#fff', letterSpacing: '-.03em', textShadow: `0 0 60px ${T.bars[0][0]}` }}>{d.rows[0].name}</div>
          </div>
        </div>)}

      <footer style={{ marginTop: 'auto', paddingTop: '3vh', display: 'flex', justifyContent: 'space-between', color: T.muted, fontSize: fs(14) }}>
        <span>{c.mode === 'combined' ? 'שופטים 60% · מאזינים 40%' : ''}</span><span>בוטי · מבזק 360</span>
      </footer>
    </Shell>
  );
}

function Pill({ T, big, small, fs, accent }) {
  return (
    <div style={{ padding: '14px 26px', borderRadius: 22, background: accent ? `linear-gradient(135deg, ${T.bars[0][0]}, ${T.bars[0][1]})` : T.card,
      border: `1px solid ${accent ? 'transparent' : T.line}`, color: accent ? '#fff' : T.text, backdropFilter: 'blur(12px)' }}>
      <div style={{ fontSize: fs(36), fontWeight: 900, lineHeight: 1.1, direction: 'ltr', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{big}</div>
      <div style={{ fontSize: fs(15), opacity: 0.8, marginTop: 4, fontWeight: 600 }}>{small}</div>
    </div>
  );
}

function Shell({ T, children }) {
  return (
    <main dir="rtl" style={{ minHeight: '100vh', boxSizing: 'border-box', padding: '5vh 5vw', color: T.text, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden',
      fontFamily: "'Heebo','Rubik',system-ui,sans-serif", background: T.bg }}>
      <div aria-hidden style={{ position: 'fixed', inset: '-20%', zIndex: 0, pointerEvents: 'none', filter: 'blur(80px)', opacity: 0.55,
        background: `radial-gradient(40% 35% at 15% 20%, ${T.glow1}, transparent 70%), radial-gradient(35% 30% at 85% 15%, ${T.glow2}, transparent 70%), radial-gradient(40% 40% at 60% 95%, ${T.glow3}, transparent 70%)`,
        animation: 'drift 18s ease-in-out infinite alternate' }} />
      <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', flex: 1 }}>{children}</div>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700;800;900&display=swap');
        body{margin:0;background:${T.bg}}
        @keyframes ping{0%{box-shadow:0 0 0 0 rgba(255,59,92,.7)}70%{box-shadow:0 0 0 14px rgba(255,59,92,0)}100%{box-shadow:0 0 0 0 rgba(255,59,92,0)}}
        @keyframes shine{0%{transform:translateX(120%)}60%,100%{transform:translateX(-120%)}}
        @keyframes drift{0%{transform:translate3d(0,0,0) scale(1)}100%{transform:translate3d(-4%,3%,0) scale(1.08)}}
        @keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
        @keyframes fall{0%{transform:translateY(-5vh) rotate(0)}100%{transform:translateY(110vh) rotate(720deg)}}
        @keyframes pop{0%{opacity:0;transform:scale(.4)}100%{opacity:1;transform:scale(1)}}
        @keyframes fade{from{opacity:0}to{opacity:1}}
        @keyframes fadeout{to{opacity:0;visibility:hidden}}
      `}</style>
    </main>
  );
}
