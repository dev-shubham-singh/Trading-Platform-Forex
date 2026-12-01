/* ---- Doji boxes for higher timeframes ----
   For every ticked timeframe (5m, 15m, 1h, ...) candles of that length are built from the chart's own bars (real
   prices), optionally turned into Heikin Ashi, and each doji (upper AND lower wick both longer than the body) is
   drawn as a box over the chart candles that make it up - only the last N per timeframe. The candle still forming
   is drawn dashed when it is a doji so far. */
function dojiTfs(ind) {
  const out = DOJI_TFS.filter(t => ind['on_' + t]).map(t => ({ iv: t, color: ind['c_' + t] }));
  if (ind.on_custom && ind.iv && !out.some(o => o.iv === ind.iv)) out.push({ iv: ind.iv, color: ind.c_custom });
  return out;
}
function hdojiCalc(ind) {
  const n = raw.length;
  ind.hd = []; ind.hdTf = [];
  for (const tf of dojiTfs(ind)) {
    const iv = parseIv(tf.iv), info = { iv: tf.iv, color: tf.color, all: [], warn: '' };
    ind.hdTf.push(info);
    if (!iv || iv.kind !== 'time') { info.warn = 'not a time length'; continue; }
    if (kind === 'time' && iv.n <= tfSec) { info.warn = 'must be longer than the chart interval'; continue; }
    const T = iv.n, per = [];
    for (let i = 0; i < n; i++) {
      const r = raw[i], st = periodStart(r[5], T, anchor), p = per[per.length - 1];
      if (!p || st > p.start) per.push({ start: st, a: i, b: i, o: r[1], h: r[2], l: r[3], c: r[4] });
      else { p.b = i; if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; p.c = r[4]; }
    }
    let hO = NaN, hC = NaN;
    per.forEach((p, k) => {
      const c = (p.o + p.h + p.l + p.c) / 4, o = isNaN(hO) ? (p.o + p.c) / 2 : (hO + hC) / 2;
      hO = o; hC = c;
      if (k === 0 && raw[0][5] > p.start) return;             // first candle only partly loaded
      const bar = ind.doji === 'candle' ? { open: p.o, high: p.h, low: p.l, close: p.c }
        : { open: o, close: c, high: Math.max(p.h, o, c), low: Math.min(p.l, o, c) };
      if (isDoji(bar)) info.all.push({ iv: tf.iv, color: tf.color, T, start: p.start, a: p.a, b: p.b, hi: bar.high, lo: bar.low,
                                       forming: k === per.length - 1 });
    });
    const done = info.all.filter(d => !d.forming), cur = info.all.find(d => d.forming);
    const keep = ind.last === 'all' ? done : done.slice(-Math.max(1, Number(ind.last) || 3));
    info.shown = keep.concat(cur && ind.forming ? [cur] : []);
    ind.hd.push(...info.shown);
  }
  ind.hd.sort((x, y) => y.T - x.T);                          // big timeframes first, small ones drawn on top
}
/* ---- Higher timeframe candles ----
   Builds candles of a longer timeframe (Heikin Ashi or normal) from the chart's own candles and draws each one as a
   box over the chart candles that make it up: a light box from its high to its low, and a stronger box inside from
   its open to its close. The length is either fixed (4h, 1d, 1w, 30d ...) or "chart x N" so it follows the chart
   interval (on a 15s chart, x2 = 30s candles). Closed candles never change; only the last one is still forming. */
