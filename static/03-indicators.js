/* ---------------- indicators ---------------- */
const DOJI_TFS = ['1m', '3m', '5m', '15m', '30m', '1h', '4h'];
const SW_TFS = ['5s', '15s', '30s', '1m', '3m', '5m', '15m', '30m', '1h', '4h'];
const IND_DEFAULTS = {
  ema: { len: 21, color: '#f7c948' }, smma: { len: 50, color: '#e040fb', paint: false, pcUp: '#26a69a', pcDn: '#ef5350' },
  sma: { len: 20, color: '#26c6da' },
  xover: { smLen: 50, emLen: 200, main: 'smma', paint: true, lines: true, cUp: '#26a69a', cDn: '#ef5350', cSm: '#e040fb', cEm: '#f7c948', width: 2, touch: true, tSm: '#e040fb', tEm: '#ffb300' }, bb: { len: 20, mult: 2, color: '#2962ff' },
  bos: { level: 'wick', show: 'flips', boxes: true, trend: true, sellColor: '#ef5350', buyColor: '#26a69a' },
  pivot: { iv: '15m', ptype: 'traditional', nlev: 3, labels: true, prices: true, history: true, fit: true,
           cP: '#f7c948', cR: '#ef5350', cS: '#26a69a', width: 1 },
  macd: { fast: 12, slow: 26, sig: 9, src: 'ha', doji: 'ha', cDoji: '#f7c948', cMacd: '#2962ff', cSig: '#ff6d00',
          cUp: '#26a69a', cUp2: '#b2dfdb', cDn: '#ff5252', cDn2: '#ffcdd2' },
  vol: { by: 'real', cUp: '#26a69a', cDn: '#ef5350' },
  sess: { aOn: true, aTime: '00:00-09:00', aCol: '#ffb74d', lOn: true, lTime: '07:00-16:00', lCol: '#4fc3f7', nOn: true, nTime: '12:00-21:00', nCol: '#ba68c8',
          count: 2, shade: 0, run: 'next', labels: true, prices: true, vlines: false },
  pdhl: { day: 'broker', close: false, history: true, labels: true, prices: true, fit: true, style: 'dashed',
          cH: '#ef5350', cL: '#26a69a', cC: '#9598a1', width: 1 },
  vwap: { day: 'broker', bands: 1, mult: 1, color: '#2962ff', cBand: '#7e57c2', width: 2 },
  atr: { len: 14, src: 'real', smooth: 'rma', color: '#f06292' },
  vprof: { mode: 'session', day: 'broker', rows: 24, va: 70, width: 30, showVA: true, last: 'all',
           cUp: '#1592e6', cDn: '#fbc123', cPoc: '#ff5252' },
  ztrade: { hist: 5, swK: 3, swN: 2, buf: 0.1, shade: true, labels: true, rr: true, maxPer: 1, cBuy: '#26a69a', cSell: '#ef5350' },
  rko: { mode: 'atr', box: 0, atrLen: 14, atrMult: 1, atrIv: 'chart', cpb: 4, wicks: true, wm: 50, wW: 2, wOwn: false, cWick: '#ffd54f', alpha: 0.28, cUp: '#26a69a', cDn: '#ef5350' },
  cpiv: { n: 900, ptype: 'traditional', nlev: 7, labels: true, prices: true, width: 1, cP: '#f7c948', cR: '#ef5350', cS: '#26a69a' },
  pconf: { fvgOn: true, volOn: true, slOn: false, slMode: 'sweep', swN: 2, swK: 3, swBuf: 0.1, atOnly: false, look: 300, fvgMax: 6, fvgMin: 0.3, band: 0.25, buf: 0.5, cUp: '#26a69a', cDn: '#ef5350' },
  foot: { step: 'auto', show: 'bidask', imb: 3, cBuy: '#26a69a', cSell: '#ef5350' },
  cvd: { show: 'cvd', reset: 'session', day: 'broker', color: '#ffb74d', cUp: '#26a69a', cDn: '#ef5350' },
  hswitch: { doji: 'ha', last: '5', minRun: 1, alpha: '0.12', border: 1, forming: true, labels: true, iv: '', on_custom: false, c_custom: '#ffffff',
             on_5s: false, c_5s: '#b0bec5', on_15s: true, c_15s: '#80deea', on_30s: false, c_30s: '#a5d6a7', on_1m: false, c_1m: '#c5e1a5',
             on_3m: false, c_3m: '#fff59d', on_5m: true, c_5m: '#ffcc80', on_15m: false, c_15m: '#f48fb1', on_30m: false, c_30m: '#ce93d8',
             on_1h: true, c_1h: '#90caf9', on_4h: false, c_4h: '#bcaaa4' },
  chop: { method: 'ma', src: 'real', fast: 9, mid: 15, slow: 50, spread: 0.5, len: 14, ci: 61.8, adx: 20,
          shade: 'any', ribbon: true, warn: true, block: false, iv: '', on_custom: false, c_custom: '#ffffff',
          on_5s: false, c_5s: '#b0bec5', on_15s: true, c_15s: '#80deea', on_30s: false, c_30s: '#a5d6a7', on_1m: false, c_1m: '#c5e1a5',
          on_3m: false, c_3m: '#fff59d', on_5m: true, c_5m: '#ffcc80', on_15m: true, c_15m: '#f48fb1', on_30m: false, c_30m: '#ce93d8',
          on_1h: false, c_1h: '#90caf9', on_4h: false, c_4h: '#bcaaa4' },
  hdoji: { doji: 'ha', last: '3', alpha: '0.12', border: 1, forming: true, labels: true, iv: '', on_custom: false, c_custom: '#ffffff',
           on_1m: false, c_1m: '#b0bec5', on_3m: false, c_3m: '#80deea', on_5m: true, c_5m: '#ffd54f',
           on_15m: true, c_15m: '#ce93d8', on_30m: false, c_30m: '#a5d6a7', on_1h: true, c_1h: '#4fc3f7',
           on_4h: false, c_4h: '#ffb74d' },
  burke: { iv: '15m', ptype: 'traditional', nlev: 3, zone: 0.35, sw: 3, tol: 0.4, span: 80, mw: true, p3: true, days: true, run: 2, biasOnly: false,
           cBuy: '#26a69a', cSell: '#ef5350' },
  htf: { mode: 'fixed', iv: '4h', nx: 4, style: 'ha', last: 'all', alpha: '0.12', border: 1, body: true, forming: true, labels: true,
         cUp: '#26a69a', cDn: '#ef5350' },
  hl: { iv: '1h', ext: 24, show: 'sweeps', fit: true, cH: '#ff9800', cL: '#29b6f6', width: 2 },
  push: { pIv: '15m', pN: 2, pStyle: 'ha', pForm: false, side: 'both', smLen: 50, sIv: '15s', smSrc: 'ha', smLive: 'closed',
          sw: 2, brk: 'close', reqHL: true, mode: 'candle', stTf: '', stStyle: 'ha', touch: 'wick', rtMin: 1, lvLine: true, lvPend: true, view: 'simple', paint: 'break', pcBuy: '#00e5ff', pcSell: '#ff4081', reset: 'smma', minBelow: 1, look: 0, biasMode: 'entry', showFrom: 1,
          zones: true, zoneFrom: 2, zoneTo: 0, zoneExt: 30, zoneLabel: true, zoneAlpha: '0.18', zoneLine: 1,
          color: '#e040fb', width: 2, line: true, cBuy: '#26a69a', cSell: '#ef5350' },
  stretch: { fast: 9, slow: 15, base: 50, k: 4, look: 40, need: 1, level: 'wick', trend: true, tpLook: 300,
             trade: 'limit', entry: 'close', ext: 0.5, win: 5, rr: 2, be: 0.3, hold: 10, stall: true, comm: 0.07,
             pull: 0.2, limValid: 1, brkExt: 0.2, brkValid: 2, useLim: true, useBrk: true,
             lines: true, zones: true, c1: '#42a5f5', c2: '#81c784', c3: '#2e7d32',
             sellColor: '#ef5350', buyColor: '#26a69a' },
};
let inds = store.get('gc_inds' + WK, store.get('gc_inds', [])).map(x => {
  x = Object.fromEntries(Object.entries(x).filter(([k, v]) => v === null || typeof v !== 'object'));   // drop old saved data
  if (x.type === 'hdoji') {                                          // move the first version's strong colours to the lighter ones
    const OLD = { c_5m: '#ffd600', c_15m: '#e040fb', c_30m: '#69f0ae', c_1h: '#40c4ff', c_4h: '#ff9100' };
    for (const k in OLD) if (x[k] === OLD[k]) delete x[k];
    if (x.alpha === '0.2' && x.border === 2) { delete x.alpha; delete x.border; }
  }
  if (x.type === 'hdoji' && !('on_5m' in x)) {                       // older single-timeframe doji indicator
    if (DOJI_TFS.includes(x.iv)) { x['on_' + x.iv] = true; x.iv = ''; } else if (x.iv) x.on_custom = true;
  }
  return { ...(IND_DEFAULTS[x.type] || {}), ...x, series: [], vals: null, res: null };
});

