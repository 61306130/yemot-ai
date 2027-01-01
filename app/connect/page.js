'use client';
import { useState } from 'react';

// קישור לפתיחת מערכת חדשה בימות המשיח (למי שעדיין אין לו קו)
const YEMOT_SIGNUP = 'https://www.call2all.co.il/';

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
    { route: 'yemot', label: 'בוטי — העוזר החכם', emoji: '🤖', desc: 'שואלים כל שאלה בקול, ובוטי עונה' },
    { route: 'news', label: 'מהדורת חדשות', emoji: '📰', desc: 'מהדורה מתעדכנת מכל האתרים' },
    { route: 'transit', label: 'בוט התחבורה', emoji: '🚌', desc: 'זמני נסיעה ומסלולים' },
    { route: 'search', label: 'חנויות ועסקים', emoji: '🔎', desc: 'טלפון, כתובת ושעות פתיחה' },
    { route: 'translate', label: 'תרגומון', emoji: '🌐', desc: 'תרגום חי בשיחה' },
    { route: 'weather', label: 'מזג האוויר', emoji: '☀️', desc: 'התחזית לכל מקום' },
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
      if (d.ok) window.scrollTo({ top: document.getElementById('form')?.offsetTop - 20 || 0, behavior: 'smooth' });
    } catch { setResult({ ok: false, msg: 'שגיאת רשת. נסו שוב.' }); }
    setBusy(false);
  };

  const toForm = () => document.getElementById('form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="wrap">
      <style>{css}</style>
      <div className="bg" />

      {/* ===== Hero ===== */}
      <header className="hero">
        <div className="logo"><span className="dot" />בוטי</div>
        <h1>הפכו את הקו שלכם<br /><span>לקו חכם</span></h1>
        <p className="lead">
          בוטי הוא עוזר בינה מלאכותית שמדבר עברית — שואלים אותו כל שאלה בקול, והוא עונה.
          בלחיצה אחת אפשר לחבר אותו לכל מערכת בימות המשיח ולהוסיף לה חדשות, תחבורה, תרגום, מידע ומזג אוויר. <b>חינם לגמרי, תוך דקה.</b>
        </p>
        <div className="cta">
          <button className="btn" onClick={toForm}>חברו את בוטי עכשיו</button>
          <a className="btn ghost" href={YEMOT_SIGNUP} target="_blank" rel="noopener noreferrer">אין לכם קו? פתחו מערכת בימות המשיח ↗</a>
        </div>
        <div className="badges">
          <span>✓ חינם לגמרי</span><span>✓ תוך דקה</span><span>✓ בלי התקנה</span><span>✓ כשר לטלפון</span>
        </div>
      </header>

      {/* ===== מה בוטי מוסיף ===== */}
      <section className="feat">
        <h2>מה מקבלים</h2>
        <div className="grid">
          {services.map((s) => (
            <div className="fcard" key={s.route}>
              <div className="fe">{s.emoji}</div>
              <div className="ft">{s.label}</div>
              <div className="fd">{s.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ===== איך זה עובד ===== */}
      <section className="steps">
        <h2>איך מחברים?</h2>
        <div className="sgrid">
          <div className="step"><div className="num">1</div><div><b>מזינים פרטים</b><p>מספר המערכת והסיסמה שלכם בימות</p></div></div>
          <div className="step"><div className="num">2</div><div><b>בוחרים איך</b><p>כל המערכת, או שילוב בשלוחה אחת</p></div></div>
          <div className="step"><div className="num">3</div><div><b>מתקשרים</b><p>בוטי כבר פעיל על הקו שלכם</p></div></div>
        </div>
      </section>

      {/* ===== הטופס ===== */}
      <section className="formsec" id="form">
        <div className="card">
          {result?.ok ? (
            <div className="done">
              <div className="check">✓</div>
              <h2>הקו שלכם מחובר!</h2>
              <p>{result.msg}</p>
              <button className="btn ghost" onClick={() => { setResult(null); setDid(''); setPassword(''); setName(''); }}>חיבור מערכת נוספת</button>
            </div>
          ) : (
            <form onSubmit={submit}>
              <h2 className="fh">חיבור מערכת</h2>
              <div className="seg">
                <button type="button" className={mode === 'full' ? 'on' : ''} onClick={() => setMode('full')}>מערכת מלאה</button>
                <button type="button" className={mode === 'embed' ? 'on' : ''} onClick={() => setMode('embed')}>שילוב בשלוחה</button>
              </div>
              <p className="hint">{mode === 'full' ? 'בוטי יהפוך לתפריט הראשי של המערכת, עם כל השירותים.' : 'בוטי ישולב בשלוחה אחת שתבחרו, והשאר נשאר שלכם.'}</p>

              <label>מספר המערכת בימות
                <input inputMode="numeric" dir="ltr" placeholder="0733123456" value={did} onChange={(e) => setDid(e.target.value)} required />
              </label>
              <label>סיסמת הניהול בימות
                <input type="password" dir="ltr" placeholder="הסיסמה שלכם בימות" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </label>
              <label>שם <span className="opt">(לא חובה)</span>
                <input placeholder="לזיהוי בלבד" value={name} onChange={(e) => setName(e.target.value)} />
              </label>

              {mode === 'embed' && (<>
                <label>איזה שירות לשלב?</label>
                <div className="services">
                  {services.map((s) => (
                    <button type="button" key={s.route} className={route === s.route ? 'svc on' : 'svc'} onClick={() => setRoute(s.route)}>
                      <span>{s.emoji}</span>{s.label}
                    </button>
                  ))}
                </div>
                <label>באיזו שלוחה?
                  <input inputMode="numeric" dir="ltr" placeholder="למשל 6" value={slot} onChange={(e) => setSlot(e.target.value)} required />
                </label>
              </>)}

              {result && !result.ok && <div className="err">{result.msg}</div>}
              <button className="btn wide" disabled={busy}>{busy ? <span className="spin" /> : mode === 'full' ? 'חברו את בוטי' : 'שלבו את השירות'}</button>
              <p className="note">החיבור על אחריותכם בלבד. אין לנו אחריות על המערכת שלכם או על תקלות שייתכנו בה. הסיסמה משמשת לחיבור בלבד ואינה נשמרת לשום שימוש אחר.</p>
            </form>
          )}
        </div>
        <a className="open" href={YEMOT_SIGNUP} target="_blank" rel="noopener noreferrer">
          <div>
            <b>עדיין אין לכם מערכת?</b>
            <span>פתחו קו חדש בימות המשיח — וחזרו לחבר את בוטי</span>
          </div>
          <div className="arr">↗</div>
        </a>
      </section>

      <footer>בוטי · העוזר החכם שבטלפון</footer>
    </div>
  );
}

const css = `
  *{box-sizing:border-box} html,body{margin:0;scroll-behavior:smooth}
  .wrap{min-height:100dvh;direction:rtl;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#eef2ff;
    display:flex;flex-direction:column;align-items:center;padding:0 18px 40px;position:relative;overflow-x:hidden}
  .bg{position:fixed;inset:0;z-index:-1;background:
    radial-gradient(1100px 620px at 82% -12%,#3a2c86 0%,transparent 58%),
    radial-gradient(900px 520px at 6% 8%,#0e5f72 0%,transparent 52%),
    radial-gradient(800px 700px at 50% 120%,#24185e 0%,transparent 55%),
    linear-gradient(165deg,#0a0e1d,#0e1329 55%,#0a0e1d)}
  .bg::after{content:'';position:absolute;inset:0;opacity:.6;background:
    radial-gradient(2px 2px at 18% 24%,#fff3,transparent),radial-gradient(2px 2px at 72% 40%,#fff2,transparent),
    radial-gradient(1.5px 1.5px at 42% 72%,#fff3,transparent),radial-gradient(1.5px 1.5px at 88% 78%,#fff2,transparent)}

  /* Hero */
  .hero{width:100%;max-width:620px;text-align:center;padding:46px 4px 26px}
  .logo{display:inline-flex;align-items:center;gap:8px;font-weight:800;font-size:15px;letter-spacing:.4px;padding:7px 16px;border-radius:999px;
    background:rgba(255,255,255,.06);border:1px solid #ffffff1f;margin-bottom:26px}
  .logo .dot{width:9px;height:9px;border-radius:50%;background:linear-gradient(135deg,#7c6bff,#3bc9db);box-shadow:0 0 12px #6b5cffaa}
  h1{font-size:clamp(32px,8vw,52px);line-height:1.08;margin:0 0 16px;font-weight:900;letter-spacing:-1px}
  h1 span{background:linear-gradient(135deg,#9d8bff,#53d7e8);-webkit-background-clip:text;background-clip:text;color:transparent}
  .lead{color:#b3bbdd;font-size:clamp(15px,2.6vw,17px);line-height:1.7;margin:0 auto 26px;max-width:540px}
  .lead b{color:#eef2ff}
  .cta{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-bottom:22px}
  .badges{display:flex;gap:8px 18px;justify-content:center;flex-wrap:wrap;color:#8f98c2;font-size:13px;font-weight:600}
  .badges span{white-space:nowrap}

  .btn{padding:15px 26px;border:0;border-radius:14px;background:linear-gradient(135deg,#6b5cff,#38c6db);color:#fff;font-size:16px;font-weight:800;
    cursor:pointer;box-shadow:0 14px 34px #6b5cff4d;transition:.16s;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;gap:8px}
  .btn:hover{filter:brightness(1.08);transform:translateY(-1px)} .btn:disabled{opacity:.7}
  .btn.ghost{background:rgba(255,255,255,.08);box-shadow:none;border:1px solid #ffffff22;font-weight:700;font-size:15px}
  .btn.wide{width:100%;padding:16px;font-size:16.5px;margin-top:4px}

  section{width:100%;max-width:620px}
  section h2{font-size:clamp(20px,4vw,26px);font-weight:800;text-align:center;margin:0 0 20px}

  /* Features */
  .feat{margin-top:18px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .fcard{background:rgba(20,24,46,.6);border:1px solid #ffffff14;border-radius:18px;padding:18px 16px;transition:.16s}
  .fcard:hover{border-color:#6b5cff55;transform:translateY(-2px);background:rgba(28,32,60,.7)}
  .fe{font-size:26px;margin-bottom:8px}
  .ft{font-weight:800;font-size:15px;margin-bottom:4px}
  .fd{color:#99a2c8;font-size:12.5px;line-height:1.5}

  /* Steps */
  .steps{margin-top:40px}
  .sgrid{display:flex;flex-direction:column;gap:12px}
  .step{display:flex;align-items:center;gap:14px;background:rgba(20,24,46,.5);border:1px solid #ffffff12;border-radius:16px;padding:16px 18px}
  .step .num{width:38px;height:38px;flex:0 0 auto;border-radius:12px;display:grid;place-items:center;font-weight:900;font-size:18px;
    background:linear-gradient(135deg,#6b5cff,#38c6db);color:#fff;box-shadow:0 8px 20px #6b5cff44}
  .step b{font-size:15.5px} .step p{margin:2px 0 0;color:#99a2c8;font-size:13px}

  /* Form */
  .formsec{margin-top:44px}
  .card{background:rgba(18,22,42,.78);backdrop-filter:blur(16px);border:1px solid #ffffff1c;border-radius:24px;padding:28px 24px;
    box-shadow:0 30px 80px #0009,0 0 0 1px #ffffff0d inset}
  .fh{text-align:right;margin:0 0 18px;font-size:22px}
  .seg{display:flex;gap:6px;background:#0b0f22;border:1px solid #ffffff14;border-radius:14px;padding:5px;margin-bottom:10px}
  .seg button{flex:1;padding:12px;border:0;border-radius:10px;background:transparent;color:#aab3d4;font-size:14.5px;font-weight:700;cursor:pointer;transition:.15s}
  .seg button.on{background:linear-gradient(135deg,#6b5cff,#38c6db);color:#fff;box-shadow:0 6px 18px #6b5cff55}
  .hint{color:#8b93b8;font-size:12.5px;margin:0 2px 18px;line-height:1.5}
  label{display:block;font-size:13px;color:#c7cef0;font-weight:600;margin-bottom:14px}
  label .opt{color:#6b7299;font-weight:500}
  input{width:100%;margin-top:7px;padding:14px;border-radius:12px;border:1px solid #ffffff1f;background:#0b0f22;color:#fff;font-size:16px;outline:none;transition:.15s}
  input:focus{border-color:#6b5cff;box-shadow:0 0 0 3px #6b5cff33}
  input::placeholder{color:#59618a}
  .services{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 14px}
  .svc{display:flex;align-items:center;gap:7px;padding:12px;border-radius:12px;border:1px solid #ffffff1a;background:#0b0f22;color:#cdd4f2;font-size:12.5px;font-weight:600;cursor:pointer;text-align:right;transition:.15s}
  .svc span{font-size:16px}
  .svc.on{border-color:#6b5cff;background:#6b5cff26;color:#fff}
  .note{color:#737ba3;font-size:11.5px;line-height:1.6;margin:14px 2px 0;text-align:center}
  .err{background:#ff4d6d1a;border:1px solid #ff4d6d55;color:#ffb3c2;padding:12px 14px;border-radius:12px;font-size:13.5px;margin-bottom:14px}
  .done{text-align:center;padding:12px 0}
  .done .check{width:66px;height:66px;border-radius:50%;margin:0 auto 14px;display:flex;align-items:center;justify-content:center;font-size:34px;
    background:linear-gradient(135deg,#34d399,#10b981);color:#fff;box-shadow:0 10px 30px #10b98155}
  .done h2{margin:0 0 8px;font-size:24px} .done p{color:#aab3d4;font-size:15px;line-height:1.6;margin:0 0 20px}

  /* פתיחת מערכת בימות */
  .open{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-top:14px;text-decoration:none;
    background:rgba(20,24,46,.5);border:1px dashed #ffffff26;border-radius:18px;padding:16px 20px;transition:.16s;color:#eef2ff}
  .open:hover{border-color:#38c6db88;background:rgba(28,40,60,.6)}
  .open b{display:block;font-size:15px;margin-bottom:3px}
  .open span{color:#99a2c8;font-size:12.5px}
  .open .arr{font-size:22px;color:#53d7e8;flex:0 0 auto}

  .spin{display:inline-block;width:18px;height:18px;border:2.5px solid #fff5;border-top-color:#fff;border-radius:50%;animation:sp .7s linear infinite;vertical-align:-3px}
  @keyframes sp{to{transform:rotate(360deg)}}
  footer{margin-top:40px;color:#59618a;font-size:12.5px;text-align:center}
  @media(max-width:420px){ .grid{grid-template-columns:1fr} .cta .btn{width:100%} }
`;
