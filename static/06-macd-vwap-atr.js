/* ---- MACD (own pane under the price chart) and volume ----
   MACD = EMA(fast) - EMA(slow), signal = EMA(MACD, sig), histogram = MACD - signal (TradingView colours).
   Doji: both the upper and the lower wick are longer than the body - on Heikin Ashi candles (default) or on
   normal candles. Every finished doji gets a dot on the MACD line. */
function macdCalc(ind) { return mtf(ind, macdNow); }
function macdNow(ind) {
  const src = ind.src === 'real' ? raw.map(r => r[4]) : ha.map(b => b.close);
  const f = ema(src, Math.max(1, ind.fast | 0)), sl = ema(src, Math.max(1, ind.slow | 0));
  const m = src.map((_, i) => f[i] - sl[i]);
  const first = m.findIndex(v => !isNaN(v));
  const sg = new Array(m.length).fill(NaN);
  if (first >= 0) ema(m.slice(first), Math.max(1, ind.sig | 0)).forEach((v, j) => { sg[first + j] = v; });
  return [m.map((v, i) => v - sg[i]), m, sg];
}
/* ---- VWAP: resets at each day start; bands = VWAP +/- k standard deviations (volume weighted) ----
   Typical price (H+L+C)/3 of real candles, weighted by MT5 tick volume (equal weights if no volume). Drawn per day
   with the same two-series trick as pivots so days don't join with a slanted line. */
function vwapCalc(ind) {
  const n = raw.length, A = dayAnchor(ind), nb = Math.max(0, Math.min(3, ind.bands | 0)), m = Number(ind.mult) || 1;
  const vw = new Array(n).fill(NaN), up = [], dn = [], day = new Array(n);
  for (let b = 0; b < nb; b++) { up.push(new Array(n).fill(NaN)); dn.push(new Array(n).fill(NaN)); }
  let d = -1, last = null, pv = 0, vv = 0, p2v = 0;
  ind.noVol = !raw.some(r => r[6] > 0);
  for (let i = 0; i < n; i++) {
    const r = raw[i], st = periodStart(r[5], 86400, A);
    if (st !== last) { last = st; d++; pv = vv = p2v = 0; }
    day[i] = d;
    // a candle without volume data (Fyers: still forming from live ticks) counts as the previous candle's volume
    const tp = (r[2] + r[3] + r[4]) / 3, v = ind.noVol ? 1 : r[6] == null ? (i && raw[i - 1][6] > 0 ? raw[i - 1][6] : 0) : (r[6] > 0 ? r[6] : 0);
    pv += tp * v; vv += v; p2v += tp * tp * v;
    if (vv > 0) {
      const mean = pv / vv, sd = Math.sqrt(Math.max(0, p2v / vv - mean * mean));
      vw[i] = mean;
      for (let b = 0; b < nb; b++) { up[b][i] = mean + (b + 1) * m * sd; dn[b][i] = mean - (b + 1) * m * sd; }
    }
  }
  ind.dayIdx = day;
  const lines = [vw];
  for (let b = 0; b < nb; b++) lines.push(up[b], dn[b]);
  return lines;
}
function lineColor(ind, j) { return ind.type === 'vwap' && j > 0 ? ind.cBand : ind.color; }
function runFill(ind, from) {                 // per-day lines: two series per line, transparent joins
  const n = raw.length, d = ind.dayIdx || [], L = ind.vals.length;
  if (!ind.series.length || !n) return;
  if (from > 0 && from < n && ind.runDay === d[n - 1] && d[from] === d[n - 1]) {      // live: same day
    const par = d[n - 1] % 2;
    for (let i = from; i < n; i++)
      for (let j = 0; j < L; j++) { const v = ind.vals[j][i]; if (!isNaN(v)) ind.series[j * 2 + par].update({ time: raw[i][0], value: v, color: lineColor(ind, j) }); }
    return;
  }
  const data = ind.series.map(() => []);
  let a = 0;
  for (let i = 1; i <= n; i++) {
    if (i < n && d[i] === d[a]) continue;
    const b = i - 1, par = d[a] % 2;
    for (let j = 0; j < L; j++) {
      const arr = data[j * 2 + par], vals = ind.vals[j], col = lineColor(ind, j);
      let f = a; while (f <= b && isNaN(vals[f])) f++;
      if (f > b) continue;
      const lastT = arr.length ? arr[arr.length - 1].time : -Infinity;
      if (f > 0 && raw[f - 1][0] > lastT) arr.push({ time: raw[f - 1][0], value: vals[f], color: PIVOT_CLEAR });
      for (let k = f; k <= b; k++) if (!isNaN(vals[k])) arr.push({ time: raw[k][0], value: vals[k], color: col });
      if (b + 1 < n) arr.push({ time: raw[b + 1][0], value: vals[b], color: PIVOT_CLEAR });
    }
    a = i;
  }
  ind.series.forEach((s, j) => s.setData(data[j]));
  ind.runDay = d[n - 1];
  const curPar = d[n - 1] % 2;
  ind.series.forEach((s, j) => s.applyOptions({ lastValueVisible: j % 2 === curPar && j < 2 }));
}
/* ---- ATR (own pane): true range smoothed (RMA = Wilder, like TradingView's default) ---- */
function atrCalc(ind) { return mtf(ind, atrNow); }
function atrNow(ind) {
  const n = raw.length, len = Math.max(1, ind.len | 0), tr = new Array(n);
  const B = i => ind.src === 'ha' ? ha[i] : { high: raw[i][2], low: raw[i][3], close: raw[i][4] };
  for (let i = 0; i < n; i++) {
    const b = B(i), pc = i ? B(i - 1).close : NaN;
    tr[i] = i ? Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc)) : b.high - b.low;
  }
  return [ind.smooth === 'sma' ? sma(tr, len) : ind.smooth === 'ema' ? ema(tr, len) : smma(tr, len)];
}