/* ---- HA BOS bias: two pullback cycles, then a close beyond both ----
   SELL: green run -> red cycle 1 -> green run -> red cycle 2 -> green, then a candle CLOSES below
         the low of both red cycles. BUY is the mirror (two green cycles, close above both highs).
   A cycle is one or more consecutive candles of the pullback colour; it counts once the trend
   colour returns. Only the most recent two finished cycles are used. Closed candles only.     */
function bosCalc(bars, n, level, trend = true) {
  // trend = true: sell needs red cycle 2 above cycle 1 (higher lows, i.e. an uptrend being broken);
  //               buy needs green cycle 2 below cycle 1 (lower highs, a downtrend being broken).
  const sig = [];
  const st = { sell: { cyc: [], cur: null, skip: false }, buy: { cyc: [], cur: null, skip: false } };
  const finish = (T, side) => {
    const c = T.cur; T.cur = null;
    if (side === 'sell') { c.lvl = level === 'body' ? c.blo : c.lo; c.top = level === 'body' ? c.bhi : c.hi; c.bot = c.lvl; }
    else { c.lvl = level === 'body' ? c.bhi : c.hi; c.bot = level === 'body' ? c.blo : c.lo; c.top = c.lvl; }
    T.cyc.push(c); if (T.cyc.length > 2) T.cyc.shift();
  };
  const track = (T, isPullback, b, i, side) => {
    if (isPullback) {
      if (T.skip) return;                          // the breakout run itself is not a pullback
      if (!T.cur) T.cur = { s: i, e: i, hi: -Infinity, lo: Infinity, bhi: -Infinity, blo: Infinity };
      const c = T.cur; c.e = i;
      c.hi = Math.max(c.hi, b.high); c.lo = Math.min(c.lo, b.low);
      c.bhi = Math.max(c.bhi, b.open, b.close); c.blo = Math.min(c.blo, b.open, b.close);
    } else {
      T.skip = false;
      if (T.cur) finish(T, side);
    }
  };
  for (let i = 0; i < n; i++) {
    const b = bars[i], green = b.close >= b.open;
    const S = st.sell, B = st.buy;
    if (S.cyc.length === 2 && (!trend || S.cyc[1].lvl > S.cyc[0].lvl)) {
      const lvl = Math.min(S.cyc[0].lvl, S.cyc[1].lvl);
      if (b.close < lvl) { sig.push({ idx: i, side: 'sell', level: lvl, cycles: S.cyc }); S.cyc = []; S.cur = null; S.skip = true; }
    }
    if (B.cyc.length === 2 && (!trend || B.cyc[1].lvl < B.cyc[0].lvl)) {
      const lvl = Math.max(B.cyc[0].lvl, B.cyc[1].lvl);
      if (b.close > lvl) { sig.push({ idx: i, side: 'buy', level: lvl, cycles: B.cyc }); B.cyc = []; B.cur = null; B.skip = true; }
    }
    track(S, !green, b, i, 'sell');
    track(B, green, b, i, 'buy');
  }
  let prev = null, since = null;
  sig.forEach(s => { s.flip = s.side !== prev; if (s.flip) since = s.idx; prev = s.side; });
  return { sig, bias: prev, since };
}
/* ---- Stretch reversal ----
   SELL: EMA fast & slow both above SMMA base by >= k ATR (14, Heikin Ashi) at some candle within the
   last `look` candles (the stretch), then a retracement BOS: `need` red pullback cycle(s), the trend
   colour returns, and a candle CLOSES below the pullback low. Stop = signal candle high. Target =
   scanning left from before the pullback, the low of the first red candle that is below the signal
   close (the mitigation point); the signal close used here is the real close, not the HA close. BUY is the mirror image. A broken pullback is used up either way. */
function trArr(bars) {
  const o = new Array(bars.length);
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    o[i] = i ? Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close))
             : b.high - b.low;
  }
  return o;
}
function stretchLines(bars, o) {
  const c = bars.map(b => b.close);
  return [ema(c, o.fast), ema(c, o.slow), smma(c, o.base)];
}
function stretchCalc(bars, n, o, ref) {   // ref: real close prices (the target must be beyond the real price)
  const [e1, e2, s] = stretchLines(bars, o), atr = smma(trArr(bars), 14);
  const up = new Array(bars.length).fill(NaN), dn = new Array(bars.length).fill(NaN);
  for (let i = 0; i < bars.length; i++) {
    if (isNaN(e1[i]) || isNaN(e2[i]) || isNaN(s[i]) || !(atr[i] > 0)) continue;
    up[i] = (Math.min(e1[i], e2[i]) - s[i]) / atr[i];
    dn[i] = (s[i] - Math.max(e1[i], e2[i])) / atr[i];
  }
  const need = Number(o.need) === 2 ? 2 : 1, sig = [];
  const st = { sell: { cyc: [], cur: null, skip: false }, buy: { cyc: [], cur: null, skip: false } };
  const finish = (T, side) => {
    const c = T.cur; T.cur = null;
    if (side === 'sell') { c.lvl = o.level === 'body' ? c.blo : c.lo; c.top = o.level === 'body' ? c.bhi : c.hi; c.bot = c.lvl; }
    else { c.lvl = o.level === 'body' ? c.bhi : c.hi; c.bot = o.level === 'body' ? c.blo : c.lo; c.top = c.lvl; }
    T.cyc.push(c); if (T.cyc.length > need) T.cyc.shift();
  };
  const track = (T, isPullback, b, i, side) => {
    if (isPullback) {
      if (T.skip) return;
      if (!T.cur) T.cur = { s: i, e: i, hi: -Infinity, lo: Infinity, bhi: -Infinity, blo: Infinity };
      const c = T.cur; c.e = i;
      c.hi = Math.max(c.hi, b.high); c.lo = Math.min(c.lo, b.low);
      c.bhi = Math.max(c.bhi, b.open, b.close); c.blo = Math.min(c.blo, b.open, b.close);
    } else {
      T.skip = false;
      if (T.cur) finish(T, side);
    }
  };
  const findTp = (side, from, close) => {
    for (let j = from; j >= 0 && j >= from - o.tpLook; j--) {
      const b = bars[j];
      if (side === 'sell' ? (b.close < b.open && b.low < close) : (b.close >= b.open && b.high > close))
        return { price: side === 'sell' ? b.low : b.high, idx: j };
    }
    return null;
  };
  let lastUp = -Infinity, lastDn = -Infinity;
  for (let i = 0; i < n; i++) {
    const b = bars[i], green = b.close >= b.open;
    if (up[i] >= o.k) lastUp = i;
    if (dn[i] >= o.k) lastDn = i;
    for (const side of ['sell', 'buy']) {
      const T = st[side];
      if (T.cyc.length < need) continue;
      if (need === 2 && o.trend && !(side === 'sell' ? T.cyc[1].lvl > T.cyc[0].lvl : T.cyc[1].lvl < T.cyc[0].lvl)) continue;
      const lvls = T.cyc.map(c => c.lvl);
      const lvl = side === 'sell' ? Math.min(...lvls) : Math.max(...lvls);
      if (side === 'sell' ? b.close < lvl : b.close > lvl) {
        const last = side === 'sell' ? lastUp : lastDn;
        if (i - last <= o.look) {
          const tp = findTp(side, Math.min(...T.cyc.map(c => c.s)) - 1, ref ? ref[i] : b.close);
          sig.push({ idx: i, side, level: lvl, cycles: T.cyc.slice(), sl: side === 'sell' ? b.high : b.low,
                     tp: tp ? tp.price : null, tpIdx: tp ? tp.idx : null, gap: side === 'sell' ? up[last] : dn[last] });
        }
        T.cyc = []; T.cur = null; T.skip = true;
      }
    }
    track(st.sell, !green, b, i, 'sell');
    track(st.buy, green, b, i, 'buy');
  }
  return { sig, up, dn };
}
/* ---- Stretch momentum (chart view; the backtest replays real ticks) ----
   The stretch candle is recorded, not traded. Within the next `win` candles, a candle that closes
   (or, in touch mode, trades) `ext` x the stretch candle's length beyond its high (buy) / low (sell)
   is the entry. Stop = stretch candle low (buy) / high (sell); target = rr x risk; break-even at
   `be` x the entry candle's length, stop -> entry +/- comm; exit after `hold` candles, or when a HA
   candle closes against the trade while price is between entry and target (stall).            */
