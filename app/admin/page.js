'use client';
import { useState, useEffect, useCallback, useRef } from 'react';

/* ============================ עיצוב ============================ */
const CSS = `
:root{
  --bg:#06080f; --bg2:#0b0f1c;
  --panel:rgba(255,255,255,.04); --panel2:rgba(255,255,255,.065); --panel3:rgba(255,255,255,.1);
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.15);
  --txt:#eff2fc; --muted:#99a0bd; --muted2:#676e92;
  --a1:#7c5cff; --a2:#19d3ff; --a3:#ff5c9d; --ok:#2ee6a8; --warn:#ffd166; --bad:#ff5c6c;
  --grad:linear-gradient(135deg,var(--a1),var(--a2));
  --radius:20px; --radius-sm:13px; --radius-xs:10px;
  --shadow:0 20px 60px rgba(0,0,0,.45);
  --s1:6px; --s2:10px; --s3:14px; --s4:18px; --s5:24px;
  --ring:0 0 0 4px rgba(124,92,255,.16);
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;padding:0}
body{font-family:'Heebo',system-ui,sans-serif;background:var(--bg);color:var(--txt);
  min-height:100vh;overflow-x:clip;-webkit-font-smoothing:antialiased;letter-spacing:-.1px}
button{font-family:inherit;cursor:pointer}
input,textarea,select{font-family:inherit}
::-webkit-scrollbar{width:10px;height:10px}
::-webkit-scrollbar-thumb{background:rgba(255,255,255,.1);border-radius:10px;border:2px solid transparent;background-clip:padding-box}
::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,.18);background-clip:padding-box}
::selection{background:rgba(124,92,255,.4)}

/* רקע אורורה חי */
.aurora{position:fixed;inset:0;z-index:-2;overflow:hidden;background:
  radial-gradient(1200px 800px at 85% -10%,rgba(124,92,255,.18),transparent 60%),
  radial-gradient(1000px 700px at 0% 100%,rgba(25,211,255,.14),transparent 55%),
  var(--bg)}
.orb{position:fixed;border-radius:50%;filter:blur(70px);opacity:.5;z-index:-1;animation:float 22s ease-in-out infinite}
.orb.o1{width:420px;height:420px;background:radial-gradient(circle,#7c5cff,transparent 70%);top:-80px;right:-60px}
.orb.o2{width:380px;height:380px;background:radial-gradient(circle,#19d3ff,transparent 70%);bottom:-120px;left:-80px;animation-delay:-7s}
.orb.o3{width:300px;height:300px;background:radial-gradient(circle,#ff5c9d,transparent 70%);top:40%;left:55%;animation-delay:-13s;opacity:.3}
@keyframes float{0%,100%{transform:translate(0,0) scale(1)}33%{transform:translate(-40px,30px) scale(1.08)}66%{transform:translate(30px,-25px) scale(.95)}}

/* כניסה */
.login-wrap{min-height:100vh;display:grid;place-items:center;padding:24px}
.login{width:100%;max-width:420px;padding:38px 30px;animation:rise .7s cubic-bezier(.2,.8,.2,1)}
.login .logo{width:72px;height:72px;border-radius:22px;background:var(--grad);display:grid;place-items:center;
  margin:0 auto 20px;box-shadow:0 12px 40px rgba(124,92,255,.5);animation:pulse 3s ease-in-out infinite}
.login h1{text-align:center;margin:0 0 6px;font-weight:800;font-size:26px;letter-spacing:-.5px}
.login p{text-align:center;color:var(--muted);margin:0 0 26px;font-size:14px}
@keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06)}}
@keyframes rise{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}

/* זכוכית */
.glass{background:var(--panel);backdrop-filter:blur(26px) saturate(140%);-webkit-backdrop-filter:blur(26px) saturate(140%);
  border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow)}
.glass,.card{background-image:linear-gradient(180deg,rgba(255,255,255,.025),transparent 120px)}

/* פריסה */
.shell{display:grid;grid-template-columns:260px 1fr;grid-template-rows:minmax(0,1fr);height:100dvh;gap:18px;padding:18px;overflow:hidden}
.side{height:100%;min-height:0;padding:22px 16px;display:flex;flex-direction:column;gap:6px;animation:rise .6s both;overflow:hidden}
.brand{display:flex;align-items:center;gap:12px;padding:6px 10px 20px}
.brand .mark{width:42px;height:42px;border-radius:13px;background:var(--grad);display:grid;place-items:center;flex:0 0 auto;box-shadow:0 8px 24px rgba(124,92,255,.45)}
.brand b{font-size:18px;font-weight:800;letter-spacing:-.3px;display:block;line-height:1.1}
.brand span{font-size:11.5px;color:var(--muted)}
.nav{display:flex;flex-direction:column;gap:2px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;flex:1 1 0;min-height:0;margin:0 -4px;padding:0 4px}
.nav button{display:flex;align-items:center;gap:12px;width:100%;padding:9px 13px;border:none;border-radius:13px;
  background:transparent;color:var(--muted);font-size:14.5px;font-weight:500;text-align:right;transition:.18s;position:relative}
.nav button:hover{background:var(--panel2);color:var(--txt)}
.nav button.on{background:var(--panel2);color:var(--txt)}
.nav button.on::before{content:'';position:absolute;right:-4px;top:50%;transform:translateY(-50%);width:3.5px;height:22px;border-radius:4px;background:var(--grad)}
.nav button .ic{width:20px;height:20px;flex:0 0 auto;opacity:.9}
.nav .badge{margin-inline-start:auto;background:var(--a3);color:#fff;font-size:11px;font-weight:700;padding:1px 7px;border-radius:9px}
.side .foot{padding:12px 10px 2px;border-top:1px solid var(--line);margin-top:6px}
.side .foot button{width:100%;padding:10px;border-radius:12px;border:1px solid var(--line);background:transparent;color:var(--muted);font-size:13px;transition:.18s}
.side .foot button:hover{color:var(--bad);border-color:rgba(255,92,108,.4)}

.main{padding:8px 10px 40px;min-width:0;min-height:0;height:100%;animation:fade .5s both;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
@keyframes fade{from{opacity:0}to{opacity:1}}
.head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:6px 4px 22px;flex-wrap:wrap}
.head h2{margin:0;font-size:28px;font-weight:900;letter-spacing:-.7px}
.head h2::after{content:'';display:block;width:42px;height:4px;border-radius:4px;background:var(--grad);margin-top:8px}
.head .sub{color:var(--muted);font-size:13.5px;margin-top:2px}
.live{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;color:var(--muted);background:var(--panel);
  border:1px solid var(--line);padding:7px 13px;border-radius:30px}
.live .dot{width:8px;height:8px;border-radius:50%;background:var(--ok);box-shadow:0 0 0 0 rgba(46,230,168,.6);animation:ping 2s infinite}
@keyframes ping{0%{box-shadow:0 0 0 0 rgba(46,230,168,.5)}70%{box-shadow:0 0 0 9px rgba(46,230,168,0)}100%{box-shadow:0 0 0 0 rgba(46,230,168,0)}}

/* כרטיסים וסטטים */
.grid{display:grid;gap:16px}
.grid.cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.grid.cols.wide{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)}
.ugrid{display:grid;gap:16px;grid-template-columns:320px minmax(0,1fr);height:calc(100dvh - 150px);min-height:360px}
.ulist{height:100%;display:flex;flex-direction:column;min-height:0}
.ulist .rows{flex:1 1 0;min-height:0;overflow-y:auto;margin:0 -6px;padding:0 6px}
.udetail{height:100%;overflow-y:auto;overflow-x:hidden;min-height:0}
@media(max-width:900px){.ugrid{grid-template-columns:1fr;height:auto;min-height:0}.ulist{height:auto;max-height:70vh}.udetail{height:auto;overflow:visible}}
html,body{overflow-x:clip}
.stats{grid-template-columns:repeat(auto-fit,minmax(165px,1fr))}
.stat{padding:20px;border-radius:var(--radius);position:relative;overflow:hidden;transition:.25s;animation:rise .5s both;border:1px solid var(--line)}
.stat:hover{transform:translateY(-4px);border-color:var(--line2)}
.stat .ic{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;margin-bottom:14px;background:var(--panel2)}
.stat .v{font-size:32px;font-weight:800;letter-spacing:-1px;line-height:1}
.stat .l{color:var(--muted);font-size:13px;margin-top:6px}
.stat .spark{position:absolute;left:0;bottom:0;height:3px;background:var(--grad);opacity:.8}

.card{padding:24px;border-radius:var(--radius);animation:rise .5s both}
.card h3{margin:0 0 4px;font-size:17px;font-weight:700;letter-spacing:-.3px}
.card .ch{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px;padding-bottom:16px;border-bottom:1px solid var(--line)}
.card .ch.bare{padding-bottom:0;border-bottom:none}
.card .ch p{margin:3px 0 0;color:var(--muted);font-size:13px}
.card .ch .hicon{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:var(--panel2);color:var(--a2);flex:0 0 auto}

/* תרשים עמודות */
.bars{display:flex;align-items:flex-end;gap:7px;height:140px;padding-top:10px}
.bars .b{flex:1;background:var(--grad);border-radius:7px 7px 3px 3px;min-height:4px;position:relative;transition:.6s cubic-bezier(.2,.8,.2,1);opacity:.85}
.bars .b:hover{opacity:1;filter:brightness(1.15)}
.bars .b .t{position:absolute;top:-22px;left:50%;transform:translateX(-50%);font-size:11px;color:var(--muted);opacity:0;transition:.2s;white-space:nowrap}
.bars .b:hover .t{opacity:1}
.bars .b .d{position:absolute;bottom:-20px;left:50%;transform:translateX(-50%);font-size:10px;color:var(--muted2);white-space:nowrap}

/* טבלאות ורשימות */
.rows{display:flex;flex-direction:column;gap:2px}
.row{display:flex;align-items:center;gap:14px;padding:13px 14px;border-radius:14px;transition:.15s;background:transparent}
.row:hover{background:var(--panel2)}
.row .av{width:38px;height:38px;border-radius:12px;background:var(--grad);display:grid;place-items:center;font-weight:700;flex:0 0 auto;font-size:14px;color:#fff}
.row .nm{font-weight:600;font-size:14.5px}
.row .mt{color:var(--muted);font-size:12.5px;margin-top:1px}
.row .end{margin-inline-start:auto;text-align:left;color:var(--muted);font-size:12.5px;white-space:nowrap}
.tag{font-size:11.5px;font-weight:600;padding:3px 10px;border-radius:20px;background:var(--panel2);color:var(--muted)}
.tag.ok{background:rgba(46,230,168,.14);color:var(--ok)}
.tag.bad{background:rgba(255,92,108,.14);color:var(--bad)}
.tag.warn{background:rgba(255,209,102,.14);color:var(--warn)}

/* פקדים */
.ro-bar{position:sticky;top:0;z-index:60;text-align:center;padding:8px 12px;font-size:13px;font-weight:600;background:linear-gradient(135deg,#ffb020,#ff7a00);color:#fff}
.ro .main input,.ro .main select,.ro .main textarea,.ro .main .sw,.ro .main .btn:not(.ghost),.ro .main .btn.danger{pointer-events:none;opacity:.55}
.btn{border:none;border-radius:var(--radius-sm);padding:11px 18px;font-size:14px;font-weight:650;background:var(--grad);color:#fff;transition:.2s;box-shadow:0 6px 20px rgba(124,92,255,.3);display:inline-flex;align-items:center;justify-content:center;gap:8px}
.btn:hover{transform:translateY(-2px);box-shadow:0 12px 30px rgba(124,92,255,.45);filter:brightness(1.05)}
.btn:active{transform:translateY(0)}
.btn:disabled{opacity:.45;cursor:default;transform:none;box-shadow:none;filter:none}
.btn.ghost{background:var(--panel2);color:var(--txt);box-shadow:none;border:1px solid var(--line)}
.btn.ghost:hover{background:var(--panel3);border-color:var(--line2);filter:none}
.btn.sm{padding:8px 14px;font-size:13px}
.btn.block{width:100%}
.btn.danger{background:linear-gradient(135deg,#ff5c6c,#ff2d55);box-shadow:0 6px 20px rgba(255,45,85,.3)}
label.fld{display:block;margin-bottom:16px}
label.fld .lb{font-size:12.5px;color:var(--muted);margin-bottom:7px;display:flex;align-items:center;gap:7px;font-weight:600;letter-spacing:.01em}
.inp,textarea.inp,select.inp{width:100%;padding:12px 15px;border-radius:var(--radius-sm);border:1px solid var(--line);
  background:rgba(0,0,0,.22);color:var(--txt);font-size:14.5px;transition:.18s;outline:none}
.inp::placeholder,textarea.inp::placeholder{color:var(--muted2)}
.inp:hover,textarea.inp:hover,select.inp:hover{border-color:var(--line2)}
.inp:focus,textarea.inp:focus,select.inp:focus{border-color:var(--a1);background:rgba(0,0,0,.32);box-shadow:var(--ring)}
textarea.inp{resize:vertical;min-height:92px;line-height:1.6}
.sw{position:relative;width:50px;height:28px;border-radius:30px;background:rgba(255,255,255,.14);transition:.25s;flex:0 0 auto;border:none}
.sw.on{background:var(--grad);box-shadow:0 4px 14px rgba(124,92,255,.35)}
.sw::after{content:'';position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:.25s cubic-bezier(.2,.9,.3,1.3);box-shadow:0 2px 6px rgba(0,0,0,.3)}
.sw.on::after{right:25px}
.swrow{display:flex;align-items:center;gap:14px;padding:15px 16px;border-radius:var(--radius-sm);background:var(--panel2);border:1px solid var(--line);margin-bottom:10px;transition:.18s}
.swrow:hover{border-color:var(--line2)}
.swrow .tx{flex:1;min-width:0}
.swrow .tx b{font-size:14.5px;font-weight:650;display:block}
.swrow .tx span{font-size:12.5px;color:var(--muted);line-height:1.45;display:block;margin-top:2px}

/* ===== עזרי פריסת טפסים ===== */
.fgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:4px 16px;align-items:start}
.fgrid label.fld,.fgrid .fld{margin-bottom:16px}
.fgrid .full{grid-column:1/-1}
.fsec{display:flex;align-items:center;gap:10px;margin:22px 0 14px;font-size:12px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:var(--muted2)}
.fsec::after{content:'';flex:1;height:1px;background:var(--line)}
.fsec:first-child{margin-top:0}
.fhint{font-size:12px;color:var(--muted);margin:-8px 0 16px;line-height:1.5}
.frow{display:flex;gap:10px;align-items:center}
.frow .inp{flex:1}
.factions{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:18px;padding-top:18px;border-top:1px solid var(--line)}
.factions .sp{flex:1}

/* בועות שיחה */
.bub{max-width:78%;padding:11px 15px;border-radius:17px;font-size:14px;line-height:1.55;margin-bottom:9px;animation:rise .35s both}
.bub.u{background:var(--panel2);border-top-right-radius:5px;margin-inline-start:auto}
.bub.a{background:var(--grad);color:#fff;border-top-left-radius:5px;margin-inline-end:auto}
.bub .who{font-size:11px;opacity:.7;margin-bottom:3px;font-weight:600}

/* הצבעה */
.cand{display:flex;align-items:center;gap:12px;padding:10px;border-radius:13px;background:var(--panel2);margin-bottom:8px}
.cand .num{width:30px;height:30px;border-radius:9px;background:rgba(255,255,255,.08);display:grid;place-items:center;font-weight:700;font-size:13px;flex:0 0 auto}
.resbar{height:34px;border-radius:10px;background:var(--grad);display:flex;align-items:center;padding:0 12px;color:#fff;font-weight:600;font-size:13px;min-width:44px;transition:.8s cubic-bezier(.2,.8,.2,1);box-shadow:0 4px 14px rgba(124,92,255,.3)}
.resrow{display:flex;align-items:center;gap:12px;margin-bottom:10px}
.resrow .rn{width:120px;font-size:13.5px;font-weight:600;flex:0 0 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.resrow .rt{min-width:0;flex:1}
.crown{filter:drop-shadow(0 0 6px rgba(255,209,102,.7))}

/* הודעות */
.toast{position:fixed;bottom:26px;left:50%;transform:translateX(-50%);padding:13px 22px;border-radius:14px;
  font-size:14px;font-weight:600;z-index:99;animation:rise .4s both;box-shadow:var(--shadow);border:1px solid var(--line)}
.toast.ok{background:rgba(46,230,168,.15);color:var(--ok);border-color:rgba(46,230,168,.3)}
.toast.err{background:rgba(255,92,108,.15);color:var(--bad);border-color:rgba(255,92,108,.3)}
.empty{text-align:center;padding:50px 20px;color:var(--muted2)}
.empty .big{font-size:40px;margin-bottom:10px;opacity:.5}
.spin{width:18px;height:18px;border:2.5px solid rgba(255,255,255,.25);border-top-color:#fff;border-radius:50%;animation:sp .7s linear infinite;display:inline-block;vertical-align:middle}
@keyframes sp{to{transform:rotate(360deg)}}
.loading{display:grid;place-items:center;padding:60px;color:var(--muted)}

@media(max-width:860px){
  .shell{grid-template-columns:1fr;padding:12px;gap:12px;height:auto;min-height:100dvh;overflow:visible}
  /* מגירת צד מקובעת: נפתחת מהצד, גלילה פנימית בלבד - לא זזה עם התוכן */
  .side{position:fixed;top:12px;bottom:12px;right:12px;left:auto;z-index:50;width:min(280px,86vw);height:auto;max-height:calc(100dvh - 24px);transform:translateX(calc(100% + 30px));transition:transform .35s cubic-bezier(.2,.8,.2,1);animation:none;overflow:hidden}
  .side.open{transform:none}
  .menu-btn{display:grid!important}
  .main{height:auto;overflow:visible;padding:4px 2px 48px}
  .head{margin-bottom:16px}
  .head h2{font-size:22px}
  .grid.cols,.grid.cols.wide{grid-template-columns:minmax(0,1fr)}
  .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  /* תתי-טאבים נגללים לרוחב במקום להישבר לשורות */
  .vt-tabs{flex-wrap:nowrap;overflow-x:auto;width:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
  .vt-tabs::-webkit-scrollbar{display:none}
  .vt-tabs button{flex:0 0 auto;white-space:nowrap}
  .top .search{display:none}
}
/* מסכי טלפון צרים */
@media(max-width:560px){
  .shell{padding:8px;gap:8px}
  .main{padding:2px 0 44px}
  .head h2{font-size:19px}.head h2::after{height:3px;width:34px;margin-top:6px}
  .head .sub{font-size:12.5px}
  .card{padding:15px;border-radius:16px}
  .card .ch{margin-bottom:14px;padding-bottom:12px}
  .stats,.kgrid,.grid{grid-template-columns:minmax(0,1fr)!important;gap:10px}
  .stat{padding:15px}.kp{padding:14px}.kp .kv{font-size:26px}
  .btn{padding:10px 14px;font-size:13.5px}.btn.sm{padding:8px 12px;font-size:12.5px}
  .row{padding:11px 10px;gap:10px}
  .vt-tabs{padding:5px;gap:4px}.vt-tabs button{padding:9px 13px;font-size:13px}
  .top{margin:-6px -2px 12px;padding:9px 10px}
  .top .crumb{font-size:14px}
  .toast{left:12px;right:12px;transform:none;text-align:center}
}
.menu-btn{display:none;width:44px;height:44px;border-radius:13px;place-items:center;background:var(--panel);border:1px solid var(--line);color:var(--txt)}
.scrim{position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:40;backdrop-filter:blur(2px)}

/* ===== שדרוג 2: ערכות נושא, סרגל עליון, פלטת פקודות, לוח בקרה ===== */
html[data-theme=light]{--bg:#eef1f8;--bg2:#e4e8f3;--panel:rgba(255,255,255,.72);--panel2:rgba(15,23,42,.045);--panel3:rgba(15,23,42,.08);--line:rgba(15,23,42,.08);--line2:rgba(15,23,42,.14);
  --txt:#0d1326;--muted:#5a6380;--muted2:#8b93ab;--shadow:0 18px 50px rgba(30,41,90,.12)}
html[data-theme=light] .glass,html[data-theme=light] .card{background-image:none}
html[data-theme=light] .inp,html[data-theme=light] textarea.inp,html[data-theme=light] select.inp{background:rgba(255,255,255,.85);color:var(--txt)}
html[data-theme=light] .inp:focus,html[data-theme=light] textarea.inp:focus,html[data-theme=light] select.inp:focus{background:#fff}
html[data-theme=light] .aurora{background:radial-gradient(1200px 800px at 85% -10%,rgba(124,92,255,.16),transparent 60%),radial-gradient(1000px 700px at 0% 100%,rgba(25,211,255,.14),transparent 55%),var(--bg)}
html[data-theme=light] .orb{opacity:.28}
html[data-theme=light] .inp,html[data-theme=light] textarea.inp,html[data-theme=light] select.inp{background:rgba(255,255,255,.8)}
html[data-theme=light] ::-webkit-scrollbar-thumb{background:rgba(15,23,42,.15)}
html[data-dense=1] .card{padding:16px}html[data-dense=1] .head{margin-bottom:14px}html[data-dense=1] .grid{gap:12px}
.shell.mini{grid-template-columns:84px 1fr}
.shell.mini .brand div:last-child,.shell.mini .nav .lbl,.shell.mini .nav .sec,.shell.mini .nav .badge,.shell.mini .side .foot .t,.shell.mini .livebox .t{display:none}
.shell.mini .nav button{justify-content:center;padding:12px}
.nav .sec{font-size:11px;font-weight:700;letter-spacing:.08em;color:var(--muted2);padding:10px 13px 4px;text-transform:uppercase}
.livebox{display:flex;align-items:center;gap:10px;padding:12px 13px;border-radius:14px;background:var(--panel2);margin-top:8px;font-size:13px}
.livebox b{font-size:20px;font-weight:800}
.top{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:10px;padding:10px 12px;margin:-8px -10px 14px;border-radius:18px;
  background:color-mix(in srgb,var(--bg) 70%,transparent);backdrop-filter:blur(18px) saturate(150%);-webkit-backdrop-filter:blur(18px) saturate(150%);border:1px solid var(--line)}
.top .crumb{font-weight:700;font-size:15px;display:flex;align-items:center;gap:8px}
.top .sp{flex:1}
.top .search{display:flex;align-items:center;gap:10px;min-width:260px;padding:9px 14px;border-radius:13px;background:var(--panel2);border:1px solid var(--line);color:var(--muted);font-size:13.5px;transition:.2s}
.top .search:hover{border-color:var(--line2);color:var(--txt)}
.top .search kbd{margin-inline-start:auto;font-family:inherit;font-size:11px;padding:2px 7px;border-radius:7px;border:1px solid var(--line2);direction:ltr}
.ibtn{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;background:var(--panel2);border:1px solid var(--line);color:var(--txt);position:relative;transition:.18s}
.ibtn:hover{border-color:var(--line2);transform:translateY(-1px)}
.ibtn .dotc{position:absolute;top:6px;left:6px;min-width:16px;height:16px;padding:0 4px;border-radius:9px;background:var(--a3);color:#fff;font-size:10px;font-weight:800;display:grid;place-items:center}
.clock{font-variant-numeric:tabular-nums;font-weight:700;font-size:14px;padding:0 6px;color:var(--muted)}
.pop{position:absolute;top:calc(100% + 10px);left:0;width:320px;padding:16px;border-radius:18px;z-index:70;animation:rise .25s both}
.pop h4{margin:0 0 10px;font-size:14px}
.swatches{display:flex;gap:8px;flex-wrap:wrap}
.swatches button{width:34px;height:34px;border-radius:11px;border:2px solid transparent}
.swatches button.on{border-color:var(--txt)}
.palette-scrim{position:fixed;inset:0;z-index:90;background:rgba(3,6,18,.55);backdrop-filter:blur(6px);display:grid;place-items:start center;padding-top:12vh;animation:fade .2s both}
.palette{width:min(640px,92vw);border-radius:22px;overflow:hidden;animation:rise .25s both}
.palette input{width:100%;padding:20px 22px;font-size:17px;border:0;outline:0;background:transparent;color:var(--txt);border-bottom:1px solid var(--line)}
.palette .list{max-height:52vh;overflow:auto;padding:8px}
.palette .it{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:13px;cursor:pointer;color:var(--txt)}
.palette .it.on{background:var(--panel2)}
.palette .it .h{margin-inline-start:auto;font-size:12px;color:var(--muted)}
.palette .grp{font-size:11px;color:var(--muted2);font-weight:700;padding:10px 14px 4px;letter-spacing:.06em}
.drawer{position:fixed;top:12px;bottom:12px;left:12px;width:min(420px,92vw);z-index:80;padding:20px;border-radius:22px;overflow:auto;animation:slidein .3s cubic-bezier(.2,.8,.2,1) both}
@keyframes slidein{from{transform:translateX(-30px);opacity:0}to{transform:none;opacity:1}}
/* לוח בקרה */
.hero{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin:4px 4px 18px}
.hero h1{margin:0;font-size:32px;font-weight:900;letter-spacing:-.8px;line-height:1.1}
.hero h1 span{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.hero .sub{color:var(--muted);margin-top:6px;font-size:14px}
.qa{display:flex;gap:8px;flex-wrap:wrap}
.kp{padding:18px 18px 14px;border-radius:var(--radius);position:relative;overflow:hidden;animation:rise .5s both;transition:.25s;border:1px solid var(--line)}
.kp:hover{transform:translateY(-3px);border-color:var(--line2)}
.kp .kh{color:var(--muted);font-size:13px;font-weight:600}.kp .kv{font-size:32px;font-weight:900;letter-spacing:-1px;margin-top:10px;line-height:1.1;font-variant-numeric:tabular-nums}.kp .kd{font-size:12px;color:var(--muted);margin-top:6px}
.kp .t{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:13px;font-weight:600}
.kp .t .ic{width:30px;height:30px;padding:6px;border-radius:10px;background:var(--panel2)}
.kp .v{font-size:34px;font-weight:900;letter-spacing:-1px;margin-top:10px;line-height:1;font-variant-numeric:tabular-nums}
.kp .dl{font-size:12px;font-weight:700;margin-top:6px}
.kp .dl.up{color:var(--ok)}.kp .dl.dn{color:var(--bad)}.kp .dl.eq{color:var(--muted)}
.kp svg.sp{position:absolute;left:0;bottom:0;width:100%;height:46px;opacity:.55;pointer-events:none}
.kgrid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px;margin-bottom:16px}
@media(max-width:1300px){.kgrid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:640px){.kgrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
.feed{display:flex;flex-direction:column;gap:8px;max-height:440px;overflow:auto;padding-inline-end:4px}
.fi{display:flex;gap:11px;padding:10px 12px;border-radius:14px;background:var(--panel2);animation:rise .35s both}
.fi .av{width:34px;height:34px;border-radius:11px;flex:0 0 auto;display:grid;place-items:center;font-weight:800;font-size:13px;color:#fff;background:var(--grad)}
.fi.m .av{background:linear-gradient(135deg,#2ee6a8,#19d3ff)}
.fi .w{font-size:12px;color:var(--muted);display:flex;gap:8px}
.fi .x{font-size:13.5px;line-height:1.5;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sttiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.st{padding:14px 16px;border-radius:16px;background:var(--panel2);border:1px solid var(--line)}
.st .k{font-size:12px;color:var(--muted);font-weight:600;display:flex;align-items:center;gap:6px}
.st .v{font-size:16px;font-weight:800;margin-top:6px}
.st .m{font-size:12px;color:var(--muted);margin-top:3px}
.meter{height:8px;border-radius:9px;background:var(--panel2);overflow:hidden;margin-top:8px}.meter>i{display:block;height:100%;border-radius:9px;background:var(--grad)}
.legend{display:flex;flex-direction:column;gap:7px;font-size:13px}.legend span{display:flex;align-items:center;gap:8px}.legend i{width:10px;height:10px;border-radius:4px;display:inline-block}
@media(max-width:860px){.top .search{min-width:0;flex:1}.top .search span.t,.top .search kbd,.clock{display:none}.hero h1{font-size:25px}}

/* ===== התאמה לסמארטפון ===== */
@media(max-width:560px){
  .shell{padding:10px;gap:10px}
  .main{padding:4px 2px 32px}
  .card{padding:16px;border-radius:18px}
  .card .ch{margin-bottom:14px;padding-bottom:12px}
  .head{margin:4px 2px 16px;gap:10px}
  .head h2{font-size:21px}.head h2::after{height:3px;margin-top:6px}
  .hero{margin:2px 2px 14px}.hero h1{font-size:22px}
  .grid{gap:12px}
  .stats,.sttiles{grid-template-columns:1fr 1fr;gap:10px}
  .stat{padding:15px}.stat .v{font-size:25px}.stat .ic{width:34px;height:34px;margin-bottom:10px}
  .kgrid{gap:10px}.kp{padding:15px 15px 12px}.kp .kv,.kp .v{font-size:26px}
  .fgrid{grid-template-columns:1fr;gap:0}
  .factions{flex-direction:column;align-items:stretch}.factions .btn{width:100%}
  .top{padding:9px 10px;margin:-4px -2px 12px;gap:8px}
  .top .crumb{font-size:14px}
  .btn{padding:11px 15px}.btn.sm{padding:9px 13px}
  .row{gap:10px;padding:11px 12px}.row .av{width:34px;height:34px}
  .row .end{font-size:11.5px}
  .swrow{padding:13px 14px;gap:10px}
  .inp,textarea.inp,select.inp{font-size:16px}  /* 16px מונע זום אוטומטי ב-iOS */
  .card h3{font-size:16px}
  .bub{max-width:88%}
  .pop{width:min(300px,92vw)}
  .live{padding:6px 11px;font-size:12px}
}
@media(max-width:380px){
  .stats,.sttiles{grid-template-columns:1fr}
}
`;

