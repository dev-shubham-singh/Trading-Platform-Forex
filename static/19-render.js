/* ---------------- overlay rendering ---------------- */
let lastSig = '';
function render() {
  requestAnimationFrame(render);
  const dpr = window.devicePixelRatio || 1, W = chartEl.clientWidth, H = chartEl.clientHeight;
  const vr = ts.getVisibleLogicalRange(), lc = raw.length ? raw[raw.length - 1][4] : 0;
  const sig = [W, H, dpr, vr && vr.from, vr && vr.to, raw.length, lc, series.priceToCoordinate(lc),
               series.priceToCoordinate(lc * 1.001 + 1)].join('|');
  if (!needDraw && sig === lastSig) return;                 // nothing moved: skip this frame
  const redrawBase = needBase || sig !== lastSig;
  needDraw = false; needBase = false; lastSig = sig;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
  }
  if (bcv.width !== cv.width || bcv.height !== cv.height) { bcv.width = cv.width; bcv.height = cv.height; }
  const pw = paneW(), ph = paneH();
  if (redrawBase) {
    if (vcOn()) {
      if (ucv.width !== cv.width || ucv.height !== cv.height) {
        ucv.width = cv.width; ucv.height = cv.height; ucv.style.width = W + 'px'; ucv.style.height = H + 'px';
      }
      uctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      uctx.fillStyle = TH().bg; uctx.fillRect(0, 0, W, H);
      if (raw.length) {
        uctx.save(); uctx.beginPath(); uctx.rect(0, 0, paneW(), paneH()); uctx.clip();
        drawVolCandles(uctx);
        uctx.restore();
      }
    }
    ctx = bctx;                                           // layer 1: indicators (the heavy part), redrawn only when the chart moved or changed
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (raw.length) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip();
      drawKagi();
      drawBandFills();
      drawBos();
      drawStretch();
      drawPushZones();
      drawSessions();
      drawCpiv(pw);
      drawRko(pw);
      drawPconf();
      drawZtrade(pw);
      drawAlerts();
      drawPivots(pw);
      drawPanes(pw, ph);
      drawHtf(pw, ph);
      drawBurke(pw, ph);
      drawHDoji(pw, ph);
      drawChop(pw, ph);
      drawProfiles(pw, ph);
      drawFootprint(pw, ph);
      ctx.restore();
    }
    ctx = mainCtx;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);                     // layer 2: copy the cached indicators, then draw what moves with the mouse
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bcv, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (raw.length) {
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip();
    drawPositions(pw);
    drawPending(pw);
    drawPlan(pw);
    drawReplayPick(pw, ph);
    const all = pending ? drawings.concat([pending]) : drawings;
    for (const d of all) drawOne(d, pw, d.id === sel || d === pending);
    rrPanel();
    drawRemoteCross(pw, ph);
    ctx.restore();
  }
}
['mousedown', 'mouseup', 'wheel', 'keydown', 'keyup', 'input', 'change', 'resize', 'pointerup']
  .forEach(ev => window.addEventListener(ev, bump, { passive: true, capture: true }));
