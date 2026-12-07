/* ---- Push count, candle mode ("last red / green candle" swings) ----
   SELL: price is below the SMMA. When the market retraces up (green candles) the LOW of the last red candle before that retrace is
   the swing low. A candle of the structure timeframe that breaks it = LL1. Market falls, retraces again, the last red candle before
   that retrace is the next swing low, its break = LL2, and so on. Every time a candle touches the SMMA the count restarts.
   BUY is the mirror image (last green candle's high, retrace = red candles). Candles can be Heikin Ashi or normal, of any timeframe. */
function pushCandle(rows, o, tfChart, res, S, B) {
  const n = rows.length; let T = pushIvSec(o.stTf); if (!T || T < tfChart) T = tfChart; if (!T || n < 3) return res;
  const g = pushGroup(rows, T), c = g.c, m = c.length; if (m < 3) return res;
  const f = new Int32Array(m).fill(-1), l = new Int32Array(m).fill(-1);
  for (let i = 0; i < n; i++) { const k = g.idx[i]; if (k < 0) continue; if (f[k] < 0) f[k] = i; l[k] = i; }
  const ha = o.stStyle !== 'real', O = new Array(m), H = new Array(m), Lw = new Array(m), C = new Array(m);
  for (let k = 0; k < m; k++) {
    const [co, ch, cl, cc] = c[k];
    if (ha) { const ac = (co + ch + cl + cc) / 4, ao = k ? (O[k - 1] + C[k - 1]) / 2 : (co + cc) / 2; O[k] = ao; C[k] = ac; H[k] = Math.max(ch, ao, ac); Lw[k] = Math.min(cl, ao, ac); }
    else { O[k] = co; C[k] = cc; H[k] = ch; Lw[k] = cl; }
  }
  const byClose = o.brk !== 'wick', tClose = o.touch === 'close', rt = Math.max(1, Math.floor(o.rtMin) || 1), always = o.biasMode === 'always';
  res.levels = []; res.pend = { up: null, dn: null };
  const run = d => {
    if (o.side === 'long' && d < 0) return; if (o.side === 'short' && d > 0) return;
    const out = d > 0 ? res.up : res.dn;
    const hh = k => d > 0 ? H[k] : -Lw[k], ll = k => d > 0 ? Lw[k] : -H[k], cc = k => d * C[k], oo = k => d * O[k];
    let kc = 0, level = null, lvlK = -1, retrLow = Infinity, lastWith = -1, against = 0, cur = 0;
    const fill = (a, b, v) => { for (let i = a; i <= b; i++) out.cnt[i] = v; };
    const reset = () => { kc = 0; level = null; lvlK = -1; retrLow = Infinity; lastWith = -1; against = 0; };
    for (let k = 0; k < m - 1; k++) {
      if (l[k] < 0) continue;
      fill(f[k], l[k] - 1, cur);                                      // while the candle is forming the old state is shown
      const sv = d * S[l[k]];
      if (isNaN(sv)) { reset(); cur = 0; out.cnt[l[k]] = 0; continue; }
      if (tClose ? cc(k) <= sv : ll(k) <= sv) { reset(); cur = 0; out.cnt[l[k]] = 0; continue; }          // touched the SMMA (or is on the wrong side): restart
      const bOk = !B || B[l[k]] === d, col = cc(k) > oo(k) ? 1 : cc(k) < oo(k) ? -1 : 0;
      if (always && kc > 0 && !bOk) { reset(); cur = 0; out.cnt[l[k]] = 0; continue; }
      let broke = false;
      if (level !== null && (byClose ? cc(k) : hh(k)) > level && (kc > 0 || bOk)) {
        kc++; broke = true; out.ev[l[k]] = kc;
        res.levels.push({ d, k: kc, i0: f[lvlK], i1: l[k], price: d * level });
        res.zones.push({ d, k: kc, i0: f[lvlK], i1: l[k], hi: Math.max(d * level, d * retrLow), lo: Math.min(d * level, d * retrLow) });
        level = null; against = 0; lastWith = col > 0 ? k : -1; retrLow = Infinity; lvlK = -1;
      }
      if (!broke) {
        if (col > 0) { lastWith = k; against = 0; }
        else if (col < 0) {
          against++;
          if (against === rt && lastWith >= 0) { level = hh(lastWith); lvlK = lastWith; retrLow = Infinity; for (let j = lastWith + 1; j <= k; j++) retrLow = Math.min(retrLow, ll(j)); }
        }
        if (level !== null) retrLow = Math.min(retrLow, ll(k));
      }
      cur = kc; out.cnt[l[k]] = cur;
    }
    fill(f[m - 1] >= 0 ? f[m - 1] : n, n - 1, cur);
    if (level !== null) res.pend[d > 0 ? 'up' : 'dn'] = { price: d * level, i0: f[lvlK], k: kc + 1 };
  };
  run(1); run(-1);
  return res;
}
function pushCalc(rows, o, tfChart) {
  const n = rows.length, S = pushSmma(rows, o, tfChart), B = pushBias(rows, o);
  const mk = () => ({ cnt: new Int16Array(n), ev: new Int16Array(n) });
  const res = { smma: S, bias: B, up: mk(), dn: mk(), zones: [] };
  if (o.mode !== 'pivot') return pushCandle(rows, o, tfChart, res, S, B);
  const sw = Math.max(1, Math.floor(o.sw) || 1), minB = Math.max(1, Math.floor(o.minBelow) || 1), look = Math.max(0, Math.floor(o.look) || 0);
  const byClose = o.brk !== 'wick', rSm = o.reset === 'smma' || o.reset === 'both', rHl = o.reset === 'hl' || o.reset === 'both', always = o.biasMode === 'always';
  const run = d => {
    const out = d > 0 ? res.up : res.dn;
    if (o.side === 'long' && d < 0) return; if (o.side === 'short' && d > 0) return;
    const H = i => d > 0 ? rows[i][2] : -rows[i][3], L = i => d > 0 ? rows[i][3] : -rows[i][2], C = i => d * rows[i][4];
    const biasOk = i => !B || B[i] === d;
    let st = 0, runHigh = -Infinity, belowN = 0, top = -Infinity, dipLow = Infinity, k = 0, lastBrk = -1, prevHL = -Infinity, topLock = null, runH = -Infinity, lastPiv = -1;
    let dipStart = -1, runHIdx = -1, lockIdx = -1;
    const zone = (i0, i1, a, b, kk) => res.zones.push({ d, k: kk, i0, i1, hi: Math.max(d * a, d * b), lo: Math.min(d * a, d * b) });
    for (let i = 0; i < n; i++) {
      const s = d * S[i]; if (isNaN(s)) continue;
      const h = H(i), l = L(i), c = C(i), bv = byClose ? c : h;
      if (st === 0) {
        runHigh = Math.max(runHigh, h);
        if (c < s) { if (!belowN) dipStart = i; belowN++; dipLow = Math.min(dipLow, l); } else { belowN = 0; dipLow = Infinity; dipStart = -1; }
        if (belowN >= minB) {
          st = 1; top = runHigh;
          if (look) { top = -Infinity; for (let j = Math.max(0, i - look + 1); j <= i; j++) top = Math.max(top, H(j)); }
          runHigh = -Infinity;
        }
      } else if (st === 1) {
        if (c > s && bv > top && biasOk(i)) { zone(Math.max(0, dipStart), i, top, dipLow, 1); st = 2; k = 1; out.ev[i] = 1; lastBrk = i; lastPiv = i; prevHL = dipLow; topLock = null; runH = h; runHIdx = i; }
        else { top = Math.max(top, h); dipLow = Math.min(dipLow, l); }
      } else {
        if (h > runH) { runH = h; runHIdx = i; }
        const j = i - sw;
        if (j > lastBrk && j > lastPiv && j - sw >= 0) {
          let piv = true;
          for (let m = j - sw; m <= j + sw && piv; m++) { if (m === j) continue; if (m < j ? L(m) < L(j) : L(m) <= L(j)) piv = false; }
          if (piv) {
            lastPiv = j;
            if (o.reqHL !== false && L(j) <= prevHL) { st = 1; top = runH; dipLow = L(j); dipStart = i; k = 0; out.cnt[i] = 0; continue; }
            prevHL = L(j); topLock = runH; lockIdx = runHIdx;
          }
        }
        let broke = false;
        if (topLock !== null && bv > topLock) { k++; out.ev[i] = k; zone(Math.max(0, lockIdx), i, topLock, prevHL, k); lastBrk = i; lastPiv = i; topLock = null; runH = h; runHIdx = i; broke = true; }
        if ((rSm && c < s) || (rHl && !broke && (byClose ? c : l) < prevHL) || (always && !biasOk(i))) {
          st = 1; top = Math.max(runH, h); dipLow = l; dipStart = i; k = 0; out.cnt[i] = 0; continue;
        }
      }
      out.cnt[i] = st === 2 ? k : 0;
    }
  };
  run(1); run(-1);
  return res;
}
const PUSH_KEYS = ['pIv', 'pN', 'pStyle', 'pForm', 'side', 'smLen', 'sIv', 'smSrc', 'smLive', 'sw', 'brk', 'reqHL', 'reset', 'minBelow', 'look', 'biasMode', 'mode', 'stTf', 'stStyle', 'touch', 'rtMin'];
function pushRun(ind) {                       // the calculation is shared by the line and the markers, so it is kept until the data or a setting changes
  const n = raw.length, l = raw[n - 1];
  const key = n + '|' + l[0] + '|' + l[2] + '|' + l[3] + '|' + l[4] + '|' + tfSec + kind + '|' + PUSH_KEYS.map(k => ind[k]).join(',');
  if (ind._pk !== key || !ind._pr) { ind._pk = key; ind._pr = pushCalc(raw, ind, kind === 'time' ? tfSec : 0); }
  return ind._pr;
}
function calc(ind) { return mtf(ind, calcNow); }
/* SMMA / EMA crossover: every candle gets the side the MAIN line is on. Main above the other = +1 (green), below = -1 (red);
   it flips only when the two lines cross, so all candles between two crossovers share one colour. 0 = not enough data yet. */
