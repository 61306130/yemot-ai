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
