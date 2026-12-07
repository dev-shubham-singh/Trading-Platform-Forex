/* ======== Burke setups at pivots ========
   Stacey Burke style reversal setups, kept only when the peak forms at a pivot level (P, R1, S1...) of the chosen period:
     M / W   two pushes into a level where the second one fails (double top / double bottom); entry = close through the neckline
     3P      three pushes into a level (each one further), then a close back through the last pullback
     FRD/FGD first red day after a run of green days = sell day; first green day after red days = buy day (bias label)
   Real candles, closed bars only; a signal appears once the last peak is confirmed (sw bars later) and the neckline has broken. */
function burkeCalc(ind) {
  ind.sig = []; ind.bdays = []; ind.bWarn = '';
  const n = raw.length - 1;                                   // the last candle is still forming
  const iv = parseIv(ind.iv);
  if (kind !== 'time') { ind.bWarn = 'needs a time-based chart'; return; }
  if (!iv || iv.kind !== 'time' || iv.n <= tfSec) { ind.bWarn = `pivot period ${ind.iv} must be longer than the chart interval ${tf}`; return; }
  if (n < 40) return;
  const piv = pivotCalc(raw, iv.n, ind.ptype || 'traditional', Number(ind.nlev) || 3, anchor);
  if (!piv.length) { ind.bWarn = `not enough history for ${ind.iv} pivots`; return; }
  const H = k => raw[k][2], L = k => raw[k][3], C = k => raw[k][4];
  const tr = new Array(n);
  for (let i = 0; i < n; i++) tr[i] = i ? Math.max(H(i) - L(i), Math.abs(H(i) - C(i - 1)), Math.abs(L(i) - C(i - 1))) : H(i) - L(i);
  const atr = smma(tr, 14);
  const A = k => isNaN(atr[k]) ? tr[k] : atr[k];
  const zone = Math.max(0.05, Number(ind.zone) || 0.35), tol = Math.max(0.05, Number(ind.tol) || 0.4);
  const sw = Math.max(1, Math.min(20, ind.sw | 0 || 3)), span = Math.max(10, ind.span | 0 || 80), wait = span;
  const near = (k, price) => {                                // the pivot level this price is at, if any
    const t = raw[k][5]; let lo = 0, hi = piv.length - 1, P = null;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (piv[m].end <= t) lo = m + 1; else if (piv[m].start > t) hi = m - 1; else { P = piv[m]; break; } }
    if (!P) return null;
    let best = null;
    for (const [nm, v] of P.lv) { const d = Math.abs(v - price); if (!best || d < best.d) best = { name: nm, v, d }; }
    return best && best.d <= zone * A(k) ? best : null;
  };
  // swing highs / lows (sw bars each side), merged into an alternating zigzag
  const Z = [];
  for (let i = sw; i < n - sw; i++) {
    let hi = true, lo = true;
    for (let j = 1; j <= sw && (hi || lo); j++) {
      if (!(H(i) > H(i - j) && H(i) >= H(i + j))) hi = false;
      if (!(L(i) < L(i - j) && L(i) <= L(i + j))) lo = false;
    }
    if (hi === lo) continue;
    const z = { i, p: hi ? H(i) : L(i), hi }, last = Z[Z.length - 1];
    if (last && last.hi === hi) { if (hi ? z.p > last.p : z.p < last.p) Z[Z.length - 1] = z; }
    else Z.push(z);
  }
  // day bias
  const D = [];
  for (let i = 0; i < n; i++) {
    const b = periodStart(raw[i][5], 86400, anchor), d = D[D.length - 1];
    if (!d || b > d.start) D.push({ start: b, o: raw[i][1], c: C(i), i });
    else d.c = C(i);
  }
  const run = Math.max(1, ind.run | 0 || 2), bias = new Map();
  if (tfSec < 86400) for (let d = run + 1; d < D.length; d++) {
    const red = D[d - 1].c < D[d - 1].o, grn = D[d - 1].c > D[d - 1].o;
    let up = true, dn = true;
    for (let k = 2; k <= run + 1; k++) { if (!(D[d - k].c > D[d - k].o)) up = false; if (!(D[d - k].c < D[d - k].o)) dn = false; }
    if (red && up) { bias.set(D[d].start, 'sell'); if (ind.days) ind.bdays.push({ i: D[d].i, side: 'sell' }); }
    if (grn && dn) { bias.set(D[d].start, 'buy'); if (ind.days) ind.bdays.push({ i: D[d].i, side: 'buy' }); }
  }
  const out = [];
  const trigger = (peak, neck, side, extreme) => {            // first close through the neckline after the peak is confirmed
    for (let k = peak.i + sw; k < Math.min(n, peak.i + sw + wait); k++) {
      if (side === 'sell' ? H(k) > extreme + tol * A(k) : L(k) < extreme - tol * A(k)) return -1;   // the level gave way
      if (side === 'sell' ? C(k) < neck : C(k) > neck) return k;
    }
    return -1;
  };
  for (let j = 2; j < Z.length; j++) {
    const c = Z[j], b = Z[j - 1], a = Z[j - 2], side = c.hi ? 'sell' : 'buy', sgn = c.hi ? 1 : -1, at = A(c.i);
    let made = null;
    if (ind.p3 && j >= 4) {                                   // three pushes: each further than the last, pullbacks stepping the same way
      const b0 = Z[j - 3], a0 = Z[j - 4];
      if (sgn * (a.p - a0.p) > 0.1 * at && sgn * (c.p - a.p) > 0.1 * at && sgn * (b.p - b0.p) > 0 && c.i - a0.i <= span * 1.5) {
        const lv = near(c.i, c.p);
        if (lv) { const k = trigger(c, b.p, side, c.p); if (k > 0) made = { k, side, kind: '3P', lv: lv.name, pts: [a0, a, c], neck: b.p, ni: b.i, stop: c.p }; }
      }
    }
    if (!made && ind.mw && Math.abs(c.p - a.p) <= tol * at && c.i - a.i <= span && sgn * (Math.min(sgn * a.p, sgn * c.p) * sgn - b.p) >= at) {
      const ext = c.hi ? Math.max(a.p, c.p) : Math.min(a.p, c.p), lv = near(c.i, ext);
      if (lv) { const k = trigger(c, b.p, side, ext); if (k > 0) made = { k, side, kind: c.hi ? 'M' : 'W', lv: lv.name, pts: [a, c], neck: b.p, ni: b.i, stop: ext }; }
    }
    if (!made) continue;
    const day = bias.get(periodStart(raw[made.k][5], 86400, anchor));
    made.bias = day === made.side;
    if (ind.biasOnly && !made.bias) continue;
    if (out.some(x => x.side === made.side && Math.abs(x.k - made.k) <= sw * 2)) continue;
    out.push(made);
  }
  ind.sig = out.sort((x, y) => x.k - y.k);
}
function drawBurke(pw, ph) {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  const list = inds.filter(i => i.type === 'burke' && i.visible !== false && i.sig);
  if (!list.length) return;
  const bottom = ph * paneTop(), Y = p => series.priceToCoordinate(p);
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, bottom); ctx.clip();
  ctx.font = 'bold 11px sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  for (const ind of list) {
    for (const d of ind.bdays || []) {                        // first red / first green day
      if (d.i < r.from - 1 || d.i > r.to + 1) continue;
      const x = l2x(d.i - 0.5), col = d.side === 'sell' ? ind.cSell : ind.cBuy;
      ctx.strokeStyle = col; ctx.globalAlpha = 0.6; ctx.setLineDash([2, 4]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, bottom); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      ctx.fillStyle = col; ctx.textAlign = 'left';
      ctx.fillText(d.side === 'sell' ? 'First red day: sell day' : 'First green day: buy day', x + 5, 34);
      ctx.textAlign = 'center';
    }
    for (const g of ind.sig) {
      if (g.k < r.from - 1 || g.pts[0].i > r.to + 1) continue;
      const col = g.side === 'sell' ? ind.cSell : ind.cBuy, up = g.side === 'sell';
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.5;
      ctx.beginPath();                                         // the pushes
      g.pts.forEach((p, q) => { const x = l2x(p.i), y = Y(p.p); if (y == null) return; q ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
      g.pts.forEach((p, q) => {
        const x = l2x(p.i), y = Y(p.p); if (y == null) return;
        ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillText(String(q + 1), x, y + (up ? -11 : 11));
      });
      const yn = Y(g.neck);                                    // neckline up to the entry candle
      if (yn != null) { ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.moveTo(l2x(g.ni), yn); ctx.lineTo(l2x(g.k + 0.5), yn); ctx.stroke(); ctx.setLineDash([]); }
      const xk = l2x(g.k), yk = Y(up ? raw[g.k][2] : raw[g.k][3]);
      if (yk == null) continue;
      const s = up ? -1 : 1, y0 = yk + s * 8;                  // arrow pointing at the entry candle
      ctx.beginPath(); ctx.moveTo(xk, y0); ctx.lineTo(xk - 6, y0 + s * 10); ctx.lineTo(xk + 6, y0 + s * 10); ctx.closePath(); ctx.fill();
      const txt = `${g.kind === '3P' ? '3 pushes' : g.kind} ${g.side} @ ${g.lv}${g.bias ? ' ★' : ''}`;
      const w = ctx.measureText(txt).width + 10, yt = y0 + s * 21;
      ctx.globalAlpha = 0.9; ctx.fillRect(xk - w / 2, yt - 8, w, 16); ctx.globalAlpha = 1;
      ctx.fillStyle = '#fff'; ctx.fillText(txt, xk, yt); ctx.fillStyle = col;
    }
  }
  ctx.textAlign = 'left';
  ctx.restore();
}
function drawHtf(pw, ph) {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  const bottom = ph * paneTop();
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, bottom); ctx.clip();
  ctx.font = '11px sans-serif'; ctx.textBaseline = 'middle';
  inds.filter(i => i.type === 'htf' && i.visible !== false && i.hd && i.hd.length).forEach(ind => {
    const alpha = Math.min(0.8, Math.max(0, parseFloat(ind.alpha) || 0)), bw = Number(ind.border) || 1;
    for (const d of ind.hd) {
      if (d.b < r.from - 1 || d.a > r.to + 1) continue;
      const xa = l2x(d.a - 0.5), xb = l2x(d.b + 0.5), yH = series.priceToCoordinate(d.hi), yL = series.priceToCoordinate(d.lo);
      if (xa == null || xb == null || yH == null || yL == null) continue;
      const col = d.up ? ind.cUp : ind.cDn;
      const x = Math.min(xa, xb) + 1, w = Math.max(3, Math.abs(xb - xa) - 2);   // 1px gap so neighbouring candles stay apart
      let y = Math.min(yH, yL), h = Math.abs(yL - yH);
      if (h < 4) { y -= (4 - h) / 2; h = 4; }
      ctx.setLineDash(d.forming ? [5, 4] : []);
      ctx.fillStyle = rgba(col, alpha); ctx.fillRect(x, y, w, h);                 // high to low
      ctx.strokeStyle = rgba(col, 0.85); ctx.lineWidth = bw;
      ctx.strokeRect(Math.round(x) + (bw % 2) / 2, Math.round(y) + (bw % 2) / 2, Math.round(w), Math.round(h));
      if (ind.body) {                                                              // open to close
        const yO = series.priceToCoordinate(d.o), yC = series.priceToCoordinate(d.c);
        if (yO != null && yC != null) {
          const inset = Math.min(4, w / 6);
          let by = Math.min(yO, yC), bh = Math.abs(yC - yO); if (bh < 2) { by -= (2 - bh) / 2; bh = 2; }
          ctx.fillStyle = rgba(col, Math.min(0.7, alpha * 2.4 + 0.1)); ctx.fillRect(x + inset, by, Math.max(1, w - 2 * inset), bh);
          ctx.strokeStyle = rgba(col, 0.95); ctx.lineWidth = 1;
          ctx.strokeRect(Math.round(x + inset) + 0.5, Math.round(by) + 0.5, Math.max(1, Math.round(w - 2 * inset)), Math.round(bh));
        }
      }
      ctx.setLineDash([]);
      if (ind.labels && w > 34) {
        const txt = ind.hName + (d.forming && w > 90 ? ' forming' : '');
        ctx.fillStyle = col; ctx.fillText(txt, x + 4, y + 8 + bw);
      }
    }
  });
  ctx.restore();
}
function drawHDoji(pw, ph) {
  const r = ts.getVisibleLogicalRange(); if (!r) return;
  const bottom = ph * paneTop();
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, bottom); ctx.clip();
  ctx.font = '11px sans-serif'; ctx.textBaseline = 'middle';
  const placed = [];                                            // label boxes drawn so far (to avoid overlaps)
  inds.filter(i => (i.type === 'hdoji' || i.type === 'hswitch') && i.visible !== false && i.hd).forEach(ind => {
    const alpha = Math.min(0.8, Math.max(0, parseFloat(ind.alpha) || 0.2)), bw = Number(ind.border) || 2;
    for (const d of ind.hd) {
      if (d.b < r.from - 1 || d.a > r.to + 1) continue;
      const x0 = l2x(d.a - 0.5), x1 = l2x(d.b + 0.5);
      let y0 = series.priceToCoordinate(d.hi), y1 = series.priceToCoordinate(d.lo);
      if (x0 == null || x1 == null || y0 == null || y1 == null) continue;
      let y = Math.min(y0, y1), h = Math.abs(y1 - y0);
      if (h < 6) { y -= (6 - h) / 2; h = 6; }                  // keep tiny candles visible
      const x = Math.min(x0, x1), w = Math.max(3, Math.abs(x1 - x0));
      ctx.fillStyle = rgba(d.color, d.forming ? alpha * 0.6 : alpha); ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = rgba(d.color, 0.9); ctx.lineWidth = bw; ctx.setLineDash(d.forming ? [5, 4] : []);
      ctx.strokeRect(Math.round(x) + (bw % 2) / 2, Math.round(y) + (bw % 2) / 2, Math.round(w), Math.round(h)); ctx.setLineDash([]);
      if (ind.labels) {
        const txt = `${d.iv} ${d.txt || 'doji'} ${hhmm(d.start)}${d.forming ? ' forming' : ''}`, tw = ctx.measureText(txt).width + 8;
        if (tw <= w + 40) {                                   // skip labels that would swamp a narrow box (zoomed out)
          let ly = y - 9 - bw < 8 ? y + 9 + bw : y - 9 - bw;
          const hit = q => x < q.x + q.w && q.x < x + tw && Math.abs(ly - q.y) < 17;
          for (let k = 0; k < 8 && placed.some(hit); k++) ly -= 17;     // stack labels that would overlap
          placed.push({ x, y: ly, w: tw, txt, color: d.color });
        }
      }
    }
  });
  // labels last, so no box border is drawn across a label
  for (const q of placed) {
    ctx.fillStyle = TH().lblBg; ctx.fillRect(q.x, q.y - 8, q.w, 16);
    ctx.strokeStyle = rgba(q.color, 0.7); ctx.lineWidth = 1; ctx.strokeRect(Math.round(q.x) + 0.5, Math.round(q.y - 8) + 0.5, Math.round(q.w), 16);
    ctx.fillStyle = q.color; ctx.fillText(q.txt, q.x + 4, q.y + 0.5);
  }
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}
function label(ind) {
  const b = labelBase(ind);
  if (!ind.tf || !MTF_TYPES.includes(ind.type) || (kind !== 'time' && kind !== 'tick')) return b;
  if (ltfLen(ind)) { const L = LTF[ind.tf]; return b + ` · ${ind.tf} (shorter than the chart)` + (!L || L.loading ? ' loading...' : !L.rows.length ? ' no data' : ''); }
  return b + (mtfLen(ind) ? ` · ${ind.tf}${ind.tfLive ? ' live' : ''}` : ` · ${ind.tf} ignored (same as the chart)`);
}
function labelBase(ind) {
  if (ind.type === 'bos') return 'HA BOS';
  if (ind.type === 'pivot') return ind.auto ? `Auto pivots ${ind.cand} candles = ${ind.iv}` : `Pivots ${ind.iv}`;
  if (ind.type === 'hl') return `H/L ${ind.iv}`;
  if (ind.type === 'macd') return `MACD ${ind.src === 'real' ? 'close' : 'HA close'} ${ind.fast} ${ind.slow} ${ind.sig}`;
  if (ind.type === 'vol') return 'Volume';
  if (ind.type === 'pdhl') return 'Prev day H/L';
  if (ind.type === 'vwap') return 'VWAP';
  if (ind.type === 'atr') return `ATR ${ind.len}${ind.src === 'ha' ? ' (HA)' : ''}`;
  if (ind.type === 'vprof') return ind.mode === 'visible' ? 'Visible range volume profile' : 'Session volume profile';
  if (ind.type === 'foot') return 'Footprint';
  if (ind.type === 'cvd') return ind.show === 'delta' ? 'Volume delta (ticks)' : 'Cumulative volume delta (ticks)';
  if (ind.type === 'htf') return `Higher timeframe ${ind.hName || ind.iv}`;
  if (ind.type === 'burke') return `Burke setups @ ${ind.iv} pivots`;
  if (ind.type === 'hdoji') return 'Doji boxes';
  if (ind.type === 'hswitch') return 'HA switch boxes';
  if (ind.type === 'chop') return 'Sideways filter';
  if (ind.type === 'stretch') return 'Stretch';
  if (ind.type === 'sess') return 'Sessions';
  if (ind.type === 'pconf') return 'Pivot confluence';
  if (ind.type === 'ztrade') return 'Zone trades';
  if (ind.type === 'cpiv') return 'Candle pivots';
  if (ind.type === 'rko') return 'Renko overlay';
  if (ind.type === 'push') return `Push count (SMMA ${ind.smLen}${ind.sIv ? ' ' + ind.sIv : ''})`;
  if (ind.type === 'xover') return ind.main === 'ema' ? `EMA ${ind.emLen} x SMMA ${ind.smLen} cross` : `SMMA ${ind.smLen} x EMA ${ind.emLen} cross`;
  return ind.type === 'bb' ? `BB ${ind.len} ${ind.mult}` : `${ind.type.toUpperCase()} ${ind.len}`;
}
function makeSeries(ind) {
  ind.series.forEach(s => chart.removeSeries(s));
  ind.series = [];
  if (ind.type === 'macd') {
    const vis = ind.visible !== false, base = { priceScaleId: 'macd', visible: vis, priceLineVisible: false, crosshairMarkerVisible: false };
    ind.series.push(chart.addHistogramSeries({ ...base, lastValueVisible: false }));
    ind.series.push(chart.addLineSeries({ ...base, color: ind.cMacd, lineWidth: 1, lastValueVisible: true }));
    ind.series.push(chart.addLineSeries({ ...base, color: ind.cSig, lineWidth: 1, lastValueVisible: true }));
    ind.dojiN = -1; layoutPanes(); return;
  }
  if (ind.type === 'vprof' || ind.type === 'foot') { bump(); return; }           // drawn on the overlay
  if (ind.type === 'cvd') {
    const base = { priceScaleId: 'cvd', visible: ind.visible !== false, priceLineVisible: false, lastValueVisible: true };
    ind.series.push(ind.show === 'delta' ? chart.addHistogramSeries({ ...base, priceFormat: { type: 'volume' } })
      : chart.addLineSeries({ ...base, color: ind.color, lineWidth: 2, crosshairMarkerVisible: false, priceFormat: { type: 'volume' } }));
    ind.cvdVer = -1; layoutPanes(); return;
  }
  if (ind.type === 'atr') {
    ind.series.push(chart.addLineSeries({ priceScaleId: 'atr', color: ind.color, lineWidth: 1, visible: ind.visible !== false,
      priceLineVisible: false, crosshairMarkerVisible: false, lastValueVisible: true }));
    layoutPanes(); return;
  }
  if (ind.type === 'vwap') {
    const nb = Math.max(0, Math.min(3, ind.bands | 0));
    for (let j = 0; j < 1 + 2 * nb; j++)
      for (let par = 0; par < 2; par++)
        ind.series.push(chart.addLineSeries({ color: j ? ind.cBand : ind.color, lineWidth: j ? 1 : (ind.width || 2),
          lineStyle: j ? LightweightCharts.LineStyle.Dashed : LightweightCharts.LineStyle.Solid, visible: ind.visible !== false,
          priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, title: j ? '' : 'VWAP' }));
    return;
  }
  if (ind.type === 'vol') {
    ind.series.push(chart.addHistogramSeries({ priceScaleId: 'vol', visible: ind.visible !== false, priceLineVisible: false,
      lastValueVisible: false, priceFormat: { type: 'volume' } }));
    layoutPanes(); return;
  }
  if (ind.type === 'chop' || ind.type === 'sess' || ind.type === 'pconf' || ind.type === 'ztrade' || ind.type === 'cpiv' || ind.type === 'rko') return;
  if (ind.type === 'hl' || ind.type === 'hdoji' || ind.type === 'hswitch' || ind.type === 'htf' || ind.type === 'burke') { ind.hlN = 0; return; }       // lanes are created by fillHL as needed
  if (ind.type === 'pivot' || ind.type === 'pdhl') {
    ind.pnames = pivotNames(ind);
    ind.pnames.forEach(n => {
      for (let par = 0; par < 2; par++)
        ind.series.push(chart.addLineSeries({
          color: pivotColor(ind, n), lineWidth: ind.width || 1, visible: ind.visible !== false,
          lineStyle: ind.style === 'dashed' ? LightweightCharts.LineStyle.Dashed : LightweightCharts.LineStyle.Solid,
          priceLineVisible: false, lastValueVisible: ind.prices !== false, crosshairMarkerVisible: false,
          title: ind.labels !== false ? n : '',
          autoscaleInfoProvider: pivotScale(ind, n, par),
        }));
    });
    return;
  }
  if (ind.type === 'stretch') {
    [[ind.c1, 1, `EMA ${ind.fast}`], [ind.c2, 1, `EMA ${ind.slow}`], [ind.c3, 2, `SMMA ${ind.base}`]].forEach(([c, w, t]) =>
      ind.series.push(chart.addLineSeries({ color: c, lineWidth: w, visible: ind.visible !== false && ind.lines,
        priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false, title: t })));
    return;
  }
  if (ind.type === 'xover') {                                       // the SMMA line and the EMA line (hidden when only the candle colours are wanted)
    const sm = ind.main !== 'ema';
    [[ind.cSm, `SMMA ${ind.smLen}${sm ? ' (main)' : ''}`], [ind.cEm, `EMA ${ind.emLen}${sm ? '' : ' (main)'}`]].forEach(([c, t]) =>
      ind.series.push(chart.addLineSeries({ color: c, lineWidth: ind.width || 2, visible: ind.visible !== false && ind.lines !== false,
        priceLineVisible: false, lastValueVisible: ind.lines !== false, crosshairMarkerVisible: false, title: t })));
    return;
  }
  const count = ind.type === 'bos' ? 0 : ind.type === 'bb' ? 3 : 1;
  for (let i = 0; i < count; i++) {
    ind.series.push(chart.addLineSeries({
      color: ind.color, lineWidth: ind.width || 1, visible: lineShown(ind),
      lineStyle: ind.type === 'bb' && i === 1 ? LightweightCharts.LineStyle.Dashed : LightweightCharts.LineStyle.Solid,
      priceLineVisible: false, lastValueVisible: i !== 1 || ind.type !== 'bb',
      crosshairMarkerVisible: false, title: i === 0 || ind.type !== 'bb' ? label(ind) : '',
    }));
  }
}
const lineShown = ind => ind.visible !== false && !((ind.type === 'smma' || ind.type === 'push') && ind.line === false);   // SMMA: line can be hidden while its candle colours stay
function fullData(ind) {
  if (ind.type === 'macd' || ind.type === 'vol' || ind.type === 'atr' || ind.type === 'cvd') return fillPane(ind);
  if (ind.type === 'vprof' || ind.type === 'foot' || ind.type === 'sess' || ind.type === 'pconf' || ind.type === 'ztrade' || ind.type === 'cpiv' || ind.type === 'rko') return;
  if (ind.type === 'vwap') { ind.vals = vwapCalc(ind); return runFill(ind, 0); }
  if (ind.type === 'bos' || ind.type === 'pivot' || ind.type === 'pdhl' || ind.type === 'hl' || ind.type === 'hdoji' || ind.type === 'hswitch' || ind.type === 'chop' || ind.type === 'htf' || ind.type === 'burke') return;
  ind.vals = calc(ind);
  ind.series.forEach((s, j) => {
    const v = ind.vals[j], d = [];
    for (let k = 0; k < v.length; k++) if (!isNaN(v[k])) d.push({ time: raw[k][0], value: v[k] });
    s.setData(d);
  });
  if (ind.type === 'xover') xoverSt(ind, 0);
  if (ind.type === 'smma' || ind.type === 'xover') repaintBars(null);
}
function tailData(ind, first) {
  if (ind.tfLive && mtfLen(ind)) return fullData(ind);            // the forming higher candle moves every older bar of its period
  if (ind.type === 'macd' || ind.type === 'vol' || ind.type === 'atr' || ind.type === 'cvd') return fillPane(ind, first);
  if (ind.type === 'vprof' || ind.type === 'foot' || ind.type === 'sess' || ind.type === 'pconf' || ind.type === 'ztrade' || ind.type === 'cpiv' || ind.type === 'rko') return;
  if (ind.type === 'vwap') { ind.vals = vwapCalc(ind); return runFill(ind, first); }
  if (ind.type === 'bos' || ind.type === 'pivot' || ind.type === 'pdhl' || ind.type === 'hl' || ind.type === 'hdoji' || ind.type === 'hswitch' || ind.type === 'chop' || ind.type === 'htf' || ind.type === 'burke') return;
  ind.vals = calc(ind);
  ind.series.forEach((s, j) => {
    const v = ind.vals[j];
    for (let k = first; k < v.length; k++) if (!isNaN(v[k])) s.update({ time: raw[k][0], value: v[k] });
  });
  if (ind.type === 'xover') xoverSt(ind, first);
  if ((ind.type === 'smma' || ind.type === 'xover') && ind.paint) repaintBars(first);
}
function saveInds() {
  const flat = inds.map(ind => Object.fromEntries(Object.entries(ind).filter(([k, v]) => v === null || typeof v !== 'object')));
  store.set('gc_inds' + WK, flat);
  if (!KEEP_IND && typeof tf !== 'undefined' && tf) { const m = store.get('gc_indtf' + WK, {}); m[tf] = flat; store.set('gc_indtf' + WK, m); }
}
/* Keep indicators when changing timeframe: ON = one set everywhere. OFF = every timeframe has its own set (a timeframe you have
   not used starts clean), and coming back to a timeframe brings its own indicators back. Drawings are not affected. */