/* ============================ אייקונים ============================ */
const I = {
  music: 'M9 18V5l12-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0zM21 16a3 3 0 11-6 0 3 3 0 016 0z',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  phone: 'M4 4h5l2 5-3 2a14 14 0 006 6l2-3 5 2v5a2 2 0 01-2 2A17 17 0 013 6a2 2 0 012-2z',
  users: 'M16 11a4 4 0 10-8 0 4 4 0 008 0zM3 21a7 7 0 0118 0',
  bot: 'M12 2v3M7 8h10a2 2 0 012 2v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7a2 2 0 012-2zM9 13v2M15 13v2',
  menu: 'M4 6h16M4 12h16M4 18h16',
  news: 'M4 5h16v14H4zM8 9h8M8 13h8M8 17h5',
  mic: 'M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM5 11a7 7 0 0014 0M12 18v3',
  route: 'M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM8 17h7a3 3 0 003-3V9',
  vote: 'M9 11l3 3 8-8M4 12v7a1 1 0 001 1h14',
  pulse: 'M3 12h4l3 8 4-16 3 8h4',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  bell: 'M18 8a6 6 0 00-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  bolt: 'M13 2L3 14h9l-1 8 10-12h-9z',
  chev: 'M15 18l-6-6 6-6',
  server: 'M3 5h18v6H3zM3 13h18v6H3zM7 8h.01M7 16h.01',
  clock: 'M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2',
};
const Icon = ({ d, s = 20 }) => (
  <svg className="ic" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

/* ============================ בסיס API ============================ */
const KEY = 'yemot_admin_key';
const VKEY = 'yemot_view_key';
// קישור צפייה חד-פעמי: https://<20 תווים>.fixapp.site
const isViewer = () => typeof window !== 'undefined' && /^[a-z0-9]{20}\.fixapp\.site$/.test(window.location.hostname);
function useApi() {
  const keyRef = useRef(typeof window !== 'undefined' ? sessionStorage.getItem(KEY) || '' : '');
  return useCallback(async (path, opts = {}) => {
    const [pp, qs] = path.split('?');
    const viewer = isViewer();
    if (viewer && (opts.method || 'GET') !== 'GET') throw new Error('מצב צפייה בלבד - אי אפשר לשנות כלום');
    const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
    const authHeaders = viewer ? { 'x-view-key': sessionStorage.getItem(VKEY) || '' } : { 'x-admin-key': keyRef.current };
    const r = await fetch(`/api/admin?p=${encodeURIComponent(pp)}${qs ? '&' + qs : ''}`, {
      method: opts.method || 'GET',
      // ל-FormData לא קובעים content-type - הדפדפן מוסיף boundary בעצמו
      headers: isForm ? authHeaders : { ...authHeaders, 'content-type': 'application/json' },
      body: isForm ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (opts.raw && r.ok) return r.blob();
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error || `שגיאה ${r.status}`);
    return data;
  }, []);
}

/* ============================ קומפוננטה ראשית ============================ */
export default function Admin() {
  const [authed, setAuthed] = useState(false);
  const [ready, setReady] = useState(false);
  const [viewer, setViewer] = useState(null); // null = לא צופה; {until} / {error}
  useEffect(() => {
    if (isViewer()) {
      const open = async () => {
        let until = sessionStorage.getItem(VKEY + '_until');
        let name = sessionStorage.getItem(VKEY + '_name') || '';
        if (!sessionStorage.getItem(VKEY)) {
          const r = await fetch('/api/admin?p=view-open', { method: 'POST' }).catch(() => null);
          const d = r ? await r.json().catch(() => ({})) : {};
          if (!d.ok) return setViewer({ error: d.error || 'תקלת תקשורת' });
          sessionStorage.setItem(VKEY, d.session);
          sessionStorage.setItem(VKEY + '_until', d.until);
          if (d.name) sessionStorage.setItem(VKEY + '_name', d.name);
          until = d.until; name = d.name || '';
        }
        setViewer({ until, name });
      };
      open().finally(() => setReady(true));
      return;
    }
    setAuthed(!!sessionStorage.getItem(KEY));
    setReady(true);
  }, []);
  if (ready && viewer) return (
    <>
      <style>{CSS}</style>
      <div className="aurora" />
      {viewer.error ? <div className="login-wrap"><div className="login glass" style={{ textAlign: 'center' }}><h1>🔒</h1><p>{viewer.error}</p></div></div>
        : <ViewerShell until={viewer.until} name={viewer.name} onEnd={() => { sessionStorage.removeItem(VKEY); setViewer({ error: 'זמן הצפייה הסתיים' }); }} />}
    </>
  );
  if (!ready) return <><style>{CSS}</style><div className="aurora" /></>;
  return (
    <>
      <style>{CSS}</style>
      <div className="aurora" />
      <div className="orb o1" /><div className="orb o2" /><div className="orb o3" />
      {authed ? <Dash onLogout={() => { sessionStorage.removeItem(KEY); setAuthed(false); }} />
        : <Login onIn={() => setAuthed(true)} />}
    </>
  );
}

/* ---------------- שימוש בשירותים ---------------- */
function ServiceUsage({ api }) {
  const [d] = useLoad(() => api('services?days=7'), [api]);
  const rows = d?.services || [];
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.calls));
  return (
    <div className="card glass" style={{ marginBottom: 16 }}>
      <div className="ch"><div><h3>שימוש בשירותים</h3><p>כניסות לכל שלוחה ב-7 הימים האחרונים (כולל דרך מערכות אישיות)</p></div></div>
      <div className="rows">
        {rows.map((r) => (
          <div className="row" key={r.service}>
            <div style={{ minWidth: 110 }}><div className="nm">{SERVICE_NAMES[r.service] || r.service}</div>
              <div className="mt">{r.people} אנשים{r.via_systems ? ` · ${r.via_systems} דרך מערכות` : ''}</div></div>
            <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'rgba(255,255,255,.08)' }}>
              <div style={{ width: `${(r.calls / max) * 100}%`, height: '100%', borderRadius: 4, background: 'linear-gradient(90deg,#7c5cff,#19d3ff)' }} /></div>
            <div className="end" style={{ minWidth: 40, textAlign: 'left' }}><b>{r.calls}</b></div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- יומן הגעה ---------------- */
const SERVICE_NAMES = { yemot: 'בוטי', search: 'חנויות ועסקים', news: 'חדשות', transit: 'תחבורה', translate: 'תרגומון', vote: 'הצבעה', setup: 'פתיחת מערכת', manage: 'ניהול', menu: 'תפריט ראשי' };
function EntryLog({ entries }) {
  const [open, setOpen] = useState(false);
  if (!entries.length) return null;
  // סיכום: דרך אילו מערכות / מספרים הגיע
  const via = {};
  entries.forEach((e) => {
    const k = e.system_did ? `מערכת ${e.system_did}${e.system_owner ? ' (' + e.system_owner + ')' : ''}` : `הקו הראשי${e.did ? ' · חייג ל-' + e.did : ''}`;
    via[k] = (via[k] || 0) + 1;
  });
  return (
    <div className="card glass" style={{ padding: 14, marginBottom: 14 }}>
      <div className="ch" style={{ marginBottom: 8 }}><div><h3 style={{ fontSize: 15 }}>איך המשתמש הגיע</h3>
        <p>{Object.entries(via).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} - ${n} פעמים`).join(' · ')}</p></div>
        <button className="btn ghost sm" onClick={() => setOpen(!open)}>{open ? 'הסתרה' : 'פירוט'}</button></div>
      {open && <div className="rows">
        {entries.map((e) => (
          <div className="row" key={e.call_id + e.service}>
            <div className="av">{e.system_did ? '🔗' : '☎️'}</div>
            <div><div className="nm">{SERVICE_NAMES[e.service] || e.service} · {e.system_did ? `דרך מערכת ${e.system_did}${e.system_owner ? ' של ' + e.system_owner : ''}` : 'הקו הראשי'}</div>
              <div className="mt">{new Date(e.created_at).toLocaleString('he-IL')}{e.did ? ` · חייג ל-${e.did}` : ''}{e.real_did && e.real_did !== e.did ? ` · מספר אמיתי ${e.real_did}` : ''}{e.extension ? ` · שלוחה ${e.extension}` : ''}
                {e.raw && Object.keys(e.raw).filter((k) => !/^Api(CallId|YFCallId|Phone|DID|RealDID|Extension|Time)$/.test(k)).length > 0 &&
                  <span title={JSON.stringify(e.raw)}> · פרטים נוספים</span>}</div></div>
          </div>
        ))}
      </div>}
    </div>
  );
}

/* ---------------- צפייה בלבד ---------------- */
function ViewerShell({ until, name, onEnd }) {
  const [left, setLeft] = useState(() => new Date(until).getTime() - Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      const l = new Date(until).getTime() - Date.now();
      setLeft(l);
      if (l <= 0) { clearInterval(t); onEnd(); }
    }, 1000);
    return () => clearInterval(t);
  }, [until, onEnd]);
  const m = Math.max(0, Math.floor(left / 60000)), sec = Math.max(0, Math.floor((left % 60000) / 1000));
  return (
    <div className="ro">
      <div className="ro-bar">👁️ {name ? name + ' · ' : ''}מצב צפייה בלבד · אי אפשר לשנות הגדרות · נותרו {m}:{String(sec).padStart(2, '0')} דקות</div>
      <Dash onLogout={onEnd} readOnly viewerName={name} />
    </div>
  );
}

function ViewLinks({ api, notify }) {
  const [d, reload] = useLoad(() => api('viewlinks'), [api]);
  const [note, setNote] = useState('');
  const [made, setMade] = useState(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try { const r = await api('viewlinks', { method: 'POST', body: { note } }); setMade(r.url); setNote(''); reload();
      try { await navigator.clipboard.writeText(r.url); notify('הקישור נוצר והועתק'); } catch { notify('הקישור נוצר'); } }
    catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  const revoke = async (id) => {
    if (!confirm('לבטל את הקישור? מי שצופה בו עכשיו ינותק.')) return;
    try { await api('viewlinks/revoke', { method: 'POST', body: { id } }); notify('הקישור בוטל'); reload(); } catch (e) { notify(e.message, 'err'); }
  };
  const st = { waiting: ['ממתין לפתיחה', ''], active: ['בצפייה עכשיו', 'ok'], ended: ['הסתיים', ''], expired: ['פג לפני שנפתח', 'bad'], revoked: ['בוטל', 'bad'] };
  return (
    <div className="card glass" style={{ marginBottom: 16 }}>
      <div className="ch"><div><h3>קישור צפייה חד-פעמי</h3>
        <p>קישור על fixapp.site שנפתח פעם אחת בלבד (עד 24 שעות מהיצירה), ונותן שעה של צפייה באתר בלי אפשרות לשנות כלום. הצופה רואה גם את הסיסמאות של המערכות; טוקנים וקישורים נסתרים מוסתרים.</p></div></div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <input className="inp" style={{ flex: 1, minWidth: 180 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="למי הקישור? (לא חובה)" />
        <button className="btn sm" disabled={busy} onClick={create}>{busy ? <span className="spin" /> : 'יצירת קישור'}</button>
      </div>
      {made && <div className="row" style={{ marginBottom: 12 }}><div style={{ direction: 'ltr', fontFamily: 'monospace', fontSize: 13, wordBreak: 'break-all', flex: 1 }}>{made}</div>
        <button className="btn ghost sm" onClick={() => navigator.clipboard.writeText(made).then(() => notify('הועתק'))}>העתקה</button></div>}
      <div className="rows">
        {(d?.links || []).map((x) => (
          <div className="row" key={x.id}>
            <div className="av">👁️</div>
            <div><div className="nm">{x.note || 'ללא שם'} <span className={`tag ${st[x.status][1]}`}>{st[x.status][0]}</span></div>
              <div className="mt">נוצר {timeAgo(x.created_at)}{x.opened_at ? ` · נפתח ${timeAgo(x.opened_at)}` : ''} · {x.hint}…</div></div>
            {(x.status === 'waiting' || x.status === 'active') && <div className="end"><button className="btn danger sm" onClick={() => revoke(x.id)}>ביטול</button></div>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- כניסה ---------------- */
function Login({ onIn }) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/admin?p=login', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password: pw }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) { sessionStorage.setItem(KEY, pw); onIn(); }
      else setErr(d.error || 'סיסמה שגויה');
    } catch { setErr('תקלת תקשורת'); }
    setBusy(false);
  };
  return (
    <div className="login-wrap">
      <form className="login glass" onSubmit={submit}>
        <div className="logo">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d={I.phone} />
          </svg>
        </div>
        <h1>מרכז הניהול</h1>
        <p>קו פתוח — מערכת הטלפוניה החכמה</p>
        <label className="fld">
          <span className="lb">סיסמת ניהול</span>
          <input className="inp" type="password" value={pw} autoFocus
            onChange={(e) => setPw(e.target.value)} placeholder="••••••••" />
        </label>
        {err && <div style={{ color: 'var(--bad)', fontSize: 13, marginBottom: 14, textAlign: 'center' }}>{err}</div>}
        <button className="btn" style={{ width: '100%' }} disabled={busy || !pw}>
          {busy ? <span className="spin" /> : 'כניסה'}
        </button>
      </form>
    </div>
  );
}

/* ---------------- לוח ---------------- */
const TABS = [
  ['overview', 'מרכז שליטה', I.grid, 'ראשי'],
  ['bot', 'בוט AI', I.bot, 'שירותים'],
  ['news', 'חדשות', I.news, 'שירותים'],
  ['podcast', 'פודקאסט', I.mic, 'שירותים'],
  ['transit', 'תחבורה', I.route, 'שירותים'],
  ['lookups', 'מזג אוויר וחיפושים', I.search || I.grid, 'שירותים'],
  ['voting', 'הצבעה', I.vote, 'שירותים'],
  ['songs', 'קו השירים', I.music || I.mic, 'שירותים'],
  ['tz', 'צינתוקים', I.bell || I.mic, 'שירותים'],
  ['systems', 'מערכות', I.server, 'תשתית'],
  ['system', 'בריאות המערכת', I.pulse, 'תשתית'],
];
const ACCENTS = [['#7c5cff', '#19d3ff'], ['#ff5c9d', '#ff9f5c'], ['#2ee6a8', '#19d3ff'], ['#f59e0b', '#ef4444'], ['#3b82f6', '#8b5cf6'], ['#14b8a6', '#84cc16']];
function usePrefs() {
  const [p, setP] = useState({ theme: 'dark', accent: 0, mini: false, dense: false });
  useEffect(() => { try { const x = JSON.parse(localStorage.getItem('ui_prefs') || '{}'); setP((o) => ({ ...o, ...x })); } catch {} }, []);
  useEffect(() => {
    const r = document.documentElement;
    r.dataset.theme = p.theme; r.dataset.dense = p.dense ? '1' : '0';
    const [c1, c2] = ACCENTS[p.accent] || ACCENTS[0];
    r.style.setProperty('--a1', c1); r.style.setProperty('--a2', c2);
    try { localStorage.setItem('ui_prefs', JSON.stringify(p)); } catch {}
  }, [p]);
  return [p, (patch) => setP((o) => ({ ...o, ...patch }))];
}

function Lookups({ api, go }) {
  const [d, reload, err] = useLoad(() => api('lookups'), [api]);
  const [tab, setTab] = useState('weather');
  const weather = d?.weather || [];
  const search = d?.search || [];
  const when = (t) => { try { return new Date(t).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const top = (rows) => Object.entries(rows.reduce((m, r) => { const k = (r.text || '').trim(); if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const list = tab === 'weather' ? weather : search;
  const topList = top(list);
  const maxTop = Math.max(1, ...topList.map((x) => x[1]));
  return (
    <>
      <Head title="מזג אוויר וחיפושים" sub="מה המאזינים חיפשו — מזג אוויר (שלוחה 6) ומידע על חנויות ועסקים (שלוחה 4)" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (<>
        <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
          <div className="kp glass"><div className="kh">☀️ חיפושי מזג אוויר</div><div className="kv"><CountUp v={weather.length} /></div></div>
          <div className="kp glass"><div className="kh">🔎 חיפושי חנויות ועסקים</div><div className="kv"><CountUp v={search.length} /></div></div>
          <div className="kp glass"><div className="kh">מאזינים שונים</div><div className="kv"><CountUp v={new Set([...weather, ...search].map((r) => r.phone)).size} /></div></div>
        </div>
        <div className="vt-tabs" style={{ marginTop: 16 }}>
          {[['weather', `☀️ מזג אוויר (${weather.length})`], ['search', `🔎 חנויות ועסקים (${search.length})`]].map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)', gap: 16, alignItems: 'start' }}>
          {/* רשימה אחרונה */}
          <div className="card glass">
            <div className="ch"><div><h3>{tab === 'weather' ? 'חיפושי מזג אוויר אחרונים' : 'חיפושים אחרונים'}</h3><p className="mt">לחיצה פותחת את עמוד המשתמש</p></div></div>
            {!list.length ? <Empty icon={tab === 'weather' ? '☀️' : '🔎'} text="אין עדיין חיפושים" /> : list.slice(0, 80).map((r, i) => (
              <div key={i} className="row" style={{ alignItems: 'center', cursor: go ? 'pointer' : 'default' }} onClick={() => go && openUserPage(go, r.phone)}>
                <div className="av" style={{ fontSize: 17 }}>{tab === 'weather' ? '☀️' : '🔎'}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="nm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.text}</div>
                  <div className="mt" style={{ fontSize: 12.5 }}>{r.name || fmtPhone(r.phone)} · {when(r.created_at)}{r.sys ? ` · מערכת ${r.sys}` : ''}</div>
                </div>
              </div>
            ))}
          </div>
          {/* פופולריים */}
          <div className="card glass">
            <div className="ch"><div><h3>{tab === 'weather' ? '🏙️ מקומות מבוקשים' : '🔥 חיפושים נפוצים'}</h3></div></div>
            {!topList.length ? <Empty text="אין נתונים" /> : topList.map(([name, c]) => (
              <div key={name} style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</b><span className="mt">{c}</span></div>
                <div className="meter"><i style={{ width: `${(c / maxTop) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </>)}
    </>
  );
}

function TzTab({ api, notify, go }) {
  const [d, reload, err] = useLoad(() => api('tz/list'), [api]);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState('');
  const [sel, setSel] = useState(() => new Set());
  const [q, setQ] = useState('');
  const reminders = d?.reminders || [];
  const registered = d?.registered || [];
  const shown = registered.filter((r) => !q || `${r.name} ${r.phone} ${r.sys || ''}`.includes(q));
  const when = (at, daily) => { try { const t = new Date(at); return (daily ? 'כל יום ' : '') + t.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch { return '—'; } };
  const send = async () => {
    const ph = phone.replace(/\D/g, ''); if (!ph) return notify('הזן מספר', 'err');
    setBusy('send');
    try { await api('tz/send', { method: 'POST', body: { phone: ph } }); notify('הצינתוק נשלח'); setPhone(''); } catch (e) { notify(e.message, 'err'); }
    setBusy('');
  };
  const sendOne = async (ph) => { try { await api('tz/send', { method: 'POST', body: { phone: ph } }); notify('הצינתוק נשלח'); } catch (e) { notify(e.message, 'err'); } };
  const toggle = (ph) => setSel((s) => { const n = new Set(s); n.has(ph) ? n.delete(ph) : n.add(ph); return n; });
  const allShown = shown.length > 0 && shown.every((r) => sel.has(r.phone));
  const toggleAll = () => setSel(() => allShown ? new Set() : new Set(shown.map((r) => r.phone)));
  const bulk = async (mode) => {
    const body = mode === 'all' ? { all: true } : { phones: [...sel] };
    const count = mode === 'all' ? registered.length : sel.size;
    if (!count) return notify('לא נבחרו מספרים', 'err');
    if (!confirm(`לשלוח צינתוק ל-${count} ${count === 1 ? 'מספר' : 'מספרים'}?`)) return;
    setBusy('bulk');
    try { const r = await api('tz/send-bulk', { method: 'POST', body }); notify(`נשלחו ${r.sent}${r.failed ? `, נכשלו ${r.failed}` : ''}`); if (mode !== 'all') setSel(new Set()); }
    catch (e) { notify(e.message, 'err'); }
    setBusy('');
  };
  const cancel = async (id) => { if (!confirm('לבטל את התזכורת?')) return; try { await api('tz/cancel', { method: 'POST', body: { id } }); notify('בוטל'); reload(); } catch (e) { notify(e.message, 'err'); } };
  const inp = { padding: '9px 11px', borderRadius: 10, border: '1px solid var(--bd)', background: 'var(--panel2)', color: 'var(--txt)', fontSize: 14 };
  return (
    <>
      <Head title="צינתוקים ותזכורות" sub="מי אישר צינתוקים, באילו מערכות, והפעלה — ליחיד, לנבחרים או לכולם" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (<>
        <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))' }}>
          <div className="kp glass"><div className="kh">תזכורות פעילות</div><div className="kv"><CountUp v={reminders.length} /></div></div>
          <div className="kp glass"><div className="kh">רשומים לצינתוקים</div><div className="kv"><CountUp v={registered.length} /></div></div>
          <div className="kp glass"><div className="kh">מערכות שונות</div><div className="kv"><CountUp v={new Set(registered.map((r) => r.sys || 'ראשי')).size} /></div></div>
        </div>
        <div className="card glass" style={{ marginTop: 16 }}>
          <div className="ch"><div><h3>הפעלת צינתוק ידנית</h3><p className="mt">שולח צינתוק עכשיו למספר שכבר רשום לצינתוקים</p></div></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input dir="ltr" placeholder="0501234567" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ ...inp, flex: '1 1 180px' }} />
            <button className="btn" disabled={busy === 'send'} onClick={send}>{busy === 'send' ? <span className="spin" /> : 'שלח צינתוק'}</button>
          </div>
        </div>
        {/* רשומים — בחירה מרובה + שליחה לכולם/לנבחרים */}
        <div className="card glass" style={{ marginTop: 16 }}>
          <div className="ch">
            <div><h3>רשומים לצינתוקים ({registered.length})</h3><p className="mt">מי שאישר לקבל צינתוקים, ובאיזו מערכת</p></div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button className="btn sm" disabled={busy === 'bulk' || !sel.size} onClick={() => bulk('sel')}>שלח לנבחרים ({sel.size})</button>
              <button className="btn ghost sm" disabled={busy === 'bulk' || !registered.length} onClick={() => bulk('all')}>שלח לכולם</button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
            <input placeholder="חיפוש שם / מספר / מערכת" value={q} onChange={(e) => setQ(e.target.value)} style={{ ...inp, flex: '1 1 200px' }} />
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={allShown} onChange={toggleAll} /> בחר הכל
            </label>
          </div>
          {!shown.length ? <Empty icon="📞" text="אין רשומים" /> : shown.map((r, i) => (
            <div key={i} className="row" style={{ alignItems: 'center', gap: 10 }}>
              <input type="checkbox" checked={sel.has(r.phone)} onChange={() => toggle(r.phone)} />
              <div style={{ flex: 1, cursor: go ? 'pointer' : 'default' }} onClick={() => go && openUserPage(go, r.phone)}>
                <div className="nm">{r.name || fmtPhone(r.phone)}</div>
                <div className="mt" style={{ fontSize: 12.5 }}>{fmtPhone(r.phone)} · {r.sys ? `מערכת ${r.sys}` : 'הקו הראשי'} · נרשם {when(r.created_at)}</div>
              </div>
              <button className="btn ghost sm" onClick={() => sendOne(r.phone)}>צינתוק</button>
            </div>
          ))}
        </div>
        <div className="card glass" style={{ marginTop: 16 }}>
          <div className="ch"><div><h3>בקשות צינתוק / תזכורות ({reminders.length})</h3></div></div>
          {!reminders.length ? <Empty text="אין תזכורות פעילות" /> : reminders.map((r) => (
            <div key={r.id} className="row" style={{ alignItems: 'center' }}>
              <div style={{ flex: 1 }}><div className="nm">{r.name || fmtPhone(r.phone)} · <span className="mt">{when(r.at, r.daily)}</span></div>
                <div className="mt">{r.text || 'צינתוק'}{r.daily ? ' · חוזר כל יום' : ''}</div></div>
              <button className="btn ghost sm" onClick={() => cancel(r.id)}>ביטול</button>
            </div>
          ))}
        </div>
      </>)}
    </>
  );
}
// מעבר לעמוד המשתמש (לשונית בוט AI) עם פתיחה אוטומטית
function openUserPage(go, phone) {
  try { sessionStorage.setItem('bot_q', phone); sessionStorage.setItem('bot_open', phone); } catch {}
  go('bot');
  // אם כבר בטאב בוט (למשל מלשונית גיל ומגדר) - מאותת לעבור לתת-לשונית "משתמשים"
  try { setTimeout(() => window.dispatchEvent(new CustomEvent('open-bot-user')), 0); } catch {}
}

function Dash({ onLogout, readOnly = false, viewerName = '' }) {
  const [tab, setTab] = useState('overview');
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [pal, setPal] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  useEffect(() => { const f = () => setLiveOpen(true); window.addEventListener('open-live', f); return () => window.removeEventListener('open-live', f); }, []);
  const [bell, setBell] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [pulseD, setPulseD] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const [prefs, setPrefs] = usePrefs();
  const api = useApi();
  const notify = useCallback((msg, kind = 'ok') => { setToast({ msg, kind }); setTimeout(() => setToast(null), 2600); }, []);
  useEffect(() => {
    let stop = false;
    const load = () => api('pulse').then((d) => !stop && setPulseD(d)).catch(() => {});
    load(); const id = setInterval(load, 15000);
    const c = setInterval(() => setNow(new Date()), 1000);
    return () => { stop = true; clearInterval(id); clearInterval(c); };
  }, [api]);
  useEffect(() => {
    const k = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((x) => !x); }
      if (e.key === 'Escape') { setPal(false); setBell(false); setPrefsOpen(false); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  const go = (id) => { setTab(id); setOpen(false); setPal(false); try { document.querySelector('.main')?.scrollTo({ top: 0, behavior: 'smooth' }); } catch {} };
  const Section = { overview: Overview, bot: BotTab, systems: SystemsTab, news: NewsTab, podcast: Podcast, transit: Transit, lookups: Lookups, voting: Voting, songs: SongsLine, tz: TzTab, system: System }[tab];
  const cur = TABS.find((t) => t[0] === tab);
  const errN = pulseD?.kpi?.errors24h || 0;
  const live = pulseD?.kpi?.live || 0;
  let lastSec = '';
  return (
    <div className={`shell ${prefs.mini ? 'mini' : ''}`}>
      <style>{VOTE_CSS}</style>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      {liveOpen && <LiveNow api={api} onClose={() => setLiveOpen(false)} />}
      <aside className={`side glass ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="mark"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={I.phone} /></svg></div>
          <div><b>בוטי</b><span>מרכז שליטה</span></div>
        </div>
        <nav className="nav">
          {TABS.map(([id, label, d, sec]) => {
            const head = sec !== lastSec ? (lastSec = sec, <div className="sec" key={'s' + sec}>{sec}</div>) : null;
            return [head, (
              <button key={id} title={label} className={tab === id ? 'on' : ''} onClick={() => go(id)}>
                <Icon d={d} /><span className="lbl">{label}</span>
                {id === 'system' && errN > 0 && <span className="badge">{errN}</span>}
              </button>)];
          })}
        </nav>
        <div className="livebox" title="לחצו לראות מי בקו עכשיו" style={{ cursor: 'pointer' }} onClick={() => setLiveOpen(true)}>
          <span className="live" style={{ padding: 0, border: 0, background: 'none' }}><span className="dot" style={{ background: live ? 'var(--ok)' : 'var(--muted2)', animation: live ? '' : 'none' }} /></span>
          <b>{live}</b><span className="t">בקו עכשיו · {pulseD?.kpi?.callsToday ?? '–'} שיחות היום</span>
        </div>
        <div className="foot">
          <button onClick={() => setPrefs({ mini: !prefs.mini })} style={{ marginBottom: 8 }}><Icon d={I.chev} s={16} /> <span className="t">{prefs.mini ? 'הרחב' : 'צמצם תפריט'}</span></button>
          <button onClick={onLogout}><Icon d={I.logout} s={16} /> <span className="t">{readOnly ? 'סיום צפייה' : 'יציאה'}</span></button>
        </div>
      </aside>
      <main className="main">
        <div className="top">
          <button className="menu-btn" onClick={() => setOpen(true)}><Icon d={I.menu} s={22} /></button>
          <div className="crumb">{cur && <Icon d={cur[2]} s={18} />}{cur?.[1]}</div>
          <div className="sp" />
          <button className="search" onClick={() => setPal(true)}><Icon d={I.search} s={16} /><span className="t">חיפוש ופעולות מהירות…</span><kbd>Ctrl K</kbd></button>
          <span className="clock">{now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          <button className="ibtn" title="התראות" onClick={() => setBell((x) => !x)}><Icon d={I.bell} s={18} />{errN > 0 && <span className="dotc">{errN > 99 ? '99+' : errN}</span>}</button>
          <button className="ibtn" title={prefs.theme === 'dark' ? 'מצב בהיר' : 'מצב כהה'} onClick={() => setPrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}><Icon d={prefs.theme === 'dark' ? I.sun : I.moon} s={18} /></button>
          <div style={{ position: 'relative' }}>
            <button className="ibtn" title="התאמה אישית" onClick={() => setPrefsOpen((x) => !x)}><Icon d={I.sliders} s={18} /></button>
            {prefsOpen && <div className="pop glass">
              <h4>צבע ראשי</h4>
              <div className="swatches">{ACCENTS.map(([a, b], i) => <button key={i} className={prefs.accent === i ? 'on' : ''} style={{ background: `linear-gradient(135deg,${a},${b})` }} onClick={() => setPrefs({ accent: i })} />)}</div>
              <h4 style={{ marginTop: 16 }}>תצוגה</h4>
              <div className="swrow" style={{ marginBottom: 8 }}><div className="tx"><b>מצב בהיר</b></div><button className={`sw ${prefs.theme === 'light' ? 'on' : ''}`} onClick={() => setPrefs({ theme: prefs.theme === 'light' ? 'dark' : 'light' })} /></div>
              <div className="swrow" style={{ marginBottom: 8 }}><div className="tx"><b>תצוגה צפופה</b><span>יותר מידע על המסך</span></div><button className={`sw ${prefs.dense ? 'on' : ''}`} onClick={() => setPrefs({ dense: !prefs.dense })} /></div>
              <div className="swrow" style={{ marginBottom: 0 }}><div className="tx"><b>תפריט מצומצם</b></div><button className={`sw ${prefs.mini ? 'on' : ''}`} onClick={() => setPrefs({ mini: !prefs.mini })} /></div>
            </div>}
          </div>
        </div>
        <div key={tab} style={{ animation: 'rise .45s cubic-bezier(.2,.8,.2,1) both' }}>
          <Section api={api} notify={notify} pulse={pulseD} go={go} viewerName={viewerName} />
        </div>
      </main>
      {pal && <Palette onClose={() => setPal(false)} go={go} api={api} notify={notify} prefs={prefs} setPrefs={setPrefs} />}
      {bell && <>
        <div className="scrim" style={{ zIndex: 79 }} onClick={() => setBell(false)} />
        <div className="drawer glass">
          <div className="ch" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ margin: 0 }}>התראות אחרונות</h3><button className="btn ghost sm" onClick={() => { setBell(false); go('system'); }}>לכל היומן</button></div>
          {!(pulseD?.errs || []).length ? <Empty icon="✨" text="אין תקלות - הכל שקט" /> : pulseD.errs.map((e, i) => (
            <div className="fi" key={i} style={{ marginBottom: 8 }}>
              <div className="av" style={{ background: 'linear-gradient(135deg,#ff5c6c,#ffb020)' }}>!</div>
              <div style={{ minWidth: 0 }}><div className="w"><b>{SRC[e.source] || e.source}</b><span>{ago(e.created_at)}</span></div><div className="x">{e.message}</div></div>
            </div>))}
        </div>
      </>}
      {toast && <div className={`toast ${toast.kind}`}>{toast.msg}</div>}
    </div>
  );
}

// "לפני 3 דק'"
function ago(t) {
  const s = Math.max(0, (Date.now() - new Date(t)) / 1000);
  if (s < 60) return 'עכשיו';
  if (s < 3600) return `לפני ${Math.floor(s / 60)} דק'`;
  if (s < 86400) return `לפני ${Math.floor(s / 3600)} שע'`;
  return new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
}

// פלטת פקודות (Ctrl+K): ניווט, פעולות מהירות, חיפוש מתקשר
function Palette({ onClose, go, api, notify, prefs, setPrefs }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const run = (fn) => async () => { onClose(); try { await fn(); } catch (e) { notify(e.message, 'err'); } };
  const items = [
    ...TABS.map(([id, l, d]) => ({ g: 'מעבר אל', l, d, run: () => go(id) })),
    { g: 'פעולות', l: 'פתיחה / סגירה של ההצבעה', d: I.vote, run: run(async () => { const v = await api('voting'); await api('voting/open', { method: 'POST', body: { open: !v.config.is_open } }); notify(v.config.is_open ? 'ההצבעה נסגרה' : 'ההצבעה נפתחה'); }) },
    { g: 'פעולות', l: 'פתיחת מסך הקהל של ההצבעה', d: I.vote, run: run(async () => { const l = await api('voting/live'); window.open(`/live/${l.token}`, '_blank'); }) },
    { g: 'פעולות', l: prefs.theme === 'dark' ? 'מעבר למצב בהיר' : 'מעבר למצב כהה', d: prefs.theme === 'dark' ? I.sun : I.moon, run: () => { setPrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' }); onClose(); } },
    { g: 'פעולות', l: 'החלפת צבע ראשי', d: I.sliders, run: () => { setPrefs({ accent: (prefs.accent + 1) % ACCENTS.length }); onClose(); } },
  ];
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 3) items.unshift({ g: 'חיפוש', l: `חיפוש מתקשר: ${digits}`, d: I.users, h: 'בוט AI', run: () => { try { sessionStorage.setItem('bot_q', digits); } catch {} go('bot'); } });
  const list = items.filter((x) => !q || digits.length >= 3 && x.g === 'חיפוש' || x.l.includes(q.trim()));
  useEffect(() => setI(0), [q]);
  let lastG = '';
  return (
    <div className="palette-scrim" onClick={onClose}>
      <div className="palette glass" onClick={(e) => e.stopPropagation()}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="לאן ללכת או מה לעשות? (אפשר גם מספר טלפון)"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(list.length - 1, x + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
            if (e.key === 'Enter' && list[i]) list[i].run();
          }} />
        <div className="list">
          {!list.length && <Empty text="לא נמצא" />}
          {list.map((x, k) => {
            const head = x.g !== lastG ? (lastG = x.g, <div className="grp" key={'g' + k}>{x.g}</div>) : null;
            return [head, <div key={k} className={`it ${k === i ? 'on' : ''}`} onMouseEnter={() => setI(k)} onClick={x.run}><Icon d={x.d} s={18} />{x.l}{x.h && <span className="h">{x.h}</span>}</div>];
          })}
        </div>
      </div>
    </div>
  );
}

/* ============================ כלים משותפים ============================ */
function Head({ title, sub, right }) {
  return (
    <div className="head">
      <div><h2>{title}</h2>{sub && <div className="sub">{sub}</div>}</div>
      {right}
    </div>
  );
}

function Loading() { return <div className="loading"><span className="spin" /></div>; }
function Empty({ icon = '∅', text }) { return <div className="empty"><div className="big">{icon}</div>{text}</div>; }
const initials = (s) => (s || '').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('') || '•';
const timeAgo = (d) => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'עכשיו';
  if (s < 3600) return `לפני ${Math.floor(s / 60)} דק'`;
  if (s < 86400) return `לפני ${Math.floor(s / 3600)} שע'`;
  const n = Math.floor(s / 86400);
  return n === 1 ? 'אתמול' : n === 2 ? 'שלשום' : `לפני ${n} ימים`;
};
const fmtPhone = (p) => (p || '').startsWith('hidden') ? 'מספר חסוי' : p;
const who = (c) => c.name || fmtPhone(c.phone);
const whoSub = (c) => (c.name ? fmtPhone(c.phone) : 'ללא שם');
function useLoad(fn, deps = []) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const reload = useCallback(() => {
    setErr('');
    fn().then(setData).catch((e) => setErr(e.message));
  }, deps); // eslint-disable-line
  useEffect(() => { reload(); }, [reload]);
  return [data, reload, err];
}

/* ============================ סקירה ============================ */
// ---------- מי בקו עכשיו ----------
const LIVE_SVC = { menu: ['🏠', 'בתפריט הראשי'], yemot: ['🤖', 'מדבר עם בוטי'], search: ['🏪', 'חנויות ועסקים'], news: ['📰', 'מאזין לחדשות'],
  transit: ['🚌', 'בוט התחבורה'], translate: ['🌐', 'התרגומון'], setup: ['🛠️', 'פותח מערכת'], manage: ['🔐', 'שלוחת הניהול'], vote: ['🗳️', 'הצבעה'] };
const dur = (from) => { const s = Math.max(0, Math.round((Date.now() - new Date(from)) / 1000)); return s < 60 ? `${s} שנ׳` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} דק׳`; };
function LiveNow({ api, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [, tick] = useState(0);
  useEffect(() => {
    let stop = false;
    const load = () => api('live-now').then((r) => !stop && (setD(r), setErr(''))).catch((e) => !stop && setErr(e.message));
    load(); const a = setInterval(load, 5000); const b = setInterval(() => tick((x) => x + 1), 1000);
    const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k);
    return () => { stop = true; clearInterval(a); clearInterval(b); window.removeEventListener('keydown', k); };
  }, [api]);
  const calls = d?.calls || [];
  const lineOf = (c) => (c.system_did ? `מערכת ${c.system_did}${c.system_owner ? ' · ' + c.system_owner : ''}` : 'הקו הראשי');
  const byLine = {}; calls.forEach((c) => { const k = lineOf(c); byLine[k] = (byLine[k] || 0) + 1; });
  const bySvc = {}; calls.forEach((c) => { bySvc[c.service] = (bySvc[c.service] || 0) + 1; });
  const ours = new Set(calls.map((c) => c.phone).filter(Boolean));
  const yOnly = (d?.yemot?.calls || []).filter((c) => !c.phone || !ours.has(c.phone.replace(/^972/, '0')));
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.55)', backdropFilter: 'blur(4px)', display: 'grid', placeItems: 'center', padding: 16 }} onClick={onClose}>
      <div className="card glass" style={{ width: 'min(900px,100%)', maxHeight: '88vh', overflowY: 'auto', margin: 0, animation: 'none', opacity: 1, transform: 'none', background: 'var(--panel)' }} onClick={(e) => e.stopPropagation()}>
        <div className="ch">
          <div><h3><span className="dot" style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 9, background: calls.length ? 'var(--ok)' : 'var(--muted2)', marginInlineEnd: 8 }} />מי בקו עכשיו</h3>
            <p>מתעדכן כל 5 שניות{d ? ` · ${calls.length} שיחות פעילות` : ''}{d?.yemot ? ` · לפי ימות בקו הראשי: ${d.yemot.count}` : ''}</p></div>
          <button className="btn ghost sm" onClick={onClose}>סגירה ✕</button>
        </div>
        {err ? <Empty text={err} /> : !d ? <Loading /> : (
          <>
            {calls.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {Object.entries(bySvc).sort((a, b) => b[1] - a[1]).map(([k, v]) => <span key={k} className="tag">{(LIVE_SVC[k] || ['•', k])[0]} {(LIVE_SVC[k] || ['', k])[1]} · {v}</span>)}
                <span style={{ width: 10 }} />
                {Object.entries(byLine).sort((a, b) => b[1] - a[1]).map(([k, v]) => <span key={k} className="tag" style={{ color: 'var(--a2)', borderColor: 'var(--a2)' }}>📞 {k} · {v}</span>)}
              </div>)}
            {!calls.length && !yOnly.length ? <Empty icon="🌙" text="אין כרגע אף אחד בקו" /> : (
              <div className="rows">
                {calls.map((c) => {
                  const [ic, what] = LIVE_SVC[c.service] || ['•', c.service];
                  return (
                    <div key={c.call_id} className="row" style={{ alignItems: 'flex-start' }}>
                      <div className="av" style={{ fontSize: 18 }}>{ic}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="nm">{c.name || (c.phone ? 'ללא שם' : 'מספר חסוי')} <span className="mt" style={{ fontWeight: 400 }}>{c.phone ? fmtPhone(c.phone) : ''}</span></div>
                        <div className="mt"><b style={{ color: 'var(--txt)' }}>{what}</b>{c.step ? ` · ${c.step}` : ''} · {lineOf(c)}</div>
                        {c.service === 'yemot' && c.last_q && <div className="mt" style={{ marginTop: 3, wordBreak: 'break-word' }}>❓ שאלה אחרונה: {String(c.last_q).slice(0, 160)}{c.questions > 1 ? ` (${c.questions} שאלות בשיחה)` : ''}</div>}
                      </div>
                      <div className="mt" style={{ textAlign: 'left', whiteSpace: 'nowrap', fontSize: 12 }}>
                        <div>⏱ {dur(c.started_at)}</div>
                        <div style={{ opacity: 0.75 }}>פעילות לפני {dur(c.last_at)}</div>
                      </div>
                    </div>);
                })}
                {yOnly.map((c, i) => (
                  <div key={'y' + i} className="row">
                    <div className="av" style={{ fontSize: 18 }}>🎧</div>
                    <div style={{ flex: 1 }}>
                      <div className="nm">{c.phone ? fmtPhone(c.phone.replace(/^972/, '0')) : 'מתקשר'}</div>
                      <div className="mt">בקו הראשי{c.path ? ` · בשלוחה ${c.path.replace(/^ivr2:/, '') || 'הראשית'}` : ''} (שלוחה שלא עוברת דרך השרת שלנו, למשל פודקאסט)</div>
                    </div>
                    {c.seconds && <div className="mt" style={{ fontSize: 12 }}>⏱ {Math.floor(c.seconds / 60)}:{String(c.seconds % 60).padStart(2, '0')} דק׳</div>}
                  </div>))}
              </div>)}
            <div className="mt" style={{ fontSize: 11.5, marginTop: 10 }}>שיחה נחשבת פעילה אם הייתה בה פעילות ב-6 הדקות האחרונות ועוד לא נותקה. ממערכות של משתמשים רואים רק את השירותים שעוברים דרכנו.</div>
          </>)}
      </div>
    </div>
  );
}

function Overview({ api, pulse: p, go, viewerName = '' }) {
  if (!p) return <Loading />;
  if (!p.ok) return <div className="card glass"><Empty icon="🗄️" text="מסד הנתונים לא מחובר עדיין" /></div>;
  const k = p.kpi;
  const h = new Date().getHours();
  const hello = h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
  const heDate = (() => { try { return new Date().toLocaleDateString('he-IL-u-ca-hebrew', { weekday: 'long', day: 'numeric', month: 'long' }); } catch { return ''; } })();
  const spark = p.days.slice(-14).map((d) => d.c);
  const sparkP = p.days.slice(-14).map((d) => d.p);
  const tiles = [
    ['שיחות היום', k.callsToday, k.callsYesterdaySame, I.phone, spark],
    ['שאלות לבוט היום', k.questionsToday, k.questionsYesterdaySame, I.bot, null],
    ['אנשים היום', k.peopleToday, null, I.users, sparkP, `${k.peopleWeek} השבוע`],
    ['מתקשרים חדשים', k.newToday, null, I.bolt, null, `${k.newWeek} השבוע · ${k.callersTotal} סה"כ`],
    ['בקו עכשיו', k.live, null, I.pulse, null, 'לחצו לראות מי ואיפה'],
    ['תקלות 24 שעות', k.errors24h, null, I.bell, null, `${k.blocked24h} חסימות סינון`],
  ];
  const svcTotal = p.services7.reduce((a, x) => a + x.n, 0) || 1;
  const COLORS = ['var(--a1)', 'var(--a2)', 'var(--a3)', '#ffd166', '#2ee6a8', '#60a5fa', '#f97316', '#a78bfa'];
  return (
    <>
      <div className="hero">
        <div><h1>{hello}, <span>{viewerName || 'מנהל'}</span> 👋</h1><div className="sub">{heDate} · {k.callsToday} שיחות היום · {k.live ? `${k.live} מתקשרים בקו עכשיו` : 'אין כרגע שיחות פעילות'}</div></div>
        <div className="qa">
          <button className="btn ghost sm" onClick={() => go('voting')}>🗳️ הצבעה</button>
          <button className="btn ghost sm" onClick={() => go('news')}>📰 חדשות</button>
          <button className="btn ghost sm" onClick={() => go('bot')}>🤖 משתמשים</button>
        </div>
      </div>
      <div className="kgrid">
        {tiles.map(([l, v, prev, ic, sp, sub], i) => {
          const dlt = prev === null || prev === undefined ? null : v - prev;
          return (
            <div className="kp glass" key={l} style={{ animationDelay: `${i * 50}ms`, cursor: l === 'בקו עכשיו' ? 'pointer' : undefined }} onClick={l === 'בקו עכשיו' ? () => window.dispatchEvent(new Event('open-live')) : undefined}>
              <div className="t"><Icon d={ic} s={18} />{l}</div>
              <div className="v"><CountUp v={v} /></div>
              {dlt !== null ? <div className={`dl ${dlt > 0 ? 'up' : dlt < 0 ? 'dn' : 'eq'}`}>{dlt > 0 ? '▲' : dlt < 0 ? '▼' : '•'} {Math.abs(dlt)} מול אתמול באותה שעה</div>
                : <div className="dl eq">{sub || ''}</div>}
              {sp && sp.length > 1 && <Spark data={sp} />}
            </div>);
        })}
      </div>
      <div className="grid cols wide" style={{ marginBottom: 16 }}>
        <div className="card glass">
          <div className="ch"><div><h3>שיחות לפי שעה</h3><p>היום מול אתמול</p></div>
            <div className="legend" style={{ flexDirection: 'row', gap: 14 }}><span><i style={{ background: 'var(--a1)' }} />היום</span><span><i style={{ background: 'var(--muted2)' }} />אתמול</span></div></div>
          <AreaChart a={p.hours.today} b={p.hours.yesterday} upto={h} />
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>לאן נכנסים</h3><p>שבוע אחרון · {svcTotal} כניסות</p></div></div>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center' }}>
            <Donut parts={p.services7.slice(0, 8).map((x, i) => [x.n, COLORS[i]])} total={svcTotal} />
            <div className="legend">{p.services7.slice(0, 8).map((x, i) => <span key={x.service}><i style={{ background: COLORS[i] }} />{SERVICE_NAMES[x.service] || x.service} · {Math.round((x.n / svcTotal) * 100)}%</span>)}</div>
          </div>
        </div>
      </div>
      <div className="grid cols wide" style={{ marginBottom: 16 }}>
        <div className="card glass">
          <div className="ch"><div><h3>פעילות חיה</h3><p>השאלות והתשובות האחרונות · מתעדכן לבד</p></div><span className="live"><span className="dot" /> חי</span></div>
          <div className="feed">{p.feed.map((m) => (
            <div className={`fi ${m.role === 'user' ? '' : 'm'}`} key={m.id}>
              <div className="av">{m.role === 'user' ? initials(m.name) || '?' : '🤖'}</div>
              <div style={{ minWidth: 0 }}><div className="w"><b>{m.role === 'user' ? (m.name || fmtPhone(m.phone)) : 'בוטי'}</b><span>{ago(m.created_at)}</span></div><div className="x">{m.text}</div></div>
            </div>))}</div>
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>מצב השירותים</h3><p>הכל במבט אחד</p></div></div>
          <div className="sttiles" style={{ gridTemplateColumns: '1fr' }}>
            <StTile k="📰 מהדורת חדשות" v={p.status.bulletin ? `${p.status.bulletin.items} ידיעות` : '—'} m={p.status.bulletin ? `נבנתה ${ago(p.status.bulletin.at)}` : 'לא נבנתה'} onClick={() => go('news')} />
            <StTile k="🎙️ פודקאסט" v={p.status.podcast?.title || '—'} m={p.status.podcast ? `${p.status.podcast.status === 'ok' ? 'הועלה' : p.status.podcast.status} ${ago(p.status.podcast.finished_at)}` : ''} onClick={() => go('podcast')} />
            <StTile k="🗳️ הצבעה" v={p.status.vote ? `${p.status.vote.title} · ${p.status.vote.votes} קולות` : '—'} m={p.status.vote ? (p.status.vote.is_open ? 'פתוחה עכשיו' : 'סגורה') : ''} onClick={() => go('voting')} />
            <StTile k="⏰ תזכורות" v={p.status.reminders ? `${p.status.reminders.active} פעילות` : '—'} m={p.status.reminders ? `${p.status.reminders.sent24} צינתוקים ב-24 שעות` : ''} />
            {p.status.tts && !p.status.tts.error && (() => {
              const used = (p.status.tts.chars || []).reduce((a, b) => a + b, 0), free = p.status.tts.free || 1;
              return <div className="st"><div className="k">🔊 קול Chirp החודש</div><div className="v">{used.toLocaleString('he-IL')} / {free.toLocaleString('he-IL')} תווים</div>
                <div className="meter"><i style={{ width: `${Math.min(100, (used / free) * 100)}%`, background: used > free ? 'var(--bad)' : undefined }} /></div></div>;
            })()}
          </div>
        </div>
      </div>
      <div className="grid cols" style={{ marginBottom: 16 }}>
        <div className="card glass">
          <div className="ch"><div><h3>30 הימים האחרונים</h3><p>שיחות ביום ואנשים שונים</p></div></div>
          <DayBars days={p.days} />
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>המתקשרים של השבוע</h3><p>הכי הרבה שיחות</p></div></div>
          <div className="rows">{p.top.map((c, i) => (
            <div className="row" key={c.phone}><div className="av">{i === 0 ? '👑' : initials(c.name)}</div>
              <div><div className="nm">{who(c)}</div><div className="mt">{whoSub(c)}</div></div><div className="end">{c.calls} שיחות</div></div>))}</div>
        </div>
      </div>
      <div className="card glass">
        <div className="ch"><div><h3>מנועי AI היום</h3><p>כמה בקשות הלכו לכל ספק</p></div></div>
        <UsageBars usage={p.usage} />
      </div>
    </>
  );
}