function momentumTrades(res, o, noBusy) {
  const out = [], last = ha.length - 2;
  let busy = -1;
  for (const s of res.sig) {
    const i = s.idx, buy = s.side === 'buy', b0 = ha[i], len = b0.high - b0.low;
    const m = { side: s.side, idx: i, j: null, lvl: buy ? b0.high + o.ext * len : b0.low - o.ext * len,
                sl: buy ? b0.low : b0.high };
    out.push(m);
    if (!noBusy && i < busy) { m.skip = 'busy'; continue; }
    for (let j = i + 1; j <= Math.min(i + o.win, last); j++) {
      const hit = o.entry === 'touch' ? (buy ? raw[j][2] >= m.lvl : raw[j][3] <= m.lvl)
                                      : (buy ? ha[j].close >= m.lvl : ha[j].close <= m.lvl);
      if (hit) { m.j = j; break; }
    }
    if (m.j == null) continue;
    const j = m.j;
    m.entry = o.entry === 'touch' ? m.lvl : raw[j][4];
    if (buy ? m.entry <= m.sl : m.entry >= m.sl) { m.j = null; continue; }
    const risk = Math.abs(m.entry - m.sl), x = ha[j].high - ha[j].low;
    m.tp = buy ? m.entry + o.rr * risk : m.entry - o.rr * risk;
    const beStop = buy ? m.entry + o.comm : m.entry - o.comm;
    m.beNeed = buy ? Math.max(m.entry + o.be * x, beStop) : Math.min(m.entry - o.be * x, beStop);
    let stop = m.sl; m.be = false; m.outcome = null; m.end = Math.min(j + o.hold, raw.length - 1);
    for (let k = j + 1; k <= Math.min(j + o.hold, raw.length - 1); k++) {
      const h = raw[k][2], l = raw[k][3], c = raw[k][4];
      if (buy ? l <= stop : h >= stop) { m.outcome = m.be ? 'BE' : 'SL'; m.end = k; break; }
      if (buy ? h >= m.tp : l <= m.tp) { m.outcome = 'TP'; m.end = k; break; }
      if (!m.be && (buy ? h >= m.beNeed : l <= m.beNeed)) { m.be = true; stop = beStop; }
      if (k > last) break;
      const against = buy ? ha[k].close < ha[k].open : ha[k].close >= ha[k].open;
      if (o.stall && against && (buy ? c > m.entry && c < m.tp : c < m.entry && c > m.tp)) { m.outcome = 'STALL'; m.end = k; break; }
      if (k === j + o.hold) { m.outcome = 'TIME'; m.end = k; }
    }
    busy = m.end;
  }
  return out;
}
/* ---- Stretch limit + breakout (chart view, candle-based; the backtest replays real ticks) ----
   Trigger candle = first of the next `win` candles closing `ext` x stretch length beyond the stretch
   candle. Then a limit `pull` x trigger length back from its high (buy) / low (sell), valid `limValid`
   candles, and a stop order `brkExt` x length beyond it, valid `brkValid` candles; first fill wins.
   Stop = trigger candle low (buy) / high (sell), target rr x risk, no break-even, time / stall exits. */
function limitTrades(res, o, noBusy) {
  const out = [], last = ha.length - 2;
  let busy = -1;
  for (const s of res.sig) {
    const i = s.idx, buy = s.side === 'buy', b0 = ha[i], len = b0.high - b0.low;
    const m = { side: s.side, idx: i, a: null, j: null, lvl: buy ? b0.high + o.ext * len : b0.low - o.ext * len };
    out.push(m);
    if (!noBusy && i < busy) continue;
    for (let a = i + 1; a <= Math.min(i + o.win, last); a++)
      if (buy ? ha[a].close >= m.lvl : ha[a].close <= m.lvl) { m.a = a; break; }
    if (m.a == null) continue;
    const A = ha[m.a], al = A.high - A.low, ref = buy ? A.high : A.low;
    m.lim = buy ? ref - o.pull * al : ref + o.pull * al;
    m.brk = buy ? ref + o.brkExt * al : ref - o.brkExt * al;
    m.sl = buy ? A.low : A.high;
    for (let k = m.a + 1; k <= Math.min(m.a + Math.max(o.limValid, o.brkValid), raw.length - 1); k++) {
      const op = raw[k][1], h = raw[k][2], l = raw[k][3];
      const limHit = o.useLim && k <= m.a + o.limValid && (buy ? l <= m.lim : h >= m.lim);
      const brkHit = o.useBrk && k <= m.a + o.brkValid && (buy ? h >= m.brk : l <= m.brk);
      if (!limHit && !brkHit) continue;
      const useLim = limHit && (!brkHit || Math.abs(op - m.lim) <= Math.abs(op - m.brk));   // nearer the open = first
      m.j = k; m.fill = useLim ? 'limit' : 'breakout'; m.entry = useLim ? m.lim : m.brk;
      break;
    }
    if (m.j == null) { m.void = true; continue; }
    const j = m.j, risk = Math.abs(m.entry - m.sl);
    m.tp = buy ? m.entry + o.rr * risk : m.entry - o.rr * risk;
    m.outcome = null; m.end = Math.min(j + o.hold, raw.length - 1);
    for (let k = j + 1; k <= Math.min(j + o.hold, raw.length - 1); k++) {
      const h = raw[k][2], l = raw[k][3], c = raw[k][4];
      if (buy ? l <= m.sl : h >= m.sl) { m.outcome = 'SL'; m.end = k; break; }
      if (buy ? h >= m.tp : l <= m.tp) { m.outcome = 'TP'; m.end = k; break; }
      if (k > last) break;
      const against = buy ? ha[k].close < ha[k].open : ha[k].close >= ha[k].open;
      if (o.stall && against && (buy ? c > m.entry && c < m.tp : c < m.entry && c > m.tp)) { m.outcome = 'STALL'; m.end = k; break; }
      if (k === j + o.hold) { m.outcome = 'TIME'; m.end = k; }
    }
    busy = m.end;
  }
  return out;
}
/* ---- Pivot points ----
   Each pivot period (e.g. 15m, aligned to the clock like candles) gets levels from the PREVIOUS period's
   high, low and close (real prices, not Heikin Ashi). Formulas as in TradingView's Pivot Points Standard. */