function htfLen(ind) {                         // length of one higher candle in seconds, or null
  if (ind.mode === 'mult') return kind === 'time' ? tfSec * Math.max(1, Math.floor(Number(ind.nx)) || 1) : null;
  const iv = parseIv(ind.iv);
  return iv && iv.kind === 'time' ? iv.n : null;
}
function htfName(T) {
  return T % 604800 === 0 ? T / 604800 + 'w' : T % 86400 === 0 ? T / 86400 + 'd' : T % 3600 === 0 ? T / 3600 + 'h' : T % 60 === 0 ? T / 60 + 'm' : T + 's';
}
function htfStart(t, T) {                       // weeks start on Monday, not on the 1970 Thursday
  if (T % 604800 === 0) { const w = 345600 + anchor; return Math.floor((t - w) / T) * T + w; }
  return periodStart(t, T, anchor);
}
function htfCalc(ind) {
  ind.hd = []; ind.hWarn = ''; ind.hName = '';
  const n = raw.length, T = htfLen(ind);
  if (!n) return;
  if (!T) { ind.hWarn = ind.mode === 'mult' ? 'needs a time chart' : 'type a time length such as 4h, 1d, 1w or 30d'; return; }
  ind.hName = htfName(T);
  if (kind === 'time' && T < tfSec) { ind.hWarn = `${ind.hName} is shorter than the chart interval (${tf}); use ${tf} or longer`; return; }
  const per = [];
  for (let i = 0; i < n; i++) {
    const r = raw[i], st = htfStart(r[5], T), p = per[per.length - 1];
    if (!p || st > p.start) per.push({ start: st, a: i, b: i, o: r[1], h: r[2], l: r[3], c: r[4] });
    else { p.b = i; if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; p.c = r[4]; }
  }
  let hO = NaN, hC = NaN; const all = [];
  per.forEach((p, k) => {
    const c = (p.o + p.h + p.l + p.c) / 4, o = isNaN(hO) ? (p.o + p.c) / 2 : (hO + hC) / 2;
    hO = o; hC = c;
    if (k === 0 && raw[0][5] > p.start) return;                 // first candle only partly loaded
    const b = ind.style === 'candle' ? { open: p.o, high: p.h, low: p.l, close: p.c }
      : { open: o, close: c, high: Math.max(p.h, o, c), low: Math.min(p.l, o, c) };
    all.push({ start: p.start, a: p.a, b: p.b, o: b.open, c: b.close, hi: b.high, lo: b.low, up: b.close >= b.open, forming: k === per.length - 1 });
  });
  const pool = ind.forming ? all : all.filter(d => !d.forming), N = Math.floor(Number(ind.last));
  ind.hd = N > 0 ? pool.slice(-N) : pool;
}
/* ---- Heikin Ashi switch boxes ----
   A switch is a candle whose colour flips: green after red, or red after green (optionally only after at least
   N candles of the old colour). For each ticked timeframe its candles are built from the chart's bars (real
   prices, then Heikin Ashi unless "Normal" is chosen) and every switch candle is boxed over the chart candles
   that make it up - the last N per timeframe. A timeframe equal to the chart's boxes the chart candles themselves. */
function swTfs(ind) {
  const out = SW_TFS.filter(t => ind['on_' + t]).map(t => ({ iv: t, color: ind['c_' + t] }));
  if (ind.on_custom && ind.iv && !out.some(o => o.iv === ind.iv)) out.push({ iv: ind.iv, color: ind.c_custom });
  return out;
}
function hswitchCalc(ind) {
  const n = raw.length, minRun = Math.max(1, ind.minRun | 0);
  ind.hd = []; ind.hdTf = [];
  for (const tf of swTfs(ind)) {
    const iv = parseIv(tf.iv), info = { iv: tf.iv, color: tf.color, all: [], warn: '' };
    ind.hdTf.push(info);
    if (!iv || iv.kind !== 'time') { info.warn = 'not a time length'; continue; }
    if (kind === 'time' && iv.n < tfSec) { info.warn = 'shorter than the chart interval'; continue; }
    const T = iv.n, per = [];
    for (let i = 0; i < n; i++) {
      const r = raw[i], st = periodStart(r[5], T, anchor), p = per[per.length - 1];
      if (!p || st > p.start) per.push({ start: st, a: i, b: i, o: r[1], h: r[2], l: r[3], c: r[4] });
      else { p.b = i; if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; p.c = r[4]; }
    }
    let hO = NaN, hC = NaN, prevUp = null, run = 0;
    per.forEach((p, k) => {
      const c = (p.o + p.h + p.l + p.c) / 4, o = isNaN(hO) ? (p.o + p.c) / 2 : (hO + hC) / 2;
      hO = o; hC = c;
      const bar = ind.doji === 'candle' ? { open: p.o, high: p.h, low: p.l, close: p.c }
        : { open: o, close: c, high: Math.max(p.h, o, c), low: Math.min(p.l, o, c) };
      if (bar.close === bar.open) return;                       // a flat candle has no colour: neither a switch nor a run break
      const up = bar.close > bar.open, partial = k === 0 && raw[0][5] > p.start;
      if (prevUp !== null && up !== prevUp && run >= minRun && !partial)
        info.all.push({ iv: tf.iv, color: tf.color, T, start: p.start, a: p.a, b: p.b, hi: bar.high, lo: bar.low, up,
                        txt: up ? 'switch \u25B2' : 'switch \u25BC', forming: k === per.length - 1 });
      run = prevUp === up ? run + 1 : 1; prevUp = up;
    });
    const done = info.all.filter(d => !d.forming), cur = info.all.find(d => d.forming);
    const keep = ind.last === 'all' ? done : done.slice(-Math.max(1, Number(ind.last) || 5));
    info.shown = keep.concat(cur && ind.forming ? [cur] : []);
    ind.hd.push(...info.shown);
  }
  ind.hd.sort((x, y) => y.T - x.T);
}
