// ---- Sideways / chop filter: each ticked timeframe judged on its own candles (closed ones only: no repainting)
//   ma   : trend when EMA fast and EMA mid are both >= spread x ATR beyond the SMMA slow (above = up, below = down);
//          tangled around the SMMA = sideways
//   ci   : Choppiness Index(len) above the level = sideways; otherwise up / down by close vs the SMMA
//   adx  : ADX(len) below the level = sideways; otherwise up / down by +DI vs -DI
//   vote : sideways when at least 2 of the 3 say sideways
function chopSeries(per, ind) {             // per = [{o,h,l,c}] of one timeframe -> state per candle
  const n = per.length, L = Math.max(2, ind.len | 0), F = Math.max(1, ind.fast | 0), M = Math.max(1, ind.mid | 0), Sl = Math.max(2, ind.slow | 0);
  const aF = 2 / (F + 1), aM = 2 / (M + 1);
  const out = new Array(n);
  let eF = NaN, eM = NaN, sm = NaN, atr = NaN, pdm = NaN, mdm = NaN, adx = NaN, dxN = 0, dxSum = 0;
  const trs = [];
  for (let k = 0; k < n; k++) {
    const p = per[k], c = p.c, pc = k ? per[k - 1].c : p.o;
    eF = isNaN(eF) ? c : eF + aF * (c - eF); eM = isNaN(eM) ? c : eM + aM * (c - eM);
    sm = isNaN(sm) ? c : sm + (c - sm) / Sl;                                   // SMMA (Wilder)
    const tr = Math.max(p.h - p.l, Math.abs(p.h - pc), Math.abs(p.l - pc)); trs.push(tr);
    atr = isNaN(atr) ? tr : atr + (tr - atr) / L;
    let ciV = null, adxV = null, dir = 0;
    if (k >= L) {                                                              // Choppiness Index
      let sumTR = 0, hh = -Infinity, ll = Infinity;
      for (let j = k - L + 1; j <= k; j++) { sumTR += trs[j]; if (per[j].h > hh) hh = per[j].h; if (per[j].l < ll) ll = per[j].l; }
      ciV = hh > ll ? 100 * Math.log10(sumTR / (hh - ll)) / Math.log10(L) : 100;
    }
    if (k) {                                                                   // ADX (Wilder)
      const up = p.h - per[k - 1].h, dn = per[k - 1].l - p.l;
      const pD = up > dn && up > 0 ? up : 0, mD = dn > up && dn > 0 ? dn : 0;
      pdm = isNaN(pdm) ? pD : pdm + (pD - pdm) / L; mdm = isNaN(mdm) ? mD : mdm + (mD - mdm) / L;
      const pdi = atr > 0 ? 100 * pdm / atr : 0, mdi = atr > 0 ? 100 * mdm / atr : 0;
      const dx = pdi + mdi > 0 ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
      if (dxN < L) { dxSum += dx; dxN++; if (dxN === L) adx = dxSum / L; } else adx = adx + (dx - adx) / L;
      if (k >= 2 * L) adxV = adx;
      dir = pdi >= mdi ? 1 : -1;
    }
    const ready = k >= Sl;
    const sp = (ind.spread > 0 ? ind.spread : 0) * atr;
    const maUp = Math.min(eF, eM) - sm >= sp && eF > sm && eM > sm, maDn = sm - Math.max(eF, eM) >= sp && eF < sm && eM < sm;
    const maSide = !(maUp || maDn), ciSide = ciV != null && ciV > ind.ci, adxSide = adxV != null && adxV < ind.adx;
    let st = null;
    if (ind.method === 'ci') st = ciV == null || !ready ? null : ciSide ? 2 : c >= sm ? 1 : -1;
    else if (ind.method === 'adx') st = adxV == null ? null : adxSide ? 2 : dir;
    else if (ind.method === 'vote') st = !ready || ciV == null || adxV == null ? null
      : (maSide + ciSide + adxSide) >= 2 ? 2 : maUp ? 1 : maDn ? -1 : c >= sm ? 1 : -1;
    else st = !ready ? null : maSide ? 2 : maUp ? 1 : -1;
    out[k] = { st, eF, eM, sm, atr, ci: ciV, adx: adxV };
  }
  return out;
}
function chopCalc(ind) {
  const n = raw.length;
  ind.chTf = [];
  for (const tf of swTfs(ind)) {
    const iv = parseIv(tf.iv), info = { iv: tf.iv, color: tf.color, warn: '', at: new Int8Array(n), per: [], vals: [] };
    ind.chTf.push(info);
    if (!iv || iv.kind !== 'time') { info.warn = 'not a time length'; continue; }
    if (kind === 'time' && iv.n < tfSec) { info.warn = 'shorter than the chart interval'; continue; }
    const T = iv.n, per = info.per;
    for (let i = 0; i < n; i++) {
      const r = raw[i], st = periodStart(r[5], T, anchor), p = per[per.length - 1];
      if (!p || st > p.start) per.push({ start: st, a: i, b: i, o: r[1], h: r[2], l: r[3], c: r[4] });
      else { p.b = i; if (r[2] > p.h) p.h = r[2]; if (r[3] < p.l) p.l = r[3]; p.c = r[4]; }
    }
    let src = per;
    if (ind.src === 'ha') {                                                     // Heikin Ashi candles of that timeframe
      let hO = NaN, hC = NaN;
      src = per.map(p => { const c = (p.o + p.h + p.l + p.c) / 4, o = isNaN(hO) ? (p.o + p.c) / 2 : (hO + hC) / 2; hO = o; hC = c;
        return { o, c, h: Math.max(p.h, o, c), l: Math.min(p.l, o, c) }; });
    }
    info.vals = chopSeries(src, ind);
    // a chart candle shows the state of the last CLOSED candle of that timeframe (what you could know at that moment)
    for (let k = 0; k < per.length; k++) {
      const prev = k ? info.vals[k - 1].st : null, code = prev == null ? 0 : prev;
      for (let i = per[k].a; i <= per[k].b; i++) info.at[i] = code;
    }
    const last = per.length - 1;
    info.now = last >= 1 ? info.vals[last - 1] : null;                          // state now = last closed candle
    info.need = Math.max(ind.slow | 0, ind.method === 'adx' ? 2 * ind.len : ind.len) + 1;
    info.have = Math.max(0, per.length - 1);
  }
}
function chopNow(ind) {                      // [{iv, st}] for the newest candle, for the trade panel
  return (ind.chTf || []).filter(t => !t.warn).map(t => ({ iv: t.iv, st: t.now ? t.now.st : null, v: t.now }));
}
function drawChop(pw, ph) {
  const r = ts.getVisibleLogicalRange(); if (!r || !raw.length) return;
  const bottom = ph * paneTop();
  inds.filter(i => i.type === 'chop' && i.visible !== false && i.chTf).forEach(ind => {
    const tfs = ind.chTf.filter(t => !t.warn);
    if (!tfs.length) return;
    const a = Math.max(0, Math.floor(r.from) - 1), z = Math.min(raw.length - 1, Math.ceil(r.to) + 1);
    const runs = (test, fn) => {                                              // contiguous runs of bars passing test
      let s0 = -1;
      for (let i = a; i <= z + 1; i++) {
        const ok = i <= z && test(i);
        if (ok && s0 < 0) s0 = i;
        if (!ok && s0 >= 0) { fn(s0, i - 1); s0 = -1; }
      }
    };
    if (ind.shade !== 'off') {                                                // shade the chart where it is sideways
      const test = ind.shade === 'all' ? i => tfs.every(t => t.at[i] === 2) : i => tfs.some(t => t.at[i] === 2);
      ctx.fillStyle = rgba('#9e9e9e', TH().bg === '#ffffff' ? 0.13 : 0.10);
      runs(test, (s0, s1) => { const x0 = l2x(s0 - 0.5), x1 = l2x(s1 + 0.5); if (x0 != null && x1 != null) ctx.fillRect(x0, 0, x1 - x0, bottom); });
    }
    if (ind.ribbon) {                                                         // one strip per timeframe at the bottom
      const hgt = 7, gap = 3;
      ctx.font = '10px sans-serif'; ctx.textBaseline = 'middle';
      tfs.forEach((t, j) => {
        const y = bottom - 4 - (tfs.length - j) * (hgt + gap);
        for (const [code, col] of [[1, '#26a69a'], [-1, '#ef5350'], [2, '#9e9e9e']]) {
          ctx.fillStyle = rgba(col, code === 2 ? 0.75 : 0.85);
          runs(i => t.at[i] === code, (s0, s1) => { const x0 = l2x(s0 - 0.5), x1 = l2x(s1 + 0.5); if (x0 != null && x1 != null) ctx.fillRect(x0, y, Math.max(1, x1 - x0), hgt); });
        }
        ctx.fillStyle = TH().lblBg; const tw = ctx.measureText(t.iv).width + 6; ctx.fillRect(2, y - 2, tw, hgt + 4);
        ctx.fillStyle = t.color; ctx.fillText(t.iv, 5, y + hgt / 2);
      });
      ctx.textBaseline = 'alphabetic';
    }
  });
}
const hhmm = sec => { const d = new Date(disp(sec) * 1000); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