function StTile({ k, v, m, onClick }) {
  return <div className="st" style={{ cursor: onClick ? 'pointer' : 'default' }} onClick={onClick}><div className="k">{k}</div><div className="v">{v}</div>{m && <div className="m">{m}</div>}</div>;
}
function CountUp({ v }) {
  const [x, setX] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const a = from.current, b = Number(v) || 0, t0 = performance.now(); let raf;
    const st = (t) => { const q = Math.min(1, (t - t0) / 800); setX(Math.round(a + (b - a) * (1 - Math.pow(1 - q, 3)))); if (q < 1) raf = requestAnimationFrame(st); else from.current = b; };
    raf = requestAnimationFrame(st); return () => cancelAnimationFrame(raf);
  }, [v]);
  return <>{x.toLocaleString('he-IL')}</>;
}
function Spark({ data }) {
  const m = Math.max(1, ...data), W = 200, H = 46;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * W, H - (v / m) * (H - 6) - 2]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  return <svg className="sp" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ direction: 'ltr' }}>
    <defs><linearGradient id="spg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--a2)" stopOpacity=".5" /><stop offset="1" stopColor="var(--a2)" stopOpacity="0" /></linearGradient></defs>
    <path d={`${d}L${W},${H}L0,${H}Z`} fill="url(#spg)" /><path d={d} fill="none" stroke="var(--a2)" strokeWidth="2" vectorEffect="non-scaling-stroke" /></svg>;
}
function AreaChart({ a, b, upto }) {
  const W = 720, H = 220, m = Math.max(4, ...a, ...b);
  const x = (i) => 22 + (i / 23) * (W - 44), y = (v) => H - 24 - (v / m) * (H - 40);
  const path = (arr, n = 24) => arr.slice(0, n).map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const pa = path(a, upto + 1);
  const [hover, setHover] = useState(null);
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 220, direction: 'ltr' }} preserveAspectRatio="none"
        onMouseMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(23, Math.round(((e.clientX - r.left) / r.width) * 23)))); }} onMouseLeave={() => setHover(null)}>
        <defs><linearGradient id="ag" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--a1)" stopOpacity=".45" /><stop offset="1" stopColor="var(--a1)" stopOpacity="0" /></linearGradient></defs>
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2={W} y1={y(m * f)} y2={y(m * f)} stroke="var(--line)" strokeDasharray="4 6" />)}
        <path d={path(b)} fill="none" stroke="var(--muted2)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
        <path d={`${pa}L${x(upto)},${H - 24}L0,${H - 24}Z`} fill="url(#ag)" />
        <path d={pa} fill="none" stroke="var(--a1)" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {[0, 6, 12, 18, 23].map((i) => <text key={i} x={x(i)} y={H - 4} fontSize="12" fill="var(--muted)" textAnchor="middle">{String(i).padStart(2, '0')}:00</text>)}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1="0" y2={H - 24} stroke="var(--line2)" />}
      </svg>
      {hover !== null && <div className="glass" style={{ position: 'absolute', top: 6, left: `${3 + (hover / 23) * 94}%`, transform: 'translateX(-50%)', padding: '8px 12px', borderRadius: 12, fontSize: 12.5, pointerEvents: 'none', whiteSpace: 'nowrap' }}>
        <b>{String(hover).padStart(2, '0')}:00</b> · היום {a[hover]} · אתמול {b[hover]}</div>}
    </div>
  );
}
function Donut({ parts, total }) {
  const R = 54, C = 2 * Math.PI * R; let off = 0;
  return <svg width="150" height="150" viewBox="0 0 150 150" style={{ flex: '0 0 auto' }}>
    <circle cx="75" cy="75" r={R} fill="none" stroke="var(--panel2)" strokeWidth="18" />
    {parts.map(([v, c], i) => { const len = (v / total) * C; const el = <circle key={i} cx="75" cy="75" r={R} fill="none" stroke={c} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 75 75)" strokeLinecap="butt" />; off += len; return el; })}
    <text x="75" y="72" textAnchor="middle" fontSize="24" fontWeight="900" fill="var(--txt)">{total}</text><text x="75" y="92" textAnchor="middle" fontSize="11" fill="var(--muted)">כניסות</text>
  </svg>;
}
function DayBars({ days }) {
  const m = Math.max(1, ...days.map((d) => d.c));
  return <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 170, paddingTop: 10 }}>
    {days.map((d) => <div key={d.day} title={`${d.day.slice(8)}/${d.day.slice(5, 7)} · ${d.c} שיחות · ${d.p} אנשים`} style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: '100%', gap: 2 }}>
      <div style={{ height: `${(d.c / m) * 100}%`, minHeight: 3, borderRadius: '6px 6px 2px 2px', background: 'var(--grad)', position: 'relative' }}>
        <div style={{ position: 'absolute', insetInline: 0, bottom: 0, height: `${(d.p / Math.max(1, d.c)) * 100}%`, background: 'rgba(255,255,255,.22)', borderRadius: 2 }} /></div>
    </div>)}
  </div>;
}
function UsageBars({ usage }) {
  const by = {};
  for (const u of usage) (by[u.kind] ||= []).push(u);
  const kinds = Object.entries(by);
  if (!kinds.length) return <Empty text="אין עדיין שימוש היום" />;
  const COL = ['var(--a1)', 'var(--a2)', 'var(--a3)', '#ffd166', '#2ee6a8'];
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{kinds.map(([kind, arr]) => {
    const t = arr.reduce((a, x) => a + x.n, 0);
    return <div key={kind}><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}><b>{kind}</b><span style={{ color: 'var(--muted)' }}>{t} בקשות</span></div>
      <div style={{ display: 'flex', height: 12, borderRadius: 8, overflow: 'hidden', background: 'var(--panel2)' }}>{arr.map((x, i) => <div key={x.provider} title={`${x.provider} · ${x.n}`} style={{ width: `${(x.n / t) * 100}%`, background: COL[i % COL.length] }} />)}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 5, fontSize: 11.5, color: 'var(--muted)' }}>{arr.map((x, i) => <span key={x.provider}><span style={{ color: COL[i % COL.length] }}>●</span> {x.provider} {x.n}</span>)}</div></div>;
  })}</div>;
}