const PIVOT_TYPES = { traditional: 'Traditional', classic: 'Classic', fibonacci: 'Fibonacci', woodie: 'Woodie', camarilla: 'Camarilla' };
function pivotLevels(type, H, L, C, O) {
  const R = H - L;
  if (type === 'fibonacci') {
    const P = (H + L + C) / 3;
    const o = { P, R1: P + 0.382 * R, S1: P - 0.382 * R, R2: P + 0.618 * R, S2: P - 0.618 * R, R3: P + R, S3: P - R };
    [1.382, 1.618, 2, 2.382, 2.618].forEach((m, i) => { o['R' + (i + 4)] = P + m * R; o['S' + (i + 4)] = P - m * R; });     // R4-R8 continue the Fibonacci ratios
    return o;
  }
  if (type === 'woodie') {
    const P = (H + L + 2 * O) / 4, R3 = H + 2 * (P - L), S3 = L - 2 * (H - P);
    const o = { P, R1: 2 * P - L, S1: 2 * P - H, R2: P + R, S2: P - R, R3, S3, R4: R3 + R, S4: S3 - R };
    for (let n = 5; n <= 8; n++) { o['R' + n] = o['R' + (n - 1)] + R; o['S' + n] = o['S' + (n - 1)] - R; }               // R5-R8: one more range each
    return o;
  }
  if (type === 'camarilla') {
    const P = (H + L + C) / 3, R4 = C + 1.1 * R / 2, R3 = C + 1.1 * R / 4, S4 = C - 1.1 * R / 2, S3 = C - 1.1 * R / 4;
    const o = { P, R1: C + 1.1 * R / 12, S1: C - 1.1 * R / 12, R2: C + 1.1 * R / 6, S2: C - 1.1 * R / 6, R3, S3, R4, S4,
                R5: R4 + 1.168 * (R4 - R3), S5: S4 - 1.168 * (S3 - S4) };
    for (let n = 6; n <= 8; n++) { o['R' + n] = o['R' + (n - 1)] + 1.168 * (o['R' + (n - 1)] - o['R' + (n - 2)]); o['S' + n] = o['S' + (n - 1)] - 1.168 * (o['S' + (n - 2)] - o['S' + (n - 1)]); }   // R6-R8 extend the same growth
    return o;
  }
  const P = (H + L + C) / 3;
  if (type === 'classic')
  { const o = { P, R1: 2 * P - L, S1: 2 * P - H, R2: P + R, S2: P - R };
    for (let n = 3; n <= 8; n++) { o['R' + n] = P + (n - 1) * R; o['S' + n] = P - (n - 1) * R; }
    return o; }
  const o = { P, R1: 2 * P - L, S1: 2 * P - H, R2: P + R, S2: P - R };                      // traditional
  for (let n = 3; n <= 8; n++) { o['R' + n] = H + (n - 1) * (P - L); o['S' + n] = L - (n - 1) * (H - P); }
  return o;
}
// Start of the period holding time t. With a session start A (Indian markets), periods that don't divide a day
// restart at the session open each day; with A = 0 (MT5) the plain clock grid is used, as before.
function periodStart(t, T, A) {
  if (!A || T >= 86400 || 86400 % T === 0) return Math.floor((t - A) / T) * T + A;
  const d = Math.floor((t - A) / 86400) * 86400 + A;
  return d + Math.floor((t - d) / T) * T;
}
function pivotCalc(rows, T, type, nlev, A = 0) {     // rows: [id, open, high, low, close, real time]; A = session start
  const per = [];
  for (const r of rows) {
    const b = periodStart(r[5], T, A);
    const p = per[per.length - 1];
    if (!p || b > p.start) per.push({ start: b, o: r[1], h: r[2], l: r[3], c: r[4] });
    else { if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; p.c = r[4]; }
  }
  const out = [];
  for (let k = 1; k < per.length; k++) {
    if (k === 1 && rows[0][5] > per[0].start) continue;      // the first period is only partly loaded
    const pr = per[k - 1], all = pivotLevels(type, pr.h, pr.l, pr.c, per[k].o);
    const lv = Object.entries(all).filter(([name]) => name === 'P' || Number(name.slice(1)) <= nlev);
    out.push({ start: per[k].start, end: per[k].start + T, lv, map: Object.fromEntries(lv) });
  }
  return out;
}
function pivotNames(ind) {                  // level names for this type, top to bottom: R3, R2, R1, P, S1, ...
  if (ind.type === 'pdhl') return ['PDH', ...(ind.close ? ['PDC'] : []), 'PDL'];
  const order = ['R8', 'R7', 'R6', 'R5', 'R4', 'R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];
  const have = pivotLevels(ind.ptype, 2, 1, 1.5, 1.5);
  return order.filter(n => n in have && (n === 'P' || Number(n.slice(1)) <= ind.nlev));
}
function pivotColor(ind, n) {
  if (ind.type === 'pdhl') return n === 'PDH' ? ind.cH : n === 'PDL' ? ind.cL : ind.cC;
  return n === 'P' ? ind.cP : n[0] === 'R' ? ind.cR : ind.cS;
}
// Day start for "previous day" and VWAP, as seconds after midnight on the broker clock.
//   broker = the server's own day (Exness: 00:00 UTC = 5:30 AM India; Fyers: the 9:15 session)
//   ist    = midnight India time;   ny = 5 PM New York (the usual forex trading day)
function dayAnchor(ind) {
  if (ind.day === 'ist' || ind.day === 'ny') {
    const zone = ind.day === 'ist' ? 'Asia/Kolkata' : 'America/New_York', local = ind.day === 'ist' ? 0 : 17 * 3600;
    const off = tzOffset(zone, Date.now() / 1000);
    return (((local - off + srvOffset) % 86400) + 86400) % 86400;
  }
  return anchor;
}
function pdhlCalc(ind) {
  const A = dayAnchor(ind), per = [], out = [], names = pivotNames(ind);
  for (const r of raw) {
    const st = periodStart(r[5], 86400, A), p = per[per.length - 1];
    if (!p || st > p.start) per.push({ start: st, h: r[2], l: r[3], c: r[4] });
    else { if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; p.c = r[4]; }
  }
  for (let k = 1; k < per.length; k++) {
    if (k === 1 && raw[0][5] > per[0].start) continue;        // the first day is only partly loaded
    const pr = per[k - 1], map = { PDH: pr.h, PDL: pr.l, PDC: pr.c };
    const lv = names.map(n => [n, map[n]]);
    out.push({ start: per[k].start, end: per[k].start + 86400, lv, map: Object.fromEntries(lv) });
  }
  return out;
}
function computePivots(ind) {
  if (ind.type === 'pdhl') {
    ind.piv = raw.length ? pdhlCalc(ind) : [];
    ind.pivWarn = kind === 'time' && tfSec >= 86400 ? 'use an interval shorter than 1 day' : '';
    return;
  }
  let iv = parseIv(ind.iv);
  if (ind.auto) {                                          // period = N candles of the chart timeframe, a fixed length of time
    const T = Math.max(1, Math.round((ind.cand || 900) * (kind === 'time' ? tfSec : 1)));
    const lab = T % 86400 === 0 ? T / 86400 + 'd' : T % 3600 === 0 ? T / 3600 + 'h' : T % 60 === 0 ? T / 60 + 'm' : T < 3600 ? T + 's' : (T / 3600).toFixed(2).replace(/\.?0+$/, '') + 'h';
    iv = { kind: 'time', n: T, label: lab }; if (ind.iv !== lab) { ind.iv = lab; setTimeout(renderPanel, 0); }
  }
  if (iv && iv.kind === 'time' && iv.n >= 60 && !(kind === 'time' && tfSec >= 60)) {      // Renko, Kagi, tick and second charts: the levels come from real minute / hour candles
    const e = pivSource(iv.n);
    ind.piv = e.rows && raw.length ? pivotCalc(e.rows, iv.n, ind.ptype, ind.nlev, anchor) : [];
    ind.pivWarn = e.rows ? (ind.piv.length ? '' : 'not enough history for this pivot period') : e.err ? 'pivot data: ' + e.err : 'loading pivot data...';
    return;
  }
  ind.piv = iv && iv.kind === 'time' && raw.length ? pivotCalc(raw, iv.n, ind.ptype, ind.nlev, anchor) : [];
  if (ind.auto && raw.length && !ind.piv.length) { ind.pivWarn = `not enough candles loaded for a ${ind.iv} period (${ind.cand} candles): lower Candles`; return; }
  ind.pivWarn = kind === 'time' && iv && iv.n < tfSec ? `pivot period ${ind.iv} is shorter than the chart interval ${tf}` : '';
}
/* Pivot levels on charts that are not made of minute candles (Renko, Kagi, ticks, seconds): the previous period's high, low and
   close are read from the server's real 1 minute candles (1 hour candles for periods of 4h or more), so the levels are the
   traditional ones and always there, whatever the brick size or how little history the bricks cover. */
const PIVSRC = {};
function pivSource(T) {
  const base = T >= 14400 ? 3600 : 60, key = symbol + '|' + base;
  let e = PIVSRC[key];
  if (!e) e = PIVSRC[key] = { rows: null, at: 0, busy: false, err: '' };
  const stale = e.rows && Date.now() - e.at > (base === 60 ? 20000 : 120000);      // new minute / hour candles are fetched as they finish
  if ((!e.rows || stale) && !e.busy && Date.now() - e.at > 5000) {
    e.busy = true; e.at = Date.now();
    const sym = symbol, upd = !!(e.rows && e.rows.length);
    fetchJ(`/api/bars?symbol=${encodeURIComponent(sym)}&kind=time&p=${base}` + (upd ? `&since=${e.rows[e.rows.length - 1][0]}` : ''), 60000).then(j => {
      e.busy = false; e.at = Date.now();
      if (j.error || !j.bars || (!j.bars.length && !upd)) { if (!upd) e.err = j.error || 'no candles returned'; return; }
      if (upd) {
        for (const c of j.bars) { const l = e.rows[e.rows.length - 1][0]; if (c[0] === l) e.rows[e.rows.length - 1] = c; else if (c[0] > l) e.rows.push(c); }
      } else e.rows = j.bars;
      e.err = '';
      if (sym === symbol) { refreshPivots(); bump(); legend(null); }
    }).catch(() => { e.busy = false; e.err = 'no answer from the server'; });
  }
  return e;
}
// Each level is drawn by two line series (even / odd periods). The chart library joins every point of a
// series to the next one, so each period's run is wrapped in two transparent points: one on the bar before
// the period (lead-in) and one on the bar after it (lead-out). Whether the library colours a segment by its
// left or its right point, the slanted join between periods is then transparent and only flat lines show.
const PIVOT_CLEAR = 'rgba(0,0,0,0)';
/* The lines only have points at the two ends of each period (flat lines need no more), so the price scale is told
   directly which levels are in view instead of finding them from the points. Same result as before: with
   "Keep all levels in view" every level of the periods on screen is inside the scale. */
function pivotScale(ind, name, par) {
  return () => {
    if (ind.fit === false || !ind.piv || !ind.piv.length || ind.pivWarn || !raw.length) return null;
    const lr = ts.getVisibleLogicalRange(); if (!lr) return null;
    const i0 = Math.max(0, Math.floor(lr.from) - 1), i1 = Math.min(raw.length - 1, Math.ceil(lr.to) + 1);   // the lines' lead-in / lead-out points count too
    if (i1 < i0) return null;
    const t0 = raw[i0][5], t1 = raw[i1][5], piv = ind.piv, first = ind.history ? 0 : piv.length - 1;
    let lo = 0, hi = piv.length - 1;                                    // first period that ends after the left edge
    while (lo < hi) { const m = (lo + hi) >> 1; if (piv[m].end <= t0) lo = m + 1; else hi = m; }
    let mn = Infinity, mx = -Infinity;
    for (let k = Math.max(lo, first); k < piv.length && piv[k].start <= t1; k++) {
      if (k % 2 !== par) continue;
      const v = piv[k].map[name];
      if (v < mn) mn = v; if (v > mx) mx = v;
    }
    return mn <= mx ? { priceRange: { minValue: mn, maxValue: mx } } : null;
  };
}
function fillPivots(ind, from) {
  if (!ind.series.length || !raw.length) return;
  const names = ind.pnames, piv = ind.piv || [], n = raw.length;
  const firstShown = ind.history ? 0 : piv.length - 1;
  const cur = piv.length - 1;
  if (from > 0 && ind.pivCount === piv.length && cur >= 0) {        // live: extend the current period only
    const par = cur % 2;
    for (let i = Math.max(0, from); i < n; i++) {
      const t = raw[i][5];
      if (t < piv[cur].start || t >= piv[cur].end || ind.pivWarn) continue;
      names.forEach((nm, j) => ind.series[j * 2 + par].update({ time: raw[i][0], value: piv[cur].map[nm], color: pivotColor(ind, nm) }));
    }
    ind.drawT = raw[n - 1][0];
    return;
  }
  const data = ind.series.map(() => []);
  if (!ind.pivWarn) {
    const runs = [];                                      // [period index, first bar, last bar]
    let k = 0;
    for (let i = 0; i < n; i++) {
      const t = raw[i][5];
      while (k < piv.length && piv[k].end <= t) k++;
      if (k >= piv.length || piv[k].start > t) continue;
      const r = runs[runs.length - 1];
      if (r && r[0] === k) r[2] = i; else runs.push([k, i, i]);
    }
    for (const [pk, a, b] of runs) {
      if (pk < firstShown) continue;
      const par = pk % 2;
      names.forEach((nm, j) => {
        const arr = data[j * 2 + par], v = piv[pk].map[nm], col = pivotColor(ind, nm);
        const lastT = arr.length ? arr[arr.length - 1].time : -Infinity;
        if (a > 0 && raw[a - 1][0] > lastT) arr.push({ time: raw[a - 1][0], value: v, color: PIVOT_CLEAR });
        arr.push({ time: raw[a][0], value: v, color: col });            // a flat line needs only its two ends
        if (b > a) arr.push({ time: raw[b][0], value: v, color: col });
        if (b + 1 < n) arr.push({ time: raw[b + 1][0], value: v, color: PIVOT_CLEAR });
      });
    }
  }
  ind.series.forEach((s, j) => s.setData(data[j]));
  ind.pivCount = piv.length; ind.drawT = raw[n - 1][0];
  // only the series holding the current period shows a price label on the scale (the other one is stale)
  const curPar = Math.max(0, piv.length - 1) % 2;
  ind.series.forEach((s, j) => s.applyOptions({ lastValueVisible: ind.prices !== false && j % 2 === curPar }));
}
function refreshPivots() {
  inds.filter(i => i.type === 'pivot' || i.type === 'pdhl').forEach(ind => { computePivots(ind); fillPivots(ind, 0); });
}
/* Safety net: after a timeframe / symbol change the levels can be missing for a moment (data still loading, a slow or failed
   request for the minute candles, a redraw that came before the candles). Every 2 seconds, any pivot indicator that should show
   lines but has none, or is still waiting for its data, is calculated and drawn again - no page refresh needed. */
const PIVTRY = { k: '', n: 0 };
setInterval(() => {
  try {
    if (!raw.length || document.hidden || loadingInds || $('msg').style.display !== 'none' || Date.now() < (PIVTRY.hold || 0)) return;
    let need = false;
    inds.forEach(i => {
      if (i.type !== 'pivot' && i.type !== 'pdhl') return;
      if (!i.series || !i.series.length) return;
      const waiting = /^loading pivot data|^pivot data:/.test(i.pivWarn || '');
      const empty = !i.pivWarn && i.piv && i.piv.length && !i.series.some(x => x.data().length);
      const nopiv = !i.pivWarn && (!i.piv || !i.piv.length) && i.visible !== false && i.type === 'pivot';
      let behind = false;                                   // lines not drawn up to the newest candle, or the newest pivot period is not the current one
      if (!i.pivWarn && i.piv && i.piv.length && i.type === 'pivot') {
        const v = parseIv(i.iv), L = raw[raw.length - 1];
        if (i.drawT !== L[0]) behind = true;
        else if (v && v.kind === 'time' && i.piv[i.piv.length - 1].start !== periodStart(L[5], v.n, anchor)) behind = true;
      }
      if (behind) { const k = 'b' + symbol + tf + raw.length + i.id + (i.piv ? i.piv.length : 0); if (PIVTRY.bk !== k) { PIVTRY.bk = k; PIVTRY.bn = 0; } if (PIVTRY.bn++ < 3) need = true; }
      if (nopiv) { const k = symbol + tf + raw.length + i.iv; if (PIVTRY.k !== k) { PIVTRY.k = k; PIVTRY.n = 0; } if (PIVTRY.n++ < 3) need = true; }
      else if (waiting || empty) need = true;
    });
    if (need) { const t0 = performance.now(); refreshPivots(); bump(); legend(null); const d = performance.now() - t0; if (d > 100) PIVTRY.hold = Date.now() + d * 8; }
  } catch (e) { /* try again next time */ }
}, 1000);
function tailPivots(first) {                // live: extend the lines to new bars, redraw fully at a new period
  inds.filter(i => i.type === 'pivot' || i.type === 'pdhl').forEach(ind => {
    computePivots(ind);
    fillPivots(ind, ind.piv.length !== ind.pivCount ? 0 : first);
  });
}
/* ---- Candle high/low sweeps ----
   Every finished candle of the chosen period (1h by default) gets two solid horizontal lines: its high and
   its low. Each line starts at that candle and runs right until real price trades through it:
     wick through and close back inside -> liquidity SWEEP (marker, line stops there)
     close through                      -> BREAK (line stops; marker only when "Show" = sweeps + breaks)
   Untouched lines stop after `ext` periods. Lines are drawn with 4 points each (transparent lead-in / lead-out,
   see the pivot note above) and packed into as few line series ("lanes") as possible. */
function hlCalc(ind) {
  const iv = parseIv(ind.iv), n = raw.length;
  ind.hlWarn = kind === 'time' && iv && iv.n <= tfSec ? `period ${ind.iv} must be longer than the chart interval ${tf}` : '';
  ind.hl = []; ind.hlEv = [];
  if (!iv || iv.kind !== 'time' || n < 2 || ind.hlWarn) return;
  const T = iv.n, per = [];
  for (let i = 0; i < n; i++) {
    const r = raw[i], b = periodStart(r[5], T, anchor), p = per[per.length - 1];
    if (!p || b > p.start) per.push({ start: b, a: i, b: i, h: r[2], l: r[3] });
    else { p.b = i; if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; }
  }
  const closed = n - 2;                                    // last finished chart bar (n-1 is still forming)
  for (let k = 0; k < per.length - 1; k++) {               // the last period is still forming
    const c = per[k];
    if (k === 0 && raw[0][5] > c.start) continue;          // first period only partly loaded
    const stopT = c.start + T * (1 + Math.max(1, ind.ext));
    for (const side of ['H', 'L']) {
      const v = side === 'H' ? c.h : c.l;
      let j = c.b + 1, end = -1, ev = null;
      for (; j <= closed && raw[j][5] < stopT; j++) {
        const r = raw[j];
        if (side === 'H' ? r[2] > v : r[3] < v) {
          end = j; ev = { idx: j, side, v, k, type: (side === 'H' ? r[4] > v : r[4] < v) ? 'break' : 'sweep' };
          break;
        }
      }
      let active = false;
      if (end < 0) {
        if (j > closed && (j >= n || raw[j][5] < stopT)) { end = n - 1; active = true; }   // still live
        else end = j - 1;                                                                   // expired
      }
      ind.hl.push({ a: c.a, b: end, v, side, active, start: c.start });
      if (ev) ind.hlEv.push(ev);
    }
  }
  ind.hl.sort((x, y) => x.a - y.a);
  ind.hlEv.sort((x, y) => x.idx - y.idx);
}
const HL_CLEAR = 'rgba(0,0,0,0)';
function fillHL(ind) {
  const n = raw.length, lanes = [], laneEnd = [];
  for (const g of ind.hl) {
    let L = laneEnd.findIndex(e => g.a >= e + 3);
    if (L < 0) { L = lanes.length; lanes.push([]); laneEnd.push(0); }
    const arr = lanes[L], col = g.side === 'H' ? ind.cH : ind.cL;
    if (g.a > 0) arr.push({ time: raw[g.a - 1][0], value: g.v, color: HL_CLEAR });
    arr.push({ time: raw[g.a][0], value: g.v, color: col });
    if (g.b > g.a) arr.push({ time: raw[g.b][0], value: g.v, color: col });
    if (g.b + 1 < n) arr.push({ time: raw[g.b + 1][0], value: g.v, color: HL_CLEAR });
    laneEnd[L] = g.active ? Infinity : g.b;
    g.lane = L;
  }
  while (ind.series.length < lanes.length) ind.series.push(chart.addLineSeries({
    color: ind.cH, lineWidth: ind.width || 2, lineStyle: LightweightCharts.LineStyle.Solid,
    visible: ind.visible !== false, priceLineVisible: false, lastValueVisible: false,
    crosshairMarkerVisible: false, title: '',
    ...(ind.fit === false ? { autoscaleInfoProvider: () => null } : {}),
  }));
  ind.series.forEach((s, j) => s.setData(lanes[j] || []));
  ind.hlN = n;
}
function tailHL(first) {                    // live: stretch the still-untouched lines to the new bars
  inds.filter(i => i.type === 'hl' && i.hl && i.hlN).forEach(ind => {
    for (const g of ind.hl) {
      if (!g.active || !ind.series[g.lane]) continue;
      const col = g.side === 'H' ? ind.cH : ind.cL;
      for (let i = Math.max(first, ind.hlN - 1); i < raw.length; i++)
        ind.series[g.lane].update({ time: raw[i][0], value: g.v, color: col });
    }
    ind.hlN = raw.length;
  });
}
function gapAt(r, i) {
  if (!r || i == null) return NaN;
  if (r.up[i] > 0) return r.up[i];
  if (r.dn[i] > 0) return -r.dn[i];
  return isNaN(r.up[i]) ? NaN : 0;
}
// chart-only outcome: first real candle after the signal to touch the target or the stop (stop wins a tie)
function stretchOutcome(s) {
  s.end = Math.min(raw.length - 1, s.idx + 20); s.outcome = null;
  if (s.tp == null) return;
  for (let k = s.idx + 1; k < raw.length && k <= s.idx + 300; k++) {
    const h = raw[k][2], l = raw[k][3];
    const hitSl = s.side === 'sell' ? h >= s.sl : l <= s.sl;
    const hitTp = s.side === 'sell' ? l <= s.tp : h >= s.tp;
    if (hitSl || hitTp) { s.end = k; s.outcome = hitSl ? 'SL' : 'TP'; return; }
    s.end = k;
  }
}
function tstr(t) {                       // t = chart time (id)
  const iso = new Date(disp(realOf(t)) * 1000).toISOString();
  return kind === 'time' && tfSec >= 3600 ? iso.slice(5, 16).replace('T', ' ') : iso.slice(11, 19);
}
/* refreshBos is written as steps so that, right after a symbol change, the page can draw between them (see refreshBosAsync);
   called normally it runs every step in one go, exactly as before. */
function refreshBos() { const g = refreshBosSteps(); while (!g.next().done); }
async function refreshBosAsync(id) {
  const g = refreshBosSteps();
  for (;;) {
    if (id !== reqId) return false;
    if (g.next().done) return true;
    await yieldUI();
  }
}
function* refreshBosSteps() {
  bump();
  for (const ind of inds.filter(i => i.type === 'pivot' || i.type === 'pdhl')) { computePivots(ind); fillPivots(ind, 0); yield; }
  const markers = [];
  inds.filter(i => i.type === 'htf').forEach(htfCalc);
  yield;
  inds.filter(i => i.type === 'burke').forEach(burkeCalc);
  yield;
  inds.filter(i => i.type === 'hdoji').forEach(hdojiCalc);
  yield;
  inds.filter(i => i.type === 'hswitch').forEach(hswitchCalc);
  yield;
  inds.filter(i => i.type === 'chop').forEach(chopCalc);
  yield;
  inds.filter(i => i.type === 'hl').forEach(ind => {
    hlCalc(ind); fillHL(ind);
    if (ind.visible === false) return;
    ind.hlEv.forEach(e => {
      if (e.type === 'break' && ind.show !== 'all') return;
      const col = e.side === 'H' ? ind.cH : ind.cL, sw = e.type === 'sweep';
      markers.push({ time: raw[e.idx][0], position: e.side === 'H' ? 'aboveBar' : 'belowBar',
        shape: sw ? (e.side === 'H' ? 'arrowDown' : 'arrowUp') : 'circle', color: col,
        text: `${ind.iv} ${e.side === 'H' ? 'high' : 'low'} ${sw ? 'sweep' : 'break'}` });
    });
  });
  yield;
  let shownBias = null;
  inds.filter(i => i.type === 'bos').forEach(ind => {
    ind.res = raw.length > 1 ? bosCalc(ha, ha.length - 1, ind.level, ind.trend !== false) : { sig: [], bias: null, since: null };
    ind.res.shown = ind.show === 'all' ? ind.res.sig : ind.res.sig.filter(s => s.flip);
    if (ind.visible === false) return;
    if (!shownBias) shownBias = ind;
    ind.res.shown.forEach(s => markers.push({
      time: raw[s.idx][0], position: s.side === 'sell' ? 'aboveBar' : 'belowBar',
      shape: s.side === 'sell' ? 'arrowDown' : 'arrowUp',
      color: s.side === 'sell' ? ind.sellColor : ind.buyColor,
      text: s.flip ? s.side.toUpperCase() : 'bos',
    }));
  });
  yield;
  inds.filter(i => i.type === 'stretch').forEach(ind => {
    ind.res = raw.length > 1 ? stretchCalc(ha, ha.length - 1, ind, raw.map(r => r[4])) : null;
    if (!ind.res || ind.visible === false) return;
    if (ind.trade === 'momentum' || ind.trade === 'limit') {
      ind.mom = ind.trade === 'limit' ? limitTrades(ind.res, ind) : momentumTrades(ind.res, ind);
      ind.mom.forEach(m => {
        const col = m.side === 'sell' ? ind.sellColor : ind.buyColor, pos = m.side === 'sell' ? 'aboveBar' : 'belowBar';
        markers.push({ time: raw[m.idx][0], position: pos, shape: 'circle', color: col, text: 'stretch' });
        if (m.a != null) markers.push({ time: raw[m.a][0], position: pos, shape: 'square', color: col,
                                        text: m.void ? 'trigger (void)' : 'trigger' });
        if (m.j != null) markers.push({ time: raw[m.j][0], position: pos,
                                        shape: m.side === 'sell' ? 'arrowDown' : 'arrowUp', color: col,
                                        text: m.side.toUpperCase() + (m.fill ? ' ' + m.fill : '') });
      });
      return;
    }
    ind.res.sig.forEach(s => {
      stretchOutcome(s);
      markers.push({
        time: raw[s.idx][0], position: s.side === 'sell' ? 'aboveBar' : 'belowBar',
        shape: s.side === 'sell' ? 'arrowDown' : 'arrowUp',
        color: s.side === 'sell' ? ind.sellColor : ind.buyColor, text: 'stretch ' + s.side,
      });
    });
  });
  yield;
  inds.filter(i => i.type === 'push').forEach(ind => {
    ind.res = raw.length > 1 ? pushRun(ind) : null;
    if (ind.series && ind.series[0] && ind.series[0].applyOptions) ind.series.forEach(x => x.applyOptions({ title: label(ind) }));
    if (!ind.res || ind.visible === false) return;
    [[ind.res.up, 1], [ind.res.dn, -1]].forEach(([r, d]) => {
      for (let i = 0; i < raw.length; i++) {
        const k = r.ev[i]; if (ind.view !== 'full' || !k || k < (ind.showFrom || 1)) continue;
        markers.push({ time: raw[i][0], position: d > 0 ? 'belowBar' : 'aboveBar', shape: d > 0 ? 'arrowUp' : 'arrowDown',
                       color: d > 0 ? ind.cBuy : ind.cSell, text: (d > 0 ? 'HH' : 'LL') + k });
      }
    });
  });
  markers.sort((a, b) => a.time - b.time);
  try { alPush(); } catch (e) { /* alerts must never break the chart */ }
  series.setMarkers(markers);
  const el = $('bias');
  if (!shownBias || !shownBias.res.bias) { el.style.display = shownBias ? 'inline-block' : 'none'; el.textContent = 'Bias: none yet'; el.style.background = 'var(--panel)'; el.style.color = 'var(--muted)'; return; }
  const r = shownBias.res, sell = r.bias === 'sell';
  el.style.display = 'inline-block';
  el.textContent = `Bias: ${r.bias.toUpperCase()} since ${tstr(raw[r.since][0])}`;
  el.style.background = sell ? shownBias.sellColor : shownBias.buyColor;
  el.style.color = '#ffffff';
}

function sma(x, n) {
  const o = new Array(x.length).fill(NaN); let s = 0;
  for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; }
  return o;
}
/* ---- Multi-timeframe: any line indicator can be calculated on the candles of another timeframe ----
   The indicator is computed on higher-timeframe candles built from the chart's own candles (Heikin Ashi or normal,
   like the chart), then every chart candle shows the value of the higher candle it belongs to. Closed mode (default):
   the value of the last CLOSED higher candle, so nothing repaints and nothing looks into the future. Live mode also
   follows the higher candle that is still forming. The timeframe must be longer than the chart interval. */