let KEEP_IND = store.get('gc_keepind' + WK, store.get('gc_keepind', true)), lastTf = '';
function swapTfInds(from, to) {
  const m = store.get('gc_indtf' + WK, {});
  m[from] = inds.map(ind => Object.fromEntries(Object.entries(ind).filter(([k, v]) => v === null || typeof v !== 'object')));
  store.set('gc_indtf' + WK, m);
  if (POP) closePop();
  inds.forEach(i => i.series.forEach(x => { try { chart.removeSeries(x); } catch (e) {} }));
  inds = (m[to] || []).map(x => ({ ...(IND_DEFAULTS[x.type] || {}), ...x, id: Date.now() + Math.random(), series: [], vals: null, res: null }));
  inds.forEach(makeSeries); layoutPanes(); saveInds(); renderPanel(); legend(null);
}
function addInd(type, extra) {
  const ind = { id: Date.now() + Math.random(), type, src: 'ha', width: type === 'bb' ? 1 : 2,
                visible: true, ...IND_DEFAULTS[type], ...extra, series: [], vals: null, res: null };
  inds.push(ind); makeSeries(ind); if (raw.length) fullData(ind);
  if (type === 'bos' || type === 'stretch' || type === 'pivot' || type === 'pdhl' || type === 'hl' || type === 'hdoji' || type === 'hswitch' || type === 'chop' || type === 'htf' || type === 'burke' || type === 'push') refreshBos();
  saveInds(); renderPanel(); legend(null);
}
function renderPanel() {
  const list = $('ilist');
  if (!inds.length) { list.innerHTML = '<div class="empty">No indicators yet. Add one above.</div>'; if (POP) { POP = null; $('indpop').style.display = 'none'; $('pop_body').innerHTML = ''; } return; }
  list.innerHTML = '';
  inds.forEach(ind => {
    const row = document.createElement('div'); row.className = 'row';
    const opt = (k, v, t) => `<option value="${v}" ${ind[k] === v ? 'selected' : ''}>${t}</option>`;
    if (ind.type === 'bos') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">HA BOS</b>` +
      `<label title="Break measured from the red/green cycle's wick (high/low) or its body">Break of <select data-k="level">` +
      opt('level', 'wick', 'Wick') + opt('level', 'body', 'Body') + `</select></label>` +
      `<label>Show <select data-k="show">` + opt('show', 'flips', 'Bias changes') + opt('show', 'all', 'All breaks') + `</select></label>` +
      `<label><input type="checkbox" data-k="boxes" ${ind.boxes ? 'checked' : ''}> Boxes</label>` +
      `<label title="Sell: 2nd red cycle must be higher than the 1st (uptrend). Buy: 2nd green cycle lower than the 1st (downtrend).">` +
      `<input type="checkbox" data-k="trend" ${ind.trend !== false ? 'checked' : ''}> Trend filter</label>` +
      `<label>Sell <input type="color" data-k="sellColor" value="${ind.sellColor}"></label>` +
      `<label>Buy <input type="color" data-k="buyColor" value="${ind.buyColor}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'pivot') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Pivots</b>` +
      `<label title="Auto: the period follows the chart timeframe and is N candles long (1 second chart: 900 candles = 15 minutes; 1 minute chart: 15 hours; 1 hour chart: 900 hours). The levels stay fixed for the whole period."><input type="checkbox" data-k="auto" ${ind.auto ? 'checked' : ''}> Auto</label>` +
      (ind.auto ? `<label title="How many candles long each pivot period is. 900 by default; around 850 to 950 works the same.">Candles <input type="number" data-k="cand" min="2" max="100000" step="10" value="${ind.cand}" style="width:64px"></label><b style="width:auto;color:var(--muted)" title="Current period length">= ${ind.iv}</b>` :
      `<label title="Pivot period: 1m, 5m, 15m, 1h, 4h, 1d or any custom length. Press Enter.">Period ` +
      `<input type="text" data-k="iv" value="${ind.iv}" style="width:58px;background:var(--bg);color:var(--text);` +
      `border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>`) +
      `<label>Type <select data-k="ptype">${Object.entries(PIVOT_TYPES).map(([v, t]) => opt('ptype', v, t)).join('')}</select></label>` +
      `<label>Levels <select data-k="nlev">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => opt('nlev', n, `R${n} / S${n}`)).join('')}</select></label>` +
      `<label><input type="checkbox" data-k="labels" ${ind.labels ? 'checked' : ''}> Labels</label>` +
      `<label><input type="checkbox" data-k="prices" ${ind.prices ? 'checked' : ''}> Prices</label>` +
      `<label title="Show pivots for past periods too, or only the current one"><input type="checkbox" data-k="history" ${ind.history ? 'checked' : ''}> Past periods</label>` +
      `<label title="Zoom the price scale out so every pivot level stays on screen"><input type="checkbox" data-k="fit" ${ind.fit !== false ? 'checked' : ''}> Keep all levels in view</label>` +
      `<label>P <input type="color" data-k="cP" value="${ind.cP}"></label>` +
      `<label>R <input type="color" data-k="cR" value="${ind.cR}"></label>` +
      `<label>S <input type="color" data-k="cS" value="${ind.cS}"></label>` +
      `<label>Width <select data-k="width">${[1, 2, 3].map(w => `<option ${w == ind.width ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'hl') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Candle H/L</b>` +
      `<label title="Candle length whose high and low are drawn: 1m, 5m, 15m, 1h, 4h, 1d or custom. Press Enter.">Candle ` +
      `<input type="text" data-k="iv" value="${ind.iv}" style="width:58px;background:var(--bg);color:var(--text);` +
      `border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
      `<label title="An untouched line stops after this many candles of that length">Extend ` +
      `<input type="number" min="1" max="500" step="1" data-k="ext" value="${ind.ext}"> candles</label>` +
      `<label title="Sweep = wick through the level and close back inside. Break = close through it.">Show <select data-k="show">` +
      opt('show', 'sweeps', 'Sweeps') + opt('show', 'all', 'Sweeps + breaks') + `</select></label>` +
      `<label title="Zoom the price scale out so every line stays on screen"><input type="checkbox" data-k="fit" ${ind.fit !== false ? 'checked' : ''}> Keep lines in view</label>` +
      `<label>High <input type="color" data-k="cH" value="${ind.cH}"></label>` +
      `<label>Low <input type="color" data-k="cL" value="${ind.cL}"></label>` +
      `<label>Width <select data-k="width">${[1, 2, 3].map(w => `<option ${w == ind.width ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'stretch') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Stretch</b>` +
      `<label>EMA <input type="number" min="1" max="500" step="1" data-k="fast" value="${ind.fast}"></label>` +
      `<label>EMA <input type="number" min="1" max="500" step="1" data-k="slow" value="${ind.slow}"></label>` +
      `<label>SMMA <input type="number" min="1" max="1000" step="1" data-k="base" value="${ind.base}"></label>` +
      `<label title="How far both EMAs must be from the SMMA, in ATR(14) units, to count as stretched">Gap &ge; ` +
      `<input type="number" min="0.5" max="50" step="0.5" data-k="k" value="${ind.k}"> ATR</label>` +
      `<label title="The stretch must have happened within this many candles before the signal">within ` +
      `<input type="number" min="1" max="1000" step="1" data-k="look" value="${ind.look}"> candles</label>` +
      `<label>Pullbacks <select data-k="need">` + opt('need', 1, '1') + opt('need', 2, '2') + `</select></label>` +
      `<label>Break of <select data-k="level">` + opt('level', 'wick', 'Wick') + opt('level', 'body', 'Body') + `</select></label>` +
      `<label>Trade <select data-k="trade">` + opt('trade', 'limit', 'Limit + breakout') + opt('trade', 'momentum', 'Momentum (market)') +
      opt('trade', 'direct', 'Direct (old)') + `</select></label>` +
      (ind.trade === 'momentum' ? `<label title="Momentum: a candle must close beyond the level, or just touch it">Entry on <select data-k="entry">` +
      opt('entry', 'close', 'Close') + opt('entry', 'touch', 'Touch') + `</select></label>` : '') +
      (ind.trade === 'limit' ?
      `<label><input type="checkbox" data-k="useLim" ${ind.useLim ? 'checked' : ''}> Limit</label>` +
      `<label title="Limit = trigger candle high (buy) / low (sell) minus/plus this many trigger lengths">back ` +
      `<input type="number" min="0.01" max="5" step="0.05" data-k="pull" value="${ind.pull}"> &times; len, valid ` +
      `<input type="number" min="1" max="50" step="1" data-k="limValid" value="${ind.limValid}"></label>` +
      `<label><input type="checkbox" data-k="useBrk" ${ind.useBrk ? 'checked' : ''}> Breakout</label>` +
      `<label title="Stop order beyond the trigger candle high (buy) / low (sell)">+` +
      `<input type="number" min="0.01" max="5" step="0.05" data-k="brkExt" value="${ind.brkExt}"> &times; len, valid ` +
      `<input type="number" min="1" max="50" step="1" data-k="brkValid" value="${ind.brkValid}"></label>` : '') +
      `<label title="Trigger: a candle closes this many stretch-candle lengths beyond the stretch candle">Level +` +
      `<input type="number" min="0.05" max="5" step="0.05" data-k="ext" value="${ind.ext}"> &times; len</label>` +
      `<label>within <input type="number" min="1" max="50" step="1" data-k="win" value="${ind.win}"> candles</label>` +
      `<label>RR 1:<input type="number" min="0.1" max="20" step="0.1" data-k="rr" value="${ind.rr}"></label>` +
      (ind.trade === 'momentum' ?
      `<label title="Break-even after this many entry-candle lengths; stop moves to entry +/- commission">BE at ` +
      `<input type="number" min="0.05" max="5" step="0.05" data-k="be" value="${ind.be}"> &times; entry candle</label>` +
      `<label>+ comm $<input type="number" min="0.001" max="5" step="0.01" data-k="comm" value="${ind.comm}"></label>` : '') +
      `<label>Max hold <input type="number" min="1" max="500" step="1" data-k="hold" value="${ind.hold}"> candles</label>` +
      `<label><input type="checkbox" data-k="stall" ${ind.stall ? 'checked' : ''}> Stall exit</label>` +
      `<label><input type="checkbox" data-k="lines" ${ind.lines ? 'checked' : ''}> Lines</label>` +
      `<label><input type="checkbox" data-k="zones" ${ind.zones ? 'checked' : ''}> SL/TP zones</label>` +
      `<label><input type="color" data-k="c1" value="${ind.c1}"></label>` +
      `<label><input type="color" data-k="c2" value="${ind.c2}"></label>` +
      `<label><input type="color" data-k="c3" value="${ind.c3}"></label>` +
      `<label>Sell <input type="color" data-k="sellColor" value="${ind.sellColor}"></label>` +
      `<label>Buy <input type="color" data-k="buyColor" value="${ind.buyColor}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'macd') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">MACD</b>` +
      `<label>Fast <input type="number" min="1" max="500" step="1" data-k="fast" value="${ind.fast}"></label>` +
      `<label>Slow <input type="number" min="1" max="500" step="1" data-k="slow" value="${ind.slow}"></label>` +
      `<label>Signal <input type="number" min="1" max="500" step="1" data-k="sig" value="${ind.sig}"></label>` +
      `<label>Source <select data-k="src">` + opt('src', 'ha', 'HA close') + opt('src', 'real', 'Real close') + `</select></label>` +
      `<label title="Doji = upper AND lower wick both longer than the body. A dot is put on the MACD line at each one.">Doji dots on ` +
      `<select data-k="doji">` + opt('doji', 'ha', 'Heikin Ashi candles') + opt('doji', 'candle', 'Normal candles') + opt('doji', 'off', 'Off') + `</select></label>` +
      `<label>Doji <input type="color" data-k="cDoji" value="${ind.cDoji}"></label>` +
      `<label>MACD <input type="color" data-k="cMacd" value="${ind.cMacd}"></label>` +
      `<label>Signal <input type="color" data-k="cSig" value="${ind.cSig}"></label>` +
      `<label title="Histogram: above zero rising / falling, below zero falling / rising">Hist ` +
      `<input type="color" data-k="cUp" value="${ind.cUp}"><input type="color" data-k="cUp2" value="${ind.cUp2}">` +
      `<input type="color" data-k="cDn" value="${ind.cDn}"><input type="color" data-k="cDn2" value="${ind.cDn2}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'burke') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Burke setups at pivots</b>` +
      `<label title="Pivot period whose levels (P, R1, S1...) the setups must form at: 15m, 1h, 4h, 1d. Longer than the chart interval. Press Enter.">Pivots <input type="text" data-k="iv" value="${ind.iv}" style="width:54px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
      `<label>Type <select data-k="ptype">${Object.entries(PIVOT_TYPES).map(([v, t]) => opt('ptype', v, t)).join('')}</select></label>` +
      `<label>Levels <select data-k="nlev">${[1, 2, 3, 4, 5, 6, 7, 8].map(v => `<option ${v == ind.nlev ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` +
      `<label title="How close to a pivot level the peak must be, as a part of the average candle range (ATR). Smaller = stricter, only right at the level.">Zone <select data-k="zone">` +
      opt('zone', '0.15', 'Very tight') + opt('zone', '0.25', 'Tight') + opt('zone', '0.35', 'Normal') + opt('zone', '0.6', 'Wide') + opt('zone', '1', 'Very wide') + `</select></label>` +
      `<label title="Candles on each side that make a swing high / low. Bigger = fewer, larger patterns.">Swing <input type="number" data-k="sw" min="1" max="20" step="1" value="${ind.sw}" style="width:50px"></label>` +
      `<label title="Longest pattern, in candles, from the first push to the last">Max candles <input type="number" data-k="span" min="10" step="10" value="${ind.span}" style="width:58px"></label>` +
      `<label title="Double top (M) = sell, double bottom (W) = buy, at a pivot level"><input type="checkbox" data-k="mw" ${ind.mw ? 'checked' : ''}> M / W</label>` +
      `<label title="Three pushes into a pivot level, then the reversal"><input type="checkbox" data-k="p3" ${ind.p3 ? 'checked' : ''}> 3 pushes</label>` +
      `<label title="Mark the first red day after green days (sell day) and the first green day after red days (buy day). Signals that agree get a star."><input type="checkbox" data-k="days" ${ind.days ? 'checked' : ''}> First red / green day</label>` +
      `<label title="How many days in a row before the first opposite day">after <input type="number" data-k="run" min="1" max="6" step="1" value="${ind.run}" style="width:44px"> days</label>` +
      `<label title="Only show signals that agree with the first red / green day"><input type="checkbox" data-k="biasOnly" ${ind.biasOnly ? 'checked' : ''}> Only with day bias</label>` +
      `<label>Buy <input type="color" data-k="cBuy" value="${ind.cBuy}"></label><label>Sell <input type="color" data-k="cSell" value="${ind.cSell}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'rko') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Renko overlay</b>` +
      `<label title="How the brick size is chosen. ATR: from the average candle range (like TradingView). By hand: a price size you type. Candles per brick: the size that makes a brick cover about that many of your candles on average.">Brick size <select data-k="mode">` + [['atr', 'ATR'], ['manual', 'By hand'], ['cpb', 'Candles per brick']].map(([v, t]) => opt('mode', v, t)).join('') + `</select></label>` +
      (ind.mode === 'manual' ? `<label title="Brick size in price">Size <input type="number" data-k="box" min="0" step="any" value="${ind.box}" style="width:70px"></label>` :
       ind.mode === 'cpb' ? `<label title="About how many of your candles one brick should cover (2, 3, 4, 10...)">Candles <input type="number" data-k="cpb" min="1" max="500" step="1" value="${ind.cpb}" style="width:56px"></label>` :
       `<label title="ATR length">ATR <input type="number" data-k="atrLen" min="1" max="500" step="1" value="${ind.atrLen}" style="width:50px"></label>` +
       `<label title="Brick size = ATR x this. Raise it for fewer, bigger bricks">x <input type="number" data-k="atrMult" min="0.05" max="50" step="0.05" value="${ind.atrMult}" style="width:56px"></label>` +
       `<label title="The candles the ATR is measured on: chart = the candles you are looking at, or a length like 15m / 1h to measure it on bigger candles">on <input type="text" data-k="atrIv" value="${ind.atrIv}" style="width:52px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>`) +
      (ind.mode !== 'manual' ? `<label title="Keeps the brick size fixed once it is worked out, so it does not change with every new candle. Untick for a live size."><input type="checkbox" data-k="lock" ${ind.lock !== false ? 'checked' : ''}> Lock size${ind.lock !== false && ind.fzBox ? ' (' + fmt(ind.fzBox) + ')' : ''}</label>` + (ind.lock !== false ? `<button class="rkre" title="Work the brick size out again from the candles loaded now">Recalc</button>` : '') : '') +
      `<label title="Show the brick wicks"><input type="checkbox" data-k="wicks" ${ind.wicks !== false ? 'checked' : ''}> Wicks</label>` +
      `<label title="A wick is drawn only when it is at least this percent of the brick size (70 to 90 = only the long ones)">min <input type="number" data-k="wm" min="0" max="300" step="5" value="${ind.wm}" style="width:52px">%</label>` +
      `<label title="Thickness of the wick line">Wick width <input type="number" data-k="wW" min="1" max="6" step="1" value="${ind.wW}" style="width:44px"></label>` +
      `<label title="Give the wicks their own colour instead of the brick colour (easier to spot)"><input type="checkbox" data-k="wOwn" ${ind.wOwn ? 'checked' : ''}> own colour</label><input type="color" data-k="cWick" value="${ind.cWick}">` +
      `<label title="Transparency of the bricks: low = see-through, high = solid">Opacity <input type="number" data-k="alpha" min="0.05" max="1" step="0.05" value="${ind.alpha}" style="width:56px"></label>` +
      `<label>Up <input type="color" data-k="cUp" value="${ind.cUp}"></label><label>Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'cpiv') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Candle pivots</b>` +
      `<label title="How many candles the levels are worked out from: the last N finished candles of the timeframe you are on (900 = the last 900 candles, whether they are 1 second or 1 hour candles).">Candles <input type="number" data-k="n" min="2" max="20000" step="1" value="${ind.n}" style="width:70px"></label>` +
      `<select data-k="ptype" title="Pivot formula">` + Object.entries(PIVOT_TYPES).map(([k, v]) => `<option value="${k}" ${ind.ptype === k ? 'selected' : ''}>${v}</option>`).join('') + `</select>` +
      `<label title="How many levels above and below (up to 8)">Levels <input type="number" data-k="nlev" min="1" max="8" step="1" value="${ind.nlev}" style="width:42px"></label>` +
      `<label><input type="checkbox" data-k="labels" ${ind.labels !== false ? 'checked' : ''}> Names</label>` +
      `<label><input type="checkbox" data-k="prices" ${ind.prices !== false ? 'checked' : ''}> Prices</label>` +
      `<label>Width <input type="number" data-k="width" min="1" max="4" step="1" value="${ind.width}" style="width:40px"></label>` +
      `<label>P <input type="color" data-k="cP" value="${ind.cP}"></label><label>R <input type="color" data-k="cR" value="${ind.cR}"></label><label>S <input type="color" data-k="cS" value="${ind.cS}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'ztrade') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Zone trades</b>` +
      `<label title="How many pivot periods back to show (1 = only the current one)">Periods <input type="number" data-k="hist" min="1" max="60" step="1" value="${ind.hist}" style="width:46px"></label>` +
      `<label title="Shade the S1-S2 (buy) and R1-R2 (sell) zones"><input type="checkbox" data-k="shade" ${ind.shade !== false ? 'checked' : ''}> Zones</label>` +
      `<label title="Write entry, stop and the result next to each trade"><input type="checkbox" data-k="labels" ${ind.labels !== false ? 'checked' : ''}> Text</label>` +
      `<label title="Swing size: candles on each side that make a swing high / low. The break of structure (BOS) is a close beyond the last swing. 5 to 8 on a 1 second chart.">Swing size <input type="number" data-k="swK" min="1" max="30" step="1" value="${ind.swK}" style="width:46px"></label>` +
      `<label title="The stop goes behind this many of the latest stop hunts (liquidity sweeps) before the entry">Sweeps <input type="number" data-k="swN" min="1" max="6" step="1" value="${ind.swN}" style="width:42px"></label>` +
      `<label title="Room beyond the sweep, as a part of the ATR(14)">Buffer <input type="number" data-k="buf" min="0" max="3" step="0.05" value="${ind.buf}" style="width:52px"> ATR</label>` +
      `<label title="Entries per zone and period: 1 = only the first break of structure">Max trades per zone <input type="number" data-k="maxPer" min="1" max="10" step="1" value="${ind.maxPer}" style="width:42px"></label>` +
      `<label>Buy <input type="color" data-k="cBuy" value="${ind.cBuy}"></label><label>Sell <input type="color" data-k="cSell" value="${ind.cSell}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'pconf') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Pivot confluence</b>` +
      `<label title="Fair value gaps: a 3-candle imbalance (the 1st and 3rd candle do not overlap) that price has not filled yet. Drawn as a box. They often act as support / resistance and show where a stop is safer."><input type="checkbox" data-k="fvgOn" ${ind.fvgOn !== false ? 'checked' : ''}> FVG boxes</label>` +
      `<label title="Show only the FVGs that sit on a pivot level"><input type="checkbox" data-k="atOnly" ${ind.atOnly ? 'checked' : ''}> only at pivots</label>` +
      `<label title="Volume traded around each pivot level (right edge of the chart): HIGH = price accepted there (strong level, price tends to stall), LOW = price ran through it."><input type="checkbox" data-k="volOn" ${ind.volOn !== false ? 'checked' : ''}> Volume at pivots</label>` +
      `<label title="A stop-loss IDEA drawn as a dashed line for a buy (below price) and a sell (above price). A hint to think with, not advice."><input type="checkbox" data-k="slOn" ${ind.slOn ? 'checked' : ''}> Stop ideas</label>` +
      `<label title="Behind liquidity sweeps: the stop goes beyond the last stop hunts (a wick that took an earlier swing low / high and closed back). Beyond the pivot level: the level plus a buffer, and past a nearby FVG.">based on <select data-k="slMode">` + [['sweep', 'last stop hunts (sweeps)'], ['level', 'pivot level + FVG']].map(([v, t]) => `<option value="${v}" ${ind.slMode === v ? 'selected' : ''}>${t}</option>`).join('') + `</select></label>` +
      `<label title="How many of the latest stop hunts the stop should sit behind (2 = behind the two latest)">Sweeps <input type="number" data-k="swN" min="1" max="6" step="1" value="${ind.swN}" style="width:42px"></label>` +
      `<label title="How many candles on each side make a swing high / low. Bigger = only larger swings count. On a 1 second chart 5 to 8 filters the noise.">Swing size <input type="number" data-k="swK" min="1" max="30" step="1" value="${ind.swK}" style="width:46px"></label>` +
      `<label title="Extra room beyond the sweep, as a part of the ATR(14)">Sweep buffer <input type="number" data-k="swBuf" min="0" max="3" step="0.05" value="${ind.swBuf}" style="width:52px"> ATR</label>` +
      `<label title="How many candles back to look">Look back <input type="number" data-k="look" min="30" max="3000" step="10" value="${ind.look}" style="width:60px"></label>` +
      `<label title="Most FVG boxes shown (the ones closest to price)">Max FVG <input type="number" data-k="fvgMax" min="1" max="30" step="1" value="${ind.fvgMax}" style="width:46px"></label>` +
      `<label title="Smallest FVG shown, as a part of the ATR(14): 0.3 ignores tiny gaps">Min size <input type="number" data-k="fvgMin" min="0" max="5" step="0.1" value="${ind.fvgMin}" style="width:50px"> ATR</label>` +
      `<label title="What counts as 'at the pivot': within this part of the ATR(14) above or below the level">Pivot zone <input type="number" data-k="band" min="0.05" max="3" step="0.05" value="${ind.band}" style="width:52px"> ATR</label>` +
      `<label title="Stop idea: how far beyond the pivot level, as a part of the ATR(14)">Stop buffer <input type="number" data-k="buf" min="0.05" max="5" step="0.05" value="${ind.buf}" style="width:52px"> ATR</label>` +
      `<label>Up <input type="color" data-k="cUp" value="${ind.cUp}"></label><label>Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'sess') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Sessions</b>` +
      [['a', 'Asia'], ['l', 'London'], ['n', 'New York']].map(([p, nm]) => `<label title="Show the ${nm} session. Hours in UTC (IST = UTC + 5:30), written 07:00-16:00."><input type="checkbox" data-k="${p}On" ${ind[p + 'On'] !== false ? 'checked' : ''}> ${nm} <input type="text" data-k="${p}Time" value="${ind[p + 'Time']}" style="width:92px" title="Start-end in UTC, e.g. 07:00-16:00"> <input type="color" data-k="${p}Col" value="${ind[p + 'Col']}"></label>`).join('') +
      `<label title="How many sessions of each kind to show: 1 = only the latest one, 2 = the latest and the one before ...">Show last <input type="number" data-k="count" min="1" max="30" step="1" value="${ind.count}" style="width:52px"> sessions</label>` +
      `<label title="Shade between the session low and high. 0 = no shade, only the two lines (cleanest). 100 = dark.">Shade <input type="number" data-k="shade" min="0" max="100" step="5" value="${ind.shade}" style="width:56px">%</label>` +
      `<label title="How far the high / low lines run to the right"><select data-k="run">${[['session', 'Only during the session'], ['next', 'Until the next same session'], ['now', 'To the right edge']].map(([v, t]) => `<option value="${v}" ${ind.run === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` +
      `<label title="Small name at the start of each line, e.g. LDN H"><input type="checkbox" data-k="labels" ${ind.labels !== false ? 'checked' : ''}> Names</label>` +
      `<label title="Add the price to the name"><input type="checkbox" data-k="prices" ${ind.prices !== false ? 'checked' : ''}> Prices</label>` +
      `<label title="A thin dotted vertical line where each session opens"><input type="checkbox" data-k="vlines" ${ind.vlines ? 'checked' : ''}> Open lines</label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'push') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Push count (HH / HL)</b>` +
      `<span style="color:var(--muted)">Look:</span>` +
      `<label title="Simple: only a horizontal line per broken swing and coloured candles, easy to read. Full: also arrows with text and the entry rectangles.">View <select data-k="view">` + opt('view', 'simple', 'Simple (lines + coloured candles)') + opt('view', 'full', 'Full (arrows, text, boxes)') + `</select></label>` +
      `<label title="Paint the candle that breaks a swing, or every candle while a push count is running, so it stands out">Colour candles <select data-k="paint">` + opt('paint', 'break', 'Break candle only') + opt('paint', 'run', 'Whole push run') + opt('paint', 'off', 'Off') + `</select></label>` +
      `<label>Buy <input type="color" data-k="pcBuy" value="${ind.pcBuy || '#00e5ff'}"></label><label>Sell <input type="color" data-k="pcSell" value="${ind.pcSell || '#ff4081'}"></label>` +
      `<span style="color:var(--muted)">1. Bias:</span>` +
      `<label title="Higher timeframe whose candle colours give the bias: 5m, 15m, 1h, 4h, 1d... Leave empty for no bias filter. Press Enter.">Candles <input type="text" data-k="pIv" value="${ind.pIv}" placeholder="off" style="width:54px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
      `<label title="How many of the last candles of that timeframe must have the same colour (green = buy side, red = sell side)">last <input type="number" data-k="pN" min="0" max="10" step="1" value="${ind.pN}" style="width:44px"> same colour (0 = no filter)</label>` +
      `<label>as <select data-k="pStyle">` + opt('pStyle', 'ha', 'Heikin Ashi') + opt('pStyle', 'real', 'Normal candles') + `</select></label>` +
      `<label title="Also count the higher candle that is still forming"><input type="checkbox" data-k="pForm" ${ind.pForm ? 'checked' : ''}> incl. forming</label>` +
      `<label title="Only look for pushes up (buy), down (sell) or both">Side <select data-k="side">` + opt('side', 'both', 'Both') + opt('side', 'long', 'Buy (HH / HL)') + opt('side', 'short', 'Sell (LL / LH)') + `</select></label>` +
      `<span style="color:var(--muted)">2. SMMA:</span>` +
      `<label>Length <input type="number" data-k="smLen" min="1" step="1" value="${ind.smLen}" style="width:54px"></label>` +
      `<label title="Timeframe of the SMMA, e.g. 15s on a 1s chart. Empty = the chart's own candles. Press Enter.">on <input type="text" data-k="sIv" value="${ind.sIv}" placeholder="chart" style="width:54px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
      `<label>from <select data-k="smSrc">` + opt('smSrc', 'ha', 'Heikin Ashi') + opt('smSrc', 'real', 'Real close') + `</select></label>` +
      `<label title="Closed: the value of the last finished candle of that timeframe (never repaints, same as the SMMA indicator). Live: also follows the candle that is still forming.">Value <select data-k="smLive">` + opt('smLive', 'closed', 'Closed candle') + opt('smLive', 'live', 'Live') + `</select></label>` +
      `<span style="color:var(--muted)">3. Structure:</span>` +
      `<label title="Candle swing: the swing is the last red candle (sell) / green candle (buy) before the retrace, its break = LL1 / HH1, the next one = 2 ... and the count restarts when a candle touches the SMMA. Pivot swing: the older version with swing pivots and a dip below the SMMA.">Mode <select data-k="mode">` + opt('mode', 'candle', 'Candle swing (last red / green)') + opt('mode', 'pivot', 'Pivot swing (old)') + `</select></label>` +
      `<label title="Timeframe of the candles that make the swings and break them, e.g. 15s while the chart is 1s. Empty = the chart's own candles. Press Enter.">Candles of <input type="text" data-k="stTf" value="${ind.stTf || ''}" placeholder="chart" style="width:54px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
      `<label>as <select data-k="stStyle">` + opt('stStyle', 'ha', 'Heikin Ashi') + opt('stStyle', 'real', 'Normal candles') + `</select></label>` +
      `<label title="Restart the count when a candle touches the SMMA with its wick, or only when it closes through it">Touch SMMA by <select data-k="touch">` + opt('touch', 'wick', 'Wick') + opt('touch', 'close', 'Close') + `</select></label>` +
      `<label title="How many candles of the opposite colour make a retrace (1 = a single green candle already counts as the retrace)">Retrace &ge; <input type="number" data-k="rtMin" min="1" step="1" value="${ind.rtMin || 1}" style="width:44px"> candles</label>` +
      `<label title="Draw a line at the swing level (the low of the last red candle) up to the candle that broke it"><input type="checkbox" data-k="lvLine" ${ind.lvLine !== false ? 'checked' : ''}> Swing lines</label>` +
      `<label title="Also draw the swing level that is still waiting to be broken"><input type="checkbox" data-k="lvPend" ${ind.lvPend !== false ? 'checked' : ''}> open level</label>` +
      `<span style="color:var(--muted)">(pivot mode only:)</span>` +
      `<label title="Candles on each side that make a swing low. Bigger = only bigger pullbacks count as a higher low.">Swing <input type="number" data-k="sw" min="1" max="20" step="1" value="${ind.sw}" style="width:44px"></label>` +
      `<label title="Candles in a row that must close beyond the SMMA to count as the dip before the first push">Dip &ge; <input type="number" data-k="minBelow" min="1" step="1" value="${ind.minBelow}" style="width:44px"> candles</label>` +
      `<label title="A push counts when the candle closes beyond the high (buy) / low (sell), or just when it touches it">Break by <select data-k="brk">` + opt('brk', 'close', 'Close') + opt('brk', 'wick', 'Wick') + `</select></label>` +
      `<label title="Every pullback must make a higher low (buy) / lower high (sell) than the one before, or the push count restarts"><input type="checkbox" data-k="reqHL" ${ind.reqHL !== false ? 'checked' : ''}> Need HL / LH</label>` +
      `<label title="When the count restarts: a close back on the wrong side of the SMMA, a break of the last higher low, both, or never">Restart on <select data-k="reset">` + opt('reset', 'smma', 'SMMA cross') + opt('reset', 'hl', 'HL break') + opt('reset', 'both', 'Either') + opt('reset', 'none', 'Never') + `</select></label>` +
      `<label title="How far back, in candles, to look for the top of the dip that push 1 must break. 0 = the whole move above the SMMA before the dip.">Top within <input type="number" data-k="look" min="0" step="10" value="${ind.look}" style="width:58px"> candles</label>` +
      `<label title="Entry: the bias must be right when push 1 happens. Always: the count restarts if the bias is lost.">Bias <select data-k="biasMode">` + opt('biasMode', 'entry', 'At push 1') + opt('biasMode', 'always', 'Always') + `</select></label>` +
      `<label title="Only mark pushes from this number up (e.g. 2 hides the first break)">Mark from <input type="number" data-k="showFrom" min="1" step="1" value="${ind.showFrom}" style="width:44px"></label>` +
      `<span style="color:var(--muted)">4. Zones (Full view):</span>` +
      `<label title="Draw a rectangle on each push: the pullback between the broken high and the higher low (push 1: the dip). Its colour tells buy or sell."><input type="checkbox" data-k="zones" ${ind.zones !== false ? 'checked' : ''}> Zones</label>` +
      `<label title="First push number that gets a zone. 2 = the retrace that ends with the second higher high (HH2). 1 also draws the dip box.">from push <input type="number" data-k="zoneFrom" min="1" step="1" value="${ind.zoneFrom}" style="width:44px"></label>` +
      `<label title="Last push number that gets a zone. 0 = no limit.">to <input type="number" data-k="zoneTo" min="0" step="1" value="${ind.zoneTo}" style="width:44px"></label>` +
      `<label title="Candles the rectangle is stretched to the right after the break, so you can see where to enter">extend <input type="number" data-k="zoneExt" min="0" step="5" value="${ind.zoneExt}" style="width:50px"> candles</label>` +
      `<label>Fill <select data-k="zoneAlpha">` + opt('zoneAlpha', '0.10', 'Light') + opt('zoneAlpha', '0.18', 'Normal') + opt('zoneAlpha', '0.30', 'Strong') + `</select></label>` +
      `<label><input type="checkbox" data-k="zoneLabel" ${ind.zoneLabel !== false ? 'checked' : ''}> Label</label>` +
      `<label><input type="checkbox" data-k="line" ${ind.line !== false ? 'checked' : ''}> SMMA line</label>` +
      `<label>Line <input type="color" data-k="color" value="${ind.color}"></label><label>Buy <input type="color" data-k="cBuy" value="${ind.cBuy}"></label><label>Sell <input type="color" data-k="cSell" value="${ind.cSell}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'htf') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Higher timeframe candles</b>` +
      `<label title="Fixed: always the same length, e.g. 4h. Chart x N: follows the chart interval, e.g. x4 on a 1h chart is 4h, on a 15s chart x2 is 30s.">Length <select data-k="mode">` +
      opt('mode', 'fixed', 'Fixed') + opt('mode', 'mult', 'Chart x N') + `</select></label>` +
      (ind.mode === 'mult'
        ? `<label title="How many chart candles each higher candle covers">x <input type="number" data-k="nx" min="1" step="1" value="${ind.nx}" style="width:54px"></label>`
        : `<label title="Any time length: 30s, 5m, 1h, 4h, 1d, 1w, 4w, 30d (1 month = 30d). Press Enter."><input type="text" data-k="iv" list="htfl" value="${ind.iv}" placeholder="4h" style="width:62px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px">` +
          `<datalist id="htfl">${['15s', '30s', '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d', '1w', '2w', '4w', '30d'].map(v => `<option value="${v}">`).join('')}</datalist></label>`) +
      `<label>Candles <select data-k="style">` + opt('style', 'ha', 'Heikin Ashi') + opt('style', 'candle', 'Normal') + `</select></label>` +
      `<label title="How many of the latest higher candles to show. Type a number, or leave it as all.">Last <input type="text" data-k="last" value="${ind.last}" placeholder="all" style="width:44px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
      `<label>Up <input type="color" data-k="cUp" value="${ind.cUp}"></label><label>Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<label title="How strongly the high-to-low box is filled">Fill <select data-k="alpha">` +
      opt('alpha', '0', 'None') + opt('alpha', '0.06', 'Very light') + opt('alpha', '0.12', 'Light') + opt('alpha', '0.2', 'Medium') + opt('alpha', '0.32', 'Strong') + `</select></label>` +
      `<label>Border <select data-k="border">${[1, 2, 3].map(w => `<option ${w == ind.border ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<label title="The stronger box inside from open to close"><input type="checkbox" data-k="body" ${ind.body ? 'checked' : ''}> Body</label>` +
      `<label title="Also draw the higher candle that is still forming (dashed)"><input type="checkbox" data-k="forming" ${ind.forming ? 'checked' : ''}> Forming</label>` +
      `<label><input type="checkbox" data-k="labels" ${ind.labels ? 'checked' : ''}> Label</label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'hdoji') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide all doji boxes">` +
      `<b style="width:auto">Doji boxes</b>` +
      `<label title="Doji = upper AND lower wick both longer than the body">Candles <select data-k="doji">` +
      opt('doji', 'ha', 'Heikin Ashi') + opt('doji', 'candle', 'Normal') + `</select></label>` +
      `<label title="How many past doji boxes to show for each timeframe">Show last <select data-k="last">` +
      ['1', '2', '3', '4', '5', '10', 'all'].map(v => opt('last', v, v === 'all' ? 'All' : v)).join('') + `</select></label>` +
      `<label title="How strongly the boxes are filled">Fill <select data-k="alpha">` +
      opt('alpha', '0', 'None') + opt('alpha', '0.06', 'Very light') + opt('alpha', '0.12', 'Light') + opt('alpha', '0.2', 'Medium') + opt('alpha', '0.32', 'Strong') +
      opt('alpha', '0.5', 'Very strong') + `</select></label>` +
      `<label>Border <select data-k="border">${[1, 2, 3, 4].map(w => `<option ${w == ind.border ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<label title="Also box the candle still forming (dashed) when it is a doji so far"><input type="checkbox" data-k="forming" ${ind.forming ? 'checked' : ''}> Forming</label>` +
      `<label><input type="checkbox" data-k="labels" ${ind.labels ? 'checked' : ''}> Labels</label>` +
      `<button class="x" title="Remove">Remove</button>` +
      `<div style="flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 14px;padding:6px 0 2px 22px">` +
      DOJI_TFS.map(t => `<label style="display:flex;align-items:center;gap:4px"><input type="checkbox" data-k="on_${t}" ${ind['on_' + t] ? 'checked' : ''}>` +
        `<b style="width:auto;color:${ind['c_' + t]}">${t}</b><input type="color" data-k="c_${t}" value="${ind['c_' + t]}"></label>`).join('') +
      `<label style="display:flex;align-items:center;gap:4px" title="Any other length, e.g. 10m or 2h. Press Enter."><input type="checkbox" data-k="on_custom" ${ind.on_custom ? 'checked' : ''}>` +
      `<input type="text" data-k="iv" value="${ind.iv}" placeholder="custom" style="width:58px;background:var(--bg);color:var(--text);` +
      `border:1px solid var(--line);border-radius:4px;padding:3px 5px"><input type="color" data-k="c_custom" value="${ind.c_custom}"></label></div>`;
    else if (ind.type === 'chop') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Sideways filter</b>` +
      `<label title="How to decide that a timeframe is sideways">Method <select data-k="method">` +
      opt('method', 'ma', `EMA ${ind.fast} / ${ind.mid} vs SMMA ${ind.slow}`) + opt('method', 'ci', 'Choppiness Index') + opt('method', 'adx', 'ADX') +
      opt('method', 'vote', 'Vote (2 of the 3)') + `</select></label>` +
      `<label title="Candles of each timeframe used for the calculation">Candles <select data-k="src">` + opt('src', 'real', 'Normal') + opt('src', 'ha', 'Heikin Ashi') + `</select></label>` +
      `<label title="EMA fast / EMA mid / SMMA slow">MAs <input type="number" min="1" max="500" step="1" data-k="fast" value="${ind.fast}">` +
      `<input type="number" min="1" max="500" step="1" data-k="mid" value="${ind.mid}"><input type="number" min="2" max="1000" step="1" data-k="slow" value="${ind.slow}"></label>` +
      `<label title="Trend needs both EMAs at least this many ATR away from the SMMA (bigger = stricter, more marked sideways)">Gap <input type="number" min="0" max="10" step="0.1" data-k="spread" value="${ind.spread}"> ATR</label>` +
      `<label title="Length for ATR, Choppiness Index and ADX">Length <input type="number" min="2" max="200" step="1" data-k="len" value="${ind.len}"></label>` +
      `<label title="Choppiness Index above this = sideways (61.8 is the usual level)">CI &gt; <input type="number" min="1" max="100" step="0.1" data-k="ci" value="${ind.ci}"></label>` +
      `<label title="ADX below this = no trend (20-25 is usual)">ADX &lt; <input type="number" min="1" max="100" step="1" data-k="adx" value="${ind.adx}"></label>` +
      `<label title="Grey background on the chart where it is sideways">Shade <select data-k="shade">` +
      opt('shade', 'any', 'when any ticked TF is sideways') + opt('shade', 'all', 'when all are sideways') + opt('shade', 'off', 'off') + `</select></label>` +
      `<label title="A strip per timeframe at the bottom: green up, red down, grey sideways"><input type="checkbox" data-k="ribbon" ${ind.ribbon ? 'checked' : ''}> Strips</label>` +
      `<label title="Warn in the Buy / Sell panel when a ticked timeframe is sideways"><input type="checkbox" data-k="warn" ${ind.warn ? 'checked' : ''}> Warn in trade panel</label>` +
      `<label title="Turn Confirm off while any ticked timeframe is sideways"><input type="checkbox" data-k="block" ${ind.block ? 'checked' : ''}> Block trades when sideways</label>` +
      `<button class="x" title="Remove">Remove</button>` +
      `<div style="flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 14px;padding:6px 0 2px 22px">` +
      SW_TFS.map(t => `<label style="display:flex;align-items:center;gap:4px"><input type="checkbox" data-k="on_${t}" ${ind['on_' + t] ? 'checked' : ''}>` +
        `<b style="width:auto;color:${ind['c_' + t]}">${t}</b><input type="color" data-k="c_${t}" value="${ind['c_' + t]}"></label>`).join('') +
      `<label style="display:flex;align-items:center;gap:4px" title="Any other length, e.g. 10s, 10m or 2h. Press Enter."><input type="checkbox" data-k="on_custom" ${ind.on_custom ? 'checked' : ''}>` +
      `<input type="text" data-k="iv" value="${ind.iv}" placeholder="custom" style="width:58px;background:var(--bg);color:var(--text);` +
      `border:1px solid var(--line);border-radius:4px;padding:3px 5px"><input type="color" data-k="c_custom" value="${ind.c_custom}"></label></div>`;
    else if (ind.type === 'hswitch') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide all switch boxes">` +
      `<b style="width:auto">HA switch boxes</b>` +
      `<label title="Which candles to check for a colour change">Candles <select data-k="doji">` +
      opt('doji', 'ha', 'Heikin Ashi') + opt('doji', 'candle', 'Normal') + `</select></label>` +
      `<label title="How many past switches to show for each timeframe">Show last <select data-k="last">` +
      ['1', '2', '3', '5', '7', '10', '15', 'all'].map(v => opt('last', v, v === 'all' ? 'All' : v)).join('') + `</select></label>` +
      `<label title="Only count a switch after at least this many candles of the other colour (1 = every colour change)">After at least ` +
      `<input type="number" min="1" max="20" step="1" data-k="minRun" value="${ind.minRun}"> candles</label>` +
      `<label title="How strongly the boxes are filled">Fill <select data-k="alpha">` +
      opt('alpha', '0', 'None') + opt('alpha', '0.06', 'Very light') + opt('alpha', '0.12', 'Light') + opt('alpha', '0.2', 'Medium') + opt('alpha', '0.32', 'Strong') +
      opt('alpha', '0.5', 'Very strong') + `</select></label>` +
      `<label>Border <select data-k="border">${[1, 2, 3, 4].map(w => `<option ${w == ind.border ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<label title="Also box the candle still forming (dashed) when it has switched colour so far"><input type="checkbox" data-k="forming" ${ind.forming ? 'checked' : ''}> Forming</label>` +
      `<label><input type="checkbox" data-k="labels" ${ind.labels ? 'checked' : ''}> Labels</label>` +
      `<button class="x" title="Remove">Remove</button>` +
      `<div style="flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 14px;padding:6px 0 2px 22px">` +
      SW_TFS.map(t => `<label style="display:flex;align-items:center;gap:4px"><input type="checkbox" data-k="on_${t}" ${ind['on_' + t] ? 'checked' : ''}>` +
        `<b style="width:auto;color:${ind['c_' + t]}">${t}</b><input type="color" data-k="c_${t}" value="${ind['c_' + t]}"></label>`).join('') +
      `<label style="display:flex;align-items:center;gap:4px" title="Any other length, e.g. 10s, 10m or 2h. Press Enter."><input type="checkbox" data-k="on_custom" ${ind.on_custom ? 'checked' : ''}>` +
      `<input type="text" data-k="iv" value="${ind.iv}" placeholder="custom" style="width:58px;background:var(--bg);color:var(--text);` +
      `border:1px solid var(--line);border-radius:4px;padding:3px 5px"><input type="color" data-k="c_custom" value="${ind.c_custom}"></label></div>`;
    else if (ind.type === 'vprof') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Volume profile</b>` +
      `<label>Type <select data-k="mode">` + opt('mode', 'session', 'Session (per day)') + opt('mode', 'visible', 'Visible range') + `</select></label>` +
      `<label title="When a new session (day) starts">Day starts <select data-k="day">` +
      opt('day', 'broker', 'Broker midnight') + opt('day', 'ist', 'India midnight') + opt('day', 'ny', '5 PM New York') + `</select></label>` +
      `<label title="Profiles of how many sessions">Sessions <select data-k="last">` + ['1', '2', '3', 'all'].map(v => opt('last', v, v === 'all' ? 'All on screen' : 'Last ' + v)).join('') + `</select></label>` +
      `<label title="Number of price rows">Rows <input type="number" min="4" max="200" step="1" data-k="rows" value="${ind.rows}"></label>` +
      `<label title="Value area: the price range holding this % of the volume around the POC">Value area <input type="number" min="10" max="99" step="1" data-k="va" value="${ind.va}">%</label>` +
      `<label title="Width of the histogram (% of the session or of the chart)">Width <input type="number" min="5" max="100" step="5" data-k="width" value="${ind.width}">%</label>` +
      `<label><input type="checkbox" data-k="showVA" ${ind.showVA ? 'checked' : ''}> VAH/VAL lines</label>` +
      `<label>Up <input type="color" data-k="cUp" value="${ind.cUp}"></label>` +
      `<label>Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<label>POC <input type="color" data-k="cPoc" value="${ind.cPoc}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'foot') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Footprint</b>` +
      `<label title="What each price row shows">Show <select data-k="show">` + opt('show', 'bidask', 'Sells x Buys') + opt('show', 'delta', 'Delta') + opt('show', 'total', 'Total') + `</select></label>` +
      `<label title="Price per row. Auto follows the zoom.">Row size <select data-k="step">` +
      ['auto', '0.05', '0.1', '0.25', '0.5', '1', '2', '5'].map(v => opt('step', v, v === 'auto' ? 'Auto' : v)).join('') + `</select></label>` +
      `<label title="Buys this many times the sells one row lower (or the reverse) are shown bold">Imbalance <input type="number" min="1.1" max="20" step="0.5" data-k="imb" value="${ind.imb}">x</label>` +
      `<label>Buy <input type="color" data-k="cBuy" value="${ind.cBuy}"></label>` +
      `<label>Sell <input type="color" data-k="cSell" value="${ind.cSell}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'cvd') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Delta</b>` +
      `<label>Show <select data-k="show">` + opt('show', 'cvd', 'Cumulative (CVD)') + opt('show', 'delta', 'Per-bar delta') + `</select></label>` +
      `<label>Reset <select data-k="reset">` + opt('reset', 'session', 'Every day') + opt('reset', 'none', 'Never') + `</select></label>` +
      `<label title="When a new session (day) starts">Day starts <select data-k="day">` +
      opt('day', 'broker', 'Broker midnight') + opt('day', 'ist', 'India midnight') + opt('day', 'ny', '5 PM New York') + `</select></label>` +
      `<label>Line <input type="color" data-k="color" value="${ind.color}"></label>` +
      `<label>Up <input type="color" data-k="cUp" value="${ind.cUp}"></label>` +
      `<label>Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'pdhl') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Prev day H/L</b>` + `<label title="When a new day starts for these levels">Day starts <select data-k="day">` +
      opt('day', 'broker', SRC === 'MT5' ? 'Broker midnight' : 'Session open') + opt('day', 'ist', 'India midnight') + opt('day', 'ny', '5 PM New York') + `</select></label>` +
      `<label><input type="checkbox" data-k="close" ${ind.close ? 'checked' : ''}> Prev close</label>` +
      `<label title="Keep the lines of earlier days"><input type="checkbox" data-k="history" ${ind.history ? 'checked' : ''}> Past days</label>` +
      `<label><input type="checkbox" data-k="labels" ${ind.labels ? 'checked' : ''}> Labels</label>` +
      `<label><input type="checkbox" data-k="prices" ${ind.prices ? 'checked' : ''}> Prices</label>` +
      `<label title="Zoom the price scale out so the lines stay on screen"><input type="checkbox" data-k="fit" ${ind.fit !== false ? 'checked' : ''}> Keep in view</label>` +
      `<label>Line <select data-k="style">` + opt('style', 'dashed', 'Dashed') + opt('style', 'solid', 'Solid') + `</select></label>` +
      `<label>High <input type="color" data-k="cH" value="${ind.cH}"></label>` +
      `<label>Low <input type="color" data-k="cL" value="${ind.cL}"></label>` +
      `<label>Close <input type="color" data-k="cC" value="${ind.cC}"></label>` +
      `<label>Width <select data-k="width">${[1, 2, 3].map(w => `<option ${w == ind.width ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'vwap') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">VWAP</b>` + `<label title="When a new day starts for these levels">Day starts <select data-k="day">` +
      opt('day', 'broker', SRC === 'MT5' ? 'Broker midnight' : 'Session open') + opt('day', 'ist', 'India midnight') + opt('day', 'ny', '5 PM New York') + `</select></label>` +
      `<label title="Standard-deviation bands around VWAP">Bands <select data-k="bands">` +
      [0, 1, 2, 3].map(v => `<option value="${v}" ${v == ind.bands ? 'selected' : ''}>${v ? v + (v > 1 ? ' pairs' : ' pair') : 'None'}</option>`).join('') + `</select></label>` +
      `<label title="Band step in standard deviations">x <input type="number" min="0.1" max="5" step="0.1" data-k="mult" value="${ind.mult}"></label>` +
      `<label>VWAP <input type="color" data-k="color" value="${ind.color}"></label>` +
      `<label>Bands <input type="color" data-k="cBand" value="${ind.cBand}"></label>` +
      `<label>Width <select data-k="width">${[1, 2, 3].map(w => `<option ${w == ind.width ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'atr') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">ATR</b>` +
      `<label>Length <input type="number" min="1" max="500" step="1" data-k="len" value="${ind.len}"></label>` +
      `<label>Smoothing <select data-k="smooth">` + opt('smooth', 'rma', 'RMA (Wilder)') + opt('smooth', 'sma', 'SMA') + opt('smooth', 'ema', 'EMA') + `</select></label>` +
      `<label>Candles <select data-k="src">` + opt('src', 'real', 'Real') + opt('src', 'ha', 'Heikin Ashi') + `</select></label>` +
      `<label><input type="color" data-k="color" value="${ind.color}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'vol') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">Volume</b>` +
      `<label title="MT5 tick volume (number of price changes). Bar colour follows the candle direction.">Colour by ` +
      `<select data-k="by">` + opt('by', 'real', 'Normal candle') + opt('by', 'ha', 'Heikin Ashi candle') + `</select></label>` +
      `<label>Up <input type="color" data-k="cUp" value="${ind.cUp}"></label>` +
      `<label>Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else if (ind.type === 'xover') row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b style="width:auto">SMMA / EMA cross</b>` +
      `<label>SMMA <input type="number" min="1" max="2000" step="1" data-k="smLen" value="${ind.smLen}"></label>` +
      `<label>EMA <input type="number" min="1" max="2000" step="1" data-k="emLen" value="${ind.emLen}"></label>` +
      `<label title="The crossover that counts. SMMA main: candles are green while the SMMA is above the EMA and red while it is below, so they only change colour when the SMMA crosses the EMA. EMA main is the mirror: green while the EMA is above the SMMA.">Main ` +
      `<select data-k="main">` + opt('main', 'smma', 'SMMA (green when above EMA)') + opt('main', 'ema', 'EMA (green when above SMMA)') + `</select></label>` +
      `<label>Source <select data-k="src"><option value="ha" ${ind.src !== 'real' ? 'selected' : ''}>HA close</option><option value="real" ${ind.src === 'real' ? 'selected' : ''}>Real close</option></select></label>` +
      `<label title="Colour every candle (body, wick, border) green or red from the last crossover until the next one"><input type="checkbox" data-k="paint" ${ind.paint !== false ? 'checked' : ''}> Colour candles</label>` +
      `<label title="Show the SMMA and EMA lines. Untick to see only the candle colours."><input type="checkbox" data-k="lines" ${ind.lines !== false ? 'checked' : ''}> Show lines</label>` +
      `<label title="Candle colour while the main line is above the other">Up <input type="color" data-k="cUp" value="${ind.cUp}"></label>` +
      `<label title="Candle colour while the main line is below the other">Down <input type="color" data-k="cDn" value="${ind.cDn}"></label>` +
      `<label title="Candles that touch the SMMA or EMA line (high to low range crosses it) get that line's touch colour instead of green/red, until a candle no longer touches"><input type="checkbox" data-k="touch" ${ind.touch !== false ? 'checked' : ''}> Touch colours</label>` +
      `<label title="Candle colour while touching the SMMA">SMMA touch <input type="color" data-k="tSm" value="${ind.tSm || '#e040fb'}"></label>` +
      `<label title="Candle colour while touching the EMA">EMA touch <input type="color" data-k="tEm" value="${ind.tEm || '#ffb300'}"></label>` +
      `<label>SMMA line <input type="color" data-k="cSm" value="${ind.cSm}"></label>` +
      `<label>EMA line <input type="color" data-k="cEm" value="${ind.cEm}"></label>` +
      `<label>Width <select data-k="width">${[1, 2, 3, 4].map(w => `<option ${w == ind.width ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    else row.innerHTML =
      `<input type="checkbox" data-k="visible" ${ind.visible !== false ? 'checked' : ''} title="Show/hide">` +
      `<b>${ind.type === 'bb' ? 'BB' : ind.type.toUpperCase()}</b>` +
      `<label>Length <input type="number" min="1" max="1000" step="1" data-k="len" value="${ind.len}"></label>` +
      (ind.type === 'bb' ? `<label>StdDev <input type="number" min="0.1" max="10" step="0.1" data-k="mult" value="${ind.mult}"></label>` : '') +
      `<label>Source <select data-k="src"><option value="ha" ${ind.src !== 'real' ? 'selected' : ''}>HA close</option>` +
      `<option value="real" ${ind.src === 'real' ? 'selected' : ''}>Real close</option></select></label>` +
      `<label><input type="color" data-k="color" value="${ind.color}"></label>` +
      `<label>Width <select data-k="width">${[1, 2, 3, 4].map(w => `<option ${w == ind.width ? 'selected' : ''}>${w}</option>`).join('')}</select></label>` +
      `<button class="x" title="Remove">Remove</button>`;
    if (MTF_TYPES.includes(ind.type)) {
      const cur = ind.tf || '';
      const html = `<label title="Calculate this indicator on the candles of another timeframe and show it on this chart. Chart = this chart's own candles. A longer timeframe follows its higher candles; a shorter one (e.g. 1s on a 15s chart) is calculated on those shorter candles and shows its value at each candle's close. Pick one from the list or type ANY length (150s, 2.5m, 7m, 90m, 3d...) and press Enter. Empty = the chart's own candles.">Timeframe <input type="text" data-k="tf" list="mtflist" value="${cur}" placeholder="Chart" style="width:64px;background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:4px;padding:3px 5px"></label>` +
        (cur ? `<label title="Off: the value of the last closed higher candle (never repaints). On: also follows the higher candle that is still forming, so it can move until that candle closes."><input type="checkbox" data-k="tfLive" ${ind.tfLive ? 'checked' : ''}> Live</label>` : '');
      const xb = row.querySelector('.x'); if (xb) xb.insertAdjacentHTML('beforebegin', html); else row.insertAdjacentHTML('beforeend', html);
    }
    if (ind.type === 'smma') {
      const html = `<label title="Show the SMMA line itself. Untick to see only the candle colours."><input type="checkbox" data-k="line" ${ind.line !== false ? 'checked' : ''}> Show line</label>` +
        `<label title="Colour every candle (body and wick) by where its close is: above this SMMA = green, below = red. With a Timeframe set, the SMMA of that timeframe colours this chart's candles."><input type="checkbox" data-k="paint" ${ind.paint ? 'checked' : ''}> Colour candles</label>` +
        `<label title="Close above the SMMA">Above <input type="color" data-k="pcUp" value="${ind.pcUp || '#26a69a'}"></label>` +
        `<label title="Close below the SMMA">Below <input type="color" data-k="pcDn" value="${ind.pcDn || '#ef5350'}"></label>`;
      const xb = row.querySelector('.x'); if (xb) xb.insertAdjacentHTML('beforebegin', html); else row.insertAdjacentHTML('beforeend', html);
    }
    row.querySelectorAll('[data-k]').forEach(el => {
      el.addEventListener(el.type === 'number' || el.type === 'color' ? 'input' : 'change', () => {
        const k = el.dataset.k;
        if (ind.type === 'rko') {
          if (el.type === 'checkbox') ind[k] = el.checked;
          else if (el.type === 'color' || k === 'mode') ind[k] = el.value;
          else if (k === 'atrIv') { const t = el.value.trim().toLowerCase(), iv = t === 'chart' ? 1 : parseIv(t); const ok = t === 'chart' || (iv && iv.kind === 'time'); el.style.borderColor = ok ? '' : 'var(--down)'; if (!ok) return; ind.atrIv = t === 'chart' ? 'chart' : iv.label; }
          else { const v = Number(el.value); if (!(v > 0 || ((k === 'wm' || k === 'box') && v === 0))) return; ind[k] = v; }
          if (k === 'mode' || k === 'lock') { if (k === 'lock') ind.fzKey = ''; saveInds(); renderPanel(); }
          bump(); saveInds(); legend(null); return;
        }
        if (ind.type === 'xover' && k !== 'tf' && k !== 'tfLive') {
          if (el.type === 'checkbox') ind[k] = el.checked;
          else if (el.type === 'color' || k === 'main' || k === 'src') ind[k] = el.value;
          else if (k === 'width') ind.width = Number(el.value);
          else { const v = Math.floor(Number(el.value)); if (!(v >= 1)) return; ind[k] = Math.min(2000, v); }
          makeSeries(ind); if (raw.length) fullData(ind);
          saveInds(); legend(null); return;
        }
        if (ind.type === 'cpiv') {
          if (el.type === 'checkbox') ind[k] = el.checked;
          else if (el.type === 'color' || k === 'ptype') ind[k] = el.value;
          else { const v = Math.floor(Number(el.value)); if (!(v >= 1)) return; ind[k] = k === 'nlev' ? Math.min(8, v) : k === 'width' ? Math.min(4, v) : Math.max(2, v); }
          bump(); saveInds(); legend(null); return;
        }
        if (ind.type === 'ztrade') {
          if (el.type === 'checkbox') ind[k] = el.checked;
          else if (el.type === 'color') ind[k] = el.value;
          else { const v = Number(el.value); if (!(v > 0 || (k === 'buf' && v === 0))) return; ind[k] = k === 'buf' ? v : Math.floor(v); }
          bump(); saveInds(); legend(null); return;
        }
        if (ind.type === 'pconf') {
          if (el.type === 'checkbox') ind[k] = el.checked;
          else if (el.type === 'color' || k === 'slMode') ind[k] = el.value;
          else { const v = Number(el.value); if (!(v > 0 || ((k === 'fvgMin' || k === 'swBuf') && v === 0))) return; ind[k] = k === 'look' || k === 'fvgMax' || k === 'swN' || k === 'swK' ? Math.floor(v) : v; }
          bump(); saveInds(); legend(null); return;
        }
        if (ind.type === 'sess') {
          if (el.type === 'checkbox') ind[k] = el.checked;
          else if (k === 'count') { const v = Math.floor(Number(el.value)); if (!(v >= 1)) return; ind.count = Math.min(30, v); }
          else if (k === 'shade') { const v = Number(el.value); if (!(v >= 0)) return; ind.shade = Math.min(100, v); }
          else if (/Time$/.test(k)) { const ok = !!sessParse(el.value); el.style.borderColor = ok ? '' : 'var(--down)'; if (!ok) return; ind[k] = el.value.trim(); }
          else ind[k] = el.value;
          bump(); saveInds(); legend(null); return;
        }
        if (ind.type === 'push' && (k === 'pIv' || k === 'sIv' || k === 'stTf')) {
          if (!el.value.trim()) { ind[k] = ''; el.style.borderColor = ''; }
          else {
            const iv = parseIv(el.value), ok = iv && iv.kind === 'time';
            el.style.borderColor = ok ? '' : 'var(--down)'; el.title = ok ? '' : 'Use a time length: 1s, 15s, 1m, 5m, 15m, 1h, 4h, 1d';
            if (!ok) return; ind[k] = iv.label; el.value = iv.label;
          }
        } else if (k === 'tf' && MTF_TYPES.includes(ind.type)) {
          const v = el.value.trim().toLowerCase();
          if (!v || v === 'chart') { ind.tf = ''; el.style.borderColor = ''; }
          else {
            const iv = parseIv(v), ok = iv && iv.kind === 'time';
            el.style.borderColor = ok ? '' : 'var(--down)'; el.title = ok ? '' : 'Use a time length: 30s, 150s, 2.5m, 5m, 1h, 90m, 1d ...';
            if (!ok) return; ind.tf = iv.label; el.value = iv.label;
          }
        } else if (ind.type === 'push' && (k === 'look' || k === 'pN' || k === 'zoneTo' || k === 'zoneExt')) ind[k] = Math.max(0, Math.floor(Number(el.value)) || 0);
        else if ((ind.type === 'hdoji' || ind.type === 'hswitch' || ind.type === 'chop') && k === 'iv' && !el.value.trim()) { ind.iv = ''; ind.on_custom = false; }
        else if ((ind.type === 'pivot' || ind.type === 'hl' || ind.type === 'hdoji' || ind.type === 'hswitch' || ind.type === 'chop' || ind.type === 'htf' || ind.type === 'burke') && k === 'iv') {
          const iv = parseIv(el.value), ok = iv && iv.kind === 'time';
          el.style.borderColor = ok ? '' : 'var(--down)';
          el.title = ok ? '' : 'Use a time length: 1m, 5m, 15m, 1h, 4h, 1d (tick counts are not allowed here)';
          if (!ok) return;
          ind.iv = iv.label; el.value = iv.label;
        } else if (k === 'nlev') ind.nlev = Number(el.value);
        else if (el.type === 'checkbox') ind[k] = el.checked;
        else if (k === 'len') { const v = Math.floor(Number(el.value)); if (!(v >= 1)) return; ind.len = v; }
        else if (k === 'mult') { const v = Number(el.value); if (!(v > 0)) return; ind.mult = v; }
        else if (k === 'width') ind.width = Number(el.value);
        else if (k === 'need') ind.need = Number(el.value);
        else if (el.type === 'number') { const v = Number(el.value); if (!(v > 0)) return; ind[k] = v; }
        else ind[k] = el.value;
        if (ind.type === 'push') {
          if (k === 'visible' || k === 'line' || k === 'color' || k === 'width') ind.series.forEach(x => x.applyOptions({ visible: lineShown(ind), color: ind.color, lineWidth: ind.width || 2 }));
          if (!['cBuy', 'cSell', 'color', 'width', 'line', 'visible', 'zones', 'zoneFrom', 'zoneTo', 'zoneExt', 'zoneAlpha', 'zoneLabel', 'lvLine', 'lvPend', 'view', 'paint', 'pcBuy', 'pcSell'].includes(k) && raw.length) fullData(ind);
          ind.series.forEach(x => x.applyOptions({ title: label(ind) }));
          refreshBos();
        } else if (ind.type === 'stretch') {
          if (['c1', 'c2', 'c3', 'lines', 'visible'].includes(k)) {
            [ind.c1, ind.c2, ind.c3].forEach((c, j) => ind.series[j] &&
              ind.series[j].applyOptions({ color: c, visible: ind.visible !== false && ind.lines }));
          } else if (['fast', 'slow', 'base'].includes(k)) {
            makeSeries(ind); if (raw.length) fullData(ind);
          }
          refreshBos();
          if (k === 'trade') { saveInds(); renderPanel(); legend(null); return; }
        } else if (ind.type === 'hdoji' || ind.type === 'hswitch' || ind.type === 'chop' || ind.type === 'htf' || ind.type === 'burke') {
          if (k === 'iv' && ind.iv && ind.type !== 'burke') ind.on_custom = true;
          refreshBos();
          if (ind.type === 'chop' && plan) updatePlan();
          if (ind.type === 'htf' && k === 'mode') { saveInds(); renderPanel(); legend(null); return; }
          if (k.startsWith('c_') || k.startsWith('on_') || k === 'iv' || (ind.type === 'chop' && ['fast', 'mid', 'slow'].includes(k))) { saveInds(); renderPanel(); legend(null); return; }
        } else if (ind.type === 'hl') {
          if (k === 'visible') ind.series.forEach(x => x.applyOptions({ visible: ind.visible }));
          else makeSeries(ind);
          refreshBos();
        } else if (ind.type === 'pivot' || ind.type === 'pdhl') {
          if (k === 'visible') ind.series.forEach(x => x.applyOptions({ visible: ind.visible }));
          else { makeSeries(ind); computePivots(ind); fillPivots(ind, 0); }
        } else if (ind.type === 'vprof' || ind.type === 'foot') {
          if (k === 'rows' || k === 'day' || k === 'mode' || k === 'step') { FLOW.prof.clear(); ind.visKey = ''; }
          bump(); flowTick();
        } else if (ind.type === 'macd' || ind.type === 'vol' || ind.type === 'atr' || ind.type === 'cvd') {
          if (k === 'visible') { ind.series.forEach(x => x.applyOptions({ visible: ind.visible })); layoutPanes(); }
          else { makeSeries(ind); if (raw.length) fillPane(ind); }
        } else if (ind.type === 'vwap') {
          if (k === 'visible') ind.series.forEach(x => x.applyOptions({ visible: ind.visible }));
          else { makeSeries(ind); if (raw.length) fullData(ind); }
        } else if (ind.type === 'bos') {
          refreshBos();
        } else if (k === 'visible' || k === 'color' || k === 'width' || k === 'line') {
          ind.series.forEach(s => s.applyOptions({ visible: lineShown(ind), color: ind.color, lineWidth: ind.width }));
          if (ind.type === 'smma') repaintBars(null);
        } else {
          makeSeries(ind); if (raw.length) fullData(ind);
        }
        if ((k === 'tf' && MTF_TYPES.includes(ind.type)) || (k === 'auto' && ind.type === 'pivot')) { saveInds(); renderPanel(); legend(null); return; }
        saveInds(); legend(null);
      });
    });
    row.querySelector('.x').onclick = () => {
      ind.series.forEach(s => chart.removeSeries(s));
      inds = inds.filter(i => i !== ind); layoutPanes(); refreshBos(); saveInds(); renderPanel(); legend(null); repaintBars(null);
    };
    list.appendChild(row);
  });
  if (POP) {                                                    // the open settings window takes its indicator's row
    const k = inds.indexOf(POP);
    if (k < 0) { POP = null; $('indpop').style.display = 'none'; $('pop_body').innerHTML = ''; }
    else { $('pop_title').textContent = label(POP) + ' settings'; $('pop_body').replaceChildren(list.children[k]); }
  }
}
$('indbtn').onclick = () => {
  const p = $('panel'), open = p.style.display === 'block';
  if (open) { p.style.display = 'none'; return; }
  if (POP) closePop();
  const r = $('indbtn').getBoundingClientRect();
  p.style.left = Math.max(12, Math.min(r.left, innerWidth - p.offsetWidth - 12, innerWidth - 572)) + 'px';
  p.style.top = (r.bottom + 6) + 'px';
  renderPanel(); p.style.display = 'block';
};
$('pclose').onclick = () => { $('panel').style.display = 'none'; };
document.querySelectorAll('[data-add]').forEach(b => b.onclick = () => {
  if (b.dataset.add === 'apiv') addInd('pivot', { auto: true, cand: 900, nlev: 7, fit: false });
  else if (b.dataset.add === 'rko') { addInd('rko'); if (!inds.some(i => i.type === 'pivot')) addInd('pivot', { auto: true, cand: 900, nlev: 7, fit: false }); }   // the renko overlay comes with the traditional auto pivots
  else addInd(b.dataset.add);
});

