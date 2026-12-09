'use client';
// תצוגה חיה של ההצבעה - למסך / מקרן מול הקהל. מתעדכן כל 3 שניות
import { useEffect, useState, use } from 'react';

const COLORS = ['#38bdf8', '#a78bfa', '#f472b6', '#fb923c', '#34d399', '#facc15', '#60a5fa', '#f87171', '#2dd4bf', '#c084fc'];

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

  if (err) return <Shell><div style={{ fontSize: 28, opacity: 0.7 }}>הקישור לא תקין או שהוחלף</div></Shell>;
  if (!d) return <Shell><div style={{ fontSize: 28, opacity: 0.6 }}>טוען…</div></Shell>;

  const max = Math.max(1, ...d.rows.map((r) => (d.mode === 'combined' ? r.final : d.mode === 'votes' ? r.votes : r.pct)));
  return (
    <Shell>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: '3vh' }}>
        <h1 style={{ fontSize: 'clamp(32px, 5vw, 72px)', margin: 0, fontWeight: 800, letterSpacing: '-1px' }}>{d.title}</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 'clamp(16px, 1.8vw, 26px)' }}>
          <span style={{ width: 16, height: 16, borderRadius: 99, background: d.isOpen ? '#ef4444' : '#64748b', boxShadow: d.isOpen ? '0 0 18px #ef4444' : 'none', animation: d.isOpen ? 'pulse 1.4s infinite' : 'none' }} />
          {d.isOpen ? 'ההצבעה פתוחה - שידור חי' : 'ההצבעה סגורה'}
        </div>
      </div>
      <div style={{ fontSize: 'clamp(20px, 2.4vw, 36px)', opacity: 0.85, marginBottom: '4vh' }}>
        {d.total.toLocaleString('he-IL')} מצביעים{d.mode === 'combined' ? ' · שופטים 60% + מאזינים 40%' : ''}
      </div>
      {d.mode === 'count' ? (
        <div style={{ fontSize: 'clamp(80px, 18vw, 260px)', fontWeight: 900, lineHeight: 1 }}>{d.total.toLocaleString('he-IL')}</div>
      ) : (
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '2vh' }}>
          {d.rows.map((r, i) => {
            const v = d.mode === 'combined' ? r.final : d.mode === 'votes' ? r.votes : r.pct;
            const label = d.mode === 'combined' ? `${r.final.toFixed(1)} נק'` : d.mode === 'votes' ? `${r.votes} (${r.pct}%)` : `${r.pct}%`;
            return (
              <div key={r.num} style={{ display: 'grid', gridTemplateColumns: 'minmax(160px, 22vw) 1fr minmax(120px, 12vw)', alignItems: 'center', gap: '1.5vw' }}>
                <div style={{ fontSize: 'clamp(18px, 2.2vw, 34px)', fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {i === 0 && v > 0 ? '👑 ' : ''}{r.num}. {r.name}
                </div>
                <div style={{ height: 'clamp(22px, 4.5vh, 54px)', background: 'rgba(255,255,255,.07)', borderRadius: 14, overflow: 'hidden' }}>
                  <div style={{ width: `${(v / max) * 100}%`, height: '100%', borderRadius: 14, background: `linear-gradient(90deg, ${COLORS[i % COLORS.length]}, ${COLORS[i % COLORS.length]}aa)`, transition: 'width .9s cubic-bezier(.2,.8,.2,1)' }} />
                </div>
                <div style={{ fontSize: 'clamp(18px, 2.2vw, 34px)', fontWeight: 800, textAlign: 'left', fontVariantNumeric: 'tabular-nums' }}>{label}</div>
              </div>
            );
          })}
        </div>
      )}
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}} body{margin:0}`}</style>
    </Shell>
  );
}

function Shell({ children }) {
  return (
    <main dir="rtl" style={{ minHeight: '100vh', boxSizing: 'border-box', padding: '5vh 5vw', background: 'radial-gradient(1200px 700px at 80% -10%, #1e3a8a55, transparent), #060b16', color: '#f1f5f9', fontFamily: 'Heebo, Rubik, Arial, sans-serif', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
      {children}
    </main>
  );
}