const MTF_TYPES = ['ema', 'smma', 'sma', 'bb', 'macd', 'atr', 'xover'];
const MTF_PRESETS = ['1s', '5s', '10s', '15s', '30s', '1m', '2m', '3m', '5m', '10m', '15m', '30m', '1h', '2h', '4h', '1d'];
document.getElementById('mtflist').innerHTML = MTF_PRESETS.map(v => `<option value="${v}">`).join('');
function mtfLen(ind) {
  if (!MTF_TYPES.includes(ind.type) || !ind.tf || (kind !== 'time' && kind !== 'tick')) return null;
  const iv = parseIv(ind.tf);            // on a tick chart (100t...) any time frame works: ticks are grouped by their real time
  return iv && iv.kind === 'time' && (kind === 'tick' || iv.n > tfSec) ? iv.n : null;
}
/* A timeframe SHORTER than the chart (e.g. a 1s SMMA on a 15s chart): the shorter candles are loaded in the background, the
   indicator is calculated on them, and each chart candle shows the value at its close (the last short candle inside it). */
const LTF = {};                                   // '1s' -> { n, rows, loading }
function ltfLen(ind) {
  if (!MTF_TYPES.includes(ind.type) || !ind.tf || kind !== 'time') return null;
  const iv = parseIv(ind.tf);
  return iv && iv.kind === 'time' && iv.n < tfSec ? iv.n : null;
}
function ltfQuery(n, since) {
  return `/api/bars?symbol=${encodeURIComponent(symbol)}&kind=time&p=${n}` + (since != null ? `&since=${since}` : secHours > 0 ? `&hours=${secHours}` : '');
}
async function ltfEnsure(ind) {
  const n = ltfLen(ind), key = ind.tf;
  if (!n || LTF[key]) return;
  const L = LTF[key] = { n, rows: [], loading: true };
  try {
    const j = await fetchJ(ltfQuery(n), 60000);
    if (LTF[key] !== L) return;
    if (j.bars) L.rows = j.bars;
  } catch (e) { if (LTF[key] === L) delete LTF[key]; return; }
  L.loading = false;
  inds.filter(i => ltfLen(i) && i.tf === key).forEach(fullData);
  legend(null); bump();
}
let ltfBusy = false;
async function ltfPoll() {                        // keep the short candles live
  if (ltfBusy || RP.on) return;
  const keys = Object.keys(LTF).filter(k => LTF[k] && !LTF[k].loading && LTF[k].rows.length);
  if (!keys.length) return;
  ltfBusy = true;
  try {
    for (const key of keys) {
      const L = LTF[key], id = reqId, since = L.rows[L.rows.length - 1][0];
      const j = await fetchJ(ltfQuery(L.n, since));
      if (LTF[key] !== L || id !== reqId || !j.bars) continue;
      let changed = false;
      for (const c of j.bars) {
        const lastT = L.rows[L.rows.length - 1][0];
        if (c[0] === lastT) { L.rows[L.rows.length - 1] = c; changed = true; } else if (c[0] > lastT) { L.rows.push(c); changed = true; }
      }
      if (changed && raw.length) { inds.filter(i => ltfLen(i) && i.tf === key).forEach(i => tailData(i, Math.max(0, raw.length - 2))); legend(null); bump(); }
    }
  } catch (e) { /* next poll retries */ } finally { ltfBusy = false; }
}
ticker(ltfPoll, 1000);
function ltfCalc(ind, fn) {
  const L = LTF[ind.tf]; if (!L) ltfEnsure(ind);
  const N = raw.length, blank = () => fn(ind).map(a => a.map(() => NaN));
  if (!L || !L.rows.length || !N) return blank();
  const rows = L.rows, M = rows.length, sRaw = raw, sHa = ha; let vals;
  try {
    raw = rows; ha = [];
    if (ctype === 'ha') haFrom(0);
    else for (let k = 0; k < M; k++) ha[k] = { time: rows[k][0], open: rows[k][1], high: rows[k][2], low: rows[k][3], close: rows[k][4] };
    vals = fn(ind);
  } finally { raw = sRaw; ha = sHa; }
  const lim = RP.on ? RP.t : Infinity;
  return vals.map(a => {
    const o = new Array(N); let j = 0;
    for (let i = 0; i < N; i++) {
      const end = Math.min(raw[i][5] + tfSec, lim);
      while (j + 1 < M && rows[j + 1][5] < end) j++;
      o[i] = rows[j][5] < end ? a[j] : NaN;
    }
    return o;
  });
}
function mtf(ind, fn) {
  if (ltfLen(ind)) return ltfCalc(ind, fn);
  const T = mtfLen(ind), n = raw.length;
  if (!T || !n) return fn(ind);
  const rows = [], idx = new Array(n); let last = null;
  for (let i = 0; i < n; i++) {
    const r = raw[i], st = htfStart(r[5], T);
    if (st !== last) { last = st; rows.push([r[0], r[1], r[2], r[3], r[4], r[5], r[6] || 0]); }
    else { const h = rows[rows.length - 1]; if (r[2] > h[2]) h[2] = r[2]; if (r[3] < h[3]) h[3] = r[3]; h[4] = r[4]; h[6] += r[6] || 0; }
    idx[i] = rows.length - 1;
  }
  if (raw[0][5] > htfStart(raw[0][5], T)) { rows.shift(); for (let i = 0; i < n; i++) idx[i]--; }   // first higher candle only partly loaded
  if (!rows.length) return fn(ind).map(a => a.map(() => NaN));
  const sRaw = raw, sHa = ha; let vals;
  try {
    raw = rows; ha = [];
    if (ctype === 'ha') haFrom(0);
    else for (let k = 0; k < rows.length; k++) ha[k] = { time: rows[k][0], open: rows[k][1], high: rows[k][2], low: rows[k][3], close: rows[k][4] };
    vals = fn(ind);
  } finally { raw = sRaw; ha = sHa; }
  const lastP = rows.length - 1, live = !!ind.tfLive;
  return vals.map(a => {
    const o = new Array(n);
    for (let i = 0; i < n; i++) { let p = idx[i]; if (!(live && p === lastP)) p--; o[i] = p >= 0 ? a[p] : NaN; }
    return o;
  });
}
function seeded(x, n, step) {
  const o = new Array(x.length).fill(NaN); let s = 0, prev = NaN;
  for (let i = 0; i < x.length; i++) {
    if (i < n) { s += x[i]; if (i === n - 1) { prev = s / n; o[i] = prev; } }
    else { prev = step(prev, x[i]); o[i] = prev; }
  }
  return o;
}
const ema = (x, n) => { const k = 2 / (n + 1); return seeded(x, n, (p, v) => v * k + p * (1 - k)); };
const smma = (x, n) => seeded(x, n, (p, v) => (p * (n - 1) + v) / n);
function bands(x, n, m) {
  const mid = sma(x, n), up = new Array(x.length).fill(NaN), lo = new Array(x.length).fill(NaN);
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    s2 += x[i] * x[i]; if (i >= n) s2 -= x[i - n] * x[i - n];
    if (i >= n - 1) { const sd = Math.sqrt(Math.max(0, s2 / n - mid[i] * mid[i])); up[i] = mid[i] + m * sd; lo[i] = mid[i] - m * sd; }
  }
  return [up, mid, lo];
}
