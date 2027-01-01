'use client';
import { useState } from 'react';

export default function Connect() {
  const [mode, setMode] = useState('full');
  const [did, setDid] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [route, setRoute] = useState('yemot');
  const [slot, setSlot] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const services = [
    { route: 'yemot', label: 'בוטי — העוזר החכם', emoji: '🤖' },
    { route: 'news', label: 'מהדורת החדשות', emoji: '📰' },
    { route: 'transit', label: 'בוט התחבורה', emoji: '🚌' },
    { route: 'search', label: 'מידע על חנויות ועסקים', emoji: '🔎' },
    { route: 'translate', label: 'התרגומון', emoji: '🌐' },
    { route: 'weather', label: 'מזג האוויר', emoji: '☀️' },
  ];

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setResult(null);
    try {
      const r = await fetch('/api/connect', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ did, password, name, mode, route, slot }),
      });
      const d = await r.json();
      setResult(d.ok ? { ok: true, msg: d.message } : { ok: false, msg: d.error || 'שגיאה' });
    } catch { setResult({ ok: false, msg: 'שגיאת רשת. נסו שוב.' }); }
    setBusy(false);
  };

  return (
    <div className="wrap">
      <style>{css}</style>
      <div className="bg" />
      <main className="card">
        <div className="logo">בוטי</div>
        <h1>חברו את בוטי<br /><span>למערכת שלכם</span></h1>
        <p className="sub">העוזר החכם שבטלפון — חדשות, תחבורה, תרגום, מידע ועוד. חינם לגמרי, תוך דקה.</p>

        {result?.ok ? (
          <div className="done">
            <div className="check">✓</div>
            <h2>מעולה!</h2>
            <p>{result.msg}</p>
            <button className="btn ghost" onClick={() => { setResult(null); setDid(''); setPassword(''); }}>חיבור מערכת נוספת</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="seg">
              <button type="button" className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>מערכת מלאה</button>
              <button type="button" className={mode === 'embed' ? 'on' : ''} onClick={() => setMode('embed')}>שילוב בשלוחה</button>
            </div>
            <p className="hint">{mode === 'full' ? 'בוטי יהפוך לתפריט הראשי של המערכת שלכם, עם כל השירותים.' : 'בוטי ישולב בשלוחה אחת, והשאר נשאר שלכם.'}</p>

            <label>מספר המערכת בימות
              <input inputMode="numeric" dir="ltr" placeholder="0733123456" value={did} onChange={(e) => setDid(e.target.value)} required />
            </label>
            <label>סיסמת הניהול
              <input type="password" dir="ltr" placeholder="הסיסמה שלכם בימות" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <label>שם (לא חובה)
              <input placeholder="לזיהוי בלבד" value={name} onChange={(e) => setName(e.target.value)} />
            </label>

            {mode === 'embed' && (<>
              <label>איזה שירות לשלב?
                <div className="services">
                  {services.map((s) => (
                    <button type="button" key={s.route} className={route === s.route ? 'svc on' : 'svc'} onClick={() => setRoute(s.route)}>
                      <span>{s.emoji}</span>{s.label}
                    </button>
                  ))}
                </div>
              </label>
              <label>באיזו שלוחה?
                <input inputMode="numeric" dir="ltr" placeholder="למשל 6" value={slot} onChange={(e) => setSlot(e.target.value)} required />
              </label>
            </>)}

            {result && !result.ok && <div className="err">{result.msg}</div>}
            <button className="btn" disabled={busy}>{busy ? <span className="spin" /> : mode === 'full' ? 'חברו את בוטי' : 'שלבו את השירות'}</button>
            <p className="note">החיבור על אחריותכם בלבד. אין לנו אחריות על המערכת שלכם או על תקלות שייתכנו בה. הסיסמה משמשת לחיבור בלבד.</p>
          </form>
        )}
      </main>
      <footer>בוטי · העוזר החכם שבטלפון</footer>
    </div>
  );
}