['mousemove', 'touchmove'].forEach(ev => window.addEventListener(ev, bumpLite, { passive: true, capture: true }));
function drawBandFills() {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  const from = Math.max(0, Math.floor(r.from)), to = Math.min(raw.length - 1, Math.ceil(r.to));
  inds.filter(i => i.type === 'bb' && i.visible !== false && i.vals).forEach(ind => {
    const [up, , lo] = ind.vals;
    ctx.fillStyle = rgba(ind.color, 0.07);
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        ctx.beginPath();
        run.forEach((q, j) => j ? ctx.lineTo(q.x, q.yu) : ctx.moveTo(q.x, q.yu));
        for (let j = run.length - 1; j >= 0; j--) ctx.lineTo(run[j].x, run[j].yl);
        ctx.closePath(); ctx.fill();
      }
      run = [];
    };
    for (let k = from; k <= to; k++) {
      if (isNaN(up[k])) { flush(); continue; }
      const x = l2x(k), yu = series.priceToCoordinate(up[k]), yl = series.priceToCoordinate(lo[k]);
      if (x == null || yu == null || yl == null) { flush(); continue; }
      run.push({ x, yu, yl });
    }
    flush();
  });
}
function drawBos() {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  inds.filter(i => i.type === 'bos' && i.visible !== false && i.boxes && i.res).forEach(ind => {
    for (const s of ind.res.shown) {
      if (s.idx < r.from || s.cycles[0].s > r.to) continue;
      const col = s.side === 'sell' ? ind.sellColor : ind.buyColor;
      const xEnd = l2x(s.idx + 0.4);
      if (xEnd == null) continue;
      for (const c of s.cycles) {
        const x1 = l2x(c.s - 0.4);
        const y1 = series.priceToCoordinate(c.top), y2 = series.priceToCoordinate(c.bot);
        if (x1 == null || y1 == null || y2 == null) continue;
        const y = Math.min(y1, y2), h = Math.max(2, Math.abs(y2 - y1));
        ctx.fillStyle = rgba(col, 0.13); ctx.fillRect(x1, y, xEnd - x1, h);
        ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(x1, y, xEnd - x1, h);
      }
      const xs = l2x(Math.min(s.cycles[0].s, s.cycles[1].s) - 0.4), yl = series.priceToCoordinate(s.level);
      if (xs != null && yl != null) {
        ctx.setLineDash([4, 3]); ctx.strokeStyle = col; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(xs, yl); ctx.lineTo(xEnd, yl); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  });
}
function drawMomentum(ind, r) {
  for (const m of ind.mom || []) {
    const lastI = m.j != null ? m.end : m.idx + ind.win;
    if (lastI < r.from || m.idx > r.to) continue;
    const col = m.side === 'sell' ? ind.sellColor : ind.buyColor;
    const lim = ind.trade === 'limit';
    const xs = l2x(m.idx - 0.4),
          xw = l2x((lim ? (m.a != null ? m.a : m.idx + ind.win) : (m.j != null ? m.j : m.idx + ind.win)) + 0.4);
    const yl = series.priceToCoordinate(m.lvl);
    if (xs != null && xw != null && yl != null) {                 // entry level over the waiting window
      ctx.setLineDash([3, 3]); ctx.strokeStyle = col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(xs, yl); ctx.lineTo(xw, yl); ctx.stroke(); ctx.setLineDash([]);
    }
    if (lim && m.a != null) {                                      // the two orders over their lifetimes
      const xa = l2x(m.a + 0.4);
      const xl = l2x(Math.min(m.j != null ? m.j : Infinity, m.a + ind.limValid) + 0.4);
      const xb = l2x(Math.min(m.j != null ? m.j : Infinity, m.a + ind.brkValid) + 0.4);
      const yli = series.priceToCoordinate(m.lim), ybr = series.priceToCoordinate(m.brk);
      ctx.setLineDash([4, 2]); ctx.lineWidth = 1.5;
      if (ind.useLim && xa != null && xl != null && yli != null) {
        ctx.strokeStyle = '#f7c948'; ctx.beginPath(); ctx.moveTo(xa, yli); ctx.lineTo(xl, yli); ctx.stroke();
      }
      if (ind.useBrk && xa != null && xb != null && ybr != null) {
        ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(xa, ybr); ctx.lineTo(xb, ybr); ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    if (m.j == null) continue;
    const x0 = l2x(m.j + 0.5), x1 = l2x(m.end + 0.5);
    const ye = series.priceToCoordinate(m.entry), ysl = series.priceToCoordinate(m.sl), ytp = series.priceToCoordinate(m.tp);
    if ([x0, x1, ye, ysl, ytp].some(v => v == null)) continue;
    const w = Math.max(4, x1 - x0);
    ctx.fillStyle = 'rgba(239,83,80,0.16)'; ctx.fillRect(x0, Math.min(ye, ysl), w, Math.abs(ysl - ye));
    ctx.fillStyle = 'rgba(38,166,154,0.16)'; ctx.fillRect(x0, Math.min(ye, ytp), w, Math.abs(ytp - ye));
    const ybe = lim ? null : series.priceToCoordinate(m.beNeed);
    if (ybe != null) {
      ctx.setLineDash([2, 2]); ctx.strokeStyle = '#f7c948'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, ybe); ctx.lineTo(x0 + w, ybe); ctx.stroke(); ctx.setLineDash([]);
    }
    if (m.outcome) {
      ctx.fillStyle = m.outcome === 'TP' ? '#26a69a' : m.outcome === 'SL' ? '#ef5350' : m.outcome === 'BE' ? '#f7c948' : '#90caf9';
      ctx.fillText(m.outcome, x1 + 4, (m.outcome === 'TP' ? ytp : m.outcome === 'SL' ? ysl : ye) + 4);
    }
  }
}
/* Session high / low lines (gold chart). Hours are UTC. Windows are found from the newest candle backwards, so it stays fast on 1s charts. */
function sessParse(t) {
  const m = /^\s*(\d{1,2}):?(\d{2})?\s*-\s*(\d{1,2}):?(\d{2})?\s*$/.exec(t || ''); if (!m) return null;
  const a = (+m[1]) * 3600 + (+(m[2] || 0)) * 60, b = (+m[3]) * 3600 + (+(m[4] || 0)) * 60;
  return a >= 0 && a < 86400 && b >= 0 && b <= 86400 && a !== b ? [a, b] : null;
}
function sessWarn() {
  const iv = typeof parseIv === 'function' ? parseIv(tf) : null;
  return iv && iv.kind === 'time' && iv.n > 3600 ? 'use a chart of 1h or shorter' : '';
}
let SESSC = { key: '', val: null };
function sessCalc(ind) {
  const n = raw.length, last = raw[n - 1];
  const key = [n, last[0], last[2], last[3], ind.count, ind.aTime, ind.lTime, ind.nTime, ind.aOn, ind.lOn, ind.nOn].join('|') + '|' + ind.id;
  if (SESSC.key === key) return SESSC.val;
  const out = [];
  for (const [p, nm, ab] of [['a', 'Asia', 'ASIA'], ['l', 'London', 'LDN'], ['n', 'New York', 'NY']]) {
    if (ind[p + 'On'] === false) continue;
    const win = sessParse(ind[p + 'Time']); if (!win) continue;
    const [s0, e0] = win, e = e0 > s0 ? e0 : e0 + 86400, wins = [];
    let cur = null;
    for (let k = n - 1; k >= 0; k--) {
      const t = raw[k][5], day = Math.floor(t / 86400), sod = t - day * 86400;
      let id = null;
      if (sod >= s0 && sod < e) id = day; else if (e > 86400 && sod + 86400 >= s0 && sod + 86400 < e) id = day - 1;
      if (id == null) { cur = null; continue; }
      if (!cur || cur.id !== id) {
        if (wins.length >= ind.count) break;
        cur = { id, hi: -Infinity, lo: Infinity, i0: k, i1: k, t0: id * 86400 + s0, nm, ab, col: ind[p + 'Col'] }; wins.push(cur);
      }
      if (raw[k][2] > cur.hi) cur.hi = raw[k][2]; if (raw[k][3] < cur.lo) cur.lo = raw[k][3]; cur.i0 = k;
    }
    wins.forEach((w, j) => { w.next = j ? wins[j - 1].i0 : null; w.live = j === 0 && w.i1 === n - 1; });
    out.push(...wins);
  }
  SESSC = { key, val: out }; return out;
}
let RKC = {};
/* Renko overlay: Renko bricks built from the chart's own candles (each candle is walked open, low, high, close for an up candle,
   open, high, low, close for a down one) and drawn over them. A brick is as wide as the candles it took to form. Wicks: the dip
   against the first brick of a move and the push beyond its last brick, shown only when long enough (a percent of the brick). */
function rkoBuild(box, wm) {
  const n = raw.length, br = [], m = wm * box;
  let anchor = null, dir = 0, lo = 0, hi = 0;
  for (let k = 0; k < n; k++) {
    const r = raw[k], first = br.length, pts = r[4] >= r[1] ? [r[1], r[3], r[2], r[4]] : [r[1], r[2], r[3], r[4]];
    for (let q = 0; q < 4; q++) {
      const p = pts[q];
      if (anchor === null) { anchor = Math.round(p / box) * box; lo = hi = p; continue; }
      if (p < lo) lo = p; if (p > hi) hi = p;
      const a = anchor, n0 = br.length;
      if ((p >= a + box && dir >= 0) || (dir < 0 && p >= a + 2 * box)) {
        let st = dir >= 0 ? a : a + box;
        while (p >= st + box) { br.push({ o: st, c: st + box, h: st + box, l: st, d: 1, k }); st += box; }
        anchor = st; dir = 1;
      } else if ((p <= a - box && dir <= 0) || (dir > 0 && p <= a - 2 * box)) {
        let st = dir <= 0 ? a : a - box;
        while (p <= st - box) { br.push({ o: st, c: st - box, h: st, l: st - box, d: -1, k }); st -= box; }
        anchor = st; dir = -1;
      }
      if (br.length > n0) {
        const f = br[n0], l = br[br.length - 1];
        if (dir > 0) { if (f.l - lo >= m) f.l = Math.min(f.l, lo); if (hi - l.h >= m) l.h = Math.max(l.h, hi); }
        else { if (hi - f.h >= m) f.h = Math.max(f.h, hi); if (l.l - lo >= m) l.l = Math.min(l.l, lo); }
        lo = hi = p;
      }
    }
    const cnt = br.length - first;
    for (let j = 0; j < cnt; j++) br[first + j].x1 = k - 0.5 + (j + 1) / cnt;      // the brick ends inside the candle that completed it
  }
  let prev = -0.5; for (const b of br) { b.x0 = prev; prev = b.x1; }
  return br;
}
function rkoAtr(ind) {
  let rows = raw;
  if (ind.atrIv !== 'chart') {                                          // measure the ATR on bigger candles made from the loaded ones
    const iv = parseIv(ind.atrIv); if (!iv || iv.kind !== 'time' || iv.n <= (kind === 'time' ? tfSec : 1)) { rows = raw; }
    else {
      rows = [];
      for (const r of raw) { const b = periodStart(r[5], iv.n, anchor), p = rows[rows.length - 1]; if (!p || b > p.b) rows.push({ b, 2: r[2], 3: r[3], 4: r[4] }); else { if (r[2] > p[2]) p[2] = r[2]; if (r[3] < p[3]) p[3] = r[3]; p[4] = r[4]; } }
    }
  }
  let a = 0;
  for (let i = 1; i < rows.length; i++) { const tr = Math.max(rows[i][2] - rows[i][3], Math.abs(rows[i][2] - rows[i - 1][4]), Math.abs(rows[i][3] - rows[i - 1][4])), L = Math.min(ind.atrLen, i); a = a ? (a * (L - 1) + tr) / L : tr; }
  return a;
}
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('.rkre'); if (!b) return;
  inds.filter(i => i.type === 'rko').forEach(i => { i.fzKey = ''; }); saveInds(); bump(); renderPanel();
});
function rkoCalc(ind) {
  const n = raw.length;
  if (kind !== 'time') return { warn: 'use a time chart (candles) for the overlay', br: [], box: 0, avg: 0 };
  if (n < 5) return { warn: '', br: [], box: 0, avg: 0 };
  const L = raw[n - 1], key = [n, L[2], L[3], L[4], tf, ind.mode, ind.box, ind.atrLen, ind.atrMult, ind.atrIv, ind.cpb, ind.lock, ind.fzKey, ind.wicks !== false ? ind.wm : 'x'].join('|');
  if (RKC[ind.id] && RKC[ind.id].key === key) return RKC[ind.id].val;
  const wm = ind.wicks !== false ? ind.wm / 100 : 1e9;
  let box = 0;
  if (ind.mode === 'manual') box = Number(ind.box);
  else if (ind.mode === 'cpb') {                                        // find the size whose bricks cover about N candles each (bisection)
    let lo = 0, hi = 1;
    for (const r of raw) { if (r[2] - r[3] > hi) hi = r[2] - r[3]; }
    lo = hi / 2000; hi = hi * 40;
    for (let it = 0; it < 14; it++) {
      const mid = Math.sqrt(lo * hi), b = rkoBuild(mid, 1e9).length || 1;
      if (n / b > ind.cpb) hi = mid; else lo = mid;                      // too many candles per brick: the brick is too big
    }
    box = Math.sqrt(lo * hi);
  } else box = rkoAtr(ind) * ind.atrMult;
  if (ind.mode !== 'manual' && ind.lock !== false && box > 0) {          // size locked: worked out once, then kept (no change with every candle)
    const fk = [symbol, tf, ind.mode, ind.atrLen, ind.atrMult, ind.atrIv, ind.cpb].join('|');
    if (ind.fzKey === fk && ind.fzBox > 0) box = ind.fzBox;
    else { box = +box.toPrecision(3); ind.fzKey = fk; ind.fzBox = box; setTimeout(() => { saveInds(); renderPanel(); }, 0); }
  }
  if (!(box > 0)) return { warn: ind.mode === 'manual' ? 'type a brick size' : 'no size could be worked out yet', br: [], box: 0, avg: 0 };
  const br = rkoBuild(box, wm);
  const val = { warn: '', br, box, avg: br.length ? n / br.length : 0 };
  RKC[ind.id] = { key, val }; return val;
}
const RKO_HALO = () => getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#131722';
function drawRko(pw) {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  inds.filter(i => i.type === 'rko' && i.visible !== false).forEach(ind => {
    const c = rkoCalc(ind); if (!c.br.length) return;
    ctx.lineWidth = 1;
    for (const b of c.br) {
      if (b.x1 < r.from - 1 || b.x0 > r.to + 1) continue;
      const xa = l2x(b.x0), xb = l2x(b.x1); if (xa == null || xb == null) continue;
      const ya = series.priceToCoordinate(b.o), yb = series.priceToCoordinate(b.c); if (ya == null || yb == null) continue;
      const col = b.d > 0 ? ind.cUp : ind.cDn, top = Math.min(ya, yb), h = Math.max(1, Math.abs(yb - ya)), x = Math.max(0, xa), w = Math.min(pw, xb) - x;
      if (w <= 0) continue;
      ctx.globalAlpha = ind.alpha; ctx.fillStyle = col; ctx.fillRect(x, top, w, h);
      ctx.globalAlpha = Math.min(1, ind.alpha + 0.35); ctx.strokeStyle = col; ctx.strokeRect(x + 0.5, top + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
      if (ind.wicks !== false && (b.h > Math.max(b.o, b.c) + 1e-9 || b.l < Math.min(b.o, b.c) - 1e-9)) {
        const yh = series.priceToCoordinate(b.h), yl = series.priceToCoordinate(b.l), xm = Math.round((xa + xb) / 2) + 0.5;
        if (yh != null && yl != null && xm >= 0 && xm <= pw) {                 // a straight line with a thin dark outline: stands out on any candle
          const wc = ind.wOwn ? ind.cWick : col, ww = ind.wW || 2;
          const seg = () => { ctx.beginPath(); ctx.moveTo(xm, yh); ctx.lineTo(xm, yl); ctx.stroke(); };
          ctx.globalAlpha = 0.85; ctx.strokeStyle = RKO_HALO(); ctx.lineWidth = ww + 2; seg();
          ctx.globalAlpha = 1; ctx.strokeStyle = wc; ctx.lineWidth = ww; seg(); ctx.lineWidth = 1;
        }
      }
    }
    ctx.globalAlpha = 1;
  });
}
let CPC = {};
/* Candle pivots: the previous N finished candles (the forming candle is left out) give the high, low and close, and the
   chosen pivot formula turns them into P and R1..R8 / S1..S8. Counted in candles, so it works on any timeframe, Renko included. */
function cpivCalc(ind) {
  const n = raw.length, N = Math.max(2, ind.n | 0);
  if (n < 3) return { warn: 'not enough candles loaded', lv: [] };
  const end = n - 1, st = Math.max(0, end - N), last = raw[end - 1];
  const key = [end, last[2], last[3], last[4], N, ind.ptype, ind.nlev, tf, kind].join('|');
  if (CPC[ind.id] && CPC[ind.id].key === key) return CPC[ind.id].val;
  let H = -Infinity, L = Infinity;
  for (let i = st; i < end; i++) { if (raw[i][2] > H) H = raw[i][2]; if (raw[i][3] < L) L = raw[i][3]; }
  const C = raw[end - 1][4], all = pivotLevels(ind.ptype, H, L, C, raw[end][1]);
  const lv = Object.entries(all).filter(([nm]) => nm === 'P' || Number(nm.slice(1)) <= ind.nlev).sort((a, b) => b[1] - a[1]);
  const val = { warn: end - st < N ? `only ${end - st} candles loaded (asked for ${N})` : '', lv, H, L, C, st, end };
  CPC[ind.id] = { key, val }; return val;
}
function drawCpiv(pw) {
  inds.filter(i => i.type === 'cpiv' && i.visible !== false).forEach(ind => {
    const c = cpivCalc(ind); if (!c.lv.length) return;
    const x0 = Math.max(0, l2x(c.st) ?? 0);
    ctx.font = '10px sans-serif'; ctx.textBaseline = 'alphabetic'; ctx.lineWidth = ind.width || 1;
    for (const [nm, v] of c.lv) {
      const y = series.priceToCoordinate(v); if (y == null || y < -2 || y > paneH() + 2) continue;
      const col = nm === 'P' ? ind.cP : nm[0] === 'R' ? ind.cR : ind.cS;
      ctx.globalAlpha = nm === 'P' ? 0.95 : 0.8; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(pw, y); ctx.stroke();
      if (ind.labels !== false || ind.prices !== false) {
        ctx.fillStyle = col; ctx.globalAlpha = 0.95; ctx.textAlign = 'right';
        ctx.fillText((ind.labels !== false ? nm + ' ' : '') + (ind.prices !== false ? fmt(v) : ''), pw - 4, y - 3); ctx.textAlign = 'left';
      }
    }
    ctx.globalAlpha = 1;
  });
}
let ZTC = {};
/* Zone trades: in each pivot period, a BUY zone (S1 to S2) and a SELL zone (R1 to R2). The entry is the first break of structure (BOS)
   inside the zone: a close above the last swing high (buy) / below the last swing low (sell) while the close is inside the zone.
   The stop goes behind the last N liquidity sweeps before the entry. After the entry the trade is followed to the end of the period. */
function ztradeCalc(ind) {
  const n = raw.length, pind = inds.find(i => i.type === 'pivot' && i.visible !== false && i.piv && i.piv.length && !i.pivWarn);
  if (!n) return { warn: '', trades: [], zones: [] };
  if (!pind) return { warn: 'add a Pivot points indicator first', trades: [], zones: [] };
  const last = raw[n - 1], key = [n, last[2], last[3], last[4], tf, pind.id + ':' + pind.piv.length + ':' + pind.piv[pind.piv.length - 1].start, ind.hist, ind.swK, ind.swN, ind.buf, ind.maxPer].join('|');
  if (ZTC[ind.id] && ZTC[ind.id].key === key) return ZTC[ind.id].val;
  const K = Math.max(1, ind.swK | 0), N = Math.max(1, ind.swN | 0), per = pind.piv.slice(-Math.max(1, ind.hist | 0));
  const t0 = per[0].start, kStart = (() => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (raw[m][5] < t0) lo = m + 1; else hi = m; } return lo; })();
  const from = Math.max(K + 2, kStart - 400), atr = new Float64Array(n);
  for (let i = 1, a = 0; i < n; i++) { const tr = Math.max(raw[i][2] - raw[i][3], Math.abs(raw[i][2] - raw[i - 1][4]), Math.abs(raw[i][3] - raw[i - 1][4])); a = a ? (a * 13 + tr) / 14 : tr; atr[i] = a; }
  const zones = [], trades = [];
  for (const p of per) {
    const m = Object.fromEntries(p.lv), mk = (a, b, side) => (isFinite(m[a]) && isFinite(m[b])) ? zones.push({ side, p, lo: Math.min(m[a], m[b]), hi: Math.max(m[a], m[b]), nm: a + '-' + b }) : 0;
    mk('S1', 'S2', 1); mk('R1', 'R2', -1);
  }
  const zOf = new Map(); zones.forEach(z => { (zOf.get(z.p) || zOf.set(z.p, []).get(z.p)).push(z); });
  let lastH = null, lastL = null, hCount = new Map();
  const sweeps = [];                                                  // confirmed stop hunts so far: { i, lo?: price, hi?: price }
  const isSwL = j => { for (let m = 1; m <= K; m++) if (raw[j - m][3] < raw[j][3] || raw[j + m][3] <= raw[j][3]) return false; return true; };
  const isSwH = j => { for (let m = 1; m <= K; m++) if (raw[j - m][2] > raw[j][2] || raw[j + m][2] >= raw[j][2]) return false; return true; };
  const openL = [], openH = [];                                      // swing lows / highs not yet swept
  let pi = 0;
  for (let k = from; k < n; k++) {
    const j = k - K;                                                  // swing at j is confirmed now
    if (j > K) {
      if (isSwL(j)) { openL.push({ j, p: raw[j][3] }); lastL = { j, p: raw[j][3] }; }
      if (isSwH(j)) { openH.push({ j, p: raw[j][2] }); lastH = { j, p: raw[j][2] }; }
    }
    const c = raw[k][4], t = raw[k][5];
    for (let q = openL.length - 1; q >= 0; q--) if (raw[k][3] < openL[q].p) { if (c > openL[q].p) sweeps.push({ i: k, lo: raw[k][3] }); openL.splice(q, 1); }
    for (let q = openH.length - 1; q >= 0; q--) if (raw[k][2] > openH[q].p) { if (c < openH[q].p) sweeps.push({ i: k, hi: raw[k][2] }); openH.splice(q, 1); }
    while (pi < per.length - 1 && t >= per[pi].end) pi++;
    const p = per[pi]; if (!p || t < p.start || t >= p.end) continue;
    for (const z of zOf.get(p) || []) {
      if (c < z.lo || c > z.hi) continue;
      const key2 = z.nm + p.start; if ((hCount.get(key2) || 0) >= ind.maxPer) continue;
      const bos = z.side > 0 ? lastH && c > lastH.p && raw[k - 1][4] <= lastH.p : lastL && c < lastL.p && raw[k - 1][4] >= lastL.p;
      if (!bos) continue;
      const buf = atr[k] * ind.buf, used = [];
      for (let q = sweeps.length - 1; q >= 0 && used.length < N; q--) { const sw = sweeps[q]; if (z.side > 0 ? sw.lo != null && sw.lo < c : sw.hi != null && sw.hi > c) used.push(sw); }
      let sl, fb = false;
      if (used.length) sl = z.side > 0 ? Math.min(...used.map(u => u.lo)) - buf : Math.max(...used.map(u => u.hi)) + buf;
      else { sl = z.side > 0 ? z.lo - buf : z.hi + buf; fb = true; }          // no stop hunt found: the outer edge of the zone
      const risk = Math.abs(c - sl); if (!(risk > 0)) continue;
      let hitSL = false, exitK = null, rMax = 0, rEnd = 0;
      for (let u = k + 1; u < n && raw[u][5] < p.end; u++) {
        if (z.side > 0 ? raw[u][3] <= sl : raw[u][2] >= sl) { hitSL = true; exitK = u; break; }
        rMax = Math.max(rMax, z.side > 0 ? (raw[u][2] - c) / risk : (c - raw[u][3]) / risk); exitK = u;
      }
      if (exitK == null) exitK = k;
      trades.push({ k, side: z.side, z: z.nm, entry: c, sl, risk, used, fb, hitSL, exitK, rMax, live: !hitSL && exitK === n - 1 && n - 1 < Infinity && last[5] < p.end });
      hCount.set(key2, (hCount.get(key2) || 0) + 1);
    }
  }
  const val = { warn: '', trades, zones, per }; ZTC[ind.id] = { key, val }; return val;
}
function drawZtrade(pw) {
  const r = ts.getVisibleLogicalRange(); if (!r || !raw.length) return;
  inds.filter(i => i.type === 'ztrade' && i.visible !== false).forEach(ind => {
    const zt = ztradeCalc(ind); if (zt.warn) return;
    ctx.font = '10px sans-serif'; ctx.textBaseline = 'alphabetic';
    if (ind.shade !== false) for (const z of zt.zones) {
      const xa = l2x(t2l(z.p.start) - 0.5), xb = l2x(t2l(z.p.end) - 0.5), yt = series.priceToCoordinate(z.hi), yb = series.priceToCoordinate(z.lo);
      if (xa == null || xb == null || yt == null || yb == null) continue;
      const x0 = Math.max(0, xa), x1 = Math.min(pw, xb); if (x1 - x0 < 2) continue;
      const col = z.side > 0 ? ind.cBuy : ind.cSell;
      ctx.globalAlpha = 0.07; ctx.fillStyle = col; ctx.fillRect(x0, yt, x1 - x0, Math.max(1, yb - yt));
      ctx.globalAlpha = 0.45; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.strokeRect(x0, yt, x1 - x0, Math.max(1, yb - yt)); ctx.setLineDash([]);
      if (x1 - x0 > 70) { ctx.globalAlpha = 0.8; ctx.fillStyle = col; ctx.fillText(`${z.side > 0 ? 'BUY' : 'SELL'} zone ${z.nm}`, x0 + 4, yt + 10); }
      ctx.globalAlpha = 1;
    }
    for (const t of zt.trades) {
      if (t.exitK < r.from || t.k > r.to) continue;
      const col = t.side > 0 ? ind.cBuy : ind.cSell, x = l2x(t.k), xe = l2x(t.exitK + 0.5), ye = series.priceToCoordinate(t.entry), ys = series.priceToCoordinate(t.sl);
      if (x == null || xe == null || ye == null || ys == null) continue;
      const xr = Math.max(xe, x + 30);
      ctx.globalAlpha = 0.9; ctx.lineWidth = 1.5; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(x, ye); ctx.lineTo(xr, ye); ctx.stroke();                         // entry
      ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(x, ys); ctx.lineTo(xr, ys); ctx.stroke(); ctx.setLineDash([]);                                            // stop
      ctx.globalAlpha = 0.18; ctx.fillStyle = '#ef5350'; ctx.fillRect(x, Math.min(ye, ys), xr - x, Math.abs(ys - ye));                                              // risk box
      ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.beginPath();
      const d = t.side > 0 ? -1 : 1; ctx.moveTo(x, ye); ctx.lineTo(x - 5, ye - d * 10); ctx.lineTo(x + 5, ye - d * 10); ctx.closePath(); ctx.fill();               // entry arrow
      for (const u of t.used) { const px = l2x(u.i), py = series.priceToCoordinate(u.lo != null ? u.lo : u.hi); if (px == null || py == null) continue; ctx.beginPath(); ctx.arc(px, py, 3, 0, 6.3); ctx.fill(); }   // the stop hunts the stop sits behind
      if (t.hitSL) { ctx.fillStyle = '#ef5350'; ctx.font = 'bold 11px sans-serif'; ctx.fillText('\u2715', xe - 4, ys + (t.side > 0 ? 12 : -4)); ctx.font = '10px sans-serif'; }
      if (ind.labels !== false) {
        ctx.fillStyle = col; ctx.globalAlpha = 0.95;
        const res = t.hitSL ? 'stopped' : t.live ? 'running' : 'ended';
        ctx.fillText(`${t.side > 0 ? 'BUY' : 'SELL'} ${t.z} ${fmt(t.entry)}`, x + 8, ye + (t.side > 0 ? 14 : -8));
        ctx.fillText(`SL ${fmt(t.sl)}${t.fb ? ' (zone edge, no sweep)' : ''}  risk ${t.risk.toFixed(2)}`, x + 8, ys + (t.side > 0 ? 12 : -4));
        if (ind.rr !== false) ctx.fillText(`${res}, best +${t.rMax.toFixed(1)}R`, x + 8, ye + (t.side > 0 ? 26 : -20));
        ctx.globalAlpha = 1;
      }
    }
  });
}
let PCONFC = {};
function pconfCalc(ind) {
  const n = raw.length;
  if (!n) return { warn: '', fvg: [], lv: [], atr: 0 };
  const pind = inds.find(i => i.type === 'pivot' && i.visible !== false && i.piv && i.piv.length && !i.pivWarn);
  const last = raw[n - 1], key = [n, last[2], last[3], last[4], tf, pind ? pind.id + ':' + pind.piv.length + ':' + pind.piv[pind.piv.length - 1].start : 'none', ind.look, ind.fvgMin, ind.band, ind.buf, ind.fvgMax, ind.atOnly, ind.swK].join('|');
  if (PCONFC[ind.id] && PCONFC[ind.id].key === key) return PCONFC[ind.id].val;
  const look = Math.max(30, ind.look | 0), i0 = Math.max(2, n - look);
  let a = 0; const L = 14;                                            // ATR(14), Wilder
  for (let i = Math.max(1, n - look - 50); i < n; i++) {
    const tr = Math.max(raw[i][2] - raw[i][3], Math.abs(raw[i][2] - raw[i - 1][4]), Math.abs(raw[i][3] - raw[i - 1][4]));
    a = a ? (a * (L - 1) + tr) / L : tr;
  }
  const atr = a, band = atr * ind.band, lv = [];
  if (pind) {                                                          // levels of the pivot period that holds the last candle
    const t = last[5], pv = pind.piv.find(p => t >= p.start && t < p.end) || pind.piv[pind.piv.length - 1];
    let tot = 0;
    for (let k = i0; k < n; k++) tot += raw[k][6] || 1;
    for (const [name, v] of pv.lv) {
      let vol = 0;
      for (let k = i0; k < n; k++) {
        const h = raw[k][2], l = raw[k][3], ov = Math.min(h, v + band) - Math.max(l, v - band);
        if (ov < 0 || (h === l && Math.abs(h - v) > band)) continue;
        vol += (raw[k][6] || 1) * (h > l ? Math.min(1, ov / (h - l)) : 1);
      }
      lv.push({ name, v, vol, share: tot ? vol / tot * 100 : 0 });
    }
    const avg = lv.reduce((s, x) => s + x.vol, 0) / (lv.length || 1), mx = Math.max(1, ...lv.map(x => x.vol));
    lv.forEach(x => { x.r = avg ? x.vol / avg : 0; x.w = x.vol / mx; x.tag = x.r >= 1.5 ? 'HIGH vol' : x.r <= 0.5 ? 'LOW vol' : ''; });
  }
  let fv = [];
  for (let i = i0; i < n; i++) {                                       // fair value gaps, still unfilled (shrunk by later candles)
    let z = null;
    if (raw[i][3] > raw[i - 2][2]) z = { d: 1, lo: raw[i - 2][2], hi: raw[i][3] };
    else if (raw[i][2] < raw[i - 2][3]) z = { d: -1, hi: raw[i - 2][3], lo: raw[i][2] };
    if (!z || z.hi - z.lo < ind.fvgMin * atr) continue;
    z.i = i - 1; z.i0 = i - 1;
    for (let j = i + 1; j < n && z; j++) {
      if (z.d > 0) { if (raw[j][3] <= z.lo) z = null; else if (raw[j][3] < z.hi) z.hi = raw[j][3]; }
      else { if (raw[j][2] >= z.hi) z = null; else if (raw[j][2] > z.lo) z.lo = raw[j][2]; }
    }
    if (!z || z.hi - z.lo < ind.fvgMin * atr * 0.5) continue;
    const at = lv.find(x => z.hi >= x.v - band && z.lo <= x.v + band); z.at = at ? at.name : '';
    if (ind.atOnly && !z.at) continue;
    fv.push(z);
  }
  /* liquidity sweeps ("stop hunts"): a candle whose wick goes beyond an earlier swing low / high and then closes back inside it */
  const K = Math.max(1, ind.swK | 0), swLo = [], swHi = [];
  for (let j = Math.max(K, n - look); j < n - K; j++) {
    let isL = true, isH = true;
    for (let m = 1; m <= K && (isL || isH); m++) { if (raw[j - m][3] < raw[j][3] || raw[j + m][3] <= raw[j][3]) isL = false; if (raw[j - m][2] > raw[j][2] || raw[j + m][2] >= raw[j][2]) isH = false; }
    for (let i = j + K + 1; i < n && (isL || isH); i++) {
      if (isL && raw[i][3] < raw[j][3]) { if (raw[i][4] > raw[j][3]) swLo.push({ i, p: raw[i][3], lvl: raw[j][3] }); isL = false; }        // wick took the low and closed back above it
      if (isH && raw[i][2] > raw[j][2]) { if (raw[i][4] < raw[j][2]) swHi.push({ i, p: raw[i][2], lvl: raw[j][2] }); isH = false; }
    }
  }
  swLo.sort((a, b) => b.i - a.i); swHi.sort((a, b) => b.i - a.i);
  const px = last[4];
  fv.sort((p, q) => Math.abs((p.hi + p.lo) / 2 - px) - Math.abs((q.hi + q.lo) / 2 - px));
  fv = fv.slice(0, Math.max(1, ind.fvgMax | 0));
  const val = { warn: pind || ind.fvgOn !== false && !ind.volOn && !ind.slOn ? '' : 'add a Pivot points indicator for volume / stop ideas', fvg: fv, lv, atr, band, px, swLo, swHi };
  if (!pind && (ind.volOn !== false || ind.slOn)) val.warn = 'add a Pivot points indicator for volume / stop ideas';
  PCONFC[ind.id] = { key, val }; return val;
}
function drawPconf() {
  const r = ts.getVisibleLogicalRange(); if (!r || !raw.length) return;
  const pw = paneW();
  inds.filter(i => i.type === 'pconf' && i.visible !== false).forEach(ind => {
    const c = pconfCalc(ind), n = raw.length; if (!c.atr) return;
    ctx.font = '10px sans-serif'; ctx.textBaseline = 'alphabetic';
    if (ind.fvgOn !== false) for (const z of c.fvg) {
      const x0 = l2x(z.i - 0.5), yt = series.priceToCoordinate(z.hi), yb = series.priceToCoordinate(z.lo);
      if (x0 == null || yt == null || yb == null) continue;
      const col = z.d > 0 ? ind.cUp : ind.cDn, xs = Math.max(0, x0), h = Math.max(2, yb - yt);
      ctx.globalAlpha = 0.16; ctx.fillStyle = col; ctx.fillRect(xs, yt, pw - xs, h);
      ctx.globalAlpha = 0.7; ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.setLineDash([4, 3]); ctx.strokeRect(xs, yt, pw - xs, h); ctx.setLineDash([]);
      ctx.globalAlpha = 0.95; ctx.fillStyle = col; ctx.fillText(`FVG ${z.d > 0 ? '\u2191' : '\u2193'}${z.at ? ' @' + z.at : ''}`, Math.max(xs, 4) + 3, yt + 10);
      ctx.globalAlpha = 1;
    }
    if (ind.volOn !== false) for (const l of c.lv) {
      const y = series.priceToCoordinate(l.v); if (y == null || y < 0 || y > paneH()) continue;
      const w = 12 + 70 * l.w, col = l.r >= 1.5 ? '#ffb74d' : l.r <= 0.5 ? '#78909c' : '#90a4ae';
      ctx.globalAlpha = 0.55; ctx.fillStyle = col; ctx.fillRect(pw - w - 4, y - 3, w, 6);
      ctx.globalAlpha = 0.95; ctx.textAlign = 'right'; ctx.fillStyle = col;
      ctx.fillText(`${l.name}  ${l.share.toFixed(0)}% vol${l.tag ? '  ' + l.tag : ''}`, pw - w - 8, y + 3); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
    if (ind.slOn) {
      const spr = status && status.ask != null && status.bid != null ? Math.max(0, status.ask - status.bid) : 0;
      const tri = (i, p, d) => { const x = l2x(i), y = series.priceToCoordinate(p); if (x == null || y == null) return; ctx.beginPath(); ctx.moveTo(x, y + d * 2); ctx.lineTo(x - 4, y + d * 9); ctx.lineTo(x + 4, y + d * 9); ctx.closePath(); ctx.fill(); };
      const line = (sl, d, why) => {
        const y = series.priceToCoordinate(sl); if (y == null) return;
        const col = d > 0 ? ind.cUp : ind.cDn, x0 = Math.max(0, pw - 330);
        ctx.globalAlpha = 0.95; ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(pw, y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = col; ctx.textAlign = 'right';
        ctx.fillText(`${d > 0 ? 'BUY' : 'SELL'} stop idea ${fmt(sl)}  (${Math.abs(c.px - sl).toFixed(2)} from price; ${why})`, pw - 4, y + (d > 0 ? 12 : -4)); ctx.textAlign = 'left'; ctx.globalAlpha = 1;
      };
      if (ind.slMode !== 'level') {                                    // behind the last N liquidity sweeps
        const N = Math.max(1, ind.swN | 0), buf = c.atr * ind.swBuf;
        const lo = c.swLo.filter(z => z.p < c.px).slice(0, N), hi = c.swHi.filter(z => z.p > c.px).slice(0, N);
        ctx.fillStyle = ind.cUp; ctx.globalAlpha = 0.9; lo.forEach(z => tri(z.i, z.p, 1)); ctx.fillStyle = ind.cDn; hi.forEach(z => tri(z.i, z.p, -1)); ctx.globalAlpha = 1;
        if (lo.length) line(Math.min(...lo.map(z => z.p)) - buf, 1, `below the last ${lo.length} sweep${lo.length > 1 ? 's' : ''} of lows`);
        if (hi.length) line(Math.max(...hi.map(z => z.p)) + buf + spr, -1, `above the last ${hi.length} sweep${hi.length > 1 ? 's' : ''} of highs, incl. spread`);
        if (!lo.length && !hi.length) { ctx.fillStyle = '#90a4ae'; ctx.textAlign = 'right'; ctx.fillText('no stop hunts found in the look-back: raise Look back or lower Swing size', pw - 4, 40); ctx.textAlign = 'left'; }
        return;
      }
      if (!c.lv.length) return;
      const buf = c.atr * ind.buf, below = c.lv.filter(l => l.v < c.px).sort((a, b) => b.v - a.v)[0], above = c.lv.filter(l => l.v > c.px).sort((a, b) => a.v - b.v)[0];
      const idea = (l, d) => {
        if (!l) return;
        let sl = l.v - d * buf, why = `${buf.toFixed(2)} beyond ${l.name}`;
        for (const z of c.fvg) {
          if (z.hi < l.v - c.band || z.lo > l.v + c.band) continue;
          const e = d > 0 ? z.lo - c.atr * 0.1 : z.hi + c.atr * 0.1;
          if (d > 0 ? e < sl : e > sl) { sl = e; why = `past the FVG at ${l.name}`; }
        }
        line(sl + (d < 0 ? spr : 0), d, why);
      };
      idea(below, 1); idea(above, -1);
    }
  });
}
function drawSessions() {
  const r = ts.getVisibleLogicalRange(); if (!r || !raw.length) return;
  inds.filter(i => i.type === 'sess' && i.visible !== false).forEach(ind => {
    if (sessWarn()) return;
    const wins = sessCalc(ind), n = raw.length, sp = (l2x(1) || 0) - (l2x(0) || 0), shade = Math.max(0, Math.min(100, Number(ind.shade) || 0)) / 100;
    ctx.font = '10px sans-serif'; ctx.textBaseline = 'alphabetic';
    for (const w of wins) {
      const iEnd = ind.run === 'now' ? n - 1 + 0.5 : ind.run === 'next' && w.next != null ? w.next - 0.5 : w.i1 + 0.5;
      if (iEnd < r.from || w.i0 > r.to) continue;
      const x0 = l2x(w.i0 - 0.5), x1 = l2x(iEnd), xs = l2x(w.i1 + 0.5), yh = series.priceToCoordinate(w.hi), yl = series.priceToCoordinate(w.lo);
      if (x0 == null || x1 == null || yh == null || yl == null) continue;
      if (shade > 0 && xs != null) { ctx.globalAlpha = shade * 0.7; ctx.fillStyle = w.col; ctx.fillRect(x0, Math.min(yh, yl), Math.max(1, xs - x0), Math.max(1, Math.abs(yl - yh))); }
      if (ind.vlines) { ctx.globalAlpha = 0.45; ctx.strokeStyle = w.col; ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x0, paneH()); ctx.stroke(); ctx.setLineDash([]); }
      ctx.globalAlpha = 0.9; ctx.strokeStyle = w.col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, yh); ctx.lineTo(x1, yh); ctx.moveTo(x0, yl); ctx.lineTo(x1, yl); ctx.stroke();
      if (ind.labels !== false) {
        ctx.fillStyle = w.col; ctx.globalAlpha = 0.95;
        const lx = Math.max(x0, 4) + 3, f = v => fmt(v);
        ctx.fillText(`${w.ab} H${ind.prices !== false ? ' ' + f(w.hi) : ''}`, lx, yh - 3);
        ctx.fillText(`${w.ab} L${ind.prices !== false ? ' ' + f(w.lo) : ''}`, lx, yl + 11);
      }
      ctx.globalAlpha = 1;
    }
  });
}
function drawPushZones() {
  const r = ts.getVisibleLogicalRange(); if (!r || !raw.length) return;
  ctx.font = '11px sans-serif';
  const sp = (l2x(1) || 0) - (l2x(0) || 0);                          // pixels per candle: text is only drawn when there is room
  inds.filter(i => i.type === 'push' && i.visible !== false && i.view === 'full' && i.zones !== false && i.res && i.res.zones).forEach(ind => {
    const from = Math.max(1, ind.zoneFrom || 1), to = ind.zoneTo || 0, ext = ind.zoneExt || 0, n = raw.length;
    for (const z of ind.res.zones) {
      if (z.k < from || (to && z.k > to)) continue;
      if ((ind.side === 'long' && z.d < 0) || (ind.side === 'short' && z.d > 0)) continue;
      const i1 = z.i1 + ext;
      if (i1 < r.from || z.i0 > r.to) continue;
      const x0 = l2x(z.i0 - 0.4), x1 = l2x(i1 + 0.5), y0 = series.priceToCoordinate(z.hi), y1 = series.priceToCoordinate(z.lo);
      if (x0 == null || x1 == null || y0 == null || y1 == null) continue;
      const col = z.d > 0 ? ind.cBuy : ind.cSell, top = Math.min(y0, y1), h = Math.max(2, Math.abs(y1 - y0));
      ctx.globalAlpha = Number(ind.zoneAlpha) || 0.18; ctx.fillStyle = col; ctx.fillRect(x0, top, Math.max(4, x1 - x0), h); ctx.globalAlpha = 1;
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.strokeRect(x0, top, Math.max(4, x1 - x0), h);
      if (ind.zoneLabel !== false && sp >= 6) { ctx.fillStyle = col; ctx.fillText(`${z.d > 0 ? 'BUY' : 'SELL'} ${z.d > 0 ? 'HH' : 'LL'}${z.k}`, x0 + 3, z.d > 0 ? top + h + 12 : top - 4); }
    }
  });
  /* swing lines (candle mode): the level of the last red / green candle, drawn up to the candle that broke it; the open one runs to the last candle */
  inds.filter(i => i.type === 'push' && i.visible !== false && i.res && i.res.levels).forEach(ind => {
    const seg = (d, k, i0, i1, price, open) => {
      if (i1 < r.from || i0 > r.to) return;
      const x0 = l2x(i0 - 0.4), x1 = l2x(i1 + 0.5), y = series.priceToCoordinate(price); if (x0 == null || x1 == null || y == null) return;
      const col = d > 0 ? ind.cBuy : ind.cSell;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 2; ctx.setLineDash(open ? [5, 4] : []);
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.setLineDash([]);
      if (ind.view === 'full' ? sp >= 6 : sp >= 8) ctx.fillText(ind.view === 'full' ? (open ? `${d > 0 ? 'H' : 'L'}${k} level` : `${d > 0 ? 'H' : 'L'}${k} broken`) : String(k), x1 + 3, y + 4);
    };
    if (ind.lvLine !== false) for (const v of ind.res.levels) { if ((ind.side === 'long' && v.d < 0) || (ind.side === 'short' && v.d > 0)) continue; if (v.k >= (ind.showFrom || 1)) seg(v.d, v.k, v.i0, v.i1, v.price, false); }
    if (ind.lvPend !== false && ind.res.pend) for (const [nm, d] of [['up', 1], ['dn', -1]]) { const p = ind.res.pend[nm]; if (p) seg(d, p.k, p.i0, raw.length - 1, p.price, true); }
  });
  /* coloured candles: the break candle (or every candle of a running push count) is painted over the normal candle */
  inds.filter(i => i.type === 'push' && i.visible !== false && i.res && i.paint !== 'off').forEach(ind => {
    const lo = Math.max(0, Math.floor(r.from) - 1), hi = Math.min(raw.length - 1, Math.ceil(r.to) + 1), w = Math.max(1, Math.min(sp * 0.7, 14)), from = ind.showFrom || 1;
    for (let i = lo; i <= hi; i++) {
      const u = ind.res.up, dn = ind.res.dn, run = ind.paint === 'run';
      const d = (run ? u.cnt[i] : u.ev[i]) >= from ? 1 : (run ? dn.cnt[i] : dn.ev[i]) >= from ? -1 : 0; if (!d) continue;
      const b = ha[i]; if (!b) continue;
      const x = l2x(i), yh = series.priceToCoordinate(b.high), yl = series.priceToCoordinate(b.low), yo = series.priceToCoordinate(b.open), yc = series.priceToCoordinate(b.close);
      if (x == null || yh == null || yl == null || yo == null || yc == null) continue;
      ctx.fillStyle = ctx.strokeStyle = d > 0 ? (ind.pcBuy || '#00e5ff') : (ind.pcSell || '#ff4081'); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, yh); ctx.lineTo(x, yl); ctx.stroke();
      ctx.fillRect(x - w / 2, Math.min(yo, yc), w, Math.max(2, Math.abs(yc - yo)));
    }
  });
}
function drawStretch() {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  ctx.font = '11px sans-serif';
  inds.filter(i => i.type === 'stretch' && i.visible !== false && i.zones && i.res).forEach(ind => {
    if (ind.trade === 'momentum' || ind.trade === 'limit') { drawMomentum(ind, r); return; }
    for (const s of ind.res.sig) {
      const startIdx = s.tpIdx != null ? s.tpIdx : s.idx;
      if (s.end < r.from || startIdx > r.to) continue;
      const x0 = l2x(s.idx + 0.5), x1 = l2x(s.end + 0.5);
      const ye = series.priceToCoordinate(raw[s.idx][4]), ysl = series.priceToCoordinate(s.sl);
      if (x0 == null || x1 == null || ye == null || ysl == null) continue;
      const w = Math.max(4, x1 - x0);
      ctx.fillStyle = 'rgba(239,83,80,0.16)';
      ctx.fillRect(x0, Math.min(ye, ysl), w, Math.abs(ysl - ye));
      if (s.tp != null) {
        const ytp = series.priceToCoordinate(s.tp), xm = l2x(s.tpIdx);
        if (ytp == null) continue;
        ctx.fillStyle = 'rgba(38,166,154,0.16)';
        ctx.fillRect(x0, Math.min(ye, ytp), w, Math.abs(ytp - ye));
        if (xm != null) {                                   // line from the mitigation candle to the trade
          ctx.setLineDash([4, 3]); ctx.strokeStyle = '#26a69a'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(xm, ytp); ctx.lineTo(x1, ytp); ctx.stroke(); ctx.setLineDash([]);
          ctx.beginPath(); ctx.arc(xm, ytp, 3.5, 0, Math.PI * 2); ctx.fillStyle = '#26a69a'; ctx.fill();
        }
        if (s.outcome) {
          ctx.fillStyle = s.outcome === 'TP' ? '#26a69a' : '#ef5350';
          ctx.fillText(s.outcome, x1 + 4, (s.outcome === 'TP' ? ytp : ysl) + 4);
        }
      }
    }
  });
}
// Volume candles (like TradingView / Exness): width shows volume against the average volume on screen.
// A candle with 2.5x the average (or more) is full width; a curve thins the rest, so an average candle is about
// a quarter of full width and quiet ones are 1px lines. "Full width" never drops below 8px, so when zoomed out the busy candles still stand out (they may overlap
// their neighbours, as on TradingView). Candles with no volume data (e.g. a Fyers candle still forming from
// live ticks) get the average width.
const VC_FULL_AT = 2.5, VC_MIN_FULL = 8, VC_CURVE = 1.5;
function volWidths(from, to, spacing) {
  let sum = 0, n = 0;
  for (let i = from; i <= to; i++) { const v = raw[i][6]; if (v > 0) { sum += v; n++; } }
  const avg = n ? sum / n : 0, full = Math.max(spacing * 0.9, VC_MIN_FULL);
  return i => {
    if (!avg) return Math.max(1, spacing * 0.8);
    const v = raw[i][6], rel = (v > 0 ? v : v === 0 ? 0 : avg) / (avg * VC_FULL_AT);
    return Math.max(1, full * Math.pow(Math.min(1, rel), VC_CURVE));
  };
}
function drawVolCandles(c) {
  const r = ts.getVisibleLogicalRange(); if (!r || !ha.length) return;
  const from = Math.max(0, Math.floor(r.from) - 1), to = Math.min(ha.length - 1, Math.ceil(r.to) + 1);
  const xa = ts.logicalToCoordinate(from), xb = ts.logicalToCoordinate(from + 1);
  const wOf = volWidths(from, to, xa != null && xb != null ? xb - xa : 6);
  const list = [];
  for (let i = from; i <= to; i++) {
    const x = ts.logicalToCoordinate(i), b = ha[i]; if (x == null || !b) continue;
    const yo = series.priceToCoordinate(b.open), yc = series.priceToCoordinate(b.close);
    const yh = series.priceToCoordinate(b.high), yl = series.priceToCoordinate(b.low);
    if (yo == null || yc == null || yh == null || yl == null) continue;
    list.push({ i, x, yo, yc, yh, yl, w: wOf(i), col: b.close >= b.open ? '#26a69a' : '#ef5350' });
  }
  for (const q of list) {                                                     // wicks
    c.fillStyle = q.col; c.fillRect(Math.round(q.x) - 0.5, Math.min(q.yh, q.yl), 1, Math.max(1, Math.abs(q.yl - q.yh)));
  }
  list.sort((a, b) => a.w - b.w);                                             // busy (wide) candles on top
  for (const q of list) {
    const x0 = q.w >= 2 ? Math.round(q.x - q.w / 2) : Math.round(q.x) - 0.5, ww = q.w >= 2 ? Math.round(q.w) : 1;
    c.fillStyle = q.col; c.fillRect(x0, Math.min(q.yo, q.yc), ww, Math.max(1, Math.abs(q.yc - q.yo)));
  }
}
function drawKagi() {
  if (hideC) return;
  if (ctype !== 'kagi' || !kagiSegs.length) return;
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  const from = Math.max(0, Math.floor(r.from) - 1), to = Math.min(raw.length - 1, Math.ceil(r.to) + 1);
  const line = (x1, y1, x2, y2, yang) => {
    ctx.strokeStyle = yang ? '#26a69a' : '#ef5350'; ctx.lineWidth = yang ? 3 : 1.2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  };
  ctx.lineCap = 'square';
  for (let i = from; i <= to; i++) {
    const x = l2x(i); if (x == null) continue;
    const k = kagiSegs[i];
    if (i > 0) {
      const xp = l2x(i - 1), y = series.priceToCoordinate(raw[i][1]);
      if (xp != null && y != null) line(xp, y, x, y, k.conn);
    }
    for (const [a, b, yang] of k.segs) {
      const ya = series.priceToCoordinate(a), yb = series.priceToCoordinate(b);
      if (ya != null && yb != null) line(x, ya, x, yb, yang);
    }
  }
  ctx.lineCap = 'butt';
}
function drawPivots(pw) {
  const r = ts.getVisibleLogicalRange(); if (!r || !raw.length) return;
  const tFrom = l2t(r.from), tTo = l2t(r.to);
  const dFrom = raw[0][5], dTo = raw[raw.length - 1][5];            // the loaded candles: pivots belong to them, not to the empty space before them
  ctx.font = '11px sans-serif'; ctx.textBaseline = 'bottom';
  inds.filter(i => (i.type === 'pivot' || i.type === 'pdhl') && i.visible !== false && i.piv && i.piv.length && !i.pivWarn).forEach(ind => {
    const list = ind.history ? ind.piv : ind.piv.slice(-1);
    for (const p of list) {
      if (p.end < tFrom || p.start > tTo) continue;
      if (p.end <= dFrom || p.start > dTo) continue;                 // no loaded candles in this period: choose a longer window (12 hours, All loaded...) to see more
      const xa = l2x(t2l(Math.max(p.start, dFrom)) - 0.5), xb = l2x(t2l(p.end) - 0.5);
      if (xa == null || xb == null) continue;
      const x0 = Math.max(0, xa), x1 = Math.min(pw, xb);
      if (x1 - x0 < 1) continue;
      for (const [name, v] of p.lv) {
        const y = series.priceToCoordinate(v); if (y == null) continue;
        const col = pivotColor(ind, name);
        if (ind.labels && x1 - x0 > 34) {
          const txt = ind.prices && x1 - x0 > 110 ? `${name} (${fmt(v)})` : name;
          ctx.fillStyle = col; ctx.fillText(txt, x0 + 3, y - 2);
        }
      }
    }
  });
  ctx.textBaseline = 'alphabetic';
}
function handle(q) {
  ctx.beginPath(); ctx.arc(q.x, q.y, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = TH().handleFill; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = TH().handleStroke; ctx.stroke();
}
function drawOne(d, pw, isSel) {
  ctx.strokeStyle = d.color; ctx.lineWidth = d.width;
  if (d.type === 'rr') { drawRR(d, pw, isSel); return; }
  if (d.type === 'hline') {
    const y = series.priceToCoordinate(d.p1.p); if (y == null) return;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pw, y); ctx.stroke();
    const txt = fmt(d.p1.p); ctx.font = '11px sans-serif';
    const w = ctx.measureText(txt).width + 8;
    ctx.fillStyle = d.color; ctx.fillRect(pw - w - 2, y - 8, w, 16);
    ctx.fillStyle = d.color === '#ffffff' || d.color === '#ffeb3b' ? '#131722' : '#ffffff';
    ctx.fillText(txt, pw - w + 2, y + 4);
    if (isSel) handle({ x: pw / 2, y });
    return;
  }
  const a = toXY(d.p1), b = toXY(d.p2); if (!a || !b) return;
  if (d.type === 'trend') {
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (isSel) { handle(a); handle(b); }
  } else if (d.type === 'rect') {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.fillStyle = rgba(d.color, 0.15); ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    if (isSel) rectCorners(d).forEach(c => { const q = toXY(c.pt); if (q) handle(q); });
  }
}
requestAnimationFrame(render);

