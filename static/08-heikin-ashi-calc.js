/* Heikin Ashi bars worked out from the raw candles whatever the chart type is, so "doji on Heikin Ashi" also works
   while the chart shows normal candles (and the other way round: "normal" always uses the real candles). */
let HAX = [], HAXkey = '';
function trueHa(i) {
  if (ctype === 'ha') return ha[i];
  const n = raw.length, key = n + ':' + (n ? raw[0][0] : 0);
  if (key !== HAXkey) {
    HAX = [];
    for (let k = 0; k < n; k++) {
      const [t, o, h, l, c] = raw[k], hc = (o + h + l + c) / 4, ho = k > 0 ? (HAX[k - 1].open + HAX[k - 1].close) / 2 : (o + c) / 2;
      HAX[k] = { open: ho, high: Math.max(h, ho, hc), low: Math.min(l, ho, hc), close: hc };
    }
    HAXkey = key;
  }
  if (i === n - 1 && i > 0) {                       // the forming candle changes with every tick
    const [t, o, h, l, c] = raw[i], hc = (o + h + l + c) / 4, ho = (HAX[i - 1].open + HAX[i - 1].close) / 2;
    HAX[i] = { open: ho, high: Math.max(h, ho, hc), low: Math.min(l, ho, hc), close: hc };
  }
  return HAX[i];
}
function dojiAt(ind, i) {
  if (ind.doji === 'off') return false;
  const b = ind.doji === 'candle' ? { open: raw[i][1], high: raw[i][2], low: raw[i][3], close: raw[i][4] } : trueHa(i);
  return !!b && isDoji(b);
}
function histColor(ind, h, i) {
  const prev = i > 0 ? h[i - 1] : NaN;
  if (h[i] >= 0) return isNaN(prev) || h[i] >= prev ? ind.cUp : ind.cUp2;
  return isNaN(prev) || h[i] <= prev ? ind.cDn : ind.cDn2;
}
function volColor(ind, i) {
  const up = ind.by === 'ha' ? ha[i] && ha[i].close >= ha[i].open : raw[i][4] >= raw[i][1];
  return rgba(up ? ind.cUp : ind.cDn, 0.55);
}
function paneFmt() { const p = Math.min(8, digits + 2); return { type: 'price', precision: p, minMove: Math.pow(10, -p) }; }
function macdMarkers(ind) {
  if (!ind.series[1]) return;
  const mk = [];
  for (let i = 0; i < raw.length - 1; i++)                 // finished candles only
    if (dojiAt(ind, i) && !isNaN(ind.vals[1][i])) mk.push({ time: raw[i][0], position: 'inBar', shape: 'circle', color: ind.cDoji, size: 0.6 });
  ind.series[1].setMarkers(mk);
  ind.dojiN = raw.length;
}
function fillPane(ind, first) {
  const n = raw.length;
  if (ind.type === 'cvd') {
    const s = ind.series[0]; if (!s) return;
    const [v, col] = cvdCalc(ind); ind.vals = [v];
    if (ind.cvdVer === FLOW.deltaVer && first != null) return;             // nothing new from the server yet
    ind.cvdVer = FLOW.deltaVer;
    s.setData(raw.map((r, i) => isNaN(v[i]) ? null : ind.show === 'delta' ? { time: r[0], value: v[i], color: col[i] } : { time: r[0], value: v[i] }).filter(Boolean));
    return;
  }
  if (ind.type === 'atr') {
    const s = ind.series[0]; if (!s) return;
    ind.vals = atrCalc(ind); s.applyOptions({ priceFormat: paneFmt() });
    const v = ind.vals[0];
    if (first == null) s.setData(raw.map((r, i) => isNaN(v[i]) ? null : { time: r[0], value: v[i] }).filter(Boolean));
    else for (let i = first; i < n; i++) if (!isNaN(v[i])) s.update({ time: raw[i][0], value: v[i] });
    return;
  }
  if (ind.type === 'vol') {
    const s = ind.series[0]; if (!s) return;
    if (first == null) s.setData(raw.map((r, i) => ({ time: r[0], value: r[6] || 0, color: volColor(ind, i) })));
    else for (let i = first; i < n; i++) s.update({ time: raw[i][0], value: raw[i][6] || 0, color: volColor(ind, i) });
    return;
  }
  ind.vals = macdCalc(ind);
  const [h, m, sg] = ind.vals, fmt = paneFmt();
  ind.series.forEach(s => s.applyOptions({ priceFormat: fmt }));
  const pt = (arr, i, col) => col ? { time: raw[i][0], value: arr[i], color: col } : { time: raw[i][0], value: arr[i] };
  if (first == null) {
    const d = [[], [], []];
    for (let i = 0; i < n; i++) {
      if (!isNaN(h[i])) d[0].push(pt(h, i, histColor(ind, h, i)));
      if (!isNaN(m[i])) d[1].push(pt(m, i));
      if (!isNaN(sg[i])) d[2].push(pt(sg, i));
    }
    ind.series.forEach((s, j) => s.setData(d[j]));
    macdMarkers(ind);
  } else {
    for (let i = first; i < n; i++) {
      if (!isNaN(h[i])) ind.series[0].update(pt(h, i, histColor(ind, h, i)));
      if (!isNaN(m[i])) ind.series[1].update(pt(m, i));
      if (!isNaN(sg[i])) ind.series[2].update(pt(sg, i));
    }
    if (ind.dojiN !== n) macdMarkers(ind);
  }
}
// Pane layout: MACD and ATR each get a pane at the bottom (stacked); volume sits at the bottom of the price area.
const PANE_TYPES = ['macd', 'atr', 'cvd'];
function paneLayout() {
  const ps = PANE_TYPES.map(t => inds.find(i => i.type === t && i.visible !== false && i.series.length)).filter(Boolean);
  const h = ps.length === 1 ? 0.26 : ps.length ? 0.2 : 0;
  return { ps, h, top0: 1 - h * ps.length };
}
function paneTop() { return paneLayout().top0; }
function layoutPanes() {
  const { ps, h, top0 } = paneLayout();
  const vol = inds.some(i => i.type === 'vol' && i.visible !== false && i.series.length);
  const mainBottom = ps.length ? 1 - top0 + 0.04 : vol ? 0.2 : 0.08;
  chart.priceScale('right').applyOptions({ scaleMargins: { top: 0.08, bottom: mainBottom } });
  ps.forEach((ind, k) => chart.priceScale(ind.type).applyOptions({
    scaleMargins: { top: top0 + k * h + 0.025, bottom: Math.max(0, 1 - (top0 + (k + 1) * h)) + 0.02 } }));
  if (inds.some(i => i.type === 'vol' && i.series.length))
    chart.priceScale('vol').applyOptions({ scaleMargins: ps.length ? { top: top0 - 0.17, bottom: 1 - top0 + 0.01 } : { top: 0.82, bottom: 0 } });
  bump();
}
function drawPanes(pw, ph) {
  const { ps, h, top0 } = paneLayout();
  ps.forEach((ind, k) => {
    const y = Math.round(ph * (top0 + k * h)) + 0.5;
    ctx.strokeStyle = TH().sep; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pw, y); ctx.stroke();
    ctx.font = '11px sans-serif'; ctx.fillStyle = TH().paneLbl;
    ctx.fillText(`${label(ind)}${ind.type === 'macd' && ind.doji !== 'off' ? `  ·  doji dots: ${ind.doji === 'candle' ? 'normal candles' : 'Heikin Ashi'}` : ''}`, 6, y + 14);
  });
}