const css = `
  *{box-sizing:border-box} html,body{margin:0}
  .wrap{min-height:100dvh;direction:rtl;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#eef2ff;
    display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;position:relative;overflow:hidden}
  .bg{position:fixed;inset:0;z-index:-1;background:radial-gradient(1200px 600px at 80% -10%,#3b2d7a 0%,transparent 60%),radial-gradient(900px 500px at 10% 110%,#0e5a6b 0%,transparent 55%),linear-gradient(160deg,#0b1020,#11152b 60%,#0b1020)}
  .bg::after{content:'';position:absolute;inset:0;background:radial-gradient(2px 2px at 20% 30%,#fff3,transparent),radial-gradient(2px 2px at 70% 60%,#fff2,transparent),radial-gradient(1px 1px at 40% 80%,#fff3,transparent);opacity:.5}
  .card{width:100%;max-width:440px;background:rgba(20,24,44,.72);backdrop-filter:blur(16px);border:1px solid #ffffff1a;
    border-radius:24px;padding:30px 26px;box-shadow:0 30px 80px #0008,0 0 0 1px #ffffff0d inset}
  .logo{display:inline-block;font-weight:800;font-size:15px;letter-spacing:.5px;padding:6px 14px;border-radius:999px;
    background:linear-gradient(135deg,#7c6bff,#3bc9db);color:#0b1020;margin-bottom:16px}
  h1{font-size:30px;line-height:1.15;margin:0 0 10px;font-weight:800}
  h1 span{background:linear-gradient(135deg,#9d8bff,#53d7e8);-webkit-background-clip:text;background-clip:text;color:transparent}
  .sub{color:#aab3d4;font-size:14.5px;line-height:1.6;margin:0 0 22px}
  .seg{display:flex;gap:6px;background:#0c1024;border:1px solid #ffffff14;border-radius:14px;padding:5px;margin-bottom:8px}
  .seg button{flex:1;padding:11px;border:0;border-radius:10px;background:transparent;color:#aab3d4;font-size:14.5px;font-weight:700;cursor:pointer;transition:.15s}
  .seg button.on{background:linear-gradient(135deg,#6b5cff,#38c6db);color:#fff;box-shadow:0 6px 18px #6b5cff55}
  .hint{color:#8b93b8;font-size:12.5px;margin:0 2px 18px}
  label{display:block;font-size:13px;color:#c7cef0;font-weight:600;margin-bottom:14px}
  input{width:100%;margin-top:7px;padding:13px 14px;border-radius:12px;border:1px solid #ffffff1f;background:#0c1024;color:#fff;font-size:16px;outline:none;transition:.15s}
  input:focus{border-color:#6b5cff;box-shadow:0 0 0 3px #6b5cff33}
  input::placeholder{color:#59618a}
  .services{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}
  .svc{display:flex;align-items:center;gap:7px;padding:11px 12px;border-radius:12px;border:1px solid #ffffff1a;background:#0c1024;color:#cdd4f2;font-size:13px;font-weight:600;cursor:pointer;text-align:right;transition:.15s}
  .svc span{font-size:17px}
  .svc.on{border-color:#6b5cff;background:#6b5cff1f;color:#fff}
  .btn{width:100%;padding:15px;border:0;border-radius:14px;background:linear-gradient(135deg,#6b5cff,#38c6db);color:#fff;font-size:16.5px;font-weight:800;cursor:pointer;margin-top:4px;box-shadow:0 12px 30px #6b5cff44;transition:.15s}
  .btn:hover{filter:brightness(1.07)} .btn:disabled{opacity:.7}
  .btn.ghost{background:#ffffff12;box-shadow:none}
  .note{color:#737ba3;font-size:11.5px;line-height:1.6;margin:14px 2px 0;text-align:center}
  .err{background:#ff4d6d1a;border:1px solid #ff4d6d55;color:#ffb3c2;padding:11px 14px;border-radius:12px;font-size:13.5px;margin-bottom:14px}
  .done{text-align:center;padding:10px 0}
  .done .check{width:64px;height:64px;border-radius:50%;margin:0 auto 14px;display:flex;align-items:center;justify-content:center;font-size:34px;background:linear-gradient(135deg,#34d399,#10b981);color:#fff;box-shadow:0 10px 30px #10b98155}
  .done h2{margin:0 0 8px;font-size:24px} .done p{color:#aab3d4;font-size:15px;line-height:1.6;margin:0 0 20px}
  .spin{display:inline-block;width:18px;height:18px;border:2.5px solid #fff5;border-top-color:#fff;border-radius:50%;animation:sp .7s linear infinite;vertical-align:-3px}
  @keyframes sp{to{transform:rotate(360deg)}}
  footer{margin-top:24px;color:#59618a;font-size:12.5px}
`;
