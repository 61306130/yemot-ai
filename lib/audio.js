// הגברה אוטומטית של הקלטה שקטה (WAV PCM 16 ביט) לפני תמלול. הקלטות טלפון הרבה פעמים חלשות מאוד,
// והמתמלל "לא שומע". בפורמט אחר - מחזירים כמו שהוא.
export function normalizeWav(buf) {
  try {
    if (!buf || buf.length < 64 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return buf;
    let off = 12, fmt = null, dataOff = -1, dataLen = 0;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') fmt = { tag: buf.readUInt16LE(off + 8), bits: buf.readUInt16LE(off + 22) };
      if (id === 'data') { dataOff = off + 8; dataLen = Math.min(len, buf.length - dataOff); break; }
      off += 8 + len + (len % 2);
    }
    if (!fmt || fmt.tag !== 1 || fmt.bits !== 16 || dataOff < 0) return buf;
    const n = Math.floor(dataLen / 2);
    if (n < 800) return buf;
    // שיא "אמיתי": האחוזון ה-99.9, כדי שקליק אחד לא יקבע את ההגברה
    const hist = new Uint32Array(65);
    for (let i = 0; i < n; i++) hist[Math.abs(buf.readInt16LE(dataOff + i * 2)) >> 9]++;
    let acc = 0, peakBin = 64;
    for (let b = 64; b >= 0; b--) { acc += hist[b]; if (acc > n * 0.001) { peakBin = b; break; } }
    const peak = (peakBin + 1) * 512;
    if (peak < 600) return buf; // כמעט שקט מוחלט - אין מה להגביר (רק רעש)
    const gain = Math.min(10, (0.85 * 32767) / peak);
    if (gain < 1.4) return buf;
    const out = Buffer.from(buf);
    for (let i = 0; i < n; i++) {
      const v = Math.round(buf.readInt16LE(dataOff + i * 2) * gain);
      out.writeInt16LE(Math.max(-32768, Math.min(32767, v)), dataOff + i * 2);
    }
    return out;
  } catch {
    return buf;
  }
}

// ניקוי הקלטת טלפון לפני זיהוי דיבור:
// 1. מסנן זמזום ורעש נמוך (מתחת ל-~120Hz)
// 2. חיתוך שקט בהתחלה ובסוף (על שקט Whisper "ממציא" משפטים), עם שוליים קטנים
// 3. דחיסה עדינה: הברות חלשות עולות, צעקות לא נחתכות
// 4. הגברה לווליום אחיד (normalizeWav)
export function cleanForStt(buf) {
  try {
    if (!buf || buf.length < 64 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return normalizeWav(buf);
    let off = 12, fmt = null, dataOff = -1, dataLen = 0;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') fmt = { tag: buf.readUInt16LE(off + 8), ch: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
      if (id === 'data') { dataOff = off + 8; dataLen = Math.min(len, buf.length - dataOff); break; }
      off += 8 + len + (len % 2);
    }
    if (!fmt || fmt.tag !== 1 || fmt.bits !== 16 || fmt.ch !== 1 || dataOff < 0) return normalizeWav(buf);
    const rate = fmt.rate || 8000;
    const n = Math.floor(dataLen / 2);
    if (n < rate * 0.3) return normalizeWav(buf);
    const x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(dataOff + i * 2);
    // 1. מסנן מעביר-גבוהים (RC מסדר ראשון, 120Hz)
    const rc = 1 / (2 * Math.PI * 120), dt = 1 / rate, a = rc / (rc + dt);
    let py = 0, px = x[0];
    for (let i = 0; i < n; i++) { const v = x[i]; py = a * (py + v - px); px = v; x[i] = py; }
    // 2. אנרגיה במסגרות של 20ms -> איפה מתחיל ונגמר הדיבור
    const fl = Math.max(1, Math.round(rate * 0.02)), frames = Math.floor(n / fl);
    const en = new Float32Array(frames);
    for (let f = 0; f < frames; f++) { let s = 0; for (let i = f * fl; i < (f + 1) * fl; i++) s += x[i] * x[i]; en[f] = Math.sqrt(s / fl); }
    const sorted = Array.from(en).sort((p, q) => p - q);
    const floor = sorted[Math.floor(frames * 0.1)] || 0, peak = sorted[Math.floor(frames * 0.98)] || 0;
    const thr = Math.max(floor * 2.5, floor + (peak - floor) * 0.08, 120);
    let s0 = 0, s1 = frames - 1;
    while (s0 < frames && en[s0] < thr) s0++;
    while (s1 > s0 && en[s1] < thr) s1--;
    if (s0 >= frames || peak < 200) return normalizeWav(buf); // אין דיבור ברור - לא נוגעים
    const pad = Math.round(0.3 / 0.02);
    const from = Math.max(0, (s0 - pad) * fl), to = Math.min(n, (s1 + 1 + pad) * fl);
    // 3. דחיסה עדינה (מעל הסף - יחס 1:2.5), עם מעקב מעטפת חלק
    const cth = Math.max(peak * 0.35, 800);
    let env = 0;
    const att = Math.exp(-1 / (rate * 0.005)), rel = Math.exp(-1 / (rate * 0.12));
    for (let i = from; i < to; i++) {
      const v = Math.abs(x[i]);
      env = v > env ? att * env + (1 - att) * v : rel * env + (1 - rel) * v;
      if (env > cth) x[i] *= (cth + (env - cth) / 2.5) / env;
    }
    const m = to - from;
    const out = Buffer.alloc(44 + m * 2);
    out.write('RIFF', 0); out.writeUInt32LE(36 + m * 2, 4); out.write('WAVE', 8);
    out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
    out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
    out.write('data', 36); out.writeUInt32LE(m * 2, 40);
    for (let i = 0; i < m; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[from + i]))), 44 + i * 2);
    return normalizeWav(out);
  } catch {
    return normalizeWav(buf);
  }
}
