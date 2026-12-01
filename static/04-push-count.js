/* ---------------- Push count: HH / HL pushes after price reclaims an SMMA, with a higher-timeframe colour bias ----------------
   rows: [time, o, h, l, c, realTime, volume]. LONG: the higher-timeframe candles are green, price closed below the reference SMMA
   (a dip), then breaks back above it AND above the top of the dip (push 1); after each higher low a break of the high before it is the
   next push (2, 3, 4 ...). SHORT is the mirror image. All inputs are plain parameters, so the chart and the scanner share this. */
function pushGroup(rows, T) {                 // higher candles from rows: c[k] = [o, h, l, c], idx[i] = candle of row i (-1 = first, partly loaded candle)
  const c = [], idx = new Array(rows.length); let last = null;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], st = htfStart(r[5], T);
    if (st !== last) { last = st; c.push([r[1], r[2], r[3], r[4]]); }
    else { const h = c[c.length - 1]; if (r[2] > h[1]) h[1] = r[2]; if (r[3] < h[2]) h[2] = r[3]; h[3] = r[4]; }
    idx[i] = c.length - 1;
  }
  if (rows.length && rows[0][5] > htfStart(rows[0][5], T)) { c.shift(); for (let i = 0; i < idx.length; i++) idx[i]--; }
  return { c, idx };
}
function pushIvSec(s) { const iv = s ? parseIv(s) : null; return iv && iv.kind === 'time' ? iv.n : 0; }
function pushBias(rows, o) {                  // per row: 1 = the last N higher candles are green, -1 = red, 0 = neither; null = no bias filter
  const T = pushIvSec(o.pIv); if (!T || !(Math.floor(o.pN) >= 1)) return null;          // no timeframe, or 0 candles = no bias filter
  const n = rows.length, out = new Int8Array(n), g = pushGroup(rows, T), c = g.c, m = c.length, N = Math.floor(o.pN), ha = o.pStyle !== 'real';
  const hao = new Array(m), hac = new Array(m), col = new Array(m);
  for (let k = 0; k < m; k++) {
    const [co, ch, cl, cc] = c[k];
    if (ha) { const ac = (co + ch + cl + cc) / 4, ao = k ? (hao[k - 1] + hac[k - 1]) / 2 : (co + cc) / 2; hao[k] = ao; hac[k] = ac; col[k] = ac > ao ? 1 : ac < ao ? -1 : 0; }
    else col[k] = cc > co ? 1 : cc < co ? -1 : 0;
  }
  let cur = -2, po = 0, ph = 0, pl = 0;
  for (let i = 0; i < n; i++) {
    const k = g.idx[i], r = rows[i]; if (k < 0) continue;
    if (k !== cur) { cur = k; po = r[1]; ph = r[2]; pl = r[3]; } else { if (r[2] > ph) ph = r[2]; if (r[3] < pl) pl = r[3]; }
    let up = true, dn = true, cnt = 0;
    if (o.pForm) {
      let fc;
      if (ha) { const ao = k ? (hao[k - 1] + hac[k - 1]) / 2 : (po + r[4]) / 2, ac = (po + ph + pl + r[4]) / 4; fc = ac > ao ? 1 : ac < ao ? -1 : 0; }
      else fc = r[4] > po ? 1 : r[4] < po ? -1 : 0;
      if (fc !== 1) up = false; if (fc !== -1) dn = false; cnt = 1;
    }
    for (let j = 1; cnt < N; j++, cnt++) {
      const kk = k - j; if (kk < 0) { up = dn = false; break; }
      if (col[kk] !== 1) up = false; if (col[kk] !== -1) dn = false;
    }
    out[i] = up ? 1 : dn ? -1 : 0;
  }
  return out;
}
function pushSmma(rows, o, tfChart) {         // the reference SMMA per row, from the chosen timeframe (closed higher candle unless live)
  const n = rows.length, len = Math.max(1, Math.floor(o.smLen) || 1), T = pushIvSec(o.sIv), ha = o.smSrc !== 'real';
  if (!T || T <= tfChart) return smma(ha ? scanHA(rows).c : rows.map(r => r[4]), len);
  const out = new Array(n).fill(NaN), g = pushGroup(rows, T), c = g.c, m = c.length;
  const src = new Array(m); let ao = 0, ac = 0;
  for (let k = 0; k < m; k++) {
    const [co, ch, cl, cc] = c[k];
    if (ha) { ac = (co + ch + cl + cc) / 4; ao = k ? (ao + src[k - 1]) / 2 : (co + cc) / 2; src[k] = ac; } else src[k] = cc;
  }
  const S = smma(src, len), live = o.smLive === 'live';
  let cur = -2, po = 0, ph = 0, pl = 0;
  for (let i = 0; i < n; i++) {
    const k = g.idx[i], r = rows[i]; if (k < 0) continue;
    if (k !== cur) { cur = k; po = r[1]; ph = r[2]; pl = r[3]; } else { if (r[2] > ph) ph = r[2]; if (r[3] < pl) pl = r[3]; }
    const prev = k - 1 >= 0 ? S[k - 1] : NaN;
    if (isNaN(prev)) continue;
    out[i] = live ? (prev * (len - 1) + (ha ? (po + ph + pl + r[4]) / 4 : r[4])) / len : prev;
  }
  return out;
}