function xoverSt(ind, from) {
  const a = ind.vals[0], b = ind.vals[1], n = a.length, M = ind.main === 'ema' ? b : a, O = ind.main === 'ema' ? a : b;
  if (!from || !ind.st || ind.st.length < from) { ind.st = new Array(n); from = 0; }
  const st = ind.st; let prev = from > 0 ? st[from - 1] || 0 : 0;
  for (let k = from; k < n; k++) {
    const m = M[k], o = O[k];
    if (isNaN(m) || isNaN(o)) prev = 0; else if (m > o) prev = 1; else if (m < o) prev = -1;
    st[k] = prev;
  }
  st.length = n;
  let x = n - 1; while (x > 0 && st[x - 1] === st[n - 1] && st[x - 1] !== 0) x--;          // first candle of the current colour run
  ind.runFrom = st[n - 1] ? x : -1;
}
function calcNow(ind) {
  if (ind.type === 'push') return [raw.length ? pushRun(ind).smma : []];
  if (ind.type === 'stretch') return stretchLines(ha, ind);
  const src = ind.src === 'real' ? raw.map(r => r[4]) : ha.map(b => b.close);
  if (ind.type === 'xover') return [smma(src, Math.max(1, Math.floor(ind.smLen) || 1)), ema(src, Math.max(1, Math.floor(ind.emLen) || 1))];
  const n = Math.max(1, Math.floor(ind.len) || 1);
  if (ind.type === 'ema') return [ema(src, n)];
  if (ind.type === 'smma') return [smma(src, n)];
  if (ind.type === 'sma') return [sma(src, n)];
  return bands(src, n, Number(ind.mult) || 2);
}