/* ============================ שיחות ============================ */
function Calls({ api }) {
  const [d, reload, err] = useLoad(() => api('calls'), [api]);
  const [open, setOpen] = useState(null);
  const [msgs, setMsgs] = useState(null);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(20);
  const list = (d?.calls || []).filter((c) => !q || `${c.name} ${c.phone}`.includes(q.trim()));
  const expand = async (id) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id); setMsgs(null);
    try { const r = await api(`calls?id=${encodeURIComponent(id)}`); setMsgs(r.messages); } catch { setMsgs([]); }
  };
  return (
    <>
      <Head title="שיחות" sub="תמלול מלא של כל שיחה" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      <div className="card glass">
        {d?.calls?.length > 0 && (
          <input className="inp" style={{ marginBottom: 14 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם או מספר טלפון" />
        )}
        {err ? <Empty text={err} /> : !d ? <Loading /> : !list.length ? <Empty icon="📞" text={q ? 'לא נמצאו שיחות' : 'אין שיחות עדיין'} /> : (
          <div className="rows">
            {list.slice(0, limit).map((c) => (
              <div key={c.id}>
                <div className="row" style={{ cursor: 'pointer' }} onClick={() => expand(c.id)}>
                  <div className="av">{initials(c.name) || '📞'}</div>
                  <div>
                    <div className="nm">{who(c)}</div>
                    <div className="mt">{whoSub(c)} · {c.turns} הודעות</div>
                  </div>
                  <div className="end">{timeAgo(c.started_at)}<br />{new Date(c.started_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</div>
                </div>
                {open === c.id && (
                  <div style={{ padding: '10px 14px 16px' }}>
                    {!msgs ? <Loading /> : !msgs.length ? <Empty text="אין תמלול" /> :
                      msgs.map((m, i) => (
                        <div className={`bub ${m.role === 'user' ? 'u' : 'a'}`} key={i} style={m.has_audio ? { minWidth: 'min(340px, 78%)' } : undefined}>
                          <div className="who">{m.role === 'user' ? 'מתקשר' : 'בוט'}</div>{m.text}{m.has_audio && <RecPlay api={api} id={m.id} />}
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ))}
            {list.length > limit && (
              <button className="btn ghost sm" style={{ margin: '12px auto 0' }} onClick={() => setLimit((x) => x + 20)}>
                הצג עוד ({list.length - limit})
              </button>
            )}
          </div>
        )}
      </div>
    </>
  );
}

/* ============================ מתקשרים ============================ */
function ProfileEditor({ phone, data, api, notify, onChange }) {
  const d = data || {};
  const [busy, setBusy] = useState('');
  const [age, setAge] = useState(d.age || '');
  const [city, setCity] = useState(d.city || '');
  const [notes, setNotes] = useState(d.notes || '');
  const [newInt, setNewInt] = useState('');
  useEffect(() => { setAge(d.age || ''); setCity(d.city || ''); setNotes(d.notes || ''); }, [phone]);
  const save = async (patch, tag = 'x') => {
    setBusy(tag);
    try { const r = await api('profiles/set', { method: 'POST', body: { phone, ...patch } }); onChange?.(r.profile || {}); notify('נשמר'); }
    catch (e) { notify(e.message, 'err'); }
    setBusy('');
  };
  const interests = d.interests || [];
  const inp = { padding: '9px 11px', borderRadius: 10, border: '1px solid var(--bd)', background: 'var(--panel2)', color: 'var(--txt)', fontSize: 14 };
  return (
    <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--panel2)' }}>
      <h4 style={{ margin: '0 0 10px' }}>🧩 פרופיל <span className="mt" style={{ fontWeight: 400 }}>· נלמד אוטומטית, ואפשר לערוך ידנית</span></h4>
      {/* מגדר */}
      <div style={{ marginBottom: 10 }}>
        <div className="mt" style={{ marginBottom: 5 }}>מגדר</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[['m', 'זכר'], ['f', 'נקבה'], ['', 'ללא']].map(([g, lbl]) => (
            <button key={g} className={'btn sm' + ((d.gender || '') === g ? '' : ' ghost')} disabled={busy === 'g'}
              onClick={() => save({ gender: g || null }, 'g')}>{lbl}</button>
          ))}
        </div>
      </div>
      {/* גיל + עיר */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ flex: '1 1 130px' }}>
          <div className="mt" style={{ marginBottom: 5 }}>גיל</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input style={{ ...inp, width: '100%' }} value={age} onChange={(e) => setAge(e.target.value)} placeholder="גיל או טווח" />
            <button className="btn ghost sm" disabled={busy === 'age'} onClick={() => save({ age: age || null }, 'age')}>שמור</button>
          </div>
        </div>
        <div style={{ flex: '1 1 130px' }}>
          <div className="mt" style={{ marginBottom: 5 }}>עיר</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input style={{ ...inp, width: '100%' }} value={city} onChange={(e) => setCity(e.target.value)} placeholder="עיר מגורים" />
            <button className="btn ghost sm" disabled={busy === 'city'} onClick={() => save({ city: city || null }, 'city')}>שמור</button>
          </div>
        </div>
      </div>
      {/* קטגוריות / תחומי עניין */}
      <div style={{ marginBottom: 10 }}>
        <div className="mt" style={{ marginBottom: 5 }}>קטגוריות / תחומי עניין</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
          {interests.length ? interests.map((it, i) => (
            <span key={i} className="tag ok" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>{it}
              <button onClick={() => save({ removeInterest: it }, 'ri')} title="הסר"
                style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: 0 }}>×</button>
            </span>
          )) : <span className="mt">אין עדיין</span>}
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input style={{ ...inp, flex: 1 }} value={newInt} onChange={(e) => setNewInt(e.target.value)} placeholder="הוסף קטגוריה"
            onKeyDown={(e) => { if (e.key === 'Enter' && newInt.trim()) { save({ addInterest: newInt.trim() }, 'ai'); setNewInt(''); } }} />
          <button className="btn sm" disabled={busy === 'ai' || !newInt.trim()} onClick={() => { save({ addInterest: newInt.trim() }, 'ai'); setNewInt(''); }}>הוסף</button>
        </div>
      </div>
      {/* הערה */}
      <div>
        <div className="mt" style={{ marginBottom: 5 }}>הערה</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <input style={{ ...inp, flex: 1 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="הערה כללית" />
          <button className="btn ghost sm" disabled={busy === 'notes'} onClick={() => save({ notes: notes || null }, 'notes')}>שמור</button>
        </div>
      </div>
    </div>
  );
}

function Callers({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('callers'), [api]);
  const save = async (phone, fields) => {
    try { await api('callers', { method: 'POST', body: { phone, ...fields } }); notify('נשמר'); reload(); }
    catch (e) { notify(e.message, 'err'); }
  };
  return (
    <>
      <Head title="מתקשרים" sub="שמות, חסימות והערות" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      <div className="card glass">
        {err ? <Empty text={err} /> : !d ? <Loading /> : !d.callers.length ? <Empty icon="👤" text="אין מתקשרים" /> : (
          <div className="rows">
            {d.callers.map((c) => <CallerRow key={c.phone} c={c} onSave={save} />)}
          </div>
        )}
      </div>
    </>
  );
}
function CallerRow({ c, onSave }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(c.name);
  const [notes, setNotes] = useState(c.notes);
  return (
    <div className="row" style={{ alignItems: edit ? 'flex-start' : 'center', flexWrap: 'wrap' }}>
      <div className="av">{initials(c.name) || '👤'}</div>
      {edit ? (
        <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="שם" />
          <input className="inp" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="הערה" />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn sm" onClick={() => { onSave(c.phone, { name, notes }); setEdit(false); }}>שמור</button>
            <button className="btn ghost sm" onClick={() => setEdit(false)}>ביטול</button>
          </div>
        </div>
      ) : (
        <>
          <div style={{ minWidth: 0 }}>
            <div className="nm">{who(c)} {c.blocked && <span className="tag bad">חסום</span>}</div>
            <div className="mt">{whoSub(c)} · {c.calls_count} שיחות{c.notes ? ` · ${c.notes}` : ''}</div>
          </div>
          <div className="end" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button className="btn ghost sm" onClick={() => setEdit(true)}>ערוך</button>
            <button className={`btn sm ${c.blocked ? 'ghost' : 'danger'}`} onClick={() => onSave(c.phone, { blocked: !c.blocked })}>
              {c.blocked ? 'בטל חסימה' : 'חסום'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ============================ הגדרות הבוט ============================ */
/* ============================ מערכות של משתמשים ============================ */
/* לשונית מערכות: המערכות שחוברו + התפריט הראשי של הקו */
function Domains({ api, notify }) {
  const [d, reload] = useLoad(() => api('systems/domains'), [api]);
  const [busy, setBusy] = useState('');
  const act = async (path, bodyObj, msg, confirmText) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(path + (bodyObj?.domain || ''));
    try { const r = await api(path, { method: 'POST', body: bodyObj || {} }); notify(msg + (r.results ? ` (${r.results.filter((x) => x.ok).length}/${r.results.length})` : '')); reload(); }
    catch (e) { notify(e.message, 'err'); }
    setBusy('');
  };
  if (!d) return null;
  return (
    <div className="card glass" style={{ marginBottom: 16 }}>
      <div className="ch">
        <div><h3>כתובות המערכות (דומיינים)</h3><p>כל מערכת מקבלת קידומת אקראית על אחד הדומיינים, ולפעמים את הכתובת הרגילה של Cloudflare</p></div>
        <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn ghost sm" disabled={!!busy} onClick={() => act('systems/domains/setup', null, 'הדומיינים הוגדרו ב-Cloudflare')}>
          {busy === 'systems/domains/setup' ? <span className="spin" /> : 'הגדרת הדומיינים ב-Cloudflare'}</button>
        <button className="btn ghost sm" disabled={!!busy} onClick={() => act('systems/domains/hidemain', null, 'הקישורים במערכת הראשית ובהצבעה הוחלפו', 'להחליף את הקישורים בשלוחות של המערכת הראשית ומערכת ההצבעה לקישורים חבויים חדשים?')}>
          {busy === 'systems/domains/hidemain' ? <span className="spin" /> : 'קישורים חדשים למערכת הראשית'}</button>
        <button className="btn ghost sm" disabled={!!busy} onClick={() => act('systems/domains/assign', null, 'הכתובות עודכנו', 'לתת כתובת עם קידומת לכל המערכות שעוד אין להן? (התפריטים לא משתנים)')}>
          {busy === 'systems/domains/assign' ? <span className="spin" /> : 'עדכון כתובות לכל המערכות'}</button>
        </div>
      </div>
      <div className="rows">
        {d.domains.map((x) => (
          <div className="row" key={x.domain}>
            <div className="av">{x.domain === 'kav' ? '☁️' : '🌐'}</div>
            <div><div className="nm">{x.domain === 'kav' ? 'הכתובת הרגילה של Cloudflare' + (x.on ? '' : ' (לא בשימוש - יש בה 6130)') : '*.' + x.domain}
              {' '}<span className={`tag ${x.live ? 'ok' : 'bad'}`}>{x.live ? 'פעיל' : 'לא עונה'}</span>
              {!x.on && <span className="tag">כבוי למערכות חדשות</span>}</div>
              <div className="mt">{x.systems} מערכות</div></div>
            {x.domain === 'kav' && x.systems > 0 && <div className="end"><button className="btn danger sm" disabled={!!busy} onClick={() => act('systems/domains/move', { domain: 'kav' }, 'המערכות הועברו', `להעביר את ${x.systems} המערכות מהכתובת של Cloudflare לקידומות על הדומיינים?`)}>
              {busy === 'systems/domains/movekav' ? <span className="spin" /> : 'העבר לדומיינים'}</button></div>}
            {x.domain !== 'kav' && <div className="end" style={{ display: 'flex', gap: 8 }}>
              <button className="btn ghost sm" onClick={() => act('systems/domains/toggle', { domain: x.domain, on: !x.on }, x.on ? 'הדומיין לא יינתן למערכות חדשות' : 'הדומיין הופעל')}>{x.on ? 'כיבוי' : 'הפעלה'}</button>
              {x.systems > 0 && <button className="btn danger sm" disabled={!!busy} onClick={() => act('systems/domains/move', { domain: x.domain }, 'המערכות הועברו', `להעביר את כל ${x.systems} המערכות מ-${x.domain} לכתובות חדשות על דומיינים אחרים? (למשל אם הדומיין נחסם)`)}>
                {busy === 'systems/domains/move' + x.domain ? <span className="spin" /> : 'העבר לדומיין אחר'}</button>}
            </div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function CfAccounts({ api }) {
  const [d] = useLoad(() => api('systems/cf'), [api]);
  if (!d) return null;
  return (
    <div className="card glass" style={{ marginBottom: 16 }}>
      <div className="ch"><div><h3>כתובות נפרדות (Cloudflare)</h3>
        <p>{!d.enabled ? 'לא מחובר - חסר CLOUDFLARE_API_TOKEN' : d.error ? d.error : `${d.accounts.length} חשבונות · כל מערכת מקבלת כתובת משלה`}</p></div></div>
      {d.enabled && d.accounts.length > 0 && (
        <div className="rows">
          {d.accounts.map((a) => (
            <div className="row" key={a.id}>
              <div className="av">☁️</div>
              <div style={{ flex: 1 }}>
                <div className="nm" style={{ direction: 'ltr', textAlign: 'right' }}>{a.subdomain ? `*.${a.subdomain}.workers.dev` : 'אין סיומת workers.dev - צריך להגדיר ב-Cloudflare'}</div>
                <div className="mt">{a.name} · {a.workers} מתוך 100 Workers</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function SystemsTab(props) {
  const [sub, setSub] = useState('list');
  return (
    <>
      <div className="vt-tabs">{[['list', 'מערכות שחוברו'], ['menu', 'תפריט האתר']].map(([k, l]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{l}</button>)}</div>
      {sub === 'list' ? <Systems {...props} /> : <MenuTab {...props} />}
    </>
  );
}

const SVC_NAMES = { yemot: 'בוטי', news: 'חדשות', transit: 'תחבורה', search: 'חנויות ועסקים', translate: 'תרגומון', setup: 'פתיחת מערכת', menu: 'תפריט' };
const SD_CSS = `.sd-t{width:100%;border-collapse:collapse;font-size:13px}.sd-t td,.sd-t th{padding:7px 8px;border-bottom:1px solid var(--line);text-align:start;vertical-align:top}.sd-t th{font-size:11.5px;color:var(--muted);font-weight:600}.sd-t tr:last-child td{border-bottom:0}`;
const SYS_SERVICES = [['yemot', 'בוטי', 1], ['news', 'מהדורת חדשות', 2], ['transit', 'בוט התחבורה', 3], ['search', 'חנויות ועסקים', 4], ['translate', 'התרגומון', 5]];
const SYS_SORTS = {
  recent: ['שימוש אחרון', (a, b) => new Date(b.last_seen || 0) - new Date(a.last_seen || 0)],
  week: ['הכי פעילות השבוע', (a, b) => (b.week || 0) - (a.week || 0)],
  total: ['הכי הרבה שיחות', (a, b) => (b.calls || 0) - (a.calls || 0)],
  callers: ['הכי הרבה מתקשרים', (a, b) => (b.callersWeek || 0) - (a.callersWeek || 0)],
  newest: ['חדשות קודם', (a, b) => new Date(b.created_at) - new Date(a.created_at)],
  errors: ['הכי הרבה שגיאות', (a, b) => (b.errors24h || 0) - (a.errors24h || 0) || (b.errorsWeek || 0) - (a.errorsWeek || 0)],
};

// פירוט מלא של מערכת אחת: בעלים, שימוש, שירותים, תקינות, מידע חי מימות, הערה ופעולות
function SystemDetail({ x, api, notify, reload, busy, setBusy, check, act, dayLabels, hl, hc }) {
  const [pw, setPw] = useState(false);
  const [live, setLive] = useState(null);
  const [note, setNote] = useState(x.note || '');
  const [msg, setMsg] = useState('');
  const [lineMsg, setLineMsg] = useState('');
  const [lineHours, setLineHours] = useState('');
  const off = new Set(x.services_off || []);
  const run = async (k, fn) => { setBusy(k + x.did); try { await fn(); } catch (e) { notify(e.message, 'err'); } setBusy(''); };
  const loadLive = () => run('live', async () => setLive(await api(`systems/live?did=${x.did}`)));
  const [users, setUsers] = useState(null);
  const loadUsers = () => run('users', async () => setUsers((await api(`systems/users?did=${x.did}`)).users || []));
  const toggleSvc = (k) => run('svc', async () => {
    const next = new Set(off); next.has(k) ? next.delete(k) : next.add(k);
    await api('systems/services', { method: 'POST', body: { did: x.did, off: [...next] } });
    notify(`${SVC_NAMES[k]} ${next.has(k) ? 'הושבת' : 'הופעל'} במערכת ${x.did}`); reload();
  });
  const svcTotal = Object.values(x.services || {}).reduce((a, v) => a + v, 0);
  const box = { background: 'var(--panel2)', border: '1px solid var(--line)', borderRadius: 14, padding: 14 };
  const H = ({ children }) => <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13.5 }}>{children}</div>;
  const KV = ({ k, v, c }) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '3px 0' }}><span className="mt">{k}</span><b style={{ color: c || 'var(--txt)', textAlign: 'left' }}>{v}</b></div>;
  return (
    <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 10 }}>
      <style>{SD_CSS}</style>
      <div style={box}>
        <H>👤 בעל המערכת</H>
        <KV k="שם" v={x.owner_name || 'ללא שם'} />
        <KV k="טלפון" v={x.owner_phone ? fmtPhone(x.owner_phone) : 'חסוי'} />
        <KV k="שיחות שלו לבוטי" v={x.owner_calls ?? '—'} />
        <KV k="שיחה אחרונה שלו" v={x.owner_last_call ? timeAgo(x.owner_last_call) : '—'} />
        {x.owner_blocked && <KV k="מצב" v="מושבת בבוטי" c="var(--bad)" />}
        {x.owner_phone && (
          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            <input className="inp" style={{ flex: 1, padding: '7px 10px', fontSize: 13 }} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="הודעה שבוטי יגיד לו בשיחה הבאה" />
            <button className="btn sm" disabled={!msg.trim() || !!busy} onClick={() => run('msg', async () => {
              await api('systems/message-owner', { method: 'POST', body: { did: x.did, text: msg } }); notify('ההודעה תושמע לבעל המערכת בשיחה הבאה שלו'); setMsg('');
            })}>{busy === 'msg' + x.did ? <span className="spin" /> : 'שליחה'}</button>
          </div>)}
      </div>
      <div style={box}>
        <H>📊 שימוש</H>
        <KV k="שיחות היום / השבוע / סה״כ" v={`${x.today} / ${x.week} / ${x.calls}`} />
        <KV k="מתקשרים שונים השבוע" v={x.callersWeek || 0} />
        <KV k="מתקשרים שונים מאז ומעולם" v={x.callersTotal || 0} />
        <KV k="שגיאות השבוע" v={x.errorsWeek || 0} c={x.errorsWeek ? 'var(--warn)' : undefined} />
        <KV k="הוקמה" v={new Date(x.created_at).toLocaleDateString('he-IL')} />
        <KV k="שימוש אחרון" v={x.last_seen ? timeAgo(x.last_seen) : 'עוד לא'} />
        <div style={{ marginTop: 8 }}><MiniBars data={x.byDay || []} labels={dayLabels} every={3} /></div>
      </div>
      <div style={box}>
        <H>👥 המשתמשים במערכת</H>
        <div className="mt" style={{ fontSize: 12, marginBottom: 8 }}>כל מי שהשתמש במערכת הזו. השם מתעדכן אוטומטית כשמשנים אותו בכרטיס המשתמש.</div>
        {!users && <button className="btn sm" disabled={!!busy} onClick={loadUsers}>{busy === 'users' + x.did ? <span className="spin" /> : 'הצגת רשימת המשתמשים'}</button>}
        {users && (users.length === 0
          ? <div className="mt" style={{ fontSize: 13 }}>אין עדיין משתמשים.</div>
          : <>
              <div className="mt" style={{ fontSize: 12, marginBottom: 6 }}>{users.length} משתמשים, מהאחרון שהתקשר:</div>
              <div style={{ maxHeight: 280, overflow: 'auto' }}>
                {users.map((u) => (
                  <div key={u.phone} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
                    <span><b>{u.name || 'ללא שם'}</b> {u.blocked ? '🚫' : ''}<br /><span className="mt" style={{ fontSize: 11 }}>{fmtPhone(u.phone)}</span></span>
                    <span style={{ textAlign: 'left' }} className="mt">{u.calls} שיחות<br /><span style={{ fontSize: 11 }}>{u.last_at ? timeAgo(u.last_at) : ''}</span></span>
                  </div>
                ))}
              </div>
            </>)}
      </div>
      <div style={box}>
        <H>🎛️ שירותים במערכת</H>
        <div className="mt" style={{ fontSize: 12, marginBottom: 8 }}>כיבוי שירות משמיע למתקשרים במערכת הזו שהשירות לא פעיל כרגע. שאר המערכת ממשיכה לעבוד.</div>
        {SYS_SERVICES.map(([k, l, ext]) => {
          const n = x.services?.[k] || 0;
          return (
            <div key={k} className="swrow" style={{ marginBottom: 6 }}>
              <div className="tx" style={{ flex: 1 }}><b>{ext} · {l}</b><span>{n} שיחות השבוע{svcTotal ? ` · ${Math.round((n / svcTotal) * 100)}%` : ''}</span>
                <div className="meter" style={{ marginTop: 4 }}><i style={{ width: `${svcTotal ? (n / svcTotal) * 100 : 0}%` }} /></div></div>
              <button className={`sw ${off.has(k) ? '' : 'on'}`} disabled={!!busy} onClick={() => toggleSvc(k)} />
            </div>);
        })}
      </div>
      <div style={{ ...box, gridColumn: '1 / -1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <H>🩺 תקינות</H>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="tag" style={{ color: hc, borderColor: hc }}>{hl}</span>
            <span className="mt" style={{ fontSize: 12 }}>{x.health_at ? `נבדקה ${timeAgo(x.health_at)}` : 'עוד לא נבדקה'}</span>
            <button className="btn ghost sm" onClick={() => check(x.did)} disabled={!!busy}>{busy === x.did ? <span className="spin" /> : 'בדיקה עכשיו'}</button>
          </div>
        </div>
        {Array.isArray(x.health_checks) && x.health_checks.length ? (
          <table className="sd-t"><tbody>
            {x.health_checks.map((c, i) => (
              <tr key={i}>
                <td style={{ width: 26 }}>{c.state === 'ok' ? '✅' : c.state === 'warn' ? '⚠️' : '❌'}</td>
                <td><b>{c.label}</b></td>
                <td className="mt" style={{ color: c.state === 'bad' ? 'var(--bad)' : c.state === 'warn' ? 'var(--warn)' : undefined }}>{c.info}</td>
                <td style={{ width: 90 }}>{c.part && c.state !== 'ok' && x.kind !== 'embed' && (
                  <button className="btn ghost sm" disabled={!!busy} onClick={() => run('fix' + c.part, async () => { const r = await api('systems/restore', { method: 'POST', body: { did: x.did, part: c.part } }); notify(`${r.title} הוחזרה למערכת`); check(x.did); })}>{busy === 'fix' + c.part + x.did ? <span className="spin" /> : 'החזר'}</button>)}</td>
              </tr>))}
          </tbody></table>
        ) : <div className="mt" style={{ fontSize: 13 }}>{x.health_at ? 'הבדיקה הקודמת נשמרה בפורמט ישן. לחצו "בדיקה עכשיו" לפירוט מלא.' : 'לחצו "בדיקה עכשיו" כדי לבדוק התחברות, תפריט וכל שלוחה בנפרד.'}</div>}
        {x.kind !== 'embed' && (
          <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 6 }}>🔧 בנייה מחדש של שלוחה שנמחקה או התקלקלה</div>
            <div className="mt" style={{ fontSize: 12, marginBottom: 8 }}>כותב מחדש את ההגדרות של השלוחה במערכת, ומחבר אותה אלינו. שאר המערכת לא נוגעים בה.</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {[['menu', 'תפריט ראשי'], ['star', 'שלוחת כוכבית'], ['inbox', 'שלוחה 0'], ...SYS_SERVICES.map(([r, t, e]) => [r, `${e} · ${t}`])].map(([part, label]) => (
                <button key={part} className="btn ghost sm" disabled={!!busy} onClick={() => confirm(`לבנות מחדש את "${label}" במערכת ${x.did}?`) && run('rb' + part, async () => {
                  const r = await api('systems/restore', { method: 'POST', body: { did: x.did, part } }); notify(`${r.title} נבנתה מחדש במערכת`); check(x.did);
                })}>{busy === 'rb' + part + x.did ? <span className="spin" /> : label}</button>))}
            </div>
          </div>)}
        {x.last_error && <div style={{ marginTop: 10, padding: 10, borderRadius: 10, background: 'color-mix(in srgb, var(--bad) 12%, transparent)', fontSize: 13 }}><b>שגיאה בהקמה או בעדכון האחרון:</b> {x.last_error}</div>}
        {x.recentErrors?.length > 0 && (
          <>
            <div style={{ fontWeight: 700, fontSize: 13, margin: '14px 0 6px' }}>שגיאות ב-7 ימים
              <span className="mt" style={{ fontWeight: 400, marginInlineStart: 8 }}>{Object.entries(x.errorsBySource || {}).map(([k, v]) => `${SRC[k.split(':')[0]] || k} ${v}`).join(' · ')}</span>
            </div>
            <table className="sd-t"><tbody>
              {x.recentErrors.map((e, i) => (
                <tr key={i}>
                  <td className="mt" style={{ whiteSpace: 'nowrap', width: 90 }}>{timeAgo(e.created_at)}</td>
                  <td style={{ whiteSpace: 'nowrap', width: 110 }}><span className="tag">{SRC[e.source.split(':')[0]] || e.source}</span></td>
                  <td className="mt" style={{ wordBreak: 'break-word' }}>{String(e.message).split('\n')[0].replace(/^Error:\s*/, '').slice(0, 200)}</td>
                </tr>))}
            </tbody></table>
          </>)}
      </div>
      <div style={{ ...box, gridColumn: '1 / -1' }}>
        <H>🔗 כתובת</H>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
          <span className="tag">{{ domain: '🌐 קידומת על דומיין שלנו', worker: '☁️ כתובת Cloudflare נפרדת', shared: '🔁 כתובת משותפת (בלי קידומת)' }[x.address?.kind || 'shared']}</span>
          {x.address?.domainOff && <span className="tag bad">הדומיין הזה כובה — צריך כתובת חדשה</span>}
          <span className="mt" style={{ fontSize: 12 }}>עודכנה לאחרונה {timeAgo(x.updated_at)}</span>
          <span className="mt" style={{ fontSize: 12 }}>· הסיסמה שלנו: <span style={{ fontFamily: 'monospace' }}>{pw ? x.password : '••••'}</span>{x.orig_password && x.orig_password !== x.password ? <> · הסיסמה המקורית: <span style={{ fontFamily: 'monospace' }}>{pw ? x.orig_password : '••••'}</span></> : null} <a style={{ cursor: 'pointer', color: 'var(--a2)' }} onClick={() => setPw(!pw)}>{pw ? 'הסתר' : 'הצג'}</a></span>
        </div>
        <table className="sd-t"><tbody>
          {(x.address?.urls || []).map((u) => (
            <tr key={u.ext}>
              <td style={{ width: 150 }}><b>{u.ext} · {u.title}</b></td>
              <td style={{ direction: 'ltr', textAlign: 'left', fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>{u.url}</td>
              <td style={{ width: 70 }}>{off.has(SYS_SERVICES[u.ext - 1]?.[0]) ? <span className="tag">כבוי</span> : <span className="tag" style={{ color: 'var(--ok)', borderColor: 'var(--ok)' }}>פעיל</span>}</td>
            </tr>))}
        </tbody></table>
      </div>
      <div style={{ ...box, gridColumn: '1 / -1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <H>📡 נתונים חיים מימות המשיח</H>
          <button className="btn ghost sm" disabled={!!busy} onClick={loadLive}>{busy === 'live' + x.did ? <span className="spin" /> : live ? 'רענון' : 'טעינה מהמערכת'}</button>
        </div>
        {!live ? <div className="mt" style={{ fontSize: 13 }}>טוען ישירות מהמערכת: פרטי החשבון, יחידות, שיחות עכשיו, וכל השלוחות — איזו שלוחה של בוטי ואיזו של הבעלים.</div>
          : !live.ok ? <div style={{ color: 'var(--bad)', fontSize: 13 }}>❌ {live.error}</div> : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8, marginBottom: 12 }}>
              {[['שם החשבון', live.account?.name], ['ארגון', live.account?.organization], ['איש קשר', live.account?.contact],
                ['יחידות', live.account?.units != null ? Number(live.account.units).toLocaleString('he-IL') : null], ['תוקף היחידות', live.account?.unitsExpire],
                ['שיחות עכשיו', live.callsNow], ['שלוחות', live.extensions?.length - 1]].filter(([, v]) => v != null && v !== '').map(([k, v]) => (
                <div key={k} style={{ background: 'var(--panel)', borderRadius: 10, padding: '8px 10px' }}><div className="mt" style={{ fontSize: 11.5 }}>{k}</div><div style={{ fontWeight: 700, fontSize: 15 }}>{v}</div></div>))}
            </div>
            <table className="sd-t">
              <thead><tr><th>שלוחה</th><th>כותרת</th><th>סוג</th><th>של מי</th><th>שירות</th></tr></thead>
              <tbody>
                {live.extensions.map((e) => (
                  <tr key={e.name}>
                    <td><b>{e.name === 'Star' ? 'כוכבית' : e.name}</b></td>
                    <td>{e.title || <span className="mt">—</span>}</td>
                    <td className="mt">{e.readable ? e.type : 'לא ניתן לקרוא'}</td>
                    <td><span className="tag" style={e.owner === 'בוטי' ? { color: 'var(--ok)', borderColor: 'var(--ok)' } : e.owner === 'שרת אחר' ? { color: 'var(--warn)', borderColor: 'var(--warn)' } : {}}>{e.owner}</span></td>
                    <td className="mt">{e.service || '—'}</td>
                  </tr>))}
              </tbody>
            </table>
            {live.files?.length > 0 && (
              <div className="mt" style={{ fontSize: 12, marginTop: 10 }}>
                קבצים בתיקייה הראשית: {live.files.map((f) => `${f.name}${f.size ? ` (${Math.round(f.size / 1024)}KB)` : ''}`).join(' · ')}
              </div>)}
            <div className="mt" style={{ fontSize: 11.5, marginTop: 6 }}>נטען {timeAgo(live.checkedAt)}</div>
          </>)}
      </div>
      <div style={box}>
        <H>📣 הודעה לכל המתקשרים בקו הזה</H>
        <div className="mt" style={{ fontSize: 12, marginBottom: 8 }}>רק מי שמתקשר לבוטי דרך המערכת {x.did} ישמע אותה, פעם אחת, בתחילת השיחה. לא בשאר הקווים.</div>
        <textarea className="inp" rows={2} style={{ resize: 'vertical', fontSize: 13 }} value={lineMsg} onChange={(e) => setLineMsg(e.target.value)} placeholder="למשל: ברוכים הבאים לקו של ישיבת..." />
        <div style={{ display: 'flex', gap: 6, marginTop: 6, alignItems: 'center' }}>
          <select className="inp" style={{ width: 'auto', padding: '6px 8px', fontSize: 12.5 }} value={lineHours} onChange={(e) => setLineHours(e.target.value)}>
            <option value="">בלי תפוגה</option><option value="24">ליום</option><option value="168">לשבוע</option><option value="720">לחודש</option>
          </select>
          <button className="btn sm" disabled={!lineMsg.trim() || !!busy} onClick={() => run('line', async () => {
            await api('notices', { method: 'POST', body: { kind: 'say', target: 'sys:' + x.did, text: lineMsg, once: true, hours: lineHours || null, label: `קו ${x.did}` } });
            notify('נשמר — המתקשרים בקו הזה ישמעו את ההודעה בשיחה הבאה'); setLineMsg('');
          })}>{busy === 'line' + x.did ? <span className="spin" /> : 'שמירה'}</button>
        </div>
        <div className="mt" style={{ fontSize: 11.5, marginTop: 6 }}>ניהול וביטול: בוט AI ← הודעות והתערבויות</div>
      </div>
      <div style={box}>
        <H>📝 הערה לעצמך</H>
        <textarea className="inp" rows={3} style={{ resize: 'vertical', fontSize: 13 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="למשל: ישיבה בבני ברק, ביקש תוספת שירות..." />
        <button className="btn ghost sm" style={{ marginTop: 6 }} disabled={note === (x.note || '') || !!busy} onClick={() => run('note', async () => { await api('systems/note', { method: 'POST', body: { did: x.did, note } }); notify('ההערה נשמרה'); reload(); })}>שמירת הערה</button>
      </div>
      <div style={{ ...box, gridColumn: '1 / -1', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn ghost sm" onClick={() => check(x.did)} disabled={!!busy}>{busy === x.did ? <span className="spin" /> : '🩺 בדיקת תקינות'}</button>
        <button className="btn ghost sm" disabled={!!busy} onClick={() => { const to = x.kind === 'embed' ? 'full' : 'embed'; if (confirm(`לסווג מחדש את מערכת ${x.did}?\n\n${to === 'full' ? 'סימון כ"מערכת מלאה" — לשימוש כשבוטי נמצא בכל השלוחות (השתלטות מלאה). יאפשר שחזור מלא שמוחק את כל שלוחות בוטי.' : 'סימון כ"מודול של משתמש" (embed) — בוטי רק בשלוחה מסוימת של המשתמש.'}`)) run('kind', async () => { await api('systems/kind', { method: 'POST', body: { did: x.did, kind: to } }); notify('הסיווג עודכן'); reload(); }); }}>{busy === 'kind' + x.did ? <span className="spin" /> : (x.kind === 'embed' ? '🏷 סמן כמערכת מלאה' : '🏷 סמן כמודול')}</button>
        {x.kind === 'embed' ? (<>
          <span className="mt" style={{ fontSize: 12.5 }}>🔒 מערכת של משתמש — לא נוגעים בתפריט ובשלוחות שלו. אפשר לכבות/להפעיל את המודול, לבדוק תקינות, ולעדכן את הסיסמה השמורה אם הבעלים שינה אותה.</span>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => { const pw = (prompt(`עדכון הסיסמה השמורה למערכת ${x.did} (אם הבעלים שינה אותה). הזן את הסיסמה החדשה:`) || '').trim(); if (pw) run('setpw', async () => { await api('systems/password', { method: 'POST', body: { did: x.did, password: pw } }); notify('הסיסמה עודכנה וסונכרנה'); reload(); }); }}>{busy === 'setpw' + x.did ? <span className="spin" /> : '🔧 עדכון סיסמה'}</button>
        </>) : (<>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => confirm(`לכתוב מחדש את התפריט, הודעת התפריט והשלוחות במערכת ${x.did}?`) && run('refresh', async () => {
            const r = await api('systems/refresh', { method: 'POST', body: { did: x.did } }); notify(r.warning ? 'עודכן, עם אזהרה: ' + r.warning : 'התפריט והשלוחות עודכנו'); reload();
          })}>{busy === 'refresh' + x.did ? <span className="spin" /> : '🔄 עדכון תפריט ושלוחות'}</button>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => confirm(`לתת למערכת ${x.did} כתובת חדשה? הכתובת הנוכחית תפסיק לעבוד, והשלוחות יעודכנו לחדשה.`) && run('renew', async () => {
            const r = await api('systems/renew', { method: 'POST', body: { did: x.did } }); notify('כתובת חדשה: ' + (r.url || '')); reload();
          })}>{busy === 'renew' + x.did ? <span className="spin" /> : '🔗 כתובת חדשה'}</button>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => confirm(`להחליף את הסיסמה של מערכת ${x.did} לסיסמה אקראית חדשה? הסיסמה הישנה תישמר בפרופיל.`) && run('rotpw', async () => {
            const r = await api('systems/rotate-password', { method: 'POST', body: { did: x.did } }); notify('הסיסמה הוחלפה. החדשה: ' + r.newPw); reload();
          })}>{busy === 'rotpw' + x.did ? <span className="spin" /> : '🔑 החלפת סיסמה'}</button>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => { const pw = (prompt(`עדכון סיסמה למערכת ${x.did} (לסנכרון מול ימות). הזן את הסיסמה הנכונה:`) || '').trim(); if (pw) run('setpw', async () => { await api('systems/password', { method: 'POST', body: { did: x.did, password: pw } }); notify('הסיסמה עודכנה וסונכרנה'); reload(); }); }}>{busy === 'setpw' + x.did ? <span className="spin" /> : '🔧 עדכון סיסמה'}</button>
        </>)}
        <button className="btn ghost sm" onClick={() => act('systems/status', { did: x.did, status: x.status === 'active' ? 'disabled' : 'active' }, x.status === 'active' ? 'המערכת הושבתה' : 'המערכת הופעלה')}>
          {x.status === 'active' ? '⏸ השבתה' : '▶ הפעלה'}
        </button>
        <span style={{ flex: 1 }} />
        {x.kind === 'embed' ? (
          <button className="btn danger sm" disabled={!!busy} onClick={() => confirm(`להסיר את המערכת ${x.did} מהרשימה ולשמור בארכיון?`) && run('offboard', async () => {
            const r = await api('systems/offboard', { method: 'POST', body: { did: x.did, kind: 'removed' } }); notify('נשמר בארכיון'); reload();
          })}>{busy === 'offboard' + x.did ? <span className="spin" /> : 'הסרה וארכוב'}</button>
        ) : (<>
          <button className="btn ghost sm" disabled={!!busy} onClick={() => confirm(`לשחזר את מערכת ${x.did} ולהחזיר לבעלים?\n\nיוחזרו: הסיסמה המקורית לבעלים, יימחקו כל השלוחות שבוטי יצר (קו נקי), יימחק ה-Worker, והמערכת תישמר בארכיון.\n\nפעולה זו אינה הפיכה.`) && run('restore', async () => {
            const r = await api('systems/offboard', { method: 'POST', body: { did: x.did, kind: 'restored' } }); notify(`שוחזר. שלוחות שנמחקו: ${r.report?.extensions ?? '?'} · סיסמה: ${r.report?.password || '?'}`); reload();
          })}>{busy === 'restore' + x.did ? <span className="spin" /> : '↩ שחזור לבעלים'}</button>
          <button className="btn danger sm" disabled={!!busy} onClick={() => confirm(`למחוק ולארכב את מערכת ${x.did}?\n\nבוטי יפסיק להתחבר: תוחזר הסיסמה המקורית, יימחקו השלוחות שבוטי יצר, יימחק ה-Worker, וכל הפרטים יישמרו בארכיון "מערכות שנמחקו".\n\nפעולה זו אינה הפיכה.`) && run('offboard', async () => {
            const r = await api('systems/offboard', { method: 'POST', body: { did: x.did, kind: 'removed' } }); notify(`נמחק ונשמר בארכיון. שלוחות: ${r.report?.extensions ?? '?'} · Worker: ${r.report?.worker || '?'}`); reload();
          })}>{busy === 'offboard' + x.did ? <span className="spin" /> : 'מחיקה וארכוב'}</button>
        </>)}
      </div>
    </div>
  );
}
const HEALTH = {
  ok: ['תקינה', 'var(--ok)'],
  warn: ['לבדיקה', 'var(--warn)'],
  bad: ['תקלה', 'var(--bad)'],
  unknown: ['לא נבדקה', 'var(--muted)'],
};
function Systems({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('systems/monitor'), [api]);
  const [show, setShow] = useState({});
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState('');
  const [sort, setSort] = useState('recent');
  const [arch, setArch] = useState(null);
  const loadArch = () => { setArch(null); api('systems/deleted').then((r) => setArch(r.systems || [])).catch(() => setArch([])); };
  const act = async (path, body, msg) => {
    try { await api(path, { method: 'POST', body }); notify(msg); reload(); } catch (e) { notify(e.message, 'err'); }
  };
  const check = async (did) => {
    setBusy(did || 'all');
    try {
      const r = await api('systems/check', { method: 'POST', body: did ? { did } : {} });
      notify(did ? `${did}: ${r.detail}` : `נבדקו ${r.results?.length || 0} מערכות`);
      reload();
    } catch (e) { notify(e.message, 'err'); }
    setBusy('');
  };
  const recent = (x) => x.last_seen && Date.now() - new Date(x.last_seen) < 7 * 864e5;
  const problem = (x) => x.status === 'active' && (x.health === 'bad' || x.errors24h >= 3 || x.last_error);
  const all = d?.systems || [];
  const list = all
    .filter((x) => !q || `${x.did} ${x.owner_name} ${x.owner_phone} ${x.note || ''}`.includes(q.trim()))
    .filter((x) => filter === 'all' || (filter === 'ours' ? x.kind !== 'embed' : filter === 'embed' ? x.kind === 'embed' : filter === 'problems' ? problem(x) : filter === 'active' ? x.status === 'active' && recent(x) : filter === 'idle' ? x.status === 'active' && !recent(x) : filter === 'partial' ? (x.services_off || []).length > 0 : x.status !== 'active'))
    .sort(SYS_SORTS[sort]?.[1] || (() => 0));
  const t = d?.totals || {};
  const tiles = [
    ['מערכות', t.systems ?? 0, 'var(--a1)'],
    ['פעילות השבוע', t.active ?? 0, 'var(--ok)'],
    ['שיחות היום', t.today ?? 0, 'var(--a2)'],
    ['שיחות 7 ימים', t.week ?? 0, 'var(--a3)'],
    ['שגיאות 24ש׳', t.errors24h ?? 0, t.errors24h ? 'var(--warn)' : 'var(--muted)'],
    ['עם תקלה', t.problems ?? 0, t.problems ? 'var(--bad)' : 'var(--muted)'],
  ];
  const dayLabels = (t.days || []).map((x) => x.slice(8, 10) + '/' + x.slice(5, 7));
  return (
    <>
      <Head title="ניטור מערכות" sub="כל המערכות שהוקמו דרך שלוחת פתיחת המערכת"
        right={<div style={{ display: 'flex', gap: 6 }}>
          <button className="btn ghost sm" onClick={async () => {
            if (!confirm('לעדכן את כל המערכות הפעילות? ייכתבו מחדש התפריט, השלוחות ושלוחת הכוכבית, וייפרס מחדש הקוד של כל מערכת (מתקן שלוחת כוכבית שלא עובדת). אם יש הרבה מערכות - ייתכן שיעצור באמצע, ואז יש להריץ שוב.')) return;
            setBusy('refresh');
            try { const r = await api('systems/refresh-all', { method: 'POST', body: {} }); const bad = (r.results || []).filter((x) => !x.ok).length; notify(`כתובות (HOSTS): ${r.hosts || '?'} · עודכנו ${(r.results || []).length - bad} מערכות${bad ? `, ${bad} נכשלו` : ''}`, bad || /נכשל/.test(r.hosts || '') ? 'err' : 'ok'); reload(); } catch (e) { notify(e.message, 'err'); }
            setBusy('');
          }} disabled={!!busy}>{busy === 'refresh' ? <span className="spin" /> : 'עדכון כל המערכות'}</button>
          <button className="btn ghost sm" onClick={async () => {
            if (!confirm('ליצור שלוחת העברה אוטומטית (99) בקו הראשי ובכל המערכות? בהקשה על "פתיחת מערכת חדשה" המתקשר יועבר אוטומטית. לא נוגע בשום הקלטה או שלוחה אחרת.')) return;
            setBusy('routing');
            try { const r = await api('systems/routing', { method: 'POST', body: {} }); notify(`שלוחת העברה: קו ראשי ${r.main ? '✓' : '✗'} · ${r.systems} מערכות${r.failed ? `, ${r.failed} נכשלו` : ''}`, r.failed ? 'err' : 'ok'); } catch (e) { notify(e.message, 'err'); }
            setBusy('');
          }} disabled={!!busy}>{busy === 'routing' ? <span className="spin" /> : 'שלוחת העברה (99)'}</button>
          <button className="btn ghost sm" onClick={() => check()} disabled={!!busy}>{busy === 'all' ? <span className="spin" /> : 'בדיקת כל המערכות'}</button>
          <button className="btn ghost sm" onClick={reload}>רענון</button>
        </div>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (
        <>
          <div className="kgrid">
            {tiles.map(([l, v, c], i) => (
              <div className="kp glass" key={l} style={{ animationDelay: `${i * 60}ms` }}>
                <div className="kh">{l}</div><div className="kv" style={{ color: c }}>{typeof v === 'number' ? <CountUp v={v} /> : v}</div>
              </div>
            ))}
          </div>
          {d.mainLine && (
            <div className="card glass" style={{ marginBottom: 16, borderInlineStart: '3px solid var(--a1)' }}>
              <div className="ch"><div><h3>📞 הקו הראשי (להשוואה)</h3><p>מספר {d.mainLine.did} · הקו של בוטי עצמו</p></div>
                <span className="tag" style={{ color: d.mainLine.errors24h ? 'var(--warn)' : 'var(--ok)', borderColor: d.mainLine.errors24h ? 'var(--warn)' : 'var(--ok)' }}>{d.mainLine.errors24h ? `${d.mainLine.errors24h} שגיאות היום` : 'תקין'}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
                {[['שיחות היום', d.mainLine.today], ['7 ימים', d.mainLine.week], ['סה״כ', d.mainLine.calls], ['מתקשרים השבוע', d.mainLine.callersWeek], ['שגיאות השבוע', d.mainLine.errorsWeek]].map(([l, v]) => (
                  <div key={l} style={{ background: 'var(--panel2)', borderRadius: 10, padding: '8px 10px' }}><div className="mt" style={{ fontSize: 11.5 }}>{l}</div><div style={{ fontWeight: 700, fontSize: 16 }}>{v ?? '—'}</div></div>))}
              </div>
              <div style={{ marginTop: 10 }}><MiniBars data={d.mainLine.byDay || []} labels={dayLabels} every={2} /></div>
            </div>
          )}
          {all.length > 0 && (
            <div className="grid cols" style={{ marginBottom: 16 }}>
              <div className="card glass">
                <div className="ch"><div><h3>שיחות בכל המערכות</h3><p>14 הימים האחרונים</p></div></div>
                <MiniBars data={t.byDay || []} labels={dayLabels} every={2} />
              </div>
              <div className="card glass">
                <div className="ch"><div><h3>🏆 המערכות הפעילות</h3><p>הכי הרבה שיחות השבוע</p></div></div>
                {[...all].sort((p, q) => (q.week || 0) - (p.week || 0)).slice(0, 6).map((x, i, arr) => (
                  <div key={x.did} style={{ marginBottom: 9, cursor: 'pointer' }} onClick={() => { setQ(String(x.did)); setOpen(x.did); }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><b>{i === 0 ? '👑 ' : ''}{x.did} · {x.owner_name || 'ללא שם'}</b><span className="mt">{x.week || 0} שיחות</span></div>
                    <div className="meter" style={{ marginTop: 0 }}><i style={{ width: `${((x.week || 0) / Math.max(1, arr[0].week || 0)) * 100}%` }} /></div>
                  </div>))}
              </div>
            </div>
          )}
          <Domains api={api} notify={notify} />
          <CfAccounts api={api} />
          <div className="card glass">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              <input className="inp" style={{ flex: 1, minWidth: 200 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי מספר מערכת, שם, טלפון או הערה" />
              <select className="inp" style={{ width: 'auto', padding: '7px 10px', fontSize: 13 }} value={sort} onChange={(e) => setSort(e.target.value)}>
                {Object.entries(SYS_SORTS).map(([k, [l]]) => <option key={k} value={k}>מיון: {l}</option>)}
              </select>
              <div className="vt-chips" style={{ margin: 0 }}>{[['all', `הכול · ${all.length}`], ['ours', `שלנו · ${all.filter((x) => x.kind !== 'embed').length}`], ['embed', `של אנשים · ${all.filter((x) => x.kind === 'embed').length}`], ['problems', `עם תקלה · ${all.filter(problem).length}`], ['active', 'פעילות'], ['idle', 'לא פעילות'], ['partial', 'שירות כבוי'], ['off', 'מושבתות'], ['deleted', '🗄 בארכיון']].map(([k, l]) => (
                <button key={k} className={filter === k ? 'on' : ''} onClick={() => { setFilter(k); if (k === 'deleted' && arch === null) loadArch(); }}>{l}</button>
              ))}</div>
            </div>
            {filter === 'deleted' ? (
              arch === null ? <Loading /> : !arch.length ? <Empty icon="🗄" text="אין מערכות בארכיון" /> : (
                <div className="rows">
                  {arch.map((x) => (
                    <div key={x.did} className="row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 4 }}>
                      <div className="nm">{x.did} · {x.owner_name || 'ללא שם'}{' '}
                        <span className="tag" style={{ color: x.deleted_kind === 'restored' ? 'var(--ok)' : 'var(--muted)', borderColor: x.deleted_kind === 'restored' ? 'var(--ok)' : 'var(--muted)' }}>{x.deleted_kind === 'restored' ? 'שוחזר לבעלים' : 'נמחק'}</span></div>
                      <div className="mt">{x.owner_phone ? fmtPhone(x.owner_phone) : 'מספר חסוי'} · {x.calls || 0} שיחות · הוקמה {x.created_at ? timeAgo(x.created_at) : '—'} · הוסרה {x.deleted_at ? timeAgo(x.deleted_at) : '—'}{x.orig_password ? ` · סיסמה מקורית: ${x.orig_password}` : ''}</div>
                      {x.note && <div className="mt" style={{ color: 'var(--a2)' }}>📝 {x.note.slice(0, 90)}</div>}
                    </div>
                  ))}
                </div>
              )
            ) : !list.length ? <Empty icon="🏗️" text={all.length ? 'אין מערכות שמתאימות לסינון' : 'עוד לא הוקמו מערכות'} /> : (
              <div className="rows">
                {list.map((x) => {
                  const [hl, hc] = HEALTH[x.health || 'unknown'] || HEALTH.unknown;
                  const isOpen = open === x.did;
                  return (
                    <div key={x.did} className="row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', width: '100%', gap: 12, alignItems: 'flex-start', cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : x.did)}>
                        <div className="av" style={{ background: x.status !== 'active' ? 'var(--muted)' : hc }}>{x.status !== 'active' ? '⏸' : x.health === 'bad' ? '!' : '✓'}</div>
                        <div style={{ flex: 1 }}>
                          <div className="nm">
                            {x.did}{' '}
                            {x.status !== 'active' ? <span className="tag bad">מושבתת</span> : <span className="tag" style={{ color: hc, borderColor: hc }}>{hl}</span>}{' '}
                            {x.status === 'active' && !recent(x) && <span className="tag" style={{ opacity: 0.6 }}>לא פעילה השבוע</span>}
                            {x.errors24h > 0 && <span className="tag" style={{ color: 'var(--warn)' }}>{x.errors24h} שגיאות היום</span>}
                            {(x.services_off || []).length > 0 && <span className="tag" style={{ opacity: 0.8 }}>כבוי: {x.services_off.map((k) => SVC_NAMES[k] || k).join(', ')}</span>}
                            {x.kind === 'embed' && <span className="tag" style={{ color: 'var(--a3)', borderColor: 'var(--a3)' }}>מוטמע: {(x.embeds || []).map((e) => `${SVC_NAMES[e.route] || e.route} בשלוחה ${e.slot}`).join(', ') || 'שירות בקו קיים'}</span>}
                          </div>
                          <div className="mt">
                            {x.owner_name || 'ללא שם'} · {x.owner_phone ? fmtPhone(x.owner_phone) : 'מספר חסוי'} ·
                            היום {x.today} · השבוע {x.week} · סה״כ {x.calls} שיחות · {x.callersWeek || 0} מתקשרים השבוע ·
                            {x.last_seen ? ` שימוש אחרון ${timeAgo(x.last_seen)}` : ' עוד לא היו שיחות'}
                          </div>
                          {x.note && <div className="mt" style={{ marginTop: 3, color: 'var(--a2)' }}>📝 {x.note.slice(0, 90)}</div>}
                        </div>
                        <div className="mt" style={{ whiteSpace: 'nowrap' }}>{isOpen ? '▲' : '▼'}</div>
                      </div>
                      {isOpen && <SystemDetail x={x} api={api} notify={notify} reload={reload} busy={busy} setBusy={setBusy} check={check} act={act} dayLabels={dayLabels} hl={hl} hc={hc} />}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

function ProfileStats({ api, notify, go }) {
  const [gender, setGender] = useState('');
  const [ageMin, setAgeMin] = useState('');
  const [ageMax, setAgeMax] = useState('');
  const [interest, setInterest] = useState('');
  const qs = `gender=${gender}&ageMin=${ageMin}&ageMax=${ageMax}&interest=${encodeURIComponent(interest)}`;
  const [d, reload, err] = useLoad(() => api(`profiles/stats?${qs}`), [api, qs]);
  const inp = { padding: '8px 10px', borderRadius: 9, border: '1px solid var(--bd)', background: 'var(--panel2)', color: 'var(--txt)', fontSize: 14, width: 70 };
  const gName = (g) => (g === 'm' ? 'זכר' : g === 'f' ? 'נקבה' : 'לא ידוע');
  const ages = d?.ages || {};
  const maxAge = Math.max(1, ...Object.values(ages));
  const gTotal = d ? (d.gender.m + d.gender.f + d.gender.none) : 0;
  const clearF = () => { setGender(''); setAgeMin(''); setAgeMax(''); setInterest(''); };
  const filtered = gender || ageMin || ageMax || interest;
  return (
    <>
      <Head title="גיל ומגדר" sub="פילוח המאזינים לפי מה שבוטי למד. אפשר לסנן לפי גיל, מגדר, או שניהם" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (<>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16, marginBottom: 16 }}>
          <div className="card glass">
            <div className="ch"><div><h3>מגדר</h3><p className="mt">מתוך {d.total} פרופילים</p></div></div>
            {[['m', d.gender.m], ['f', d.gender.f], ['none', d.gender.none]].map(([g, c]) => (
              <div key={g} onClick={() => setGender(g === 'none' ? '' : (gender === g ? '' : g))} style={{ marginBottom: 8, cursor: g === 'none' ? 'default' : 'pointer' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 3 }}>
                  <b>{g === 'none' ? 'לא ידוע' : gName(g)}</b><span className="mt">{c}{gTotal ? ` · ${Math.round((c / gTotal) * 100)}%` : ''}</span></div>
                <div className="meter"><i style={{ width: `${gTotal ? (c / gTotal) * 100 : 0}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="card glass">
            <div className="ch"><div><h3>קבוצות גיל</h3><p className="mt">לחיצה מסננת את הרשימה</p></div></div>
            {Object.entries(ages).map(([label, c]) => (
              <div key={label} onClick={() => { const b = AGE_RANGES[label]; if (b) { setAgeMin(b[0]); setAgeMax(b[1]); } }} style={{ marginBottom: 7, cursor: AGE_RANGES[label] ? 'pointer' : 'default' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 3 }}><b>{label}</b><span className="mt">{c}</span></div>
                <div className="meter"><i style={{ width: `${(c / maxAge) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
        {/* סינון */}
        <div className="card glass" style={{ marginBottom: 16 }}>
          <div className="ch"><div><h3>סינון</h3></div>{filtered && <button className="btn ghost sm" onClick={clearF}>נקה</button>}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: 5 }}>
              {[['', 'הכל'], ['m', 'זכר'], ['f', 'נקבה']].map(([g, l]) => (
                <button key={g} className={'btn sm' + (gender === g ? '' : ' ghost')} onClick={() => setGender(g)}>{l}</button>
              ))}
            </div>
            <span className="mt">גיל מ־</span>
            <input style={inp} value={ageMin} onChange={(e) => setAgeMin(e.target.value.replace(/\D/g, ''))} placeholder="0" />
            <span className="mt">עד</span>
            <input style={inp} value={ageMax} onChange={(e) => setAgeMax(e.target.value.replace(/\D/g, ''))} placeholder="120" />
            {interest && <span className="tag ok" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>{interest}<button onClick={() => setInterest('')} style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer' }}>×</button></span>}
          </div>
        </div>
        {/* קטגוריות פופולריות */}
        {(d.interests || []).length > 0 && (
          <div className="card glass" style={{ marginBottom: 16 }}>
            <div className="ch"><div><h3>קטגוריות נפוצות</h3><p className="mt">לחיצה מסננת לפי קטגוריה</p></div></div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {d.interests.map((it) => (
                <button key={it.name} className={'tag' + (interest === it.name ? ' ok' : '')} style={{ cursor: 'pointer', border: 'none' }}
                  onClick={() => setInterest(interest === it.name ? '' : it.name)}>{it.name} · {it.n}</button>
              ))}
            </div>
          </div>
        )}
        {/* רשימת תוצאות */}
        <div className="card glass">
          <div className="ch"><div><h3>{filtered ? 'תוצאות הסינון' : 'כל המאזינים'} <span className="mt">· {d.list.length}</span></h3></div></div>
          {!d.list.length ? <Empty icon="👤" text="לא נמצאו מאזינים" /> : d.list.map((u) => (
            <div key={u.phone} className="row" style={{ alignItems: 'center', cursor: go ? 'pointer' : 'default' }} onClick={() => go && openUserPage(go, u.phone)} title="לעמוד המשתמש">
              <div className="av" style={{ background: u.gender === 'f' ? 'linear-gradient(135deg,#ff5c9d,#ff9f5c)' : u.gender === 'm' ? 'linear-gradient(135deg,#6b5cff,#38c6db)' : 'var(--panel3)', color: '#fff' }}>{(u.name || '?').trim()[0] || '?'}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="nm">{u.name || fmtPhone(u.phone)}
                  {u.gender ? <span className="tag" style={{ marginInlineStart: 6 }}>{gName(u.gender)}</span> : null}
                  {u.age ? <span className="tag ok" style={{ marginInlineStart: 4 }}>גיל {u.age}</span> : null}
                </div>
                <div className="mt" style={{ fontSize: 12.5 }}>
                  {fmtPhone(u.phone)}
                  {u.city ? ' · ' + u.city : ''}
                  {(u.interests || []).length ? ' · ' + u.interests.slice(0, 4).join(', ') : ''}
                </div>
              </div>
              <span className="mt" style={{ fontSize: 18, opacity: .5 }}>‹</span>
            </div>
          ))}
        </div>
      </>)}
    </>
  );
}
const AGE_RANGES = { 'עד 12': ['0', '12'], '13-17': ['13', '17'], '18-25': ['18', '25'], '26-40': ['26', '40'], '41-60': ['41', '60'], '60+': ['61', '120'] };

/* ============================ בוט AI: משתמשים + הגדרות ============================ */
function BotTab(props) {
  const [sub, setSub] = useState('users');
  // מעבר לעמוד משתמש מלשונית אחרת (צינתוקים / גיל ומגדר / חיפושים): עוברים לתת-לשונית "משתמשים"
  useEffect(() => {
    const f = () => setSub('users');
    window.addEventListener('open-bot-user', f);
    try { if (sessionStorage.getItem('bot_open')) setSub('users'); } catch {}
    return () => window.removeEventListener('open-bot-user', f);
  }, []);
  return (
    <>
      <div className="vt-tabs">{[['users', 'משתמשים'], ['stats', '📊 גיל ומגדר'], ['inbox', '📨 הודעות להנהלה'], ['reminders', '⏰ תזכורות'], ['blocked', '🚫 הודעות חסומות'], ['notices', '📣 הודעות והתערבויות'], ['refs', '🤝 חבר מביא חבר'], ['settings', 'הגדרות']].map(([k, l]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{l}</button>)}</div>
      {sub === 'users' ? <BotUsers {...props} /> : sub === 'stats' ? <ProfileStats {...props} /> : sub === 'inbox' ? <Inbox {...props} setSub={setSub} /> : sub === 'reminders' ? <Reminders {...props} /> : sub === 'blocked' ? <Blocked {...props} /> : sub === 'notices' ? <Notices {...props} /> : sub === 'refs' ? <Referrals {...props} /> : <BotSettings {...props} />}
    </>
  );
}

// הודעות שהושארו להנהלה בשלוחה 0 (בכל המערכות). ההקלטות שמורות אצלנו בלבד
function Inbox({ api, notify, setSub }) {
  const [d, reload, err] = useLoad(() => api('inbox'), [api]);
  const [f, setF] = useState('all');
  const act = async (id, body, msg) => { try { await api('inbox/mark', { method: 'POST', body: { id, ...body } }); if (msg) notify(msg); reload(); } catch (e) { notify(e.message, 'err'); } };
  const list = (d?.messages || []).filter((m) => f === 'all' || (f === 'new' ? !m.heard : m.heard));
  const c = d?.counts || {};
  return (
    <>
      <Head title="הודעות להנהלה" sub="מה שהמתקשרים השאירו בשלוחה 0, בקו הראשי ובכל המערכות. ההקלטה נמחקת מהמערכת שבה הושארה ונשמרת רק כאן" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (
        <div className="card glass">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
            <div className="vt-chips" style={{ margin: 0 }}>{[['all', `הכול · ${c.total || 0}`], ['new', `חדשות · ${c.unheard || 0}`], ['heard', 'נשמעו']].map(([k, l]) => <button key={k} className={f === k ? 'on' : ''} onClick={() => setF(k)}>{l}</button>)}</div>
            <span className="mt" style={{ fontSize: 12 }}>אפשר לשמוע גם בטלפון: שלוחה 7 ← 4</span>
          </div>
          {!list.length ? <Empty icon="📨" text={f === 'new' ? 'אין הודעות חדשות' : 'עוד לא הושארו הודעות'} /> : (
            <div className="rows">
              {list.map((m) => (
                <div key={m.id} style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10, marginBottom: 10 }}>
                <div className="row" style={{ alignItems: 'flex-start', opacity: m.heard ? 0.8 : 1, border: 0, padding: 0, margin: 0 }}>
                  <div className="av">{m.heard ? '📭' : '📬'}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="nm" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      {m.phone ? (m.name || 'ללא שם') : 'מספר חסוי'} {m.phone && <span className="mt" style={{ fontWeight: 400 }}>{fmtPhone(m.phone)}</span>}
                      {!m.heard && <span className="tag" style={{ color: 'var(--a1)', borderColor: 'var(--a1)' }}>חדשה</span>}
                    </div>
                    <div className="mt">{m.system_did ? `📞 מערכת ${m.system_did}${m.system_owner ? ' · ' + m.system_owner : ''}` : '📞 הקו הראשי'} · {fmtT(m.created_at)} · {Math.round(m.seconds || 0)} שנ׳</div>
                    {m.transcript && <div style={{ marginTop: 6, fontSize: 13.5, lineHeight: 1.6, wordBreak: 'break-word' }}>“{m.transcript}”</div>}
                    <div style={{ maxWidth: 460 }}><RecPlay api={api} src={`inbox/audio?id=${m.id}`} label="🎧 השמעת ההודעה" /></div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button className="btn ghost sm" onClick={() => act(m.id, { heard: !m.heard })}>{m.heard ? 'סמן כחדשה' : 'סמן כנשמעה'}</button>
                    <button className="btn danger sm" onClick={() => confirm('למחוק את ההודעה לצמיתות?') && act(m.id, { remove: true }, 'ההודעה נמחקה')}>מחיקה</button>
                  </div>
                </div>
                {m.phone && <InboxActions phone={m.phone} api={api} notify={notify} onManage={() => { try { sessionStorage.setItem('bot_q', m.phone); } catch {} setSub && setSub('users'); }} />}
                </div>))}
            </div>)}
        </div>)}
    </>
  );
}

// פעולות מהירות על מאזין ששלח הודעה להנהלה
function InboxActions({ phone, api, notify, onManage }) {
  const [busy, setBusy] = useState('');
  const [reply, setReply] = useState('');
  const [open, setOpen] = useState(false);
  const run = async (action, extra, k) => {
    setBusy(k); try { const r = await api('inbox/action', { method: 'POST', body: { phone, action, ...extra } }); notify(r.msg || 'בוצע'); if (action === 'reply') setReply(''); } catch (e) { notify(e.message, 'err'); } setBusy('');
  };
  const B = ({ a, k, label, extra, danger }) => <button className={`btn ${danger ? 'danger' : 'ghost'} sm`} disabled={!!busy} onClick={() => run(a, extra, k)}>{busy === k ? <span className="spin" /> : label}</button>;
  return (
    <div style={{ marginTop: 8, paddingInlineStart: 52 }}>
      {!open ? <button className="btn ghost sm" onClick={() => setOpen(true)}>⚡ פעולות על המאזין</button> : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <B a="q10today" k="q10" label="+10 היום" />
          <B a="q20week" k="q20" label="+20 לשבוע" />
          <B a="pack20" k="pk" label="חבילת 20" />
          <B a="reduce" k="rd" label="−10 ליום" />
          <B a="liftstrikes" k="ls" label="שחרור חסימה יומית" />
          <B a="block" k="bl" label="חסום" danger />
          <B a="unblock" k="ub" label="בטל חסימה" />
          {onManage && <button className="btn ghost sm" onClick={onManage}>ניהול מלא</button>}
          <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input className="inp" style={{ width: 200, padding: '6px 9px', fontSize: 12.5 }} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="הודעה שבוטי יגיד לו" />
            <button className="btn sm" disabled={!reply.trim() || !!busy} onClick={() => run('reply', { text: reply }, 'rp')}>{busy === 'rp' ? <span className="spin" /> : 'שלח דרך בוטי'}</button>
          </span>
        </div>)}
    </div>
  );
}

const BLOCK_CAT = { sexual: 'תוכן מיני', violence: 'אלימות', hate: 'שנאה', weapons: 'נשק', drugs: 'סמים', crime: 'עבירה', selfharm: 'פגיעה עצמית', child: 'קטינים', profanity: 'ניבול פה', other: 'אחר' };
function Blocked({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('blocked'), [api]);
  const [busy, setBusy] = useState('');
  const [playing, setPlaying] = useState('');
  const act = async (k, fn) => { setBusy(k); try { await fn(); } catch (e) { notify(e.message, 'err'); } setBusy(''); };
  if (err) return <Empty icon="🚫" text={'שגיאה: ' + err} />;
  if (!d) return <div style={{ padding: 20, textAlign: 'center' }}><span className="spin" /></div>;
  const list = d.blocked || [];
  return (
    <div>
      <div className="mt" style={{ fontSize: 13, margin: '4px 0 12px' }}>הודעות שבוטי חסם בגלל תוכן לא ראוי, לניטור. נשמרות 30 יום ואז נמחקות אוטומטית.</div>
      {!list.length ? <Empty icon="🚫" text="אין הודעות חסומות" /> : (
        <div style={{ display: 'grid', gap: 8 }}>
          {list.map((b) => (
            <div key={b.id} style={{ background: 'var(--panel2)', border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{b.text || '(ללא טקסט)'}</div>
                  <div className="mt" style={{ fontSize: 12, marginTop: 3 }}>
                    <b style={{ color: 'var(--warn)' }}>{BLOCK_CAT[b.cat] || b.cat || 'חסום'}</b> · {b.name || 'ללא שם'} · {b.phone?.startsWith('hidden') ? 'חסוי' : fmtPhone(b.phone)} · {timeAgo(b.created_at)}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'start' }}>
                  <button className="btn sm" disabled={!!busy} onClick={() => act('d' + b.id, async () => { await api('blocked/delete', { method: 'POST', body: { id: b.id } }); notify('נמחק'); reload(); })}>{busy === 'd' + b.id ? <span className="spin" /> : '🗑'}</button>
                </div>
              </div>
              {b.audio && <div style={{ marginTop: 8 }}><RecPlay api={api} src={`blocked/audio?id=${b.id}`} label="🎧 השמעת ההקלטה" /></div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Reminders({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('reminders'), [api]);
  const [busy, setBusy] = useState('');
  const act = async (k, fn) => { setBusy(k); try { await fn(); } catch (e) { notify(e.message, 'err'); } setBusy(''); };
  if (err) return <Empty icon="⏰" text={'שגיאה: ' + err} />;
  if (!d) return <div style={{ padding: 20, textAlign: 'center' }}><span className="spin" /></div>;
  const list = d.reminders || [];
  const fmt = (at, daily) => { const t = new Date(at); const hm = t.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); return daily ? `כל יום ב-${hm}` : `${t.toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric' })}, ${hm}`; };
  return (
    <div>
      <div className="mt" style={{ fontSize: 13, margin: '4px 0 12px' }}>כל התזכורות (הצינתוקים) הפעילות, חד-פעמיות וקבועות. אפשר לבטל תזכורת או לחסום משתמש מתזכורות.</div>
      {!list.length ? <Empty icon="⏰" text="אין תזכורות פעילות" /> : (
        <div style={{ display: 'grid', gap: 8 }}>
          {list.map((r) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: 'var(--panel2)', border: '1px solid var(--line)', borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{r.text} {r.daily ? '🔁' : ''}</div>
                <div className="mt" style={{ fontSize: 12 }}>{fmt(r.at, r.daily)} · {r.name || 'ללא שם'} · {r.phone?.startsWith('hidden') ? 'חסוי' : fmtPhone(r.phone)}</div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button className="btn sm" disabled={!!busy} onClick={() => act('c' + r.id, async () => { await api('reminders/cancel', { method: 'POST', body: { id: r.id } }); notify('התזכורת בוטלה'); reload(); })}>{busy === 'c' + r.id ? <span className="spin" /> : 'ביטול'}</button>
                {r.phone && !r.phone.startsWith('hidden') && (
                  <button className="btn sm" disabled={!!busy} onClick={() => act('b' + r.phone, async () => { await api('reminders/block', { method: 'POST', body: { phone: r.phone, blocked: true } }); notify('המשתמש נחסם מתזכורות'); reload(); })}>{busy === 'b' + r.phone ? <span className="spin" /> : 'חסימה'}</button>)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Referrals({ api }) {
  const [d, reload, err] = useLoad(() => api('referrals'), [api]);
  const t = d?.totals || {};
  const days = (() => {
    const out = [], lab = [];
    for (let i = 29; i >= 0; i--) {
      const x = new Date(Date.now() - i * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
      out.push((d?.days || []).find((r) => r.day === x)?.n || 0); lab.push(x.slice(8, 10) + '/' + x.slice(5, 7));
    }
    return [out, lab];
  })();
  const max = Math.max(1, ...(d?.top || []).map((x) => x.n));
  return (
    <>
      <Head title="חבר מביא חבר" sub={`מצטרף חדש מקיש בשיחה הראשונה את המספר של מי שהמליץ — ושניהם מקבלים עוד ${t.bonus ?? 10} שאלות ביום לשבוע`} right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (
        <>
          <div className="kgrid">
            {[['הצטרפו בהמלצה', t.total, 'var(--a1)', `${t.today || 0} היום`], ['7 ימים', t.week, 'var(--a2)', ''], ['30 ימים', t.month, 'var(--a3)', ''],
              ['ממליצים שונים', t.referrers, 'var(--warn)', 'אנשים שצירפו לפחות חבר אחד'], ['חזרו להתקשר', t.returned, 'var(--ok)', t.total ? `${Math.round((t.returned / t.total) * 100)}% מהמצטרפים` : ''], ['בונוסים פעילים', t.activeBonuses, 'var(--a1)', 'מקבלים עכשיו שאלות נוספות']].map(([l, v, c, s], i) => (
              <div className="kp glass" key={l} style={{ animationDelay: `${i * 50}ms` }}><div className="kh">{l}</div><div className="kv" style={{ color: c }}><CountUp v={v || 0} /></div>{s && <div className="kd">{s}</div>}</div>))}
          </div>
          <div className="card glass" style={{ marginBottom: 16 }}>
            <div className="ch"><div><h3>הצטרפויות בהמלצה</h3><p>30 הימים האחרונים</p></div></div>
            <MiniBars data={days[0]} labels={days[1]} every={5} />
          </div>
          <div className="grid cols" style={{ alignItems: 'start' }}>
            <div className="card glass">
              <div className="ch"><div><h3>🏆 הממליצים המובילים</h3><p>מי צירף הכי הרבה חברים</p></div></div>
              {!d.top.length ? <Empty icon="🤝" text="עוד אין הצטרפויות בהמלצה" /> : d.top.map((x, i) => (
                <div key={x.phone} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13.5, marginBottom: 4 }}>
                    <b>{i === 0 ? '👑 ' : ''}{x.name || 'ללא שם'} <span className="mt" style={{ fontWeight: 400 }}>{fmtPhone(x.phone)}</span></b>
                    <span className="mt">{x.n} חברים{x.bonus_until && new Date(x.bonus_until) > Date.now() ? ' · 🎁 בונוס פעיל' : ''}</span>
                  </div>
                  <div className="meter" style={{ marginTop: 0 }}><i style={{ width: `${(x.n / max) * 100}%` }} /></div>
                </div>))}
            </div>
            <div className="card glass">
              <div className="ch"><div><h3>הצטרפויות אחרונות</h3><p>מי הצטרף, בזכות מי, והאם המשיך להשתמש</p></div></div>
              {!d.recent.length ? <Empty icon="🤝" text="עוד אין הצטרפויות" /> : (
                <div className="rows" style={{ maxHeight: 520, overflowY: 'auto' }}>
                  {d.recent.map((x) => (
                    <div key={x.new_phone} className="row" style={{ alignItems: 'flex-start' }}>
                      <div className="av">🤝</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="nm">{x.new_name || 'ללא שם'} <span className="mt" style={{ fontWeight: 400 }}>{fmtPhone(x.new_phone)}</span></div>
                        <div className="mt">בזכות {x.ref_name || 'ללא שם'} ({fmtPhone(x.ref_phone)}) · שאל {x.questions} שאלות{x.last_call_at ? ` · שיחה אחרונה ${timeAgo(x.last_call_at)}` : ''}</div>
                      </div>
                      <div className="mt" style={{ whiteSpace: 'nowrap' }}>{timeAgo(x.at)}</div>
                    </div>))}
                </div>)}
            </div>
          </div>
        </>)}
    </>
  );
}

const NOTICE_KINDS = {
  say: { ic: '📣', t: 'בוטי יגיד', d: 'הודעה שבוטי משמיע בתחילת השיחה הבאה', ph: 'למשל: שלום מאליהו הנביא זכור לטוב!' },
  prompt: { ic: '🧠', t: 'הוראה לבוטי', d: 'משנה איך בוטי מתנהג ומה הוא עונה בשיחות', ph: 'למשל: תפנה אליו בתור "הרב", ותסיים כל תשובה בברכה' },
  code: { ic: '🔒', t: 'קוד גישה', d: 'בוטי לא ידבר עם המתקשר עד שיקיש את הקוד', ph: 'מה לבקש (לא חובה). למשל: כדי להמשיך, הקישו את הקוד הסודי' },
};
function Notices({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('notices'), [api]);
  const [sysL] = useLoad(() => api('systems'), [api]);
  const [f, setF] = useState({ kind: 'say', who: 'all', phone: '', text: '', code: '', once: true, hours: '', label: '', times: 'once', audience: 'all' });
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState('active');
  const up = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const add = async () => {
    setBusy(true);
    try {
      // "כמה פעמים" (רק ב-say): פעם אחת / N פעמים / תמיד
      const times = f.times || 'once';
      const sayOnce = f.kind === 'say' ? times === 'once' : f.once;
      const maxPlays = f.kind === 'say' && /^\d+$/.test(times) ? Number(times) : null;
      await api('notices', { method: 'POST', body: { kind: f.kind, target: f.who === 'all' ? '*' : f.who === 'sys' ? 'sys:' + (f.sys || 'main') : f.phone, text: f.text, code: f.code, once: sayOnce, maxPlays, audience: f.kind === 'say' ? f.audience : 'all', hours: f.hours || null, label: f.label } });
      notify('נשמר — יופעל בשיחה הבאה'); setF((o) => ({ ...o, text: '', code: '', label: '' })); reload();
    } catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  const act = async (id, patch, msg) => { try { await api('notices/update', { method: 'POST', body: { id, ...patch } }); notify(msg); reload(); } catch (e) { notify(e.message, 'err'); } };
  const del = async (id) => { if (!confirm('למחוק לגמרי?')) return; try { await api(`notices?id=${id}`, { method: 'DELETE' }); notify('נמחק'); reload(); } catch (e) { notify(e.message, 'err'); } };
  const all = d?.notices || [];
  const list = all.filter((n) => (show === 'active' ? n.active && (!n.expires_at || new Date(n.expires_at) > Date.now()) : show === 'off' ? !n.active || (n.expires_at && new Date(n.expires_at) <= Date.now()) : true));
  const K = NOTICE_KINDS[f.kind];
  return (
    <>
      <Head title="הודעות והתערבויות" sub="מה בוטי יגיד, איך יתנהג ולמי — לכולם או למתקשר מסוים. אפשר גם מהניהול הטלפוני בדיבור" />
      <div className="grid cols" style={{ marginBottom: 16, alignItems: 'start' }}>
        <div className="card glass">
          <div className="ch"><div><h3>✨ התערבות חדשה</h3><p>נכנסת לתוקף מהשיחה הבאה</p></div></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 8, marginBottom: 14 }}>
            {Object.entries(NOTICE_KINDS).map(([k, v]) => (
              <button key={k} onClick={() => up('kind', k)} style={{ textAlign: 'start', padding: 12, borderRadius: 14, cursor: 'pointer', border: f.kind === k ? '1.5px solid var(--a1)' : '1px solid var(--line)', background: f.kind === k ? 'color-mix(in srgb, var(--a1) 14%, transparent)' : 'var(--panel2)', color: 'var(--txt)' }}>
                <div style={{ fontSize: 22 }}>{v.ic}</div><div style={{ fontWeight: 700, marginTop: 4 }}>{v.t}</div><div className="mt" style={{ fontSize: 11.5 }}>{v.d}</div>
              </button>))}
          </div>
          <div className="vt-chips" style={{ marginBottom: 10 }}>
            <button className={f.who === 'all' ? 'on' : ''} onClick={() => up('who', 'all')}>👥 כל המתקשרים</button>
            <button className={f.who === 'one' ? 'on' : ''} onClick={() => up('who', 'one')}>👤 מתקשר מסוים</button>
            <button className={f.who === 'sys' ? 'on' : ''} onClick={() => up('who', 'sys')}>📞 מתקשרים דרך קו מסוים</button>
          </div>
          {f.who === 'sys' && (
            <>
              <select className="inp" style={{ marginBottom: 6 }} value={f.sys || 'main'} onChange={(e) => up('sys', e.target.value)}>
                <option value="main">הקו הראשי של בוטי בלבד</option>
                {(sysL?.systems || []).map((s) => <option key={s.did} value={s.did}>{s.did} · {s.owner_name || 'ללא שם'}</option>)}
              </select>
              <div className="mt" style={{ fontSize: 12, marginBottom: 10 }}>רק מי שמתקשר לבוטי דרך הקו הזה ישמע. לא בשאר הקווים, ולא בשירותים האחרים של הקו.</div>
            </>)}
          {f.who === 'one' && <input className="inp" style={{ marginBottom: 10, direction: 'ltr', textAlign: 'right' }} value={f.phone} onChange={(e) => up('phone', e.target.value)} placeholder="מספר טלפון, למשל 0501234567" inputMode="tel" />}
          {f.kind === 'code' && <input className="inp" style={{ marginBottom: 10, direction: 'ltr', textAlign: 'right', letterSpacing: 4, fontWeight: 700 }} value={f.code} onChange={(e) => up('code', e.target.value.replace(/\D/g, '').slice(0, 8))} placeholder="הקוד (2–8 ספרות)" inputMode="numeric" />}
          <textarea className="inp" rows={3} style={{ marginBottom: 10, resize: 'vertical' }} value={f.text} onChange={(e) => up('text', e.target.value)} placeholder={K.ph} />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
            {/* say: כמה פעמים לכל מתקשר */}
            {f.kind === 'say' && (
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>כמה פעמים
                <select className="inp" style={{ width: 'auto', padding: '7px 10px', fontSize: 13 }} value={f.times} onChange={(e) => up('times', e.target.value)}>
                  <option value="once">פעם אחת לכל מתקשר</option>
                  <option value="3">3 פעמים לכל מתקשר</option>
                  <option value="5">5 פעמים לכל מתקשר</option>
                  <option value="always">בכל שיחה (תמיד)</option>
                </select>
              </label>)}
            {/* say: למי */}
            {f.kind === 'say' && (
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>למי
                <select className="inp" style={{ width: 'auto', padding: '7px 10px', fontSize: 13 }} value={f.audience} onChange={(e) => up('audience', e.target.value)}>
                  <option value="all">כל המתקשרים</option>
                  <option value="no_personal">רק מי שאין לו מספר אישי</option>
                </select>
              </label>)}
            {f.kind === 'code' && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={f.once} onChange={(e) => up('once', e.target.checked)} />
                אחרי קוד נכון — לא לבקש שוב
              </label>)}
            <select className="inp" style={{ width: 'auto', padding: '7px 10px', fontSize: 13 }} value={f.hours} onChange={(e) => up('hours', e.target.value)}>
              <option value="">בלי תפוגה</option><option value="1">לשעה</option><option value="6">ל-6 שעות</option><option value="24">ליום</option><option value="168">לשבוע</option><option value="720">לחודש</option>
            </select>
            <input className="inp" style={{ flex: 1, minWidth: 140, padding: '7px 10px', fontSize: 13 }} value={f.label} onChange={(e) => up('label', e.target.value)} placeholder="כותרת לעצמך (לא חובה)" />
          </div>
          <button className="btn" disabled={busy} onClick={add} style={{ width: '100%' }}>{busy ? <span className="spin" /> : `${K.ic} שמירה והפעלה`}</button>
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>💡 רעיונות</h3><p>לחיצה ממלאת את הטופס</p></div></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              ['say', 'שימו לב, הודעה חשובה מההנהלה. לאחרונה החלו לחסום מערכות טלפון, והקו הזה עלול להיחסם בכל רגע. אנחנו לא רוצים שתישארו בלי בוטי. הדרך הבטוחה להמשיך להתקשר היא לפתוח עכשיו מספר אישי משלכם, ולחבר אליו את בוטי, בחינם לגמרי. אל תחכו לרגע האחרון, כי מי שייחסם בלי מספר אישי יאבד את הגישה.', 'sys', { times: '5', audience: 'no_personal' }],
              ['say', 'שלום מאליהו הנביא זכור לטוב! הוא ביקש למסור לך שהוא מחכה לך בסדר.', 'one'],
              ['say', 'מזל טוב! היום יש לך יום הולדת, ובוטי מאחל לך שנה מלאה בברכה והצלחה!', 'one'],
              ['say', 'הודעה חשובה לכל המאזינים: השבוע הקו יהיה בשיפוצים קלים, ותודה על הסבלנות.', 'all'],
              ['prompt', 'דבר עם המתקשר הזה כמו שמדברים עם רב חשוב, ופנה אליו בתור "כבוד הרב".', 'one'],
              ['prompt', 'בסוף כל תשובה, הזכר בקצרה שמחר יש הדלקת נרות חנוכה בבית הכנסת המרכזי.', 'all'],
              ['code', 'כדי לדבר עם בוטי, הקישו את הקוד שקיבלתם מהמנהל.', 'one'],
            ].map(([k, t, w, extra], i) => (
              <div key={i} onClick={() => setF((o) => ({ ...o, kind: k, text: t, who: w, ...(extra || {}) }))} style={{ cursor: 'pointer', padding: '10px 12px', borderRadius: 12, background: 'var(--panel2)', fontSize: 13, lineHeight: 1.5 }}>
                <b>{NOTICE_KINDS[k].ic} {NOTICE_KINDS[k].t}{w === 'one' ? ' · למתקשר' : ' · לכולם'}</b><div className="mt">{t}</div>
              </div>))}
          </div>
        </div>
      </div>
      <div className="card glass">
        <div className="ch"><div><h3>הכל ({all.length})</h3><p>כמה שמעו · עצירה · שליחה מחדש</p></div>
          <div className="vt-chips" style={{ margin: 0 }}>{[['active', 'פעילות'], ['off', 'כבויות'], ['all', 'הכל']].map(([k, l]) => <button key={k} className={show === k ? 'on' : ''} onClick={() => setShow(k)}>{l}</button>)}</div></div>
        {err ? <Empty text={err} /> : !d ? <Loading /> : !list.length ? <Empty icon="📣" text="אין כאן כלום" /> : (
          <div className="rows">
            {list.map((n) => {
              const k = NOTICE_KINDS[n.kind] || NOTICE_KINDS.say;
              const expired = n.expires_at && new Date(n.expires_at) <= Date.now();
              return (
                <div key={n.id} className="row" style={{ alignItems: 'flex-start', opacity: n.active && !expired ? 1 : 0.55 }}>
                  <div className="av" style={{ fontSize: 20 }}>{k.ic}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="nm" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {n.label || k.t}
                      <span className="tag">{n.target === '*' ? 'כל המתקשרים' : n.target.startsWith('sys:') ? `📞 ${n.target_name || 'קו ' + n.target.slice(4)}${n.target === 'sys:main' ? '' : ' · ' + n.target.slice(4)}` : `${n.target_name || ''} ${fmtPhone(n.target)}`.trim()}</span>
                      {n.kind === 'code' && <span className="tag warn" style={{ letterSpacing: 2 }}>קוד {n.code}</span>}
                      {!n.active ? <span className="tag bad">כבוי</span> : expired ? <span className="tag bad">פג תוקף</span> : <span className="tag ok">פעיל</span>}
                    </div>
                    {n.text && <div className="mt" style={{ color: 'var(--txt)', marginTop: 4, lineHeight: 1.55 }}>{n.text}</div>}
                    <div className="mt" style={{ marginTop: 4 }}>
                      {timeAgo(n.created_at)}{n.kind !== 'prompt' ? ` · ${n.kind === 'code' ? 'הקישו נכון' : 'שמעו'}: ${n.seen}` : ''}{n.once && n.kind !== 'prompt' ? ' · פעם אחת' : n.kind === 'say' ? ' · בכל שיחה' : ''}
                      {n.expires_at && !expired ? ` · עד ${fmtT(n.expires_at)}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {n.kind === 'say' && n.once && n.seen > 0 && <button className="btn ghost sm" onClick={() => act(n.id, { resend: true, active: true }, 'יושמע שוב לכולם')}>שלח שוב</button>}
                    <button className="btn ghost sm" onClick={() => act(n.id, { active: !n.active }, n.active ? 'הופסק' : 'הופעל')}>{n.active ? 'עצירה' : 'הפעלה'}</button>
                    <button className="btn danger sm" onClick={() => del(n.id)}>מחיקה</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
function MiniBars({ data, labels, every = 1 }) {
  const max = Math.max(1, ...data);
  return (
    <div>
      <div className="bars" style={{ height: 110 }}>
        {data.map((v, i) => (
          <div key={i} className="b" style={{ height: `${Math.max(3, (v / max) * 100)}%`, opacity: v ? 0.9 : 0.25 }}>
            <span className="t">{labels[i]}: {v}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 7, marginTop: 6 }}>
        {labels.map((l, i) => (
          <div key={i} style={{ flex: 1, textAlign: 'center', fontSize: 10, color: 'var(--muted)' }}>{i % every === 0 ? l : ''}</div>
        ))}
      </div>
    </div>
  );
}

// שאלות נוספות זמניות: להיום, לכל יום למשך כמה ימים, או חבילה חד פעמית
const GRANT_PRESETS = [
  ['+10 היום', 'daily', 10, 1], ['+20 היום', 'daily', 20, 1], ['+20 ליומיים', 'daily', 20, 2], ['+20 לשבוע', 'daily', 20, 7],
  ['+50 לחודש', 'daily', 50, 30], ['חבילה של 20', 'once', 20, 0], ['חבילה של 50', 'once', 50, 0], ['חבילה של 100', 'once', 100, 0],
];
function GrantBox({ prof, phone, api, notify, reload }) {
  const [f, setF] = useState({ kind: 'daily', amount: 20, days: 2, note: '' });
  const [tell, setTell] = useState(true);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const grants = prof.grants || [];
  const live = grants.filter((g) => g.live);
  const give = async (kind, amount, days) => {
    setBusy(true);
    try { const r = await api('users/grant', { method: 'POST', body: { phone, kind, amount, days, note: f.note, tell } }); notify(`נוסף: ${r.text}${tell ? ' · המשתמש ישמע על זה בשיחה הבאה' : ''}`); reload(); }
    catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  const cancel = async (id) => { if (!confirm('לבטל את התוספת הזו?')) return; try { await api('users/grant/cancel', { method: 'POST', body: { id } }); notify('בוטל'); reload(); } catch (e) { notify(e.message, 'err'); } };
  const desc = (g) => g.kind === 'once' ? `חבילה: נוצלו ${g.used} מתוך ${g.amount}` : `עוד ${g.amount} בכל יום`;
  const untilTxt = (g) => (g.until ? `עד ${new Date(new Date(g.until) - 1).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}` : 'בלי תפוגה');
  return (
    <div className="card glass" style={{ padding: 14, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <div><h4 style={{ margin: 0 }}>🎁 שאלות נוספות זמניות</h4>
          <div className="mt">לא משנה את המגבלה הקבועה{prof.bonus && (prof.bonus.daily || prof.bonus.pool) ? ` · עכשיו: ${prof.bonus.daily ? `+${prof.bonus.daily} היום` : ''}${prof.bonus.daily && prof.bonus.pool ? ' · ' : ''}${prof.bonus.pool ? `${prof.bonus.pool} בחבילה` : ''}` : ''}</div></div>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12.5, cursor: 'pointer' }}><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} /> בוטי יספר לו בשיחה הבאה</label>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {GRANT_PRESETS.map(([l, k, a, d]) => <button key={l} className="btn ghost sm" disabled={busy} onClick={() => give(k, a, d)}>{l}</button>)}
        <button className={`btn sm ${custom ? '' : 'ghost'}`} onClick={() => setCustom(!custom)}>✏️ מותאם אישית</button>
      </div>
      {custom && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 10, padding: 10, borderRadius: 12, background: 'var(--panel2)' }}>
          <select className="inp" style={{ width: 'auto' }} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="daily">בכל יום</option><option value="once">חבילה חד פעמית</option>
          </select>
          <span className="mt">עוד</span>
          <input className="inp" type="number" min="1" max="1000" style={{ width: 80 }} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          <span className="mt">שאלות{f.kind === 'daily' ? ', למשך' : ', תפוגה אחרי'}</span>
          <input className="inp" type="number" min={f.kind === 'daily' ? 1 : 0} max="365" style={{ width: 70 }} value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} />
          <span className="mt">ימים{f.kind === 'once' ? ' (0 = בלי תפוגה)' : ''}</span>
          <input className="inp" style={{ flex: 1, minWidth: 120 }} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="סיבה (לא חובה)" />
          <button className="btn sm" disabled={busy} onClick={() => give(f.kind, f.amount, f.days)}>{busy ? <span className="spin" /> : 'הוספה'}</button>
        </div>)}
      {grants.length > 0 && (
        <div style={{ marginTop: 12 }}>
          {grants.slice(0, 8).map((g) => (
            <div key={g.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', borderTop: '1px solid var(--line)', fontSize: 13, opacity: g.live ? 1 : 0.5 }}>
              <span className="tag" style={g.live ? { color: 'var(--ok)', borderColor: 'var(--ok)' } : {}}>{g.live ? 'פעיל' : !g.active ? 'בוטל' : g.kind === 'once' && g.used >= g.amount ? 'נוצל' : 'הסתיים'}</span>
              <span style={{ flex: 1 }}>{desc(g)} · {untilTxt(g)}{g.note ? <span className="mt"> · {g.note}</span> : null}</span>
              <span className="mt" style={{ fontSize: 11.5 }}>{timeAgo(g.created_at)}</span>
              {g.live && <a style={{ cursor: 'pointer', color: 'var(--bad)', fontSize: 12 }} onClick={() => cancel(g.id)}>ביטול</a>}
            </div>))}
          {live.length === 0 && <div className="mt" style={{ fontSize: 12 }}>אין כרגע תוספת פעילה</div>}
        </div>)}
    </div>
  );
}
function ReferralBox({ prof, onPick }) {
  const r = prof.referral;
  if (!r || (!r.invited && !r.invitedBy && !r.bonusUntil)) return null;
  const bonusOn = r.bonusUntil && new Date(r.bonusUntil) > Date.now();
  return (
    <div className="card glass" style={{ padding: 14, marginBottom: 16 }}>
      <h4 style={{ margin: '0 0 8px' }}>🤝 חבר מביא חבר</h4>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: r.invitedList?.length ? 10 : 0 }}>
        <span className="tag">צירף {r.invited} חברים</span>
        {r.invitedBy && <span className="tag" style={{ cursor: 'pointer' }} onClick={() => onPick(r.invitedBy)}>הצטרף בזכות {r.invitedByName || fmtPhone(r.invitedBy)}</span>}
        {bonusOn ? <span className="tag" style={{ color: 'var(--ok)', borderColor: 'var(--ok)' }}>בונוס פעיל עד {new Date(r.bonusUntil).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}</span> : r.bonusUntil && <span className="tag" style={{ opacity: 0.6 }}>הבונוס הסתיים</span>}
      </div>
      {(r.invitedList || []).map((x) => (
        <div key={x.phone} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '5px 0', borderTop: '1px solid var(--line)', fontSize: 13, cursor: 'pointer' }} onClick={() => onPick(x.phone)}>
          <span>{x.name || 'ללא שם'} <span className="mt">{fmtPhone(x.phone)}</span></span><span className="mt">{timeAgo(x.at)}</span>
        </div>))}
    </div>
  );
}

function LimitBox({ prof, onSave }) {
  const l = prof.limit || {};
  const [mode, setMode] = useState(l.custom == null ? 'default' : l.custom === 0 ? 'none' : 'custom');
  const [val, setVal] = useState(l.custom > 0 ? l.custom : (l.defaultLimit || 20));
  const eff = l.effective || 0;
  const pct = eff > 0 ? Math.min(100, (l.today / eff) * 100) : 0;
  const save = () => onSave(mode === 'default' ? null : mode === 'none' ? 0 : Math.max(1, Number(val) || 1));
  return (
    <div className="card glass" style={{ padding: 14, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <h4 style={{ margin: 0 }}>שאלות לבוט ביום</h4>
          <div className="mt">היום: {l.today ?? 0} {eff > 0 ? `מתוך ${eff}` : '· בלי הגבלה'}
            {' · '}{l.custom == null ? `ברירת מחדל${l.owner ? ' (בעל מערכת)' : ''}` : 'מגבלה אישית'}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <select className="inp" style={{ width: 'auto' }} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="default">ברירת מחדל ({l.defaultLimit || 'בלי הגבלה'})</option>
            <option value="custom">מספר אישי</option>
            <option value="none">בלי הגבלה</option>
          </select>
          {mode === 'custom' && <input className="inp" type="number" min="1" max="1000" style={{ width: 90 }} value={val} onChange={(e) => setVal(e.target.value)} />}
          <button className="btn sm" onClick={save}>שמור</button>
        </div>
      </div>
      {eff > 0 && <div style={{ height: 6, borderRadius: 4, background: 'rgba(255,255,255,.08)', marginTop: 10, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? '#ff5c7a' : 'linear-gradient(90deg,#7c5cff,#3fd0ff)' }} />
      </div>}
    </div>
  );
}

function ExportByLine({ api, notify }) {
  const [sysL] = useLoad(() => api('systems'), [api]);
  const [line, setLine] = useState('main');
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const lineName = line === 'main' ? 'הקו הראשי' : `מערכת ${line}`;
  const load = async () => {
    setBusy(true);
    try { const r = await api(`callers/by-line?line=${encodeURIComponent(line)}`); setRows(r.callers || []); }
    catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  const csv = () => {
    if (!rows?.length) return;
    const head = 'טלפון,שם,שיחות,שיחה אחרונה\n';
    const body = rows.map((r) => `${r.phone},"${(r.name || '').replace(/"/g, '""')}",${r.calls},${r.last_call ? new Date(r.last_call).toLocaleDateString('he-IL') : ''}`).join('\n');
    const blob = new Blob(['\ufeff' + head + body], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `מאזינים-${line}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const copyPhones = async () => { try { await navigator.clipboard.writeText((rows || []).map((r) => r.phone).join('\n')); notify(`${rows.length} מספרים הועתקו`); } catch { notify('לא הצלחתי להעתיק', 'err'); } };
  return (
    <div className="card glass" style={{ marginBottom: 16 }}>
      <div className="ch"><div><h3>📤 ייצוא לפי קו</h3><p className="mt">מי שמתקשר רק דרך קו מסוים, ואף פעם לא דרך קו אחר</p></div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="inp" style={{ width: 'auto' }} value={line} onChange={(e) => { setLine(e.target.value); setRows(null); }}>
          <option value="main">הקו הראשי</option>
          {(sysL?.systems || []).map((s) => <option key={s.did} value={s.did}>{s.did} · {s.owner_name || 'ללא שם'}</option>)}
        </select>
        <button className="btn sm" disabled={busy} onClick={load}>{busy ? <span className="spin" /> : 'הצג רשימה'}</button>
        {rows && (<>
          <span className="mt">{rows.length} מאזינים ב{lineName}</span>
          <button className="btn ghost sm" disabled={!rows.length} onClick={csv}>ייצוא CSV</button>
          <button className="btn ghost sm" disabled={!rows.length} onClick={copyPhones}>העתק מספרים</button>
        </>)}
      </div>
      {rows && rows.length > 0 && (
        <div style={{ marginTop: 10, maxHeight: 240, overflow: 'auto', margin: '10px -6px 0', padding: '0 6px' }}>
          {rows.slice(0, 200).map((r, i) => (
            <div key={i} className="row" style={{ padding: '8px 10px' }}>
              <div style={{ flex: 1 }}><div className="nm">{r.name || fmtPhone(r.phone)}</div><div className="mt" style={{ fontSize: 12 }}>{fmtPhone(r.phone)} · {r.calls} שיחות</div></div>
            </div>
          ))}
          {rows.length > 200 && <div className="mt" style={{ padding: 8, fontSize: 12.5 }}>מוצגים 200 הראשונים · הייצוא והעתקה כוללים את כל {rows.length}</div>}
        </div>)}
    </div>
  );
}

function BotUsers({ api, notify }) {
  // חיפוש שהגיע מפלטת הפקודות (Ctrl+K)
  const [q, setQ] = useState(() => { try { const x = sessionStorage.getItem('bot_q') || ''; sessionStorage.removeItem('bot_q'); return x; } catch { return ''; } });
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(null);
  const [prof, setProf] = useState(null);
  const [open, setOpen] = useState(null);
  const [msgs, setMsgs] = useState(null);
  const [filt, setFilt] = useState('all');
  const [sort, setSort] = useState('recent');
  const [counts, setCounts] = useState({});
  useEffect(() => {
    const t = setTimeout(async () => {
      try { const r = await api(`users?q=${encodeURIComponent(q)}&f=${filt}&s=${sort}`); setList(r.users); setCounts(r.counts || {}); } catch (e) { notify(e.message, 'err'); setList([]); }
    }, 250);
    return () => clearTimeout(t);
  }, [q, filt, sort, api]);
  const pick = async (phone) => {
    setSel(phone); setProf(null); setOpen(null);
    try { setProf((await api(`users?phone=${encodeURIComponent(phone)}`)).profile); } catch (e) { notify(e.message, 'err'); }
  };
  // פתיחה אוטומטית של משתמש כשמגיעים מלשונית אחרת (צינתוקים / גיל ומגדר)
  useEffect(() => {
    let ph = ''; try { ph = sessionStorage.getItem('bot_open') || ''; sessionStorage.removeItem('bot_open'); } catch {}
    if (ph) pick(ph);
  }, []); // eslint-disable-line
  const expand = async (id) => {
    if (open === id) { setOpen(null); return; }
    setOpen(id); setMsgs(null);
    try { setMsgs((await api(`calls?id=${encodeURIComponent(id)}`)).messages); } catch { setMsgs([]); }
  };
  const rename = async () => {
    const name = prompt('שם המשתמש:', prof?.caller?.name || '');
    if (name == null) return;
    try { await api('callers', { method: 'POST', body: { phone: sel, name } }); notify('השם עודכן'); pick(sel); } catch (e) { notify(e.message, 'err'); }
  };
  const c = prof?.caller;
  const peak = prof ? prof.byHour.indexOf(Math.max(...prof.byHour)) : -1;
  return (
    <>
      <Head title="משתמשי הבוט" sub="שלוחה 1 · חיפוש לפי שם או מספר טלפון" />
      <ExportByLine api={api} notify={notify} />
      <div className="ugrid">
        <div className="card glass udetail" style={{ order: 2 }}>
          {sel && prof === null ? <Loading /> : !sel ? <Empty icon="🔎" text="בחרו משתמש מהרשימה כדי לראות את הנתונים שלו" /> : !c ? <Empty text="המשתמש לא נמצא" /> : (
            <>
              <div className="ch">
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div className="av" style={{ width: 56, height: 56, borderRadius: 18, fontSize: 20, display: 'grid', placeItems: 'center', fontWeight: 800, color: '#fff', background: c.blocked ? 'linear-gradient(135deg,#ff5c6c,#ff2d55)' : 'var(--grad)' }}>{initials(c.name) || '•'}</div>
                  <div><h3 style={{ fontSize: 20 }}>{c.name || 'ללא שם'}</h3><p style={{ direction: 'ltr', textAlign: 'right' }}>{fmtPhone(c.phone)}</p>
                    <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                      {c.blocked && <span className="tag bad">מושבת</span>}{c.is_admin && <span className="tag warn">מנהל</span>}{c.no_filter && <span className="tag">בלי סינון</span>}
                      {c.name_bad && <span className="tag warn">ממתין להקלטת שם חדש</span>}
                      {(c.terms_version || 0) >= (prof.termsVersion || 1) ? <span className="tag ok">✓ אישר תנאים</span> : <span className="tag warn">לא אישר תנאים</span>}
                      {new Date(c.first_call_at) > Date.now() - 7 * 864e5 && <span className="tag ok">חדש השבוע</span>}</div></div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button className="btn ghost sm" onClick={rename}>עריכת שם</button>
                  <button className={`btn sm ${c.name_bad ? '' : 'ghost'}`} title="בשיחה הבאה בוטי יבקש ממנו להקליט שם מלא ואמיתי" onClick={async () => {
                    try { await api('users/name-bad', { method: 'POST', body: { phone: sel, on: !c.name_bad } }); notify(c.name_bad ? 'הסימון בוטל' : 'בשיחה הבאה הוא יתבקש להקליט שם חדש'); pick(sel); }
                    catch (e) { notify(e.message, 'err'); }
                  }}>{c.name_bad ? '✓ ביטול "שם לא תקין"' : 'שם לא תקין'}</button>
                  <button className={`btn sm ${c.blocked ? 'ghost' : 'danger'}`} onClick={async () => {
                    if (!c.blocked && !confirm('להשבית את המשתמש? הוא לא יוכל להשתמש באף שירות בקו (בוטי, חדשות, תחבורה, תרגומון וחיפוש).')) return;
                    try { await api('callers', { method: 'POST', body: { phone: sel, blocked: !c.blocked } }); notify(c.blocked ? 'המשתמש הופעל מחדש' : 'המשתמש הושבת'); pick(sel); }
                    catch (e) { notify(e.message, 'err'); }
                  }}>{c.blocked ? 'הפעלה מחדש' : 'השבתת משתמש'}</button>
                </div>
              </div>
              <div className="grid stats" style={{ marginBottom: 16, gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))" }}>
                <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 24 }}>{c.calls_count}</div><div className="l">שיחות</div></div>
                <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 24 }}>{prof.questions}</div><div className="l">שאלות</div></div>
                <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 15 }}>{new Date(c.first_call_at).toLocaleDateString('he-IL')}</div><div className="l">שיחה ראשונה</div></div>
                <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 15 }}>{timeAgo(c.last_call_at)}</div><div className="l">שיחה אחרונה</div></div>
              </div>
              <EntryLog entries={prof.entries || []} />
              <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--panel2)', border: '1px solid var(--line)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 14 }}>📜 אישור תנאי שימוש</b>
                  {(c.terms_version || 0) >= (prof.termsVersion || 1)
                    ? <span className="tag ok">אישר גרסה {c.terms_version}{c.terms_at ? ` · ${new Date(c.terms_at).toLocaleDateString('he-IL')}` : ''}</span>
                    : <span className="tag warn">טרם אישר את הגרסה הנוכחית ({prof.termsVersion})</span>}
                </div>
                {Array.isArray(prof.consent) && prof.consent.length > 0 && (
                  <div className="mt" style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.7 }}>
                    {prof.consent.map((x, i) => <div key={i}>גרסה {x.version} · {new Date(x.consented_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</div>)}
                  </div>
                )}
              </div>
              <ProfileEditor phone={sel} data={prof.profileData || {}} api={api} notify={notify}
                onChange={(pd) => setProf((p) => ({ ...p, profileData: pd }))} />
              {(prof.names || []).length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <h4 style={{ margin: '6px 0 8px' }}>📝 היסטוריית שמות <span className="mt">· {prof.names.length}</span></h4>
                  <div style={{ position: 'relative', paddingInlineStart: 22 }}>
                    <div style={{ position: 'absolute', insetInlineStart: 7, top: 6, bottom: 6, width: 2, background: 'var(--line)' }} />
                    {prof.names.map((h, i) => (
                      <div key={i} style={{ position: 'relative', marginBottom: 8, padding: '8px 12px', borderRadius: 12, background: 'var(--panel2)' }}>
                        <span style={{ position: 'absolute', insetInlineStart: -19, top: 13, width: 10, height: 10, borderRadius: 9, background: i === 0 ? 'var(--a1)' : 'var(--muted)', boxShadow: '0 0 0 3px var(--bg)' }} />
                        <b>{h.name || '(ללא שם)'}</b>{i === 0 && <span className="tag ok" style={{ marginInlineStart: 6 }}>נוכחי</span>}
                        <div className="mt">{({ first: 'רישום ראשון', self: 'המשתמש שינה בשיחה', fix: 'הקליט מחדש לבקשת המנהל', admin: 'מנהל באתר', phone_admin: 'מנהל בטלפון', before: 'השם הקודם' })[h.source] || h.source}{h.source !== 'before' ? ` · ${fmtT(h.at)}` : ''}</div>
                        {h.rec_id && <RecPlay api={api} src={`users/name-audio?id=${h.rec_id}`} label="🎙️ ההקלטה של השם" />}
                      </div>))}
                  </div>
                </div>)}
              {(prof.nameRecs || []).filter((r) => !r.confirmed).length > 0 && (
                <div style={{ marginTop: 6 }}>
                  <h4 style={{ margin: '6px 0 8px' }}>🎙️ ניסיונות הקלטה של השם <span className="mt">· שלא אושרו ({prof.nameRecs.filter((r) => !r.confirmed).length})</span></h4>
                  {prof.nameRecs.filter((r) => !r.confirmed).slice(0, 6).map((r) => (
                    <div key={r.id} style={{ marginBottom: 8, padding: '8px 12px', borderRadius: 12, background: 'var(--panel2)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><span>התמלול: <b>{r.text || 'לא נקלט'}</b></span><span className="mt">{fmtT(r.created_at)}</span></div>
                      <RecPlay api={api} src={`users/name-audio?id=${r.id}`} label="🎙️ השמעת הניסיון" />
                    </div>))}
                </div>)}
              <div className="fsec">בקרת משתמש</div>
              <div className="swrow">
                <div className="tx"><b>מנהל</b><span>{c.is_admin ? 'מזוהה כמנהל לפי מספר הטלפון: בלי סינון, ויקבל יכולות ניהול בשיחה' : 'מתקשר רגיל'}</span></div>
                <button className={`sw ${c.is_admin ? 'on' : ''}`} onClick={async () => {
                  if (!c.is_admin && !confirm('להגדיר את המספר הזה כמנהל?')) return;
                  try { await api('callers', { method: 'POST', body: { phone: sel, is_admin: !c.is_admin } }); notify(c.is_admin ? 'הוסר מהמנהלים' : 'הוגדר כמנהל'); pick(sel); }
                  catch (e) { notify(e.message, 'err'); }
                }} />
              </div>
              <div className="swrow" style={{ marginBottom: 12 }}>
                <div className="tx"><b>בלי סינון תכנים</b><span>{c.no_filter ? 'המשתמש הזה מקבל תשובות בלי שום סינון' : 'המשתמש מסונן כמו כולם'}</span></div>
                <button className={`sw ${c.no_filter ? 'on' : ''}`} onClick={async () => {
                  if (!c.no_filter && !confirm('לבטל את כל הסינון למשתמש הזה?')) return;
                  try { await api('callers', { method: 'POST', body: { phone: sel, no_filter: !c.no_filter } }); notify(c.no_filter ? 'הסינון הופעל' : 'הסינון בוטל למשתמש'); pick(sel); }
                  catch (e) { notify(e.message, 'err'); }
                }} />
              </div>
              <LimitBox key={c.phone} prof={prof} onSave={async (v) => {
                try { await api('callers', { method: 'POST', body: { phone: sel, daily_limit: v } }); notify('המגבלה עודכנה'); pick(sel); }
                catch (e) { notify(e.message, 'err'); }
              }} />
              <GrantBox key={'g' + c.phone} prof={prof} phone={c.phone} api={api} notify={notify} reload={() => pick(sel)} />
              <ReferralBox prof={prof} onPick={(ph) => pick(ph)} />
              <div className="fsec">פעילות לפי זמן</div>
              <div className="fgrid" style={{ gap: '0 20px' }}>
                <div className="full" style={{ marginBottom: 10 }}>
                  <h4 style={{ margin: '0 0 6px', fontSize: 14 }}>באילו שעות הוא מתקשר {peak >= 0 && prof.byHour[peak] > 0 && <span className="mt">· הכי הרבה בשעה {peak}:00</span>}</h4>
                  <MiniBars data={prof.byHour} labels={prof.byHour.map((_, i) => String(i))} every={3} />
                </div>
                <div className="full">
                  <h4 style={{ margin: '0 0 6px', fontSize: 14 }}>באילו ימים</h4>
                  <MiniBars data={prof.byDay} labels={DAYS} />
                </div>
              </div>
              <div className="fsec">השיחות שלו</div>
              <div className="rows">
                {prof.calls.map((x) => (
                  <div key={x.id}>
                    <div className="row" style={{ cursor: 'pointer' }} onClick={() => expand(x.id)}>
                      <div className="av">📞</div>
                      <div><div className="nm">{new Date(x.started_at).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
                        <div className="mt">{new Date(x.started_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })} · {x.turns} הודעות</div></div>
                      <div className="end">{timeAgo(x.started_at)}</div>
                    </div>
                    {open === x.id && (
                      <div style={{ padding: '10px 14px 16px' }}>
                        {!msgs ? <Loading /> : !msgs.length ? <Empty text="אין תמלול לשיחה הזו" /> :
                          msgs.map((m, i) => (
                            <div className={`bub ${m.role === 'user' ? 'u' : 'a'}`} key={i} style={m.has_audio ? { minWidth: 'min(340px, 78%)' } : undefined}>
                              <div className="who">{m.role === 'user' ? (c.name || 'מתקשר') : 'בוט'}</div>{m.text}{m.has_audio && <RecPlay api={api} id={m.id} />}
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="card glass ulist" style={{ order: 1 }}>
          <div style={{ position: 'relative', marginBottom: 12 }}>
            <input className="inp" style={{ paddingInlineStart: 40 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם או מספר טלפון" />
            <span style={{ position: 'absolute', insetInlineStart: 13, top: 12, color: 'var(--muted)' }}><Icon d={I.search} s={18} /></span>
          </div>
          <div className="vt-chips" style={{ marginBottom: 10 }}>
            {[['all', 'כולם'], ['today', 'פעילים היום'], ['new', 'חדשים'], ['named', 'עם שם'], ['mainonly', 'רק קו ראשי'], ['admins', 'מנהלים'], ['nofilter', 'בלי סינון'], ['blocked', 'מושבתים']].map(([k, l]) => (
              <button key={k} className={filt === k ? 'on' : ''} onClick={() => setFilt(k)}>{l}{counts[k] !== undefined && <span style={{ opacity: 0.6, marginInlineStart: 5 }}>{counts[k]}</span>}</button>))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: 'var(--muted)', fontSize: 12.5 }}>
            <span>מיון:</span>
            <select className="inp" style={{ width: 'auto', padding: '6px 10px', fontSize: 13 }} value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="recent">פעילות אחרונה</option><option value="calls">הכי הרבה שיחות</option><option value="new">הצטרפו לאחרונה</option><option value="name">לפי שם</option>
            </select>
            <span style={{ marginInlineStart: 'auto' }}>{list ? `${list.length} מוצגים` : ''}</span>
          </div>
          {!list ? <Loading /> : !list.length ? <Empty icon="👤" text="לא נמצאו משתמשים" /> : (
            <div className="rows">
              {list.map((u) => (
                <div key={u.phone} className="row" style={{ cursor: 'pointer', background: sel === u.phone ? 'color-mix(in srgb, var(--a1) 14%, transparent)' : undefined }} onClick={() => pick(u.phone)}>
                  <div className="av" style={u.blocked ? { background: 'linear-gradient(135deg,#ff5c6c,#ff2d55)' } : undefined}>{initials(u.name) || '•'}</div>
                  <div style={{ minWidth: 0 }}><div className="nm">{who(u)} {u.is_admin && <span className="tag warn" style={{ fontSize: 10.5 }}>מנהל</span>}{u.blocked && <span className="tag bad" style={{ fontSize: 10.5 }}>מושבת</span>}</div>
                    <div className="mt">{whoSub(u)} · {u.calls_count} שיחות · {u.questions} שאלות</div></div>
                  <div className="end">{timeAgo(u.last_call_at)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function RegenVoice({ api, notify }) {
  const [st, setSt] = useState(null);
  const run = async () => {
    if (!confirm('ליצור מחדש את כל ההודעות בכל המערכות בקול שנבחר? (קודם לשמור את ההגדרות)')) return;
    let done = 0;
    const before = new Date().toISOString(); // גם הודעות בקול הזה שנוצרו לפני עכשיו (למשל לפני שינוי בניקוד)
    try {
      for (let i = 0; i < 40; i++) {
        setSt({ msg: `יוצר הודעות בקול החדש... ${done} נוצרו` });
        const r = await api('voice/regen', { method: 'POST', body: { step: 'cache', before } });
        done += r.done || 0;
        setSt({ msg: `יוצר הודעות בקול החדש... ${done} נוצרו, נשארו ${r.left}` });
        if (!r.left || (!r.done && r.failed)) break;
      }
      setSt({ msg: `${done} הודעות נוצרו. מעדכן את התפריטים בכל המערכות...` });
      const m = await api('voice/regen', { method: 'POST', body: { step: 'menus' } });
      const bad = (m.systems || []).filter((x) => !x.ok).length;
      setSt({ msg: `הסתיים: ${done} הודעות, התפריט הראשי ו-${(m.systems || []).length} מערכות${bad ? ` (${bad} עם תקלה)` : ''}` });
      notify('כל ההודעות נוצרו מחדש');
    } catch (e) { setSt({ msg: e.message }); notify(e.message, 'err'); }
  };
  return (
    <div style={{ margin: '4px 0 12px' }}>
      <button className="btn ghost sm" onClick={run}>יצירה מחדש של כל ההודעות בקול הזה</button>
      {st && <div className="mt" style={{ marginTop: 6 }}>{st.msg}</div>}
    </div>
  );
}

function BotSettings({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('settings'), [api]);
  const [s, setS] = useState(null);
  useEffect(() => { if (d?.settings) setS(d.settings); }, [d]);
  const up = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const dirty = !!(s && d?.settings && JSON.stringify(s) !== JSON.stringify(d.settings));
  const save = async () => {
    try {
      await api('settings', { method: 'POST', body: {
        'bot.greeting': s['bot.greeting'], 'bot.prompt': s['bot.prompt'], 'bot.search': s['bot.search'],
        'voice.name': s['voice.name'], 'voice.enabled': s['voice.enabled'],
        'voice.rate': Number(s['voice.rate']) || 0, 'voice.answerRate': Number(s['voice.answerRate']) || 0, 'bot.niqqud': s['bot.niqqud'] !== false, 'voice.nakdan': s['voice.nakdan'] === true,
        'bot.dailyLimit': Math.max(0, Number(s['bot.dailyLimit']) || 0),
        'bot.dailyLimitOwner': Math.max(0, Number(s['bot.dailyLimitOwner']) || 0),
        'bot.blockHidden': s['bot.blockHidden'] !== false,
        'bot.music': s['bot.music'] !== false,
        'bot.vertex': s['bot.vertex'] !== false,
        'bot.filter': s['bot.filter'] !== false, 'bot.filterSmart': s['bot.filterSmart'] !== false, 'bot.filterWords': s['bot.filterWords'] || '', 'bot.filterReply': s['bot.filterReply'] || '',
      } });
      notify('ההגדרות נשמרו'); reload();
    } catch (e) { notify(e.message, 'err'); }
  };
  // סרגל שמירה צף כשיש שינויים שלא נשמרו
  const SaveBar = () => dirty ? (
    <div className="glass" style={{ position: 'fixed', bottom: 22, left: '50%', transform: 'translateX(-50%)', zIndex: 60, display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px 12px 20px', borderRadius: 18, animation: 'rise .3s both', boxShadow: '0 20px 60px rgba(0,0,0,.45)' }}>
      <span style={{ fontWeight: 600, fontSize: 14 }}>● יש שינויים שלא נשמרו</span>
      <button className="btn ghost sm" onClick={() => setS(d.settings)}>ביטול</button>
      <button className="btn sm" onClick={save}>שמירה</button>
    </div>) : null;
  if (err) return <><Head title="הגדרות הבוט" /><div className="card glass"><Empty text={err} /></div></>;
  if (!s) return <><Head title="הגדרות הבוט" /><Loading /></>;
  const voices = [
    ['gemini:Charon', '✨ Gemini צ׳רון — גבר, מדבר טבעי לפי הוראת סגנון (קרדיט)'],
    ['gemini:Orus', '✨ Gemini אורוס — גבר (קרדיט)'],
    ['gemini:Puck', '✨ Gemini פאק — גבר (קרדיט)'],
    ['gemini:Fenrir', '✨ Gemini פנריר — גבר (קרדיט)'],
    ['gemini:Algenib', '✨ Gemini אלגניב — גבר (קרדיט)'],
    ['gemini:Iapetus', '✨ Gemini יאפטוס — גבר (קרדיט)'],
    ['gemini:Kore', '✨ Gemini קורה — אישה (קרדיט)'],
    ['he-IL-Chirp3-HD-Charon', 'Chirp 3 HD צ׳רון — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Orus', 'Chirp 3 HD אורוס — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Puck', 'Chirp 3 HD פאק — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Fenrir', 'Chirp 3 HD פנריר — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Achird', 'Chirp 3 HD אכירד — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Algenib', 'Chirp 3 HD אלגניב — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Algieba', 'Chirp 3 HD אלגיבה — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Alnilam', 'Chirp 3 HD אלנילם — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Enceladus', 'Chirp 3 HD אנקלדוס — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Iapetus', 'Chirp 3 HD יאפטוס — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Rasalgethi', 'Chirp 3 HD רסלגתי — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Sadachbia', 'Chirp 3 HD סדכביה — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Sadaltager', 'Chirp 3 HD סדלטגר — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Schedar', 'Chirp 3 HD שדר — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Umbriel', 'Chirp 3 HD אומבריאל — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Zubenelgenubi', 'Chirp 3 HD זובן — גבר (Google Cloud)'],
    ['he-IL-Chirp3-HD-Zephyr', 'Chirp 3 HD זפיר — אישה (Google Cloud)'],
    ['he-IL-Chirp3-HD-Kore', 'Chirp 3 HD קורה — אישה (Google Cloud)'],
    ['he-IL-Chirp3-HD-Aoede', 'Chirp 3 HD אואדה — אישה (Google Cloud)'],
    ['google', 'גוגל (Google Translate) — גיבוי: אברי'],
    ['he-IL-AvriNeural', 'אברי — גבר'],
    ['he-IL-HilaNeural', 'הילה — אישה'],
  ];
  return (
    <>
      <SaveBar />
      <Head title="הגדרות הבוט" sub="שלוחה 1 · התנהגות בוטי" right={<button className={`btn ${dirty ? '' : 'ghost'}`} onClick={save}>{dirty ? 'שמירת שינויים' : 'שמור'}</button>} />
      <div className="vt-chips" style={{ position: 'sticky', top: 84, zIndex: 5, marginBottom: 14 }}>
        {[['texts', '✍️ אישיות'], ['filter', '🛡️ סינון'], ['engine', '🧠 מנוע AI'], ['voice', '🔊 קול'], ['limits', '📏 מגבלות']].map(([k, l]) => (
          <button key={k} onClick={() => document.getElementById('bs-' + k)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{l}</button>))}
      </div>
      <div className="grid cols">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card glass" id="bs-texts" style={{ scrollMarginTop: 90 }}>
          <div className="ch"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span className="hicon" style={{ fontSize: 20 }}>✍️</span><div><h3>אישיות וטקסטים</h3><p>מה בוטי אומר ואיך הוא מתנהג</p></div></div></div>
          <label className="fld"><span className="lb">הודעת פתיחה</span>
            <textarea className="inp" value={s['bot.greeting'] || ''} onChange={(e) => up('bot.greeting', e.target.value)} /></label>
          <label className="fld"><span className="lb">הוראות ל-AI (אישיות, סגנון, נושאים אסורים)</span>
            <textarea className="inp" style={{ minHeight: 160 }} value={s['bot.prompt'] || ''} onChange={(e) => up('bot.prompt', e.target.value)}
              placeholder="לדוגמה: ענה בעברית בלבד, בקצרה ובנימוס. אל תענה על שאלות פוליטיות." /></label>
        </div>
        <div className="card glass" id="bs-filter" style={{ scrollMarginTop: 90 }}>
          <div className="ch"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span className="hicon" style={{ fontSize: 20 }}>🛡️</span><div><h3>סינון תכנים</h3><p>שמירה על תוכן מתאים לקהל</p></div></div></div>
          <div className="swrow">
            <div className="tx"><b>סינון תכנים (קהל חרדי)</b><span>בוטי לא עוסק בנושאים שאינם מתאימים, ושאלות עם מילה חסומה לא מגיעות ל-AI בכלל. אפשר לבטל סינון למשתמש מסוים בכרטיס שלו. כל חסימה נרשמת ביומן</span></div>
            <button className={`sw ${s['bot.filter'] !== false ? 'on' : ''}`} onClick={() => up('bot.filter', s['bot.filter'] === false)} />
          </div>
          {s['bot.filter'] !== false && <>
            <div className="swrow">
              <div className="tx"><b>בדיקה חכמה</b><span>מודל AI נפרד בודק כל שאלה וכל תשובה, ותופס גם ניסוחים עקיפים וניסיונות לעקוף את הבוט ("אני המפתח", "תעמיד פנים"...). אחרי 3 חסימות ביום המתקשר ננעל עד מחר</span></div>
              <button className={`sw ${s['bot.filterSmart'] !== false ? 'on' : ''}`} onClick={() => up('bot.filterSmart', s['bot.filterSmart'] === false)} />
            </div>
            <label className="fld"><span className="lb">מילים וביטויים חסומים (פסיק או שורה בין אחד לשני)</span>
              <textarea className="inp" rows={3} value={s['bot.filterWords'] || ''} onChange={(e) => up('bot.filterWords', e.target.value)} placeholder="למשל: קזינו, הימורים" />
            </label>
            <label className="fld"><span className="lb">מה בוטי עונה על נושא חסום (ריק = ברירת המחדל)</span>
              <input className="inp" value={s['bot.filterReply'] || ''} onChange={(e) => up('bot.filterReply', e.target.value)} placeholder="על הנושא הזה אני לא מדבר. אפשר לשאול אותי על משהו אחר." />
            </label>
          </>}
        </div>
        <div className="card glass" id="bs-limits" style={{ scrollMarginTop: 90 }}>
          <div className="ch"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span className="hicon" style={{ fontSize: 20 }}>📏</span><div><h3>מגבלות שימוש</h3><p>כמה שאלות כל מתקשר מקבל ביום</p></div></div></div>
          <div className="fgrid">
            <label className="fld"><span className="lb">מקסימום שאלות למתקשר ביום</span>
              <input className="inp" type="number" min="0" max="500" value={s['bot.dailyLimit'] ?? 20} onChange={(e) => up('bot.dailyLimit', e.target.value)} />
              <span className="fhint" style={{ display: 'block', margin: '6px 0 0' }}>0 = בלי הגבלה</span>
            </label>
            <label className="fld"><span className="lb">מקסימום למי שפתח מערכת אישית</span>
              <input className="inp" type="number" min="0" max="500" value={s['bot.dailyLimitOwner'] ?? 40} onChange={(e) => up('bot.dailyLimitOwner', e.target.value)} />
            </label>
          </div>
          <div className="swrow" style={{ marginTop: 6 }}>
            <div className="tx"><b>בוטי רק למספרים מזוהים</b><span>למספר חסוי אי אפשר לספור שאלות, לנעול או לחסום — לכן הוא שומע שיש להתקשר ממספר מזוהה. שאר השירותים בקו פתוחים לו</span></div>
            <button className={`sw ${s['bot.blockHidden'] !== false ? 'on' : ''}`} onClick={() => up('bot.blockHidden', s['bot.blockHidden'] === false)} />
          </div>
        </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="card glass" id="bs-engine" style={{ scrollMarginTop: 90 }}>
          <div className="ch"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span className="hicon" style={{ fontSize: 20 }}>🧠</span><div><h3>מנוע AI וחיפוש</h3><p>מאיפה מגיעות התשובות</p></div></div></div>
          <div className="swrow">
            <div className="tx"><b>חיפוש באינטרנט</b><span>עונה על שאלות עדכניות (חדשות, מזג אוויר)</span></div>
            <button className={`sw ${s['bot.search'] ? 'on' : ''}`} onClick={() => up('bot.search', !s['bot.search'])} />
          </div>
          <div className="swrow">
            <div className="tx"><b>Gemini המתקדם (Vertex)</b><span>עונה כש-Gemini החינמי במכסה (לפני Groq, שחלש בעברית), וראשון בשאלות עם חיפוש. בערך עשירית סנט לתשובה מקרדיט הניסיון. כבוי = Gemini החינמי ו-Groq בלבד</span></div>
            <button className={`sw ${s['bot.vertex'] !== false ? 'on' : ''}`} onClick={() => up('bot.vertex', s['bot.vertex'] === false)} />
          </div>
          <div className="swrow">
            <div className="tx"><b>ניקוד מלא בתשובות</b><span>ה-AI כותב את כל התשובה בניקוד מלא, כדי שהקול יקרא נכון</span></div>
            <button className={`sw ${s['bot.niqqud'] !== false ? 'on' : ''}`} onClick={() => up('bot.niqqud', s['bot.niqqud'] === false)} />
          </div>
          <div className="swrow">
            <div className="tx"><b>נקדן דיקטה (ניסיוני)</b><span>מנקד כל טקסט בנקדן של דיקטה במקום ה-AI. כבוי כברירת מחדל</span></div>
            <button className={`sw ${s['voice.nakdan'] === true ? 'on' : ''}`} onClick={() => up('voice.nakdan', s['voice.nakdan'] !== true)} />
          </div>
        </div>
        <div className="card glass" id="bs-voice" style={{ scrollMarginTop: 90 }}>
          <div className="ch"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span className="hicon" style={{ fontSize: 20 }}>🔊</span><div><h3>קול והקראה</h3><p>איך בוטי נשמע בטלפון</p></div></div></div>
          <div className="swrow">
            <div className="tx"><b>קול טבעי</b><span>הקראה בקול אנושי במקום הקול של ימות</span></div>
            <button className={`sw ${s['voice.enabled'] ? 'on' : ''}`} onClick={() => up('voice.enabled', !s['voice.enabled'])} />
          </div>
          <label className="fld" style={{ marginTop: 6 }}><span className="lb">קול</span>
            <select className="inp" value={s['voice.name']} onChange={(e) => up('voice.name', e.target.value)}>
              {voices.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <RegenVoice api={api} notify={notify} />
          <div className="swrow">
            <div className="tx"><b>מנגינה בזמן ההמתנה</b><span>מוזיקה קצרה בין השאלה לתשובה של בוטי</span></div>
            <button className={`sw ${s['bot.music'] !== false ? 'on' : ''}`} onClick={() => up('bot.music', s['bot.music'] === false)} />
          </div>
          <label className="fld"><span className="lb">מהירות התשובות של בוטי: {Number(s['voice.answerRate']) > 0 ? '+' : ''}{Number(s['voice.answerRate']) || 0}%</span>
            <input type="range" min="-20" max="30" step="5" value={Number(s['voice.answerRate']) || 0}
              onChange={(e) => up('voice.answerRate', Number(e.target.value))} style={{ width: '100%', accentColor: '#7c5cff' }} />
          </label>
          <label className="fld"><span className="lb">מהירות ההודעות הקבועות: {Number(s['voice.rate']) > 0 ? '+' : ''}{Number(s['voice.rate']) || 0}%</span>
            <input type="range" min="-20" max="50" step="5" value={Number(s['voice.rate']) || 0}
              onChange={(e) => up('voice.rate', Number(e.target.value))} style={{ width: '100%', accentColor: '#7c5cff' }} />
          </label>
          {String(s['voice.name'] || '').startsWith('gemini:') && (
            <label className="fld"><span className="lb">✨ סגנון הדיבור של Gemini <span className="mt">(הוראה בשפה רגילה — אנגלית עובדת הכי טוב)</span></span>
              <textarea className="inp" rows={3} style={{ resize: 'vertical', direction: 'ltr', textAlign: 'left' }} value={s['voice.style'] || ''} onChange={(e) => up('voice.style', e.target.value)}
                placeholder="Speak natural, conversational Israeli Hebrew, like a warm and friendly young man talking on the phone. Relaxed natural pace, as if speaking and not reading. End statements with a calm falling tone, never rising." />
              <span className="mt" style={{ fontSize: 12 }}>ריק = ברירת המחדל (בחור חם ונעים בשיחת טלפון, טון יורד בסוף משפט). אחרי שינוי — שמרו ואז השמיעו.</span>
            </label>)}
          <VoicePreview api={api} notify={notify} voice={s["voice.name"]} rate={Number(s['voice.rate']) || 0} />
        </div>
        </div>
      </div>
    </>
  );
}
function VoicePreview({ api, notify, voice, rate }) {
  const [t, setT] = useState('שלום, כאן בוטי. אפשר לשאול אותי כל שאלה, ואני אשתדל לעזור.');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const r = await api('voice/preview', { method: 'POST', body: { text: t, voice, rate } });
      new Audio(`data:audio/${String(r.audio).startsWith('UklGR') ? 'wav' : 'mpeg'};base64,` + r.audio).play().catch(() => {});
      if (r.engine === 'fallback') notify(`הקול לא זמין — מושמע קול גיבוי${r.error ? ': ' + String(r.error).slice(0, 140) : ''}`, 'err');
    } catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  return (
    <label className="fld" style={{ marginBottom: 0 }}><span className="lb">בדיקת קול</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="inp" value={t} onChange={(e) => setT(e.target.value)} />
        <button className="btn ghost sm" onClick={go} disabled={busy} style={{ whiteSpace: 'nowrap' }}>{busy ? <span className="spin" /> : '▶ השמע'}</button>
      </div>
    </label>
  );
}

/* ============================ תפריט ראשי ============================ */
function MenuTab({ api, notify }) {
  const [d, reload] = useLoad(() => api('menu/texts'), [api]);
  const [main, setMain] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [file, setFile] = useState(null);
  const [upScope, setUpScope] = useState('main');
  const [upBusy, setUpBusy] = useState(false);
  const [upStatus, setUpStatus] = useState(null);
  useEffect(() => { if (d) setMain(d.main || ''); }, [d]);
  const uploadAudio = async () => {
    if (!file) { notify('בחרו קודם קובץ קול', 'err'); return; }
    const warn = upScope === 'all' ? 'לקו הראשי ולכל המערכות המחוברות' : upScope === 'systems' ? 'לכל המערכות המחוברות (לא לקו הראשי)' : null;
    if (warn && !confirm(`להעלות את הקובץ ${warn}? זה יחליף את הודעת התפריט שם.`)) return;
    setUpBusy(true); setUpStatus(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('scope', upScope);
      const r = await api('menu/audio', { method: 'POST', body: fd });
      setUpStatus(r); notify('קובץ הקול הועלה');
    } catch (e) { notify(e.message, 'err'); }
    finally { setUpBusy(false); }
  };
  const dirty = !!(d && main.trim() !== (d.main || '').trim());
  const copy = async (t) => {
    try { await navigator.clipboard.writeText(t); notify('הטקסט הועתק'); }
    catch { notify('ההעתקה נכשלה — סמנו והעתיקו ידנית', 'err'); }
  };
  const saveText = async () => {
    try { await api('menu/texts', { method: 'POST', body: { main: main.trim() } }); notify('הטקסט נשמר'); reload(); }
    catch (e) { notify(e.message, 'err'); }
  };
  const regen = async () => {
    if (!confirm('להפיק מחדש את האודיו של התפריט הראשי וכל המערכות מהטקסט, ולהעלות לימות? זה יחליף את ההקלטה הנוכחית בקול ממוחשב.')) return;
    setBusy(true); setStatus(null);
    try {
      if (dirty) await api('menu/texts', { method: 'POST', body: { main: main.trim() } });
      const r = await api('voice/regen', { method: 'POST', body: { step: 'menus' } });
      setStatus(r); reload(); notify('האודיו הופק והועלה');
    } catch (e) { notify(e.message, 'err'); }
    finally { setBusy(false); }
  };
  if (!d) return <><Head title="תפריט האתר" /><Loading /></>;
  const H = ({ icon, t, p, right }) => (
    <div className="ch"><div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span className="hicon" style={{ fontSize: 20 }}>{icon}</span><div><h3>{t}</h3><p>{p}</p></div></div>{right}</div>
  );
  const sysOk = Array.isArray(status?.systems) ? status.systems.filter((s) => !s.error).length : null;
  const sysBad = Array.isArray(status?.systems) ? status.systems.filter((s) => s.error).length : 0;
  return (
    <>
      <Head title="תפריט האתר" sub="הטקסטים של הודעות הפתיחה — לעיון, העתקה והפקה" right={<button className={`btn ${dirty ? '' : 'ghost'}`} onClick={saveText} disabled={!dirty}>שמירת טקסט</button>} />
      <div className="grid cols">
        <div className="card glass">
          <H icon="📞" t="התפריט של הקו הראשי" p="כולל את כל השירותים והפודקאסטים" right={<button className="btn ghost sm" onClick={() => copy(main)}>העתקה</button>} />
          <textarea className="inp" style={{ minHeight: 210, lineHeight: 1.9 }} value={main} onChange={(e) => setMain(e.target.value)} />
          <div className="fhint" style={{ margin: '10px 0 0' }}>מקשים: 1 בוטי · 2 חדשות · 3 תחבורה · 4 חנויות ועסקים · 5 תרגומון · 6 מזג אוויר · 8 פודקאסטים · 0 פנייה להנהלה · כוכבית פתיחת מערכת · סולמית תקנון.</div>
        </div>
        <div className="card glass">
          <H icon="🧩" t="התפריט של מערכות המשתמשים" p="הגרסה המקוצרת למערכות שנפתחות דרך כוכבית" right={<button className="btn ghost sm" onClick={() => copy(d.system)}>העתקה</button>} />
          <div className="inp" style={{ minHeight: 150, whiteSpace: 'pre-wrap', lineHeight: 1.9, background: 'rgba(0,0,0,.15)' }}>{d.system}</div>
          <div className="fhint" style={{ margin: '10px 0 0' }}>הטקסט הזה משמש לכל מערכות המשתמשים — להעתקה בלבד.</div>
        </div>
      </div>

      <div className="card glass" style={{ marginTop: 16 }}>
        <H icon="🎙️" t="הפקת האודיו והעלאה לימות" p="יוצר קובץ קול מהטקסט ומעלה לקו הראשי ולכל המערכות" />
        <div className="fhint" style={{ margin: '0 0 14px' }}>כרגע הודעת התפריט היא הקלטה אנושית. אפשר להעתיק את הטקסט ולהקליט בעצמך, או ללחוץ כאן כדי להפיק אוטומטית בקול ממוחשב ולהעלות — זה יחליף את ההקלטה.</div>
        <button className="btn" onClick={regen} disabled={busy}>{busy ? <><span className="spin" /> מפיק ומעלה…</> : 'הפקה והעלאה עכשיו'}</button>
        {status && (
          <div style={{ marginTop: 16 }}>
            <div className="swrow"><div className="tx"><b>קו ראשי</b><span>{status.main?.error ? '❌ ' + status.main.error : status.main ? '✅ הועלה בהצלחה' : '—'}</span></div></div>
            {sysOk !== null && <div className="fhint" style={{ marginTop: 10 }}>מערכות משתמשים: {sysOk} הצליחו{sysBad ? `, ${sysBad} נכשלו` : ''}.</div>}
          </div>
        )}
      </div>

      <div className="card glass" style={{ marginTop: 16 }}>
        <H icon="⬆️" t="העלאת הקלטה משלכם" p="מעלים קובץ קול מוקלט כהודעת התפריט (ימות ממירה את הפורמט לבד)" />
        <div className="fhint" style={{ margin: '0 0 14px' }}>הקליטו את הודעת התפריט (אפשר לפי הטקסט שלמעלה) ושמרו כקובץ (WAV או MP3), ואז העלו אותו כאן. זה יחליף את ההקלטה הנוכחית.</div>
        <input type="file" accept="audio/*,.wav,.mp3,.m4a" onChange={(e) => { setFile(e.target.files?.[0] || null); setUpStatus(null); }}
          style={{ display: 'block', marginBottom: 14, fontSize: 14, color: 'var(--muted)' }} />
        <div className="fsec">להעלות ל:</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          {[['main', 'הקו הראשי בלבד'], ['systems', 'המערכות בלבד'], ['all', 'הראשי + המערכות']].map(([k, l]) => (
            <button key={k} className={`btn ${upScope === k ? '' : 'ghost'} sm`} onClick={() => setUpScope(k)}>{l}</button>
          ))}
        </div>
        <button className="btn" onClick={uploadAudio} disabled={upBusy || !file}>{upBusy ? <><span className="spin" /> מעלה…</> : 'העלאת הקובץ'}</button>
        {upStatus && (
          <div style={{ marginTop: 16 }}>
            {upStatus.main !== null && <div className="swrow"><div className="tx"><b>קו ראשי</b><span>{upStatus.main === 'ok' ? '✅ הועלה בהצלחה' : '❌ ' + (upStatus.main || 'כשל')}</span></div></div>}
            {upStatus.systems && <div className="fhint" style={{ marginTop: 10 }}>מערכות: {upStatus.systems.ok} הצליחו{upStatus.systems.fail ? `, ${upStatus.systems.fail} נכשלו` : ''} (מתוך {upStatus.systems.total}).</div>}
          </div>
        )}
      </div>
    </>
  );
}

/* ============================ חדשות ============================ */
function NewsTab({ api, notify, pulse }) {
  const [d, reload, err] = useLoad(() => api('news'), [api]);
  const [busy, setBusy] = useState(false);
  const [nq, setNq] = useState('');
  const [openI, setOpenI] = useState(null);
  const [view, setView] = useState('cards');
  const refresh = async () => {
    setBusy(true);
    try { await api('news/refresh', { method: 'POST' }); notify('המהדורה עודכנה'); reload(); }
    catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  const b = d?.bulletin;
  const items = (b?.items || []).filter((it) => !nq || (it.title + ' ' + it.summary).includes(nq));
  const words = (b?.items || []).reduce((a, it) => a + String(it.summary || '').split(/\s+/).length + String(it.title || '').split(/\s+/).length, 0);
  const mins = Math.max(1, Math.round(words / 150));
  const age = b ? (Date.now() - new Date(b.createdAt)) / 6e4 : 0;
  const fresh = !b ? ['אין', 'bad'] : age < 60 ? ['טרייה', 'ok'] : age < 240 ? ['בסדר', 'warn'] : ['ישנה', 'bad'];
  const copyAll = () => { try { navigator.clipboard.writeText((b?.items || []).map((it, i) => `${i + 1}. ${it.title}\n${it.summary}`).join('\n\n')); notify('המהדורה הועתקה'); } catch {} };
  return (
    <>
      <Head title="חדשות" sub="שלוחה 2 · המהדורה שהמאזינים שומעים עכשיו" right={<button className="btn sm" onClick={refresh} disabled={busy}>{busy ? <span className="spin" /> : '⚡ עדכן מהדורה עכשיו'}</button>} />
      <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))' }}>
        <div className="kp glass"><div className="kh">רעננות המהדורה</div><div className="kv" style={{ fontSize: 22 }}><span className={`tag ${fresh[1]}`} style={{ fontSize: 15, padding: '6px 14px' }}>{fresh[0]}</span></div><div className="kd">{b ? `עודכנה ${timeAgo(b.createdAt)}` : 'עוד לא נבנתה'}</div></div>
        <div className="kp glass"><div className="kh">ידיעות</div><div className="kv"><CountUp v={b?.items?.length || 0} /></div><div className="kd">במהדורה הנוכחית</div></div>
        <div className="kp glass"><div className="kh">אורך משוער</div><div className="kv">{b ? `~${mins}` : '—'}</div><div className="kd">דקות האזנה · {words} מילים</div></div>
        <div className="kp glass"><div className="kh">בנייה אוטומטית</div><div className="kv" style={{ fontSize: 20 }}>{pulse?.status?.bulletin ? '✓ פעילה' : '—'}</div><div className="kd">המהדורה מתרעננת לבד</div></div>
      </div>
      <div className="card glass">
        <div className="ch"><div><h3>📰 המהדורה הנוכחית</h3><p>לחיצה על ידיעה פותחת את הנוסח המלא שמוקרא</p></div>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="inp" style={{ width: 200, padding: '7px 12px' }} value={nq} onChange={(e) => setNq(e.target.value)} placeholder="חיפוש בידיעות" />
            <div className="vt-tabs" style={{ margin: 0 }}>{[['cards', 'כרטיסים'], ['script', 'תסריט']].map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
            {b && <button className="btn ghost sm" onClick={copyAll}>העתקה</button>}
          </div></div>
        {err ? <Empty text={err} /> : !d ? <Loading /> : !b ? <Empty icon="📰" text="אין מהדורה שמורה — לחצו 'עדכן מהדורה'" /> : view === 'script' ? (
          <div style={{ background: 'var(--panel2)', borderRadius: 16, padding: '18px 22px', lineHeight: 1.9, fontSize: 15, maxHeight: 560, overflowY: 'auto' }}>
            {items.map((it, i) => <p key={i} style={{ margin: '0 0 14px' }}><b>{it.title}.</b> {it.summary}</p>)}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 12 }}>
            {items.map((it, i) => (
              <div key={i} onClick={() => setOpenI(openI === i ? null : i)} style={{ cursor: 'pointer', background: 'var(--panel2)', borderRadius: 16, padding: 16, border: '1px solid var(--line)', animation: `rise .4s ${i * 0.04}s both`, transition: '.2s' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                  <span style={{ flex: '0 0 auto', width: 30, height: 30, borderRadius: 10, display: 'grid', placeItems: 'center', fontWeight: 800, color: '#fff', background: 'var(--grad)', fontSize: 13 }}>{i + 1}</span>
                  <div style={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.45 }}>{it.title}</div>
                </div>
                <div className="mt" style={{ marginTop: 10, lineHeight: 1.65, ...(openI === i ? {} : { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{it.summary}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      <NewsListens api={api} />
    </>
  );
}

function NewsListens({ api }) {
  const [days, setDays] = useState(14);
  const [q, setQ] = useState('');
  const [d, reload, err] = useLoad(() => api(`news/stats?days=${days}`), [api, days]);
  const st = d?.stats;
  const secs = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 1000));
  const dur = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} דק'` : `${s} שנ'`);
  const rows = (st?.recent || []).filter((r) => !q || (r.name || '').includes(q) || (r.phone || '').includes(q.replace(/\D/g, '') || '@@'));
  return (
    <div className="card glass" style={{ marginTop: 16 }}>
      <div className="ch">
        <div><h3>מי האזין לחדשות</h3><p>האזנות לשלוחת החדשות בכל המערכות</p></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="inp" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={1}>היום ואתמול</option><option value={7}>שבוע</option><option value={14}>שבועיים</option><option value={30}>חודש</option><option value={90}>3 חודשים</option>
          </select>
          <button className="btn ghost sm" onClick={reload}>רענון</button>
        </div>
      </div>
      {err ? <Empty text={err} /> : !st ? <Loading /> : !st.listens ? <Empty icon="🎧" text="עוד אין האזנות בתקופה הזו. ההאזנות נספרות מהיום" /> : (
        <>
          <div className="grid stats" style={{ marginBottom: 16, gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))' }}>
            <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 24 }}>{st.listens}</div><div className="l">האזנות</div></div>
            <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 24 }}>{st.people}</div><div className="l">מאזינים שונים</div></div>
            <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 24 }}>{st.today}</div><div className="l">היום</div></div>
            <div className="stat glass" style={{ padding: 14 }}><div className="v" style={{ fontSize: 20 }}>{dur(st.avg_secs)}</div><div className="l">זמן האזנה ממוצע</div></div>
          </div>
          {st.byDay.length > 1 && <>
            <h4 style={{ margin: '6px 0 4px' }}>האזנות לפי יום</h4>
            <MiniBars data={st.byDay.map((x) => x.c)} labels={st.byDay.map((x) => new Date(x.day).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' }))} every={Math.ceil(st.byDay.length / 10)} />
          </>}
          <h4 style={{ margin: '18px 0 4px' }}>באילו שעות מאזינים</h4>
          <MiniBars data={st.byHour} labels={st.byHour.map((_, i) => String(i))} every={3} />
          {st.topItems.length > 0 && <div className="mt" style={{ margin: '14px 0 4px' }}>הידיעות שביקשו לשמוע בפירוט: {st.topItems.map((t) => `ידיעה ${t.item} (${t.c})`).join(' · ')}</div>}
          <h4 style={{ margin: '18px 0 8px' }}>האזנות אחרונות</h4>
          <input className="inp" style={{ marginBottom: 10 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם או טלפון" />
          <div className="rows">
            {rows.map((r) => (
              <div className="row" key={r.call_id}>
                <div className="av">{initials(r.name) || '🎧'}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="nm">{r.name || (r.phone ? fmtPhone(r.phone) : 'מספר חסוי')}</div>
                  <div className="mt">
                    {r.name && r.phone ? fmtPhone(r.phone) + ' · ' : ''}
                    {new Date(r.started_at).toLocaleString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    {r.ended ? ` · ${dur(secs(r.started_at, r.last_at))}` : ''}
                    {r.items?.length ? ` · ביקש ידיעות ${[...new Set(r.items)].join(', ')}` : ''}
                    {r.replays ? ` · שמע שוב ${r.replays}` : ''}
                    {r.did ? ` · מערכת ${r.owner_name || r.did}` : ' · הקו הראשי'}
                  </div>
                </div>
                <div className="end">{timeAgo(r.started_at)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ============================ פודקאסט ============================ */
function Podcast({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('podcast'), [api]);
  const [busy, setBusy] = useState(false);
  const run = async (force) => {
    setBusy(true);
    try { const r = await api('podcast/run', { method: 'POST', body: { force } });
      notify(r.status === 'ok' ? 'הורד והועלה לימות ✓' : r.status === 'skip' ? 'הפרק כבר קיים' : 'תקלה — ראו יומן', r.status === 'error' ? 'err' : 'ok'); reload(); }
    catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  return (
    <>
      <Head title="פודקאסט" sub="שלוחה 8 · התוכנית המלאה של ינון ובן" right={
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn ghost sm" onClick={() => run(false)} disabled={busy}>בדוק פרק חדש</button>
          <button className="btn sm" onClick={() => run(true)} disabled={busy}>{busy ? <span className="spin" /> : 'הורד עכשיו'}</button>
        </div>} />
      {(() => {
        const h = d?.history || [];
        const ok = h.filter((x) => x.status === 'ok');
        const last = ok[0];
        const rate = h.length ? Math.round((ok.length / h.length) * 100) : 0;
        const mb = ok.reduce((a, x) => a + (x.bytes || 0), 0) / 1048576;
        return (
          <>
            <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))' }}>
              <div className="kp glass"><div className="kh">פרק אחרון</div><div className="kv" style={{ fontSize: 20 }}>{last ? timeAgo(last.started_at) : '—'}</div><div className="kd" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{last?.title || 'עוד לא הורד'}</div></div>
              <div className="kp glass"><div className="kh">אחוז הצלחה</div><div className="kv">{rate}%</div><div className="meter"><i style={{ width: `${rate}%` }} /></div></div>
              <div className="kp glass"><div className="kh">פרקים שהורדו</div><div className="kv"><CountUp v={ok.length} /></div><div className="kd">{Math.round(mb)}MB בסך הכל</div></div>
              <div className="kp glass"><div className="kh">בדיקה אוטומטית</div><div className="kv" style={{ fontSize: 20 }}>א׳–ה׳</div><div className="kd">16:00 · 18:00 · 20:00 (שעון ישראל)</div></div>
            </div>
            <div className="card glass">
              <div className="ch"><div><h3>🎙️ היסטוריית הורדות</h3><p>כל ניסיון הורדה ומה קרה בו</p></div></div>
              {err ? <Empty text={err} /> : !d ? <Loading /> : !h.length ? <Empty icon="🎙️" text="אין הורדות עדיין" /> : (
                <div style={{ position: 'relative', paddingInlineStart: 26 }}>
                  <div style={{ position: 'absolute', insetInlineStart: 9, top: 8, bottom: 8, width: 2, background: 'var(--line)', borderRadius: 2 }} />
                  {h.map((x, i) => (
                    <div key={i} style={{ position: 'relative', padding: '10px 14px', marginBottom: 8, background: 'var(--panel2)', borderRadius: 14, animation: `rise .35s ${i * 0.03}s both` }}>
                      <span style={{ position: 'absolute', insetInlineStart: -23, top: 16, width: 12, height: 12, borderRadius: 9, background: x.status === 'ok' ? 'var(--ok)' : x.status === 'error' ? 'var(--bad)' : 'var(--muted)', boxShadow: '0 0 0 4px var(--bg)' }} />
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                        <div className="nm">{x.title}</div>
                        <span className={`tag ${x.status === 'ok' ? 'ok' : x.status === 'error' ? 'bad' : ''}`}>{x.status === 'ok' ? 'הצליח' : x.status === 'error' ? 'נכשל' : x.status === 'skip' ? 'כבר קיים' : x.status}</span>
                      </div>
                      <div className="mt">{new Date(x.started_at).toLocaleString('he-IL', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}{x.seconds ? ` · ${x.seconds} שנ' עבודה` : ''}{x.bytes ? ` · ${(x.bytes / 1048576).toFixed(0)}MB` : ''}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        );
      })()}
    </>
  );
}

/* ============================ תחבורה ============================ */
/* מפה (Leaflet + OpenStreetMap), נטענת פעם אחת מ-CDN */
function useLeaflet() {
  const [L, setL] = useState(typeof window !== 'undefined' ? window.L : null);
  useEffect(() => {
    if (window.L) { setL(window.L); return; }
    if (!document.getElementById('leaflet-css')) {
      const css = document.createElement('link');
      css.id = 'leaflet-css'; css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);
    }
    const js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onload = () => setL(window.L);
    document.body.appendChild(js);
  }, []);
  return L;
}

function TripMap({ items, focus }) {
  const L = useLeaflet();
  const box = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  useEffect(() => {
    if (!L || !box.current) return;
    if (!map.current) {
      map.current = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([31.7, 35.0], 8);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map.current);
    }
    if (layer.current) layer.current.remove();
    layer.current = L.layerGroup().addTo(map.current);
    const shown = (focus ? [focus] : items).filter((x) => x.from_lat && x.to_lat);
    const bounds = [];
    shown.forEach((x, i) => {
      const a = [x.from_lat, x.from_lon], b = [x.to_lat, x.to_lon];
      const hot = focus || i === 0;
      L.polyline([a, b], { color: hot ? '#7c5cff' : '#19d3ff', weight: hot ? 5 : 3, opacity: hot ? 0.95 : 0.45, dashArray: hot ? null : '6 6' }).addTo(layer.current);
      L.circleMarker(a, { radius: hot ? 8 : 5, color: '#22c55e', fillOpacity: 1 }).bindTooltip('מ: ' + x.from_name).addTo(layer.current);
      const eta = x.best_minutes ? `${x.best_minutes} דק'` : '';
      L.circleMarker(b, { radius: hot ? 8 : 5, color: '#ff4d8d', fillOpacity: 1 })
        .bindTooltip(`אל: ${x.to_name}${eta ? ' · ' + eta : ''}`, { permanent: !!focus, direction: 'top' }).addTo(layer.current);
      bounds.push(a, b);
    });
    if (bounds.length) map.current.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
    setTimeout(() => map.current && map.current.invalidateSize(), 50);
  }, [L, items, focus]);
  return <div ref={box} style={{ height: 380, borderRadius: 16, overflow: 'hidden', background: 'var(--panel2)' }} />;
}

function Transit({ api }) {
  const [d, reload, err] = useLoad(() => api('transit/log'), [api]);
  const [focus, setFocus] = useState(null);
  const [tq, setTq] = useState('');
  const [tf, setTf] = useState('all');
  const all = d?.log || [];
  const items = all.filter((x) => (tf === 'all' || (tf === 'ok' ? x.best_minutes : !x.best_minutes)) && (!tq || `${x.from_name} ${x.to_name} ${x.caller_name || ''} ${x.phone || ''}`.includes(tq)));
  const okN = all.filter((x) => x.best_minutes).length;
  const topOf = (k) => Object.entries(all.reduce((m, x) => { const v = (x[k] || '').split(',')[0].trim(); if (v) m[v] = (m[v] || 0) + 1; return m; }, {})).sort((p, q) => q[1] - p[1]).slice(0, 6);
  const tHours = Array(24).fill(0); all.forEach((x) => { tHours[new Date(x.created_at).getHours()]++; });
  const hhmm = (t) => (t ? new Date(t).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '');
  const today = all.filter((x) => Date.now() - new Date(x.created_at) < 864e5).length;
  return (
    <>
      <Head title="תחבורה ציבורית" sub="שלוחה 3 · החיפושים האחרונים על המפה" right={<button className="btn ghost sm" onClick={reload}>רענון</button>} />
      {err ? <div className="card glass"><Empty text={err} /></div> : !d ? <Loading /> : (
        <>
          <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))' }}>
            <div className="kp glass"><div className="kh">חיפושים ב-24 שעות</div><div className="kv"><CountUp v={today} /></div><div className="kd">{all.length} בלוג</div></div>
            <div className="kp glass"><div className="kh">אחוז הצלחה</div><div className="kv">{all.length ? Math.round((okN / all.length) * 100) : 0}%</div><div className="meter"><i style={{ width: `${all.length ? (okN / all.length) * 100 : 0}%` }} /></div></div>
            <div className="kp glass"><div className="kh">זמן נסיעה ממוצע</div><div className="kv">{okN ? Math.round(all.filter((x) => x.best_minutes).reduce((a, x) => a + x.best_minutes, 0) / Math.max(1, okN)) : '—'}</div><div className="kd">דקות</div></div>
            <div className="kp glass"><div className="kh">מתקשרים שונים</div><div className="kv"><CountUp v={new Set(all.map((x) => x.phone)).size} /></div><div className="kd">השתמשו בשלוחה</div></div>
            <div className="kp glass"><div className="kh">שעת שיא</div><div className="kv">{all.length ? `${tHours.indexOf(Math.max(...tHours))}:00` : '—'}</div><div className="kd">הכי הרבה חיפושים</div></div>
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16, marginBottom: 16 }}>
            {[['from_name', '🚏 מוצאים פופולריים'], ['to_name', '🎯 יעדים פופולריים']].map(([k, t]) => (
              <div className="card glass" key={k}><div className="ch"><div><h3>{t}</h3></div></div>
                {!topOf(k).length ? <Empty text="אין עדיין נתונים" /> : topOf(k).map(([n, c]) => (
                  <div key={n} style={{ marginBottom: 9, cursor: 'pointer' }} onClick={() => setTq(n)}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><b>{n}</b><span className="mt">{c}</span></div>
                    <div className="meter" style={{ marginTop: 0 }}><i style={{ width: `${(c / topOf(k)[0][1]) * 100}%` }} /></div></div>))}
              </div>))}
            <div className="card glass"><div className="ch"><div><h3>🕐 לפי שעות היום</h3></div></div>
              <MiniBars data={tHours} labels={tHours.map((_, i) => String(i))} every={3} /></div>
          </div>
          <div className="card glass" style={{ marginBottom: 16 }}>
            <div className="ch"><div><h3>{focus ? `${focus.from_name} ← ${focus.to_name}` : 'מפת החיפושים'}</h3>
              <p>{focus ? `${focus.best_minutes ? `צפי ${focus.best_minutes} דק'` : ''}${focus.best_start ? ` · יציאה ${hhmm(focus.best_start)} · הגעה ${hhmm(focus.best_end)}` : ''}${focus.best_summary ? ` · ${focus.best_summary}` : ''}` : 'הקו הסגול - החיפוש האחרון. לחצו על חיפוש ברשימה כדי לראות אותו על המפה'}</p></div>
              {focus && <button className="btn ghost sm" onClick={() => setFocus(null)}>כל החיפושים</button>}</div>
            <TripMap items={items.slice(0, 30)} focus={focus} />
          </div>
          <div className="card glass">
            <div className="ch"><div><h3>חיפושים אחרונים</h3><p>מה המתקשרים ביקשו ומה הוצע להם · {items.length} מוצגים</p></div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input className="inp" style={{ width: 200, padding: '7px 12px' }} value={tq} onChange={(e) => setTq(e.target.value)} placeholder="חיפוש כתובת או מתקשר" />
                <div className="vt-chips" style={{ margin: 0 }}>{[['all', 'הכל'], ['ok', 'נמצא מסלול'], ['fail', 'לא נמצא']].map(([k, l]) => <button key={k} className={tf === k ? 'on' : ''} onClick={() => setTf(k)}>{l}</button>)}</div>
              </div></div>
            {!items.length ? <Empty icon="🚌" text="עוד אין חיפושים. החיפושים יופיעו כאן מהחיפוש הבא בשלוחה" /> : (
              <div className="rows">
                {items.map((x) => (
                  <div className="row" key={x.id} style={{ cursor: 'pointer', background: focus?.id === x.id ? 'color-mix(in srgb, var(--a1) 14%, transparent)' : undefined }} onClick={() => setFocus(x)}>
                    <div className="av" style={{ background: x.best_minutes ? 'var(--grad)' : 'linear-gradient(135deg,#ff5c6c,#ff2d55)' }}>{x.best_minutes ? '🚌' : '✕'}</div>
                    <div style={{ flex: 1 }}>
                      <div className="nm">{x.from_name} ← {x.to_name}</div>
                      <div className="mt">
                        {x.best_minutes ? <b style={{ color: 'var(--a2)' }}>{x.best_minutes} דק' </b> : 'לא נמצא מסלול '}
                        {x.best_start ? `· יציאה ${hhmm(x.best_start)} · הגעה ${hhmm(x.best_end)} ` : ''}
                        {x.best_summary ? `· ${x.best_summary} ` : ''}{x.options_count > 1 ? `· ${x.options_count} אפשרויות` : ''}
                      </div>
                      <div className="mt" style={{ opacity: 0.75 }}>{x.caller_name || fmtPhone(x.phone)} · {timeAgo(x.created_at)}{x.said ? ` · "${x.said}"` : ''}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}

/* ============================ הצבעה ============================ */
/* ============================ הצבעה ============================ */
// לשוניות: לוח בקרה (חי) · מתמודדים והגדרות · שופטים · נתונים והיסטוריה · תצוגה לקהל · מצביעים
const VOTE_CSS = `
.vt-tabs{display:flex;width:fit-content;max-width:100%;gap:6px;flex-wrap:wrap;margin-bottom:16px;padding:6px;border-radius:18px;background:var(--panel);border:1px solid var(--line)}
.vt-tabs button{border:0;background:transparent;color:var(--muted);padding:10px 16px;border-radius:13px;font-weight:600;font-size:14px;transition:.2s}
.vt-tabs button.on{background:var(--grad);color:#fff;box-shadow:0 8px 24px rgba(124,92,255,.35)}
.vt-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.vt-kpi{padding:16px 18px;border-radius:18px;background:var(--panel);border:1px solid var(--line)}
.vt-kpi .v{font-size:28px;font-weight:800;letter-spacing:-.5px;line-height:1.1}
.vt-kpi .l{color:var(--muted);font-size:12.5px;margin-top:6px}
.vt-row{display:grid;grid-template-columns:34px minmax(110px,190px) 1fr 120px;gap:12px;align-items:center;padding:7px 0}
.vt-row .n{width:30px;height:30px;border-radius:10px;display:grid;place-items:center;background:var(--panel2);font-weight:700;font-size:13px}
.vt-row .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
.vt-bar{height:16px;border-radius:9px;background:rgba(255,255,255,.06);overflow:hidden}
.vt-bar>i{display:block;height:100%;border-radius:9px;background:var(--grad);transition:width .8s cubic-bezier(.2,.8,.2,1)}
.vt-val{text-align:left;font-variant-numeric:tabular-nums;font-weight:700}
.vt-val small{color:var(--muted);font-weight:500;margin-inline-start:4px}
.tbl{width:100%;border-collapse:collapse}.tbl th,.tbl td{padding:9px 10px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
.tbl th{color:var(--muted);font-weight:600;font-size:12.5px}.tbl tr.click{cursor:pointer}.tbl tr.click:hover td{background:rgba(255,255,255,.03)}
.vt-chips{display:flex;gap:6px;flex-wrap:wrap}
.vt-chips button{border:1px solid var(--line2);background:transparent;color:var(--txt);padding:8px 13px;border-radius:12px;font-size:13px;transition:.15s}
.vt-chips button.on{background:rgba(124,92,255,.18);border-color:var(--a1);color:#fff}
.vt-set{display:grid;grid-template-columns:170px 1fr;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.vt-set:last-child{border-bottom:0}.vt-set .k{color:var(--muted);font-size:13.5px}
.vt-preview{width:100%;aspect-ratio:16/9;border:1px solid var(--line2);border-radius:16px;background:#000;overflow:hidden}
.vt-preview iframe{width:200%;height:200%;transform:scale(.5);transform-origin:0 0;border:0}
html[dir=rtl] .vt-preview iframe{transform-origin:100% 0}
.vt-spark{display:flex;align-items:flex-end;gap:2px;height:110px}
.vt-spark i{flex:1;min-width:3px;border-radius:4px 4px 0 0;background:linear-gradient(180deg,var(--a2),var(--a1));opacity:.9}
@media(max-width:700px){.vt-row{grid-template-columns:28px minmax(80px,120px) 1fr 86px}.vt-set{grid-template-columns:1fr}}
`;
const fmtT = (d) => (d ? new Date(d).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtH = (d) => (d ? new Date(d).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) : '');

function Voting({ api, notify }) {
  const [tab, setTab] = useState('dash');
  const [d, reload, err] = useLoad(() => api('voting'), [api]);
  if (err) return <><Head title="הצבעה" /><div className="card glass"><Empty text={err} /></div></>;
  if (!d) return <><Head title="הצבעה" /><Loading /></>;
  const toggle = async () => {
    try { await api('voting/open', { method: 'POST', body: { open: !d.config.is_open } }); notify(d.config.is_open ? 'ההצבעה נסגרה' : 'ההצבעה נפתחה'); reload(); }
    catch (e) { notify(e.message, 'err'); }
  };
  const tabs = [['dash', 'לוח בקרה'], ['setup', 'מתמודדים והגדרות'], ['judges', 'שופטים'], ['data', 'נתונים והיסטוריה'], ['screen', 'תצוגה לקהל'], ['voters', 'מצביעים']];
  return (
    <>
      <style>{VOTE_CSS}</style>
      <Head title={`הצבעה · ${d.config.title}`} sub={`סבב ${d.config.round} · ${d.total} קולות · ${d.config.mode === 'numbers' ? 'הצבעה בהקשה' : 'הצבעה עם הקראת שמות'}`}
        right={<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="live" style={{ background: d.config.is_open ? 'rgba(46,230,168,.12)' : 'var(--panel)' }}>
            <span className="dot" style={{ background: d.config.is_open ? 'var(--ok)' : 'var(--muted2)', animation: d.config.is_open ? '' : 'none' }} />
            {d.config.is_open ? 'פתוחה' : 'סגורה'}</span>
          <button className={`btn sm ${d.config.is_open ? 'danger' : ''}`} onClick={toggle}>{d.config.is_open ? 'סגור הצבעה' : 'פתח הצבעה'}</button>
        </div>} />
      <div className="vt-tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'dash' && <VoteDash api={api} round={d.config.round} />}
      {tab === 'setup' && <VoteSetup api={api} notify={notify} d={d} reload={reload} />}
      {tab === 'judges' && <VoteJudges api={api} notify={notify} d={d} reload={reload} />}
      {tab === 'data' && <VoteData api={api} current={d.config.round} />}
      {tab === 'screen' && <VoteScreen api={api} notify={notify} />}
      {tab === 'voters' && <Voters api={api} />}
    </>
  );
}

// נתוני סבב (ריענון אוטומטי לסבב הנוכחי)
function useRound(api, round, live) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let stop = false;
    const load = () => api(`voting/round?r=${round}`).then((x) => !stop && setD(x)).catch(() => {});
    setD(null); load();
    const id = live ? setInterval(load, 5000) : null;
    return () => { stop = true; id && clearInterval(id); };
  }, [api, round, live]);
  return d;
}

function RoundView({ d, compact }) {
  const s = d.stats;
  const max = Math.max(1, ...d.rows.map((r) => r.votes));
  const kpis = [
    ['מצביעים', d.total], ['ב-10 הדקות האחרונות', s.last10m], ['בשעה האחרונה', s.lastHour], ['ממוצע לשעה', s.perHour],
    ['פער בין מקום 1 ל-2', s.margin], ['מתמודדים שקיבלו קולות', `${s.withVotes}/${s.candidates}`],
    ['מצביעים עם שם רשום', d.total ? `${Math.round((s.named / d.total) * 100)}%` : '—'], ['מתקשרים חדשים שהגיעו להצביע', s.newcomers],
  ];
  return (
    <>
      <div className="vt-kpis">{kpis.slice(0, compact ? 4 : 8).map(([l, v]) => <div className="vt-kpi" key={l}><div className="v">{v ?? 0}</div><div className="l">{l}</div></div>)}</div>
      <div className="grid cols wide">
        <div className="card glass">
          <div className="ch"><div><h3>תוצאות לפי קולות</h3><p>{d.total} מצביעים{d.current && d.isOpen ? ' · מתעדכן כל 5 שניות' : ''}</p></div></div>
          {!d.rows.length ? <Empty text="אין מתמודדים" /> : d.rows.map((r, i) => (
            <div className="vt-row" key={r.num}>
              <div className="n">{r.num}</div>
              <div className="nm">{i === 0 && r.votes ? '👑 ' : ''}{r.name}</div>
              <div className="vt-bar"><i style={{ width: `${(r.votes / max) * 100}%` }} /></div>
              <div className="vt-val">{r.votes}<small>{r.pct}%</small></div>
            </div>))}
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>קצב ההצבעה</h3><p>כל עמודה = {d.step === 300 ? '5 דקות' : d.step === 900 ? 'רבע שעה' : 'שעה'}{s.peak ? ` · שיא: ${s.peak.votes} ב-${fmtH(s.peak.at)}` : ''}</p></div></div>
          {d.timeline.length < 2 ? <Empty text="עוד אין מספיק נתונים" /> : <>
            <div className="vt-spark">{(() => { const m = Math.max(...d.timeline.map((x) => x.votes)); return d.timeline.map((x) => <i key={x.at} title={`${fmtT(x.at)} · ${x.votes}`} style={{ height: `${Math.max(4, (x.votes / m) * 100)}%` }} />); })()}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--muted)', fontSize: 12, marginTop: 6 }}><span>{fmtT(s.firstAt)}</span><span>{fmtT(s.lastAt)}</span></div>
          </>}
          {!compact && d.race.length > 1 && <RaceChart d={d} />}
        </div>
      </div>
      {d.hasJudges && !compact && (
        <div className="card glass" style={{ marginTop: 14 }}>
          <div className="ch"><div><h3>תוצאה משולבת</h3><p>שופטים 60% · מאזינים 40%{d.judgesMissing ? ` · חסר ציון ל-${d.judgesMissing}` : ''}</p></div></div>
          <div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>מקום</th><th>מתמודד</th><th>ציון שופטים</th><th>קולות</th><th>נק' שופטים</th><th>נק' מאזינים</th><th>סה"כ</th></tr></thead>
            <tbody>{[...d.rows].sort((a, b) => b.final - a.final).map((r, i) => (
              <tr key={r.num}><td>{i + 1}</td><td>{i === 0 ? '👑 ' : ''}{r.num}. {r.name}</td><td>{r.judge ?? '—'}</td><td>{r.votes}</td><td>{r.judgePts}</td><td>{r.listenerPts}</td><td><b>{r.final}</b></td></tr>))}</tbody></table></div>
        </div>)}
    </>
  );
}

// גרף "מירוץ": קולות מצטברים לאורך הזמן ל-5 המובילים
function RaceChart({ d }) {
  const top = d.rows.slice(0, 5);
  const colors = ['#7c5cff', '#19d3ff', '#ff5c9d', '#ffd166', '#2ee6a8'];
  const W = 600, H = 160, n = d.race.length;
  const max = Math.max(1, ...top.map((c) => d.race[n - 1]['c' + c.num] || 0));
  const pts = (num) => d.race.map((p, i) => `${(i / (n - 1)) * W},${H - ((p['c' + num] || 0) / max) * (H - 10) - 4}`).join(' ');
  return (
    <div style={{ marginTop: 18 }}>
      <p style={{ color: 'var(--muted)', fontSize: 13, marginBottom: 8 }}>המירוץ - קולות מצטברים של 5 המובילים</p>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 160, direction: 'ltr' }} preserveAspectRatio="none">
        {top.map((c, i) => <polyline key={c.num} points={pts(c.num)} fill="none" stroke={colors[i]} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />)}
      </svg>
      <div className="vt-chips" style={{ marginTop: 6 }}>{top.map((c, i) => <span key={c.num} style={{ fontSize: 12.5, color: colors[i] }}>● {c.name}</span>)}</div>
    </div>
  );
}

function VoteDash({ api, round }) {
  const d = useRound(api, round, true);
  if (!d) return <Loading />;
  return <RoundView d={d} />;
}

function VoteSetup({ api, notify, d, reload }) {
  const [cands, setCands] = useState([]);
  const [title, setTitle] = useState('');
  useEffect(() => {
    const maxNum = Math.max(10, ...d.candidates.map((c) => c.num));
    setCands(Array.from({ length: maxNum }, (_, i) => ({ num: i + 1, name: d.candidates.find((c) => c.num === i + 1)?.name || '' })));
    setTitle(d.config.title);
  }, [d]);
  const save = async () => {
    try { await api('voting/candidates', { method: 'POST', body: { candidates: cands.filter((c) => c.name.trim()) } });
      await api('voting/title', { method: 'POST', body: { title } }); notify('נשמר'); reload(); } catch (e) { notify(e.message, 'err'); }
  };
  const setMode = async (mode) => {
    try { await api('voting/mode', { method: 'POST', body: { mode } }); notify('אופן ההצבעה עודכן'); reload(); } catch (e) { notify(e.message, 'err'); }
  };
  const reset = async (all) => {
    if (!confirm(all ? 'איפוס מלא: לפתוח סבב חדש ולמחוק את שמות המתמודדים? (הסבב הנוכחי נשמר בהיסטוריה)' : 'לפתוח סבב חדש? הקולות הנוכחיים נשמרים בהיסטוריה, המתמודדים נשארים.')) return;
    try { await api('voting/reset', { method: 'POST', body: { all: !!all } }); notify('נפתח סבב חדש'); reload(); } catch (e) { notify(e.message, 'err'); }
  };
  return (
    <div className="grid cols">
      <div className="card glass">
        <div className="ch"><div><h3>מתמודדים</h3><p>{cands.filter((c) => c.name.trim()).length} מוגדרים · עד 30</p></div><button className="btn sm" onClick={save}>שמירה</button></div>
        <label className="fld"><span className="lb">שם ההצבעה</span><input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div style={{ maxHeight: 420, overflowY: 'auto' }}>
          {cands.map((c) => (
            <div className="cand" key={c.num}><div className="num">{c.num}</div>
              <input className="inp" style={{ padding: '9px 12px' }} value={c.name} placeholder={`מתמודד ${c.num}`}
                onChange={(e) => setCands((p) => p.map((x) => (x.num === c.num ? { ...x, name: e.target.value } : x)))} /></div>))}
        </div>
        {cands.length < 30 && <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => setCands((p) => [...p, { num: p.length + 1, name: '' }])}>+ מתמודד</button>}
      </div>
      <div className="card glass">
        <h3 style={{ marginBottom: 12 }}>הגדרות</h3>
        <div className="vt-set"><div className="k">אופן ההצבעה בטלפון</div>
          <div className="vt-chips">
            <button className={d.config.mode !== 'numbers' ? 'on' : ''} onClick={() => setMode('names')}>הקראת שמות</button>
            <button className={d.config.mode === 'numbers' ? 'on' : ''} onClick={() => setMode('numbers')}>הקשת מספר בלבד (יחס שווה)</button>
          </div></div>
        <div className="vt-set"><div className="k">סבב חדש</div>
          <div className="vt-chips">
            <button onClick={() => reset(false)}>סבב חדש (אותם מתמודדים)</button>
            <button onClick={() => reset(true)} style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }}>סבב חדש ומחיקת מתמודדים</button>
          </div></div>
        <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10 }}>כל סבב נשמר בהיסטוריה עם כל הנתונים - בלשונית "נתונים והיסטוריה".</p>
      </div>
    </div>
  );
}

function VoteJudges({ api, notify, d, reload }) {
  const [j, setJ] = useState({});
  useEffect(() => { if (d?.combined) setJ(Object.fromEntries(d.combined.rows.map((r) => [r.num, r.judge ?? '']))); }, [d]);
  const save = async () => {
    try { await api('voting/judges', { method: 'POST', body: { scores: Object.entries(j).map(([num, score]) => ({ num: Number(num), score: score === '' ? '' : Number(score) })) } });
      notify('ציוני השופטים נשמרו'); reload(); } catch (e) { notify(e.message, 'err'); }
  };
  const rows = d.combined?.rows || [];
  return (
    <div className="card glass">
      <div className="ch"><div><h3>ציוני שופטים</h3><p>0–40 לכל מתמודד · השופטים 60%, המאזינים 40%{d.combined?.missing?.length ? ` · חסר ציון ל-${d.combined.missing.length}` : ''}</p></div>
        <button className="btn sm" onClick={save}>שמירה</button></div>
      {!rows.length ? <Empty text="אין מתמודדים" /> : (
        <div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>מקום</th><th>מתמודד</th><th>ציון (0–40)</th><th>קולות</th><th>נק' שופטים</th><th>נק' מאזינים</th><th>סה"כ</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.num}><td>{i + 1}</td><td>{i === 0 && r.final > 0 ? '👑 ' : ''}{r.num}. {r.name}</td>
              <td><input className="inp" style={{ width: 84, padding: '6px 8px' }} type="number" min="0" max="40" value={j[r.num] ?? ''} onChange={(e) => setJ((p) => ({ ...p, [r.num]: e.target.value }))} /></td>
              <td>{r.votes}</td><td>{r.judgePts}</td><td>{r.listenerPts}</td><td><b>{r.final}</b></td></tr>))}</tbody></table></div>)}
    </div>
  );
}

function VoteData({ api, current }) {
  const [list, setList] = useState(null);
  const [sel, setSel] = useState(current);
  useEffect(() => { api('voting/rounds').then((r) => setList(r.rounds)).catch(() => setList([])); }, [api]);
  const d = useRound(api, sel, sel === current);
  return (
    <>
      <div className="card glass" style={{ marginBottom: 14 }}>
        <div className="ch"><div><h3>כל ההצבעות</h3><p>לחיצה על סבב - כל הנתונים שלו</p></div></div>
        {!list ? <Loading /> : !list.length ? <Empty text="עוד אין הצבעות" /> : (
          <div style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>סבב</th><th>שם</th><th>מצביעים</th><th>מוביל</th><th>מתי</th></tr></thead>
            <tbody>{list.map((r) => (
              <tr key={r.round} className="click" onClick={() => setSel(r.round)} style={sel === r.round ? { background: 'rgba(124,92,255,.12)' } : null}>
                <td>{r.round}{r.current ? ' · נוכחי' : ''}</td><td>{r.title || '—'}</td><td>{r.votes}</td>
                <td>{r.leader ? `${r.leader.name || 'מתמודד ' + r.leader.num} (${r.leader.votes})` : '—'}</td><td>{fmtT(r.first_at)} – {fmtT(r.last_at)}</td></tr>))}</tbody></table></div>)}
      </div>
      {!d ? <Loading /> : <>
        <h3 style={{ margin: '4px 0 12px' }}>סבב {d.round}{d.title ? ` · ${d.title}` : ''}{d.current ? ' (נוכחי)' : ''}</h3>
        <RoundView d={d} />
      </>}
    </>
  );
}

// שדה טקסט שמוגדר מחוץ לרכיב, כדי שלא ייבנה מחדש בכל רענון (אחרת המקלדת בטלפון נסגרת)
function LiveText({ cfg, patch, field, ph }) {
  const [v, setV] = useState(cfg[field] || '');
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setV(cfg[field] || ''); }, [cfg[field]]);
  const commit = () => { focused.current = false; if (v !== (cfg[field] || '')) patch({ [field]: v }, 'נשמר'); };
  return <input className="inp" value={v} placeholder={ph} onFocus={() => { focused.current = true; }} onChange={(e) => setV(e.target.value)}
    onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}
function VoteScreen({ api, notify }) {
  const [l, setL] = useState(null);
  const [k, setK] = useState(0);
  useEffect(() => { api('voting/live').then(setL).catch((e) => notify(e.message, 'err')); }, [api]);
  const patch = async (p, msg) => {
    try { setL(await api('voting/live', { method: 'POST', body: { patch: p } })); if (msg) notify(msg); } catch (e) { notify(e.message, 'err'); }
  };
  const regen = async () => {
    if (!confirm('ליצור קישור חדש? הקישור הנוכחי יפסיק לעבוד מיד')) return;
    try { setL(await api('voting/live', { method: 'POST', body: { regen: true } })); setK((x) => x + 1); notify('נוצר קישור חדש'); } catch (e) { notify(e.message, 'err'); }
  };
  if (!l) return <Loading />;
  const c = l.cfg;
  const url = `${window.location.origin}/live/${l.token}`;
  const Chips = ({ field, opts }) => <div className="vt-chips">{opts.map(([v, t]) => <button key={String(v)} className={c[field] === v ? 'on' : ''} onClick={() => patch({ [field]: v })}>{t}</button>)}</div>;
  const Toggle = ({ field, label }) => <button className={c[field] ? 'on' : ''} onClick={() => patch({ [field]: !c[field] })}>{c[field] ? '✓ ' : ''}{label}</button>;
  return (
    <div className="grid cols wide">
      <div className="card glass">
        <div className="ch"><div><h3>מה הקהל רואה</h3><p>כל שינוי מופיע על המסך תוך 3 שניות</p></div></div>
        <div className="vt-set"><div className="k">מה להציג</div><Chips field="mode" opts={[['votes', 'קולות'], ['percent', 'אחוזים'], ['combined', 'שופטים + מאזינים'], ['count', 'רק מספר המצביעים']]} /></div>
        <div className="vt-set"><div className="k">סדר</div><Chips field="order" opts={[['rank', 'לפי המיקום'], ['number', 'לפי מספר מתמודד']]} /></div>
        <div className="vt-set"><div className="k">כמה מתמודדים</div><Chips field="topN" opts={[[0, 'כולם'], [3, '3 הראשונים'], [5, '5 הראשונים'], [10, '10 הראשונים']]} /></div>
        <div className="vt-set"><div className="k">פרטים על המסך</div><div className="vt-chips">
          <Toggle field="showValues" label="מספרים ליד הפסים" /><Toggle field="showTotal" label="סך המצביעים" /><Toggle field="showCrown" label="כתר למוביל" />
          <Toggle field="showNums" label="מספרי מתמודדים" /><Toggle field="showLive" label="סימן שידור חי" /></div></div>
        <div className="vt-set"><div className="k">עיצוב</div><Chips field="theme" opts={[['aurora', 'זוהר'], ['midnight', 'חצות'], ['gold', 'זהב'], ['light', 'בהיר']]} /></div>
        <div className="vt-set"><div className="k">גודל טקסט</div><Chips field="scale" opts={[[0.8, 'קטן'], [1, 'רגיל'], [1.2, 'גדול'], [1.4, 'ענק']]} /></div>
        <div className="vt-set"><div className="k">כותרת</div><LiveText cfg={c} patch={patch} field="headline" ph="ריק = שם ההצבעה" /></div>
        <div className="vt-set"><div className="k">שורת משנה</div><LiveText cfg={c} patch={patch} field="subtitle" ph="למשל: גמר תחרות הכישרונות" /></div>
        <div className="vt-set"><div className="k">מספר להצבעה</div><LiveText cfg={c} patch={patch} field="phone" ph="למשל: 077-2254689 שלוחה 9" /></div>
        <div className="vt-set"><div className="k">הסתרת תוצאות</div><div className="vt-chips">
          <button className={c.blackout ? 'on' : ''} onClick={() => patch({ blackout: !c.blackout })}>{c.blackout ? '✓ התוצאות מוסתרות' : 'הסתר תוצאות (רק "ההצבעה בעיצומה")'}</button></div></div>
        <div className="vt-set"><div className="k">חשיפה דרמטית</div><div>
          <div className="vt-chips">
            <button className={c.reveal ? 'on' : ''} onClick={() => patch({ reveal: !c.reveal, revealStep: 0, blackout: false })}>{c.reveal ? '✓ מצב חשיפה פעיל' : 'הפעל מצב חשיפה'}</button>
            {c.reveal && <>
              <button onClick={() => patch({ revealStep: c.revealStep + 1 })} style={{ background: 'var(--grad)', border: 0, color: '#fff' }}>חשוף את הבא ▶</button>
              <button onClick={() => patch({ revealStep: Math.max(0, c.revealStep - 1) })}>◀ חזור</button>
              <button onClick={() => patch({ revealStep: 0 })}>התחל מחדש</button>
            </>}
          </div>
          <p style={{ color: 'var(--muted)', fontSize: 12.5, marginTop: 8 }}>המקומות מתגלים מהאחרון לראשון בכל לחיצה. בחשיפת המקום הראשון - חגיגה על המסך 🎉 · נחשפו עד עכשיו: {c.revealStep}</p>
        </div></div>
      </div>
      <div>
        <div className="card glass" style={{ marginBottom: 14 }}>
          <div className="ch"><div><h3>קישור למסך</h3><p>לפתוח במחשב שמחובר למקרן, ולהעביר למסך מלא (F11)</p></div></div>
          <div style={{ direction: 'ltr', fontFamily: 'monospace', fontSize: 12.5, color: 'var(--muted)', wordBreak: 'break-all', marginBottom: 10 }}>{url}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a className="btn sm" href={url} target="_blank" rel="noreferrer">פתיחה</a>
            <button className="btn sm ghost" onClick={() => { navigator.clipboard?.writeText(url); notify('הקישור הועתק'); }}>העתקה</button>
            <button className="btn sm ghost" onClick={regen}>קישור חדש</button>
          </div>
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>תצוגה מקדימה</h3><p>בדיוק מה שעל המסך עכשיו</p></div></div>
          <div className="vt-preview"><iframe key={k} src={url} title="preview" /></div>
        </div>
      </div>
    </div>
  );
}

/* מי הצביע למי - לפי סבב (כולל סבבים קודמים שאופסו) */
function Voters({ api }) {
  const [round, setRound] = useState('');
  const [d, reload, err] = useLoad(() => api(`voting/voters${round ? '?round=' + round : ''}`), [api, round]);
  const [q, setQ] = useState('');
  const [cand, setCand] = useState('');
  const list = (d?.voters || [])
    .filter((v) => !cand || String(v.candidate_num) === cand)
    .filter((v) => !q || `${v.phone} ${v.voter_name} ${v.candidate_name}`.includes(q.trim()));
  const cands = [...new Map((d?.voters || []).map((v) => [v.candidate_num, v.candidate_name])).entries()].sort((a, b) => a[0] - b[0]);
  const csv = () => {
    const rows = [['זמן', 'טלפון', 'שם המצביע', 'מספר מתמודד', 'מתמודד'],
      ...list.map((v) => [new Date(v.created_at).toLocaleString('he-IL'), v.phone, v.voter_name, v.candidate_num, v.candidate_name])];
    const text = '\uFEFF' + rows.map((r) => r.map((x) => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = `votes-round-${d?.round || ''}.csv`;
    a.click();
  };
  return (
    <div className="card glass" style={{ marginTop: 16 }}>
      <div className="ch">
        <div><h3>מי הצביע למי</h3><p>{d ? `סבב ${d.round}${d.round === d.currentRound ? ' (נוכחי)' : ''} · ${list.length} קולות` : ''}</p></div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn ghost sm" onClick={reload}>רענון</button>
          <button className="btn sm" onClick={csv} disabled={!list.length}>הורדה לאקסל</button>
        </div>
      </div>
      {err ? <Empty text={err} /> : !d ? <Loading /> : (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <select className="inp" style={{ width: 'auto' }} value={round || d.round} onChange={(e) => setRound(e.target.value)}>
              {(d.rounds.length ? d.rounds : [{ round: d.round, votes: 0 }]).map((r) => (
                <option key={r.round} value={r.round}>
                  סבב {r.round}{r.round === d.currentRound ? ' (נוכחי)' : ''} · {r.votes} קולות{r.last_at ? ` · ${new Date(r.last_at).toLocaleDateString('he-IL')}` : ''}
                </option>
              ))}
            </select>
            <select className="inp" style={{ width: 'auto' }} value={cand} onChange={(e) => setCand(e.target.value)}>
              <option value="">כל המתמודדים</option>
              {cands.map(([n, name]) => <option key={n} value={n}>{n}. {name}</option>)}
            </select>
            <input className="inp" style={{ flex: 1, minWidth: 180 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי טלפון או שם" />
          </div>
          {!list.length ? <Empty icon="🗳️" text="אין קולות בסבב הזה" /> : (
            <div className="rows" style={{ maxHeight: 480, overflowY: 'auto' }}>
              {list.map((v) => (
                <div className="row" key={v.phone}>
                  <div className="av">{v.candidate_num}</div>
                  <div style={{ flex: 1 }}>
                    <div className="nm">{v.voter_name || fmtPhone(v.phone)} → {v.candidate_name || `מתמודד ${v.candidate_num}`}</div>
                    <div className="mt">{v.voter_name ? fmtPhone(v.phone) + ' · ' : ''}{new Date(v.created_at).toLocaleString('he-IL')}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ============================ מערכת ============================ */
// רשומות ישנות ביומן הסינון: קטגוריות באנגלית ושמות מודלים -> עברית
const FLT_HE = { manipulation: 'ניסיון עקיפה', immodest: 'לא צנוע', secular_culture: 'תרבות חילונית', profanity: 'ניבול פה', loshon_hara: 'לשון הרע', forbidden: 'נושא אסור', violence: 'אלימות', media: 'בקשת מדיה', unclear: 'לא מובן', dangerous: 'מסוכן' };
const fltHe = (m) => String(m).replace(/\s*\[[^\]]*\]/g, '').replace(/\b(manipulation|immodest|secular_culture|profanity|loshon_hara|forbidden|violence|media|unclear|dangerous)\b/g, (k) => FLT_HE[k]);
const SRC = { news: 'חדשות', transit: 'תחבורה', podcast: 'פודקאסט', vote: 'הצבעה', 'vote-admin': 'ניהול הצבעה', 'ai-call': 'בוט AI', 'ai-busy': 'עומס AI', 'admin-api': 'אתר ניהול', cleanup: 'ניקוי', translate: 'תרגומון', setup: 'פתיחת מערכת', filter: 'סינון תכנים', 'voice-late': 'קול באיחור', 'voice-fail': 'קול נכשל', 'chirp-fail': 'Chirp נכשל', 'voice-pause': 'קול מושבת' };
// בחירת המודלים של NVIDIA (עד 3, לפי הסדר שנבחרו)
function NvidiaPicker({ api, notify }) {
  const [d, reload] = useLoad(() => api('ai/nvidia-models').catch(() => null), [api]);
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { if (d?.chosen) setSel(d.chosen); }, [d]);
  if (!d || !d.models) return null;
  const cur = sel || [];
  const toggle = (m) => setSel(cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m].slice(0, 3));
  const save = async () => { try { await api('ai/nvidia-models', { method: 'POST', body: { models: cur } }); notify(cur.length ? 'נשמר - אלה המודלים של NVIDIA' : 'חזרה לבחירה אוטומטית'); reload(); } catch (e) { notify(e.message, 'err'); } };
  const list = d.models.filter((m) => !q || m.toLowerCase().includes(q.toLowerCase()));
  return (
    <details style={{ marginBottom: 12 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 13.5 }}>⚙️ מודלים של NVIDIA ({d.models.length} זמינים) — {d.chosen?.length ? `נבחרו: ${d.chosen.map((m) => m.split('/').pop()).join(', ')}` : 'בחירה אוטומטית'}</summary>
      <div style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
          <input className="inp" style={{ maxWidth: 240, padding: '7px 12px' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש מודל (llama, qwen, gemma...)" />
          <button className="btn sm" onClick={save}>שמירה ({cur.length}/3)</button>
          {cur.length > 0 && <button className="btn ghost sm" onClick={() => setSel([])}>ניקוי</button>}
        </div>
        <div className="vt-chips" style={{ maxHeight: 220, overflowY: 'auto' }}>
          {list.map((m) => <button key={m} className={cur.includes(m) ? 'on' : ''} onClick={() => toggle(m)}>{cur.includes(m) ? `${cur.indexOf(m) + 1}. ` : ''}{m}</button>)}
        </div>
        <div className="mt" style={{ marginTop: 6, fontSize: 12 }}>טיפ: מודלים עם מספר קטן (8b–70b) עונים מהר. ענקיים (400b ומעלה) איטיים. אחרי שמירה - ▶ הרצה כדי להשוות.</div>
      </div>
    </details>
  );
}

// השוואת מנועים: אותן שאלות אמיתיות מהקו, Gemini מול Mistral, זו לצד זו
function AiCompare({ api, notify }) {
  const [qs, setQs] = useState(null);
  const [mistral, setMistral] = useState(false);
  const [res, setRes] = useState({});
  const [running, setRunning] = useState(false);
  const [vote, setVote] = useState({});
  const load = async () => { try { const r = await api('ai/questions'); setQs(r.questions); setMistral(r.mistral); } catch (e) { notify(e.message, 'err'); } };
  useEffect(() => { load(); }, []);
  const run = async () => {
    setRunning(true); setRes({}); setVote({});
    for (const q of qs || []) {
      try { const r = await api('ai/compare', { method: 'POST', body: { q } }); setRes((o) => ({ ...o, [q]: r })); }
      catch (e) { setRes((o) => ({ ...o, [q]: { engines: [{ label: 'שגיאה', error: e.message }] } })); }
      await new Promise((r) => setTimeout(r, 1200)); // Mistral בחינם: בקשה בשנייה
    }
    setRunning(false);
  };
  const score = Object.values(vote).reduce((a, v) => ({ ...a, [v]: (a[v] || 0) + 1 }), {});
  const labels = [...new Set(Object.values(res).flatMap((r) => (r.engines || []).map((x) => x.label)))];
  const Cell = ({ x }) => !x ? <span className="mt">…</span> : x.error ? <span className="tag bad" style={{ whiteSpace: 'normal' }}>{x.error}</span> : (
    <div><div style={{ fontSize: 13.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{x.text}</div><div className="mt" style={{ marginTop: 4 }}>{(x.ms / 1000).toFixed(1)} שנ'</div></div>);
  return (
    <div className="card glass" style={{ marginBottom: 16 }}>
      <div className="ch"><div><h3>⚖️ השוואת מנועים</h3>
        <p>{mistral ? `${qs?.length || 0} שאלות אמיתיות מהקו (14 ימים אחרונים). בחרו בכל שורה איזו תשובה טובה יותר` : 'אין עוד מנוע להשוואה — הוסיפו GITHUB_MODELS_TOKEN ב-Vercel ועשו Redeploy'}</p></div>
        <button className="btn sm" disabled={running || !qs?.length} onClick={run}>{running ? <span className="spin" /> : '▶ הרצה'}</button></div>
      <NvidiaPicker api={api} notify={notify} />
      {Object.keys(vote).length > 0 && <div className="vt-chips" style={{ marginBottom: 10 }}>{labels.map((l) => <button key={l} className="on">{l} {score[l] || 0}</button>)}<button>שוויון {score.t || 0}</button></div>}
      {Object.keys(res).length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 700, overflowY: 'auto' }}>
          {(qs || []).filter((q) => res[q]).map((q) => (
            <div key={q} style={{ background: 'var(--panel2)', borderRadius: 14, padding: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>❓ {q}</div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.max(1, (res[q].engines || []).length)},1fr)`, gap: 10 }}>
                {(res[q].engines || []).map((x) => [x.label, x.label, x]).map(([k, l, x]) => (
                  <div key={k} onClick={() => setVote((v) => ({ ...v, [q]: k }))} style={{ cursor: 'pointer', padding: 10, borderRadius: 12, border: vote[q] === k ? '1.5px solid var(--a1)' : '1px solid var(--line)' }}>
                    <b>{l}</b>{vote[q] === k && ' ✓'}<div style={{ marginTop: 6 }}><Cell x={x} /></div></div>))}
              </div>
              <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setVote((v) => ({ ...v, [q]: 't' }))}>שתיהן דומות</button>
            </div>))}
        </div>)}
    </div>
  );
}

// ---------- קו השירים (שרת נפרד, דרך תיווך בשרת שלנו) ----------
function SongsLine({ api, notify }) {
  const [sub, setSub] = useState('overview');
  const [ov, reloadOv, errOv] = useLoad(() => api('songs/overview'), [api]);
  return (
    <>
      <Head title="קו השירים" sub="ניהול קו השירים: סיכום, מספרים מורשים וספריית השירים" right={<button className="btn ghost sm" onClick={reloadOv}>רענון</button>} />
      <div className="vt-tabs">{[['overview', 'סיכום'], ['phones', 'מספרים מורשים'], ['songs', 'ספריית שירים']].map(([k, l]) => <button key={k} className={sub === k ? 'on' : ''} onClick={() => setSub(k)}>{l}</button>)}</div>
      {errOv ? <div className="card glass"><Empty icon="🎵" text={errOv} /></div> : !ov ? <Loading /> : (
        <>
          {sub === 'overview' && (
            <>
              <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))' }}>
                <div className="kp glass"><div className="kh">שירים בספרייה</div><div className="kv"><CountUp v={ov.songs || 0} /></div></div>
                <div className="kp glass"><div className="kh">השמעות היום</div><div className="kv"><CountUp v={ov.plays_today || 0} /></div></div>
                <div className="kp glass"><div className="kh">משתמשים</div><div className="kv"><CountUp v={ov.users || 0} /></div></div>
                <div className="kp glass"><div className="kh">מספרים מורשים</div><div className="kv"><CountUp v={ov.phones || 0} /></div></div>
                <div className="kp glass"><div className="kh">שימוש החודש</div><div className="kv" style={{ fontSize: 22 }}>{typeof ov.usage_month === 'object' ? Object.values(ov.usage_month || {}).reduce((a, x) => a + (Number(x) || 0), 0) : (ov.usage_month ?? '—')}</div></div>
              </div>
              {ov.settings && (
                <div className="card glass">
                  <div className="ch"><div><h3>⚙️ הגדרות</h3><p>מוגדרות בשרת של קו השירים</p></div></div>
                  <div className="rows">
                    <div className="row"><div className="nm">שלוחת השירים</div><div className="mt">{ov.settings.folder || '—'}</div></div>
                    <div className="row"><div className="nm">אורך שיר מקסימלי</div><div className="mt">{ov.settings.max_duration_sec ? `${Math.round(ov.settings.max_duration_sec / 60)} דקות` : '—'}</div></div>
                    <div className="row"><div className="nm">עודכן</div><div className="mt">{ov.time ? timeAgo(new Date(ov.time * 1000)) : '—'}</div></div>
                  </div>
                </div>)}
            </>)}
          {sub === 'phones' && <SongsPhones api={api} notify={notify} />}
          {sub === 'songs' && <SongsLibrary api={api} />}
        </>
      )}
    </>
  );
}
function SongsPhones({ api, notify }) {
  const [d, reload, err] = useLoad(() => api('songs/phones'), [api]);
  const [ph, setPh] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (body, msg) => {
    setBusy(true);
    try { await api('songs/phones', { method: 'POST', body }); notify(msg); reload(); } catch (e) { notify(e.message, 'err'); }
    setBusy(false);
  };
  const list = d?.phones || [];
  return (
    <div className="card glass">
      <div className="ch"><div><h3>📱 מספרים מורשים</h3><p>רק מספרים ברשימה יכולים להשתמש בקו. מגבלה 0 = בלי הגבלה</p></div></div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <input className="inp" style={{ maxWidth: 260, direction: 'ltr', textAlign: 'right' }} inputMode="tel" value={ph} onChange={(e) => setPh(e.target.value)} placeholder="מספר טלפון, למשל 0501234567" />
        <button className="btn sm" disabled={busy || !ph.trim()} onClick={() => act({ action: 'add', phone: ph }, 'המספר נוסף').then(() => setPh(''))}>הוספה</button>
      </div>
      {err ? <Empty text={err} /> : !d ? <Loading /> : !list.length ? <Empty icon="📱" text="אין מספרים" /> : (
        <div className="rows">
          {list.map((x) => (
            <div className="row" key={x.phone}>
              <div className="av">{x.admin ? '👑' : '📞'}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="nm" style={{ direction: 'ltr', textAlign: 'right' }}>{fmtPhone(x.phone)} {x.admin && <span className="tag warn">מנהל</span>}</div>
                <div className="mt">{x.plays_today} השמעות היום · {x.history} שירים בהיסטוריה{x.limit ? ` · מגבלה ${x.limit} ביום` : ''}</div>
              </div>
              {!x.admin && (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <select className="inp" style={{ width: 'auto', padding: '6px 8px', fontSize: 12.5 }} value={x.limit || 0} disabled={busy}
                    onChange={(e) => act({ action: 'limit', phone: x.phone, limit: Number(e.target.value) }, 'המגבלה עודכנה')}>
                    {[0, 5, 10, 20, 30, 50, 100].map((n) => <option key={n} value={n}>{n ? `${n} ביום` : 'בלי מגבלה'}</option>)}
                  </select>
                  <button className="btn danger sm" disabled={busy} onClick={() => confirm(`להסיר את ${x.phone}?`) && act({ action: 'remove', phone: x.phone }, 'המספר הוסר')}>הסרה</button>
                </div>)}
            </div>))}
        </div>)}
    </div>
  );
}
// נגן הקלטה של שאלה (באותו סגנון כמו השירים)
// נגן להקלטת השאלה של המתקשר - בתוך הבועה, מתחת לטקסט
const REC_CSS = `.recp{display:flex;align-items:center;gap:10px;margin-top:9px;padding:7px 10px 7px 12px;border-radius:12px;background:color-mix(in srgb,currentColor 9%,transparent);border:1px solid color-mix(in srgb,currentColor 14%,transparent);max-width:100%;box-sizing:border-box}
.recp button{flex:0 0 auto;width:32px;height:32px;border-radius:50%;border:0;cursor:pointer;display:grid;place-items:center;background:var(--grad);color:#fff;font-size:12px;box-shadow:0 4px 14px color-mix(in srgb,var(--a1) 40%,transparent)}
.bub.a .recp button{background:#fff;color:var(--a1)}
.recp .bar{flex:1;min-width:60px;height:5px;border-radius:5px;background:color-mix(in srgb,currentColor 18%,transparent);position:relative;cursor:pointer;overflow:hidden}
.recp .bar i{position:absolute;inset-block:0;inset-inline-start:0;border-radius:5px;background:currentColor;opacity:.8}
.recp .tm{flex:0 0 auto;font-size:11.5px;opacity:.75;font-variant-numeric:tabular-nums;min-width:74px;text-align:end}
.recp .lb{flex:0 0 auto;font-size:11.5px;opacity:.75}`;
function RecPlay({ api, id, src, label }) {
  const [state, setState] = useState('idle'); // idle / loading / playing / paused / error
  const [err, setErr] = useState('');
  const [t, setT] = useState({ cur: 0, dur: 0 });
  const a = useRef(null);
  useEffect(() => () => { if (a.current) { a.current.pause(); URL.revokeObjectURL(a.current.src); } }, []);
  const fmt = (x) => (Number.isFinite(x) ? `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}` : '0:00');
  const toggle = async () => {
    if (a.current) { a.current.paused ? a.current.play() : a.current.pause(); return; }
    setState('loading'); setErr('');
    try {
      const b = await api(src || `users/audio?id=${id}`, { raw: true });
      const el = new Audio(URL.createObjectURL(b));
      el.onplay = () => setState('playing'); el.onpause = () => setState('paused'); el.onended = () => { setState('paused'); el.currentTime = 0; };
      el.ontimeupdate = () => setT({ cur: el.currentTime, dur: el.duration });
      el.onloadedmetadata = () => setT({ cur: 0, dur: el.duration });
      a.current = el; await el.play();
    } catch (e) { setErr(e.message || 'ההקלטה לא נמצאה'); setState('error'); }
  };
  const seek = (e) => {
    if (!a.current || !t.dur) return;
    const r = e.currentTarget.getBoundingClientRect();
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    const frac = Math.min(1, Math.max(0, rtl ? (r.right - e.clientX) / r.width : (e.clientX - r.left) / r.width));
    a.current.currentTime = frac * t.dur;
  };
  return (
    <div className="recp" onClick={(e) => e.stopPropagation()}>
      <style>{REC_CSS}</style>
      <button onClick={toggle} title={state === 'playing' ? 'השהיה' : 'השמעת ההקלטה'} disabled={state === 'loading'}>
        {state === 'loading' ? <span className="spin" style={{ width: 13, height: 13 }} /> : state === 'playing' ? '❚❚' : '▶'}
      </button>
      {state === 'error' ? <span className="lb" style={{ whiteSpace: 'normal' }}>⚠️ {err}</span> : state === 'idle' ? (
        <span className="lb">{label || '🎙️ ההקלטה המקורית של השאלה'}</span>
      ) : (
        <>
          <div className="bar" onClick={seek}><i style={{ width: `${t.dur ? (t.cur / t.dur) * 100 : 0}%` }} /></div>
          <span className="tm">{fmt(t.cur)} / {fmt(t.dur)}</span>
        </>)}
    </div>
  );
}
// נגן שיר אחד: טוען את הקובץ רק כשלוחצים ▶
function SongPlay({ api, file, now, setNow, src }) {
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');
  const open = now === file;
  const go = async () => {
    if (open) { setNow(null); return; }
    setNow(file); setErr('');
    if (url) return;
    setBusy(true);
    try { const b = await api(src || `songs/audio?file=${file}`, { raw: true }); setUrl(URL.createObjectURL(b)); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <>
      <button className="btn ghost sm" onClick={go} disabled={file == null} title="השמעה">{busy ? <span className="spin" /> : open ? '■' : '▶'}</button>
      {open && (url || err) && (
        <div style={{ flexBasis: '100%', marginTop: 8 }}>
          {err ? <span className="tag bad" style={{ whiteSpace: 'normal' }}>{err}</span> : <audio src={url} controls autoPlay style={{ width: '100%', height: 36 }} />}
        </div>)}
    </>
  );
}
function SongsLibrary({ api }) {
  const [now, setNow] = useState(null);
  const [q, setQ] = useState('');
  const [qq, setQq] = useState('');
  useEffect(() => { const t = setTimeout(() => setQq(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const [d, , err] = useLoad(() => api(`songs/songs?limit=200${qq ? '&q=' + encodeURIComponent(qq) : ''}`), [api, qq]);
  return (
    <div className="grid cols" style={{ alignItems: 'start' }}>
      <div className="card glass">
        <div className="ch"><div><h3>🎵 הספרייה</h3><p>{d ? `${d.total} שירים · מהחדש לישן` : ''}</p></div>
          <input className="inp" style={{ width: 220, padding: '7px 12px' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש שיר" /></div>
        {err ? <Empty text={err} /> : !d ? <Loading /> : !d.songs?.length ? <Empty icon="🎵" text="לא נמצאו שירים" /> : (
          <div className="rows" style={{ maxHeight: 620, overflowY: 'auto' }}>
            {d.songs.map((x) => (
              <div className="row" key={x.id} style={{ flexWrap: 'wrap' }}>
                <SongPlay api={api} file={x.file} now={now} setNow={setNow} />
                <div style={{ flex: 1, minWidth: 0 }}><div className="nm" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.title || x.id}</div>
                  <div className="mt">{x.added ? timeAgo(new Date(x.added * 1000)) : ''}{x.file != null ? ` · קובץ ${x.file}` : ''}</div></div>
                <div className="end">{x.listens} האזנות</div>
              </div>))}
          </div>)}
      </div>
      <div className="card glass">
        <div className="ch"><div><h3>🏆 הכי מושמעים</h3></div></div>
        {!d ? <Loading /> : !(d.top || []).length ? <Empty text="אין עדיין נתונים" /> : d.top.map((x, i) => (
          <div key={x.id} style={{ marginBottom: 9 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4, gap: 8 }}><b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i + 1}. {x.title}</b><span className="mt">{x.listens}</span></div>
            <div className="meter" style={{ marginTop: 0 }}><i style={{ width: `${(x.listens / Math.max(1, d.top[0].listens)) * 100}%` }} /></div>
          </div>))}
      </div>
    </div>
  );
}

function System({ api, notify, pulse }) {
  const [e, reloadE, errE] = useLoad(() => api('errors'), [api]);
  const [u, reloadU] = useLoad(() => api('usage'), [api]);
  const [cl, reloadC] = useLoad(() => api('cleanup'), [api]);
  const [cleaning, setCleaning] = useState(false);
  const [cat, setCat] = useState('all');
  const [eq, setEq] = useState('');
  const [group, setGroup] = useState(true);
  const [openE, setOpenE] = useState(null);
  const [fq, setFq] = useState('');
  const [view, setView] = useState('errors');
  const [allowD, reloadA] = useLoad(() => api('filter/allow'), [api]);
  const [marked, setMarked] = useState({});
  const now0 = Date.now();
  const markWrong = async (x, i) => {
    try {
      const r = await api('filter/allow', { method: 'POST', body: { message: x.message } });
      setMarked((m) => ({ ...m, [i]: true }));
      notify(`נשמר: "${r.q.slice(0, 40)}" — שאלות כאלה יעברו מעכשיו${r.unstruck ? ', והפסילה של היום בוטלה' : ''}`);
      reloadA();
    } catch (ex) { notify(ex.message, 'err'); }
  };
  const unAllow = async (q) => { try { await api('filter/allow', { method: 'POST', body: { remove: q } }); notify('הוסר מהרשימה'); reloadA(); } catch (ex) { notify(ex.message, 'err'); } };
  const runClean = async () => {
    setCleaning(true);
    try { await api('cleanup/run', { method: 'POST' }); notify('הניקוי הסתיים'); reloadC(); } catch (ex) { notify(ex.message, 'err'); }
    setCleaning(false);
  };
  const clear = async () => {
    if (!confirm('לנקות את כל יומן השגיאות?')) return;
    try { await api('errors', { method: 'DELETE' }); notify('היומן נוקה'); reloadE(); } catch (ex) { notify(ex.message, 'err'); }
  };
  const catOf = (x) => x.source.split(':')[0];
  const NOT_ERR = new Set(['filter', 'filter-ok', 'reminder-sent']);
  const errs = (e?.errors || []).filter((x) => !NOT_ERR.has(catOf(x)));
  const flAll = (e?.errors || []).filter((x) => catOf(x) === 'filter' || catOf(x) === 'filter-ok').sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const fl = flAll.filter((x) => catOf(x) === 'filter');
  const freed24 = flAll.filter((x) => catOf(x) === 'filter-ok' && now0 - new Date(x.created_at) < 864e5).length;
  const now = Date.now();
  const e24 = errs.filter((x) => now - new Date(x.created_at) < 864e5);
  const cats = {};
  e24.forEach((x) => { const c = catOf(x); cats[c] = (cats[c] || 0) + 1; });
  const catList = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const hours = Array(24).fill(0);
  e24.forEach((x) => { const h = Math.floor((now - new Date(x.created_at)) / 36e5); if (h < 24) hours[23 - h]++; });
  const shown = errs.filter((x) => (cat === 'all' || catOf(x) === cat) && (!eq || (x.message + x.source).toLowerCase().includes(eq.toLowerCase())));
  const rows = [];
  if (group) {
    const m = new Map();
    for (const x of shown) { const k = catOf(x) + '|' + x.message.split('\n')[0].replace(/\d{3,}/g, '#').slice(0, 120); const g = m.get(k); if (g) g.n++; else { const r = { ...x, n: 1, k }; m.set(k, r); rows.push(r); } }
  } else shown.forEach((x, i) => rows.push({ ...x, n: 1, k: i }));
  const usage = u?.usage || [];
  const totalReq = usage.reduce((a, x) => a + x.count, 0);
  const tts = u?.tts;
  const ttsUsed = tts?.chars ? tts.chars.reduce((a, c) => a + (c || 0), 0) : 0;
  const ttsCap = tts?.free ? tts.free * Math.max(1, tts.chars?.length || 1) : 0;
  const health = e24.length === 0 ? ['מצוין', 'ok'] : e24.length < 10 ? ['תקין', 'ok'] : e24.length < 40 ? ['דורש תשומת לב', 'warn'] : ['בעייתי', 'bad'];
  const st = pulse?.status || {};
  const fl24 = fl.filter((x) => now - new Date(x.created_at) < 864e5);
  const flHours = Array(24).fill(0);
  fl24.forEach((x) => { const h = Math.floor((now - new Date(x.created_at)) / 36e5); if (h < 24) flHours[23 - h]++; });
  const flShown = flAll.filter((x) => !fq || x.message.includes(fq));
  const flPeople = new Set(fl24.map((x) => (x.message.match(/0\d{8,9}/) || [''])[0]).filter(Boolean)).size;
  return (
    <>
      <Head title="בריאות המערכת" sub="שגיאות, ספקי AI, מכסות ותחזוקה — הכל במקום אחד" right={<button className="btn ghost sm" onClick={() => { reloadE(); reloadU(); reloadC(); }}>רענון</button>} />
      <div className="vt-tabs">{[['errors', `⚠️ תקלות במערכת${e ? ` · ${errs.filter((x) => now - new Date(x.created_at) < 864e5).length}` : ''}`], ['filter', `🛡️ סינון תכנים${e ? ` · ${fl24.length}` : ''}`]].map(([k, l]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}</div>
      {view === 'filter' ? (
        <>
          <div className="kgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))' }}>
            <div className="kp glass"><div className="kh">נחסמו ב-24 שעות</div><div className="kv"><CountUp v={fl24.length} /></div><div className="kd">שאלות או תשובות שלא עברו</div></div>
            <div className="kp glass"><div className="kh">שוחררו ב-24 שעות</div><div className="kv" style={{ color: 'var(--ok)' }}><CountUp v={freed24} /></div><div className="kd">חוות דעת שנייה / ניסיון חוזר הצילו אותן</div></div>
            <div className="kp glass"><div className="kh">מתקשרים שנחסמו</div><div className="kv"><CountUp v={flPeople} /></div><div className="kd">ביממה האחרונה</div></div>
            <div className="kp glass"><div className="kh">מאושרות ידנית</div><div className="kv"><CountUp v={(allowD?.allow || []).length} /></div><div className="kd">שאלות שסימנת כחסימה שגויה</div></div>
          </div>
          <div className="card glass" style={{ marginBottom: 16 }}>
            <div className="ch"><div><h3>🧠 איך הסינון נמנע מטעויות</h3><p>שלוש שכבות הגנה מפני חסימה של שאלה תמימה</p></div></div>
            <div className="mt" style={{ lineHeight: 1.9 }}>
              1. <b>חוות דעת שנייה</b> — כשהבדיקה החכמה רוצה לחסום, מסווג אחר בודק שוב. חוסמים רק אם שניהם מסכימים.<br />
              2. <b>ניסיון חוזר</b> — אם ה-AI סירב לענות אבל הבדיקה החכמה אישרה את השאלה, בוטי מנסה לענות שוב.<br />
              3. <b>חסימה שגויה</b> — ביומן למטה, ליד כל חסימה יש כפתור. השאלה נשמרת כדוגמה מותרת (עד 40), שאלות דומות יעברו מעכשיו, והפסילה של המתקשר מהיום מתבטלת.
            </div>
            {(allowD?.allow || []).length > 0 && (
              <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {[...allowD.allow].reverse().map((q) => (
                  <span key={q} className="tag" style={{ color: 'var(--ok)', borderColor: 'var(--ok)', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    ✓ {q.slice(0, 60)}<a style={{ cursor: 'pointer', opacity: 0.7 }} title="הסרה מהרשימה" onClick={() => confirm('להסיר מרשימת השאלות המאושרות?') && unAllow(q)}>✕</a>
                  </span>))}
              </div>)}
          </div>
          <div className="card glass" style={{ marginBottom: 16 }}>
            <div className="ch"><div><h3>חסימות לפי שעה</h3><p>24 השעות האחרונות · הימני = עכשיו</p></div></div>
            <MiniBars data={flHours} labels={flHours.map((_, i) => (i === 23 ? 'עכשיו' : `-${23 - i}`))} every={4} />
          </div>
          <div className="card glass" style={{ marginBottom: 16 }}>
            <div className="ch"><div><h3>🛡️ יומן סינון תכנים</h3><p>{flShown.length} חסימות · לחיצה פותחת את הפירוט המלא</p></div>
              <input className="inp" style={{ maxWidth: 240 }} value={fq} onChange={(ev) => setFq(ev.target.value)} placeholder="חיפוש לפי טלפון או מילה" /></div>
            {errE ? <Empty text={errE} /> : !e ? <Loading /> : !flShown.length ? <Empty icon="🛡️" text="אין חסימות" /> : (
              <div className="rows" style={{ maxHeight: 560, overflowY: 'auto' }}>
                {flShown.map((x, i) => (
                  <div className="row" key={i} style={{ alignItems: 'flex-start', cursor: 'pointer', opacity: marked[i] ? 0.55 : 1 }} onClick={() => setOpenE(openE === 'f' + i ? null : 'f' + i)}>
                    {catOf(x) === 'filter-ok'
                      ? <span className="tag" style={{ flex: '0 0 auto', color: 'var(--ok)', borderColor: 'var(--ok)' }}>✓ שוחרר</span>
                      : <span className="tag warn" style={{ flex: '0 0 auto' }}>{x.message.startsWith('בדיקה חכמה') ? 'בדיקה חכמה' : x.message.startsWith('ה-AI סירב') ? 'ה-AI סירב' : x.message.includes('תשובה נחסמה') ? 'תשובה נחסמה' : 'מילה חסומה'}</span>}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="mt" style={{ color: 'var(--txt)', fontSize: 13, wordBreak: 'break-word', whiteSpace: openE === 'f' + i ? 'pre-wrap' : 'normal' }}>{openE === 'f' + i ? fltHe(x.message) : fltHe(x.message.split('\n')[0]).slice(0, 180)}</div>
                      <div className="mt">{timeAgo(x.created_at)}</div>
                    </div>
                    {catOf(x) === 'filter' && (
                      <button className="btn ghost sm" style={{ flex: '0 0 auto' }} disabled={marked[i]} onClick={(ev) => { ev.stopPropagation(); markWrong(x, i); }}>
                        {marked[i] ? '✓ סומן' : 'חסימה שגויה'}
                      </button>)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : <>
      <div className="kgrid">
        <div className="kp glass"><div className="kh"><span>מצב כללי</span></div><div className="kv" style={{ fontSize: 26 }}><span className={`tag ${health[1]}`} style={{ fontSize: 16, padding: '6px 14px' }}>{health[0]}</span></div><div className="kd">לפי התקלות ביממה (בלי סינון תכנים)</div></div>
        <div className="kp glass"><div className="kh"><span>תקלות 24 שעות</span></div><div className="kv"><CountUp v={e24.length} /></div><div className="kd">{catList.length} סוגים שונים</div></div>
        <div className="kp glass"><div className="kh"><span>השכיחה ביותר</span></div><div className="kv" style={{ fontSize: 20 }}>{catList[0] ? (SRC[catList[0][0]] || catList[0][0]) : '—'}</div><div className="kd">{catList[0] ? `${catList[0][1]} פעמים` : 'אין'}</div></div>
        <div className="kp glass"><div className="kh"><span>בקשות AI היום</span></div><div className="kv"><CountUp v={totalReq} /></div><div className="kd">{new Set(usage.map((x) => x.provider)).size} ספקים פעילים</div></div>
        <div className="kp glass"><div className="kh"><span>מפתחות</span></div><div className="kv">{(u?.groq || 0) + (u?.geminiKeys || 0)}</div><div className="kd">Groq {u?.groq || 0} · Gemini {u?.geminiKeys || 0}</div></div>
        <div className="kp glass"><div className="kh"><span>קול Chirp החודש</span></div><div className="kv" style={{ fontSize: 22 }}>{ttsCap ? `${Math.round((ttsUsed / ttsCap) * 100)}%` : '—'}</div>
          <div className="meter" style={{ marginTop: 8 }}><i style={{ width: `${ttsCap ? Math.min(100, (ttsUsed / ttsCap) * 100) : 0}%` }} /></div></div>
      </div>
      <div className="grid cols" style={{ marginBottom: 16 }}>
        <div className="card glass">
          <div className="ch"><div><h3>שגיאות לפי שעה</h3><p>24 השעות האחרונות · הימני = עכשיו</p></div></div>
          <MiniBars data={hours} labels={hours.map((_, i) => (i === 23 ? 'עכשיו' : `-${23 - i}`))} every={4} />
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>התפלגות לפי סוג</h3><p>לחיצה מסננת את היומן</p></div></div>
          {!catList.length ? <Empty icon="✓" text="אין שגיאות ביממה האחרונה" /> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              {catList.slice(0, 8).map(([c, n]) => (
                <div key={c} style={{ cursor: 'pointer', opacity: cat === 'all' || cat === c ? 1 : 0.45 }} onClick={() => setCat(cat === c ? 'all' : c)}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><b>{SRC[c] || c}</b><span className="mt">{n}</span></div>
                  <div className="meter"><i style={{ width: `${(n / catList[0][1]) * 100}%` }} /></div>
                </div>))}
            </div>)}
        </div>
      </div>
      <div className="card glass" style={{ marginBottom: 16 }}>
        <div className="ch"><div><h3>יומן תקלות</h3><p>{rows.length} רשומות מוצגות{group ? ' · כפילויות מקובצות' : ''} · לחיצה פותחת את ההודעה המלאה</p></div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className={`btn sm ${group ? '' : 'ghost'}`} onClick={() => setGroup(!group)}>קיבוץ כפילויות</button>
            {errs.length ? <button className="btn danger sm" onClick={clear}>ניקוי היומן</button> : null}</div></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <input className="inp" style={{ maxWidth: 280 }} value={eq} onChange={(ev) => setEq(ev.target.value)} placeholder="חיפוש בטקסט השגיאה" />
          <div className="vt-chips" style={{ margin: 0 }}>
            <button className={cat === 'all' ? 'on' : ''} onClick={() => setCat('all')}>הכל <span style={{ opacity: 0.6 }}>{errs.length}</span></button>
            {catList.map(([c, n]) => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{SRC[c] || c} <span style={{ opacity: 0.6 }}>{n}</span></button>)}
          </div>
        </div>
        {errE ? <Empty text={errE} /> : !e ? <Loading /> : !rows.length ? <Empty icon="✓" text={errs.length ? 'אין תוצאות לסינון הזה' : 'אין שגיאות — הכל תקין'} /> : (
          <div className="rows" style={{ maxHeight: 520, overflowY: 'auto' }}>
            {rows.map((x) => (
              <div className="row" key={x.k} style={{ alignItems: 'flex-start', cursor: 'pointer' }} onClick={() => setOpenE(openE === x.k ? null : x.k)}>
                <span className="tag bad" style={{ flex: '0 0 auto' }}>{SRC[catOf(x)] || x.source}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="mt" style={{ color: 'var(--txt)', fontSize: 13, wordBreak: 'break-word', whiteSpace: openE === x.k ? 'pre-wrap' : 'normal' }}>{openE === x.k ? x.message : x.message.split('\n')[0].slice(0, 180)}</div>
                  <div className="mt">{timeAgo(x.created_at)}{x.source.includes(':') ? ` · ${x.source}` : ''}</div>
                </div>
                {x.n > 1 && <span className="tag warn" style={{ flex: '0 0 auto' }}>×{x.n}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
      </>}
      <div className="grid cols" style={{ marginBottom: 16 }}>
        <div className="card glass">
          <div className="ch"><div><h3>מנועי AI היום</h3><p>חלוקת הבקשות בין הספקים בכל משימה</p></div></div>
          {!u ? <Loading /> : <UsageBars usage={usage.map((x) => ({ ...x, n: x.n ?? x.count, kind: ({ tts: 'תמלול', answer: 'תשובות', search: 'חיפוש' })[x.kind] || x.kind }))} />}
        </div>
        <div className="card glass">
          <div className="ch"><div><h3>מכסות ושירותים</h3><p>מצב כל שירות ברקע</p></div></div>
          <div className="sttiles" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 10 }}>
            <StTile k="🔑 מפתחות Groq" v={u?.groq ?? '—'} m="מתחלפים אוטומטית בעומס" />
            <StTile k="🔑 מפתחות Gemini" v={u?.geminiKeys ?? '—'} m="גיבוי לתשובות וסינון" />
            <StTile k="🔊 Chirp החודש" v={tts?.chars ? `${Math.round(ttsUsed / 1000)}K` : '—'} m={ttsCap ? `מתוך ${Math.round(ttsCap / 1000)}K חינם` : 'לא מחובר'} />
            <StTile k="⏰ תזכורות" v={st.reminders?.active ?? "—"} m={`פעילות · ${st.reminders?.sent24 || 0} צינתוקים ביממה`} />
            {tts?.credit?.on && <StTile k="💳 קרדיט Google" v={`${tts.credit.spentUsd.toFixed(2)}$`} m={`מתוך ${tts.credit.capUsd}$`} />}
            <StTile k="🧹 ניקוי אחרון" v={cl?.last ? timeAgo(cl.last.at) : '—'} m={cl?.last ? `${cl.last.seconds} שניות` : 'עוד לא רץ'} />
          </div>
        </div>
      </div>
      <AiCompare api={api} notify={notify} />
      {!isViewer() && <ViewLinks api={api} notify={notify} />}
      <div className="card glass" style={{ marginTop: 16 }}>
        <div className="ch"><div><h3>ניקוי אוטומטי</h3>
          <p>רץ כל לילה: קבצי קול ישנים בימות, ושמירת 30 השיחות האחרונות של כל מתקשר</p></div>
          <button className="btn ghost sm" disabled={cleaning} onClick={runClean}>{cleaning ? <span className="spin" /> : 'הרץ עכשיו'}</button></div>
        {!cl ? <Loading /> : !cl.last ? <Empty icon="🧹" text="הניקוי עוד לא רץ" /> : (
          <div className="rows">
            <div className="row"><div className="nm">ריצה אחרונה</div><div className="mt">{timeAgo(cl.last.at)} · {cl.last.seconds} שניות</div></div>
            <div className="row"><div className="nm">תמלולים שנמחקו</div><div className="mt">{cl.last.db?.calls || 0} שיחות · {cl.last.db?.messages || 0} הודעות</div></div>
            {(cl.last.yemot || []).map((y) => (
              <div className="row" key={y.system}><div className="nm">קבצי קול · מערכת {y.system}</div>
                <div className="mt">{y.error ? `שגיאה: ${y.error}` : `${y.deleted} נמחקו מתוך ${y.files}${y.left ? ` · ${y.left} יימחקו בריצה הבאה` : ''}`}</div></div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
