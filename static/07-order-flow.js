/* ======== Order flow: volume profile, footprint, cumulative delta ========
   MT5 forex / gold has no exchange volume, so (like TradingView on these symbols) volume = ticks, and each tick is
   a buy or a sell by the tick rule (above the previous price = buy, below = sell, unchanged = same as before).
   The server does the counting from its tick history (last 3 days); the page asks only for what is on screen. */
const FLOW = { prof: new Map(), foot: new Map(), delta: new Map(), deltaKey: '', deltaVer: 0, busy: false, footStep: 0, profAt: new Map() };
function flowReset() { FLOW.prof.clear(); FLOW.foot.clear(); FLOW.delta.clear(); FLOW.deltaKey = ''; FLOW.deltaVer++; FLOW.profAt.clear(); }
function capT(t) { return RP.on ? Math.min(t, RP.t) : t; }     // replay: never ask for data after the replay time
function flowOn(type) { return inds.some(i => i.type === type && i.visible !== false); }
function niceStep(x) {
  const pt = symMeta && symMeta.point ? symMeta.point : Math.pow(10, -digits);
  if (!(x > 0)) return pt;
  const mag = Math.pow(10, Math.floor(Math.log10(x)));
  for (const m of [1, 2, 2.5, 5, 10]) if (x <= m * mag) return Math.max(pt, +(m * mag).toPrecision(6));
  return Math.max(pt, x);
}
function chartP() { return kind === 'time' ? tfSec : kind === 'tick' ? ivN : box; }
function barSpan(i) {                       // real-time span [s, e) of bar i, matching the server's bar_bounds()
  const r = raw[i];
  if (kind === 'time') return [r[5], r[5] + tfSec];
  if (kind === 'renko') return [(i ? raw[i - 1][5] : 0) + 0.001, r[5] + 0.001];
  return [r[5], i + 1 < raw.length ? raw[i + 1][5] : r[5] + 86400 * 365];
}
function sessionsInView(ind) {              // day sessions overlapping the visible bars (newest last)
  const vr = ts.getVisibleLogicalRange(); if (!vr || !raw.length) return [];
  const A = dayAnchor(ind), a = Math.max(0, Math.floor(vr.from)), z = Math.min(raw.length - 1, Math.ceil(vr.to));
  const out = [];
  for (let i = a; i <= z; i++) {
    const st = periodStart(raw[i][5], 86400, A), last = out[out.length - 1];
    if (!last || last.t0 !== st) out.push({ t0: st, t1: st + 86400, a: i, b: i }); else last.b = i;
  }
  return out;
}
async function getJSON(url) { const r = await fetch(url); return r.json(); }
/* A request that never answers must not freeze the chart: give up after `ms` so the next poll can try again. */
async function fetchJ(url, ms = 15000, cancel) {       // `cancel` (an AbortSignal) lets the caller drop the request early
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms), stop = () => c.abort();
  if (cancel) { if (cancel.aborted) c.abort(); else cancel.addEventListener('abort', stop); }
  try { return await (await fetch(url, { signal: c.signal })).json(); } finally { clearTimeout(t); if (cancel) cancel.removeEventListener('abort', stop); }
}
async function flowTick() {
  if (FLOW.busy || !raw.length) return;
  FLOW.busy = true;
  const id = reqId;
  try {
    // ---- cumulative delta: all bars once, then only the newest ones
    if (flowOn('cvd')) {
      const key = `${symbol}|${kind}|${chartP()}`;
      const since = FLOW.deltaKey === key && raw.length ? raw[Math.max(0, raw.length - 2)][0] : null;
      const j = await getJSON(`/api/delta?symbol=${encodeURIComponent(symbol)}&kind=${kind}&p=${chartP()}` + (since != null ? `&since=${since}` : ''));
      if (id !== reqId) return;
      if (FLOW.deltaKey !== key) { FLOW.delta.clear(); FLOW.deltaKey = key; }
      (j.ids || []).forEach((x, k) => FLOW.delta.set(x, [j.buy[k], j.sell[k]]));
      FLOW.deltaVer++;
      inds.filter(i => i.type === 'cvd').forEach(i => fillPane(i));
    }
    // ---- volume profile
    for (const ind of inds.filter(i => i.type === 'vprof' && i.visible !== false)) {
      const rows = Math.max(4, Math.min(200, ind.rows | 0));
      if (ind.mode === 'visible') {
        const vr = ts.getVisibleLogicalRange(); if (!vr) continue;
        const a = Math.max(0, Math.floor(vr.from)), z = Math.min(raw.length - 1, Math.ceil(vr.to));
        if (z < a) continue;
        const t0 = barSpan(a)[0], t1 = capT(Math.min(barSpan(z)[1], raw[raw.length - 1][5] + 86400));
        const live = z === raw.length - 1, key = `vis|${t0}|${z === raw.length - 1 && !RP.on ? 'live' : t1}|${rows}`;
        if (ind.visKey !== key || (live && Date.now() - (FLOW.profAt.get(key) || 0) > 2000)) {
          const j = await getJSON(`/api/profile?symbol=${encodeURIComponent(symbol)}&t0=${t0}&t1=${t1}&rows=${rows}`);
          if (id !== reqId) return;
          FLOW.prof.set(key, j); FLOW.profAt.set(key, Date.now()); ind.visKey = key; bump();
        }
      } else {
        let ses = sessionsInView(ind);
        const lastT = raw[raw.length - 1][5];
        for (const se of ses) {
          const live = lastT < se.t1, key = `ses|${se.t0}|${rows}|${ind.day}` + (RP.on && live ? `|rp${RP.t}` : '');
          const age = Date.now() - (FLOW.profAt.get(key) || 0);
          if (!FLOW.prof.has(key) || (live && !RP.on && age > 3000)) {
            const j = await getJSON(`/api/profile?symbol=${encodeURIComponent(symbol)}&t0=${se.t0}&t1=${capT(se.t1)}&rows=${rows}`);
            if (id !== reqId) return;
            FLOW.prof.set(key, j); FLOW.profAt.set(key, Date.now()); bump();
          }
        }
      }
    }
    // ---- footprint for the visible candles (only when zoomed in enough to read)
    if (flowOn('foot')) {
      const ind = inds.find(i => i.type === 'foot' && i.visible !== false);
      const vr = ts.getVisibleLogicalRange(), sp = ts.logicalToCoordinate(1) - ts.logicalToCoordinate(0);
      if (vr && sp >= 14) {
        const a = Math.max(0, Math.floor(vr.from)), z = Math.min(raw.length - 1, Math.ceil(vr.to));
        const step = footStep(ind, a, z);
        const need = [];
        for (let i = a; i <= z && need.length < 400; i++) if (!FLOW.foot.has(`${step}|${raw[i][0]}`) || i === raw.length - 1) need.push(i);
        if (need.length) {
          const sp2 = need.map(i => { const b = barSpan(i); return [b[0], capT(b[1])]; });
          const j = await getJSON(`/api/footprint?symbol=${encodeURIComponent(symbol)}&step=${step}` +
            `&s=${sp2.map(x => x[0].toFixed(3)).join(',')}&e=${sp2.map(x => x[1].toFixed(3)).join(',')}`);
          if (id !== reqId) return;
          (j.bars || []).forEach((bar, k) => FLOW.foot.set(`${step}|${raw[need[k]][0]}`, bar));
          if (FLOW.foot.size > 20000) FLOW.foot.clear();
          bump();
        }
      }
    }
  } catch (e) { /* server busy; next tick retries */ }
  finally { FLOW.busy = false; }
}
setInterval(flowTick, 700);
function footStep(ind, a, z) {
  if (ind.step !== 'auto' && Number(ind.step) > 0) return Number(ind.step);
  let hi = -Infinity, lo = Infinity;
  for (let i = a; i <= z; i++) { if (raw[i][2] > hi) hi = raw[i][2]; if (raw[i][3] < lo) lo = raw[i][3]; }
  const ph = paneH() * paneTop(), y0 = series.priceToCoordinate(hi), y1 = series.priceToCoordinate(lo);
  const pxPerPrice = y0 != null && y1 != null && hi > lo ? Math.abs(y1 - y0) / (hi - lo) : ph / Math.max(1e-9, hi - lo);
  return niceStep(16 / Math.max(1e-9, pxPerPrice));                      // about 16 px per price row
}
function valueArea(tot, pct) {
  const T = tot.reduce((x, y) => x + y, 0); if (!T) return { poc: -1, lo: 0, hi: -1 };
  let poc = 0; tot.forEach((v, k) => { if (v > tot[poc]) poc = k; });
  let lo = poc, hi = poc, vol = tot[poc];
  while (vol < T * pct / 100 && (lo > 0 || hi < tot.length - 1)) {
    const up = hi + 1 < tot.length ? tot[hi + 1] : -1, dn = lo > 0 ? tot[lo - 1] : -1;
    if (up >= dn) { hi++; vol += up; } else { lo--; vol += dn; }
  }
  return { poc, lo, hi };
}
function profStats(ind, pr) {
  if (!pr || !pr.ticks) return null;
  const tot = pr.buy.map((v, k) => v + pr.sell[k]), va = valueArea(tot, ind.va || 70);
  const P = k => (pr.base + k + 0.5) * pr.step;
  return { tot, ...va, pocP: P(va.poc), vah: (pr.base + va.hi + 1) * pr.step, val: (pr.base + va.lo) * pr.step };
}
function drawOneProfile(ind, pr, xa, xb, maxW, fromRight, pw) {
  const st = profStats(ind, pr); if (!st) return;
  const mx = Math.max(...st.tot) || 1;
  for (let k = 0; k < st.tot.length; k++) {
    if (!st.tot[k]) continue;
    const ya = series.priceToCoordinate((pr.base + k + 1) * pr.step), yb = series.priceToCoordinate((pr.base + k) * pr.step);
    if (ya == null || yb == null) continue;
    let y = Math.min(ya, yb), h = Math.abs(yb - ya); if (h > 3) { y += 0.5; h -= 1; }
    const inVA = k >= st.lo && k <= st.hi, al = inVA ? 0.55 : 0.22;
    const lb = pr.buy[k] / mx * maxW, ls = pr.sell[k] / mx * maxW;
    if (fromRight) {
      ctx.fillStyle = rgba(ind.cUp, al); ctx.fillRect(xb - lb, y, lb, h);
      ctx.fillStyle = rgba(ind.cDn, al); ctx.fillRect(xb - lb - ls, y, ls, h);
    } else {
      ctx.fillStyle = rgba(ind.cUp, al); ctx.fillRect(xa, y, lb, h);
      ctx.fillStyle = rgba(ind.cDn, al); ctx.fillRect(xa + lb, y, ls, h);
    }
  }
  const line = (pv, dash, col) => {
    const y = series.priceToCoordinate(pv); if (y == null) return;
    ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.setLineDash(dash);
    ctx.beginPath(); ctx.moveTo(Math.max(0, xa), Math.round(y) + 0.5); ctx.lineTo(Math.min(pw, xb), Math.round(y) + 0.5); ctx.stroke();
    ctx.setLineDash([]);
  };
  line(st.pocP, [], ind.cPoc);
  if (ind.showVA) { line(st.vah, [4, 3], rgba(ind.cUp, 0.9)); line(st.val, [4, 3], rgba(ind.cUp, 0.9)); }
}
function drawProfiles(pw, ph) {
  const bottom = ph * paneTop();
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, bottom); ctx.clip();
  inds.filter(i => i.type === 'vprof' && i.visible !== false).forEach(ind => {
    const rows = Math.max(4, Math.min(200, ind.rows | 0)), wf = Math.max(5, Math.min(100, ind.width | 0)) / 100;
    if (ind.mode === 'visible') {
      const pr = FLOW.prof.get(ind.visKey); if (pr) drawOneProfile(ind, pr, 0, pw, pw * wf, true, pw);
      return;
    }
    let ses = sessionsInView(ind);
    if (ind.last !== 'all') ses = ses.slice(-Math.max(1, Number(ind.last) || 1));
    for (const se of ses) {
      const pr = FLOW.prof.get(`ses|${se.t0}|${rows}|${ind.day}`); if (!pr) continue;
      const xa = l2x(t2l(se.t0)), xb = l2x(se.b + 0.5);
      if (xa == null || xb == null) continue;
      drawOneProfile(ind, pr, xa, xb, Math.max(10, (xb - xa) * wf), false, pw);
    }
  });
  ctx.restore();
}
function drawFootprint(pw, ph) {
  const ind = inds.find(i => i.type === 'foot' && i.visible !== false); if (!ind || !raw.length) return;
  const vr = ts.getVisibleLogicalRange(); if (!vr) return;
  const sp = ts.logicalToCoordinate(1) - ts.logicalToCoordinate(0); if (!(sp >= 14)) return;
  const a = Math.max(0, Math.floor(vr.from)), z = Math.min(raw.length - 1, Math.ceil(vr.to)), step = footStep(ind, a, z);
  FLOW.footStep = step;
  const bottom = ph * paneTop(), T = TH(), imb = Math.max(1.1, Number(ind.imb) || 3);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, bottom); ctx.clip();
  ctx.textBaseline = 'middle';
  for (let i = a; i <= z; i++) {
    const fp = FLOW.foot.get(`${step}|${raw[i][0]}`); if (!fp) continue;
    const [base, buy, sell] = fp, xc = ts.logicalToCoordinate(i); if (xc == null) continue;
    const w = Math.max(6, sp * 0.92), x0 = xc - w / 2;
    const tot = buy.map((v, k) => v + sell[k]); let poc = 0; tot.forEach((v, k) => { if (v > tot[poc]) poc = k; });
    const mxd = Math.max(1, ...buy.map((v, k) => Math.abs(v - sell[k])));
    let yLow = -Infinity;
    if (sp >= 34) {
      for (let k = 0; k < buy.length; k++) {
        if (!tot[k]) continue;
        const ya = series.priceToCoordinate((base + k + 1) * step), yb = series.priceToCoordinate((base + k) * step);
        if (ya == null || yb == null) continue;
        const y = Math.min(ya, yb), h = Math.max(1, Math.abs(yb - ya));
        yLow = Math.max(yLow, y + h);
        const d = buy[k] - sell[k];
        ctx.fillStyle = rgba(T.bg, 0.82); ctx.fillRect(x0, y, w, h);
        ctx.fillStyle = rgba(d >= 0 ? ind.cBuy : ind.cSell, 0.12 + 0.45 * Math.abs(d) / mxd); ctx.fillRect(x0, y, w, h);
        if (k === poc) { ctx.strokeStyle = T.text; ctx.lineWidth = 1; ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y) + 0.5, Math.round(w) - 1, Math.round(h) - 1); }
        if (h >= 9) {
          const fs = Math.min(11, Math.floor(h - 2)); ctx.font = `${fs}px sans-serif`;
          // diagonal imbalance, like TradingView: buys at a price vs sells one row lower (and the reverse)
          const bImb = buy[k] > 0 && buy[k] >= imb * Math.max(1, k > 0 ? sell[k - 1] : 0);
          const sImb = sell[k] > 0 && sell[k] >= imb * Math.max(1, k + 1 < buy.length ? buy[k + 1] : 0);
          if (ind.show === 'bidask') {
            ctx.textAlign = 'right'; ctx.fillStyle = sImb ? ind.cSell : T.text; ctx.font = `${sImb ? 'bold ' : ''}${fs}px sans-serif`;
            ctx.fillText(String(sell[k]), xc - 3, y + h / 2);
            ctx.textAlign = 'left'; ctx.fillStyle = bImb ? ind.cBuy : T.text; ctx.font = `${bImb ? 'bold ' : ''}${fs}px sans-serif`;
            ctx.fillText(String(buy[k]), xc + 3, y + h / 2);
            ctx.textAlign = 'center'; ctx.fillStyle = T.paneLbl; ctx.font = `${fs}px sans-serif`; ctx.fillText('x', xc, y + h / 2);
          } else {
            ctx.textAlign = 'center'; ctx.fillStyle = ind.show === 'delta' ? (d >= 0 ? ind.cBuy : ind.cSell) : T.text;
            ctx.fillText(String(ind.show === 'delta' ? d : tot[k]), xc, y + h / 2);
          }
          ctx.textAlign = 'left';
        }
      }
    } else {
      const yb = series.priceToCoordinate(raw[i][3]); if (yb != null) yLow = yb;
    }
    // bar delta under the candle
    const D = buy.reduce((x, y) => x + y, 0) - sell.reduce((x, y) => x + y, 0);
    if (isFinite(yLow)) {
      ctx.font = `${sp >= 34 ? 11 : 9}px sans-serif`; ctx.textAlign = 'center';
      ctx.fillStyle = D >= 0 ? ind.cBuy : ind.cSell; ctx.fillText((D > 0 ? '+' : '') + D, xc, yLow + 9);
      ctx.textAlign = 'left';
    }
  }
  ctx.textBaseline = 'alphabetic';
  ctx.restore();
}
/* CVD pane: running total of (buys - sells) per bar, reset each day (optional); or the per-bar delta as a histogram */
function cvdCalc(ind) {
  const n = raw.length, out = new Array(n).fill(NaN), col = new Array(n);
  const A = dayAnchor(ind);
  let acc = 0, day = null;
  for (let i = 0; i < n; i++) {
    const f = FLOW.delta.get(raw[i][0]);
    if (ind.reset === 'session') { const d = periodStart(raw[i][5], 86400, A); if (d !== day) { day = d; acc = 0; } }
    if (!f) continue;
    const dl = f[0] - f[1];
    if (ind.show === 'delta') { out[i] = dl; col[i] = dl >= 0 ? ind.cUp : ind.cDn; }
    else { acc += dl; out[i] = acc; }
  }
  return [out, col];
}
function isDoji(b) {
  const body = Math.abs(b.close - b.open);
  return b.high - Math.max(b.open, b.close) > body && Math.min(b.open, b.close) - b.low > body;
}
