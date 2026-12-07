/* ---------------- chart ---------------- */
const chart = LightweightCharts.createChart($('chart'), {
  autoSize: true,
  layout: { background: { type: 'solid', color: '#131722' }, textColor: '#d1d4dc', fontSize: 12 },   // see applyTheme()
  grid: { vertLines: { color: '#1e222d' }, horzLines: { color: '#1e222d' } },
  crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
  rightPriceScale: { borderColor: '#2a2e39', scaleMargins: { top: 0.08, bottom: 0.08 } },
  timeScale: { borderColor: '#2a2e39', timeVisible: true, secondsVisible: true, rightOffset: 10,
               barSpacing: 8, minBarSpacing: 0.02,
               tickMarkFormatter: (t, type) => axisLabel(t, type) },
  localization: { timeFormatter: t => fullTime(realOf(t)) },
});
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function realOf(id) {                     // chart time (id) -> real time in seconds
  if (kind === 'time') return id;
  const i = idxOfTime(id);
  return i == null ? id : raw[i][5];
}
const p2 = n => String(n).padStart(2, '0');
/* ---- Time zone (like TradingView): bars stay on the broker's clock; every time shown is converted ----
   chart time - srvOffset = real UTC;  + the chosen zone's offset at that moment (daylight saving included). */
const TZS = [['exchange', 'Broker / exchange'], ['Etc/UTC', 'UTC'], ['Asia/Kolkata', 'Kolkata (India)'],
  ['America/New_York', 'New York'], ['America/Chicago', 'Chicago'], ['America/Los_Angeles', 'Los Angeles'],
  ['America/Toronto', 'Toronto'], ['America/Sao_Paulo', 'Sao Paulo'], ['Europe/London', 'London'],
  ['Europe/Berlin', 'Frankfurt / Berlin'], ['Europe/Paris', 'Paris'], ['Europe/Zurich', 'Zurich'],
  ['Europe/Moscow', 'Moscow'], ['Africa/Johannesburg', 'Johannesburg'], ['Asia/Dubai', 'Dubai'],
  ['Asia/Karachi', 'Karachi'], ['Asia/Kathmandu', 'Kathmandu'], ['Asia/Dhaka', 'Dhaka'], ['Asia/Bangkok', 'Bangkok'],
  ['Asia/Singapore', 'Singapore'], ['Asia/Hong_Kong', 'Hong Kong'], ['Asia/Shanghai', 'Shanghai'],
  ['Asia/Tokyo', 'Tokyo'], ['Asia/Seoul', 'Seoul'], ['Australia/Sydney', 'Sydney'], ['Pacific/Auckland', 'Auckland']];
let tzName = 'Asia/Kolkata', srvOffset = 0;
const tzCache = new Map();
function tzOffset(zone, utc) {                  // seconds east of UTC for `zone` at UTC time `utc` (seconds)
  if (zone === 'Etc/UTC') return 0;
  const key = zone + '|' + Math.floor(utc / 1800);
  let v = tzCache.get(key);
  if (v === undefined) {
    try {
      const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit',
        day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const p = Object.fromEntries(f.formatToParts(new Date(Math.floor(utc / 1800) * 1800 * 1000)).map(x => [x.type, x.value]));
      v = (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) / 1000) - Math.floor(utc / 1800) * 1800;
    } catch (e) { v = 0; }
    if (tzCache.size > 20000) tzCache.clear();
    tzCache.set(key, v);
  }
  return v;
}
function disp(sec) {                            // broker-clock seconds -> seconds to print in the chosen zone
  if (tzName === 'exchange') return sec;
  const utc = sec - srvOffset;
  return utc + tzOffset(tzName, utc);
}
function utcLabel(off) {
  const sgn = off < 0 ? '-' : '+', a = Math.abs(off), h = Math.floor(a / 3600), m = Math.round((a % 3600) / 60);
  return `UTC${sgn}${h}${m ? ':' + p2(m) : ''}`;
}
function tzNowOffset() { const utc = Date.now() / 1000; return tzName === 'exchange' ? srvOffset : tzOffset(tzName, utc); }
function fullTime(sec) {
  const d = new Date(disp(sec) * 1000);
  return `${p2(d.getUTCDate())} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)} ` +
         `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
}
function axisLabel(t, type) {
  const d = new Date(disp(realOf(t)) * 1000);
  const hm = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
  if (kind !== 'time') return `${hm}:${p2(d.getUTCSeconds())}`;
  if (type === 0) return String(d.getUTCFullYear());
  if (type === 1) return MON[d.getUTCMonth()];
  if (type === 2) return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`;
  return type === 4 ? `${hm}:${p2(d.getUTCSeconds())}` : hm;
}
const ts = chart.timeScale();
ts.subscribeVisibleLogicalRangeChange(bump);
/* ---- dark / light mode ---- */
const THEMES = {
  dark: { bg: '#131722', text: '#d1d4dc', grid: '#1e222d', border: '#2a2e39', sep: '#2a2e39', paneLbl: '#868993',
          lblBg: 'rgba(19,23,34,0.75)', handleFill: '#131722', handleStroke: '#ffffff' },
  light: { bg: '#ffffff', text: '#131722', grid: '#f0f3fa', border: '#e0e3eb', sep: '#c9ccd6', paneLbl: '#6a6d78',
           lblBg: 'rgba(255,255,255,0.88)', handleFill: '#ffffff', handleStroke: '#131722' },
};
let theme = store.get('gc_theme', 'dark') === 'light' ? 'light' : 'dark';
const TH = () => THEMES[theme];
function applyTheme() {
  const T = TH();
  document.documentElement.dataset.theme = theme;
  // Volume candles are painted on a canvas *under* the chart (so indicator lines stay on top); the chart is then see-through.
  chart.applyOptions({ layout: { background: { type: 'solid', color: vcOn() ? 'rgba(0,0,0,0)' : T.bg }, textColor: T.text },
    grid: { vertLines: { color: T.grid }, horzLines: { color: T.grid } },
    rightPriceScale: { borderColor: T.border }, timeScale: { borderColor: T.border } });
  const b = document.getElementById('themebtn'); if (b) b.innerHTML = theme === 'dark' ? '&#9788; Light' : '&#9790; Dark';
  bump();
}
applyTheme();
const series = chart.addCandlestickSeries({
  upColor: '#26a69a', downColor: '#ef5350', borderVisible: false,
  wickUpColor: '#26a69a', wickDownColor: '#ef5350',
  priceLineVisible: false, lastValueVisible: false,
  autoscaleInfoProvider: orig => ctype === 'line' ? null : orig(),     // a line chart scales to its closes only
});
// Traditional line chart: one line through the closes
const lineSeries = chart.addLineSeries({ color: '#2962ff', lineWidth: 2, priceLineVisible: false, lastValueVisible: false,
  crosshairMarkerVisible: true, visible: false });
const lineData = b => ({ time: b.time, value: b.close });
/* Candle colours from an SMMA: close above it = green, below it = red (body, wick and border). Works with the SMMA's own
   timeframe, so a 5m SMMA can colour the candles of a 15 second chart. */
function painter() {
  if (ctype === 'kagi' || ctype === 'line' || vcOn() || hideC) return null;
  return inds.find(i => (i.type === 'smma' || i.type === 'xover') && i.paint && i.visible !== false && i.vals && i.vals[0]) || null;
}
function paintBar(b, i, p) {
  if (p && p.type === 'xover') {                       // crossover: the colour is the side the main line is on
    const s = p.st ? p.st[i] : 0; if (!s) return b;
    let c = s > 0 ? (p.cUp || '#26a69a') : (p.cDn || '#ef5350');
    if (p.touch !== false) {                          // a candle that touches a line gets that line's colour (the main line wins if it touches both)
      const hit = v => v === v && b.low <= v && v <= b.high, tS = hit(p.vals[0][i]), tE = hit(p.vals[1][i]);
      if (tS && tE) c = p.main === 'ema' ? (p.tEm || '#ffb300') : (p.tSm || '#e040fb');
      else if (tS) c = p.tSm || '#e040fb'; else if (tE) c = p.tEm || '#ffb300';
    }
    return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, color: c, wickColor: c, borderColor: c };
  }
  const v = p ? p.vals[0][i] : NaN;
  if (!p || isNaN(v) || b.close === v) return b;
  const c = b.close > v ? (p.pcUp || '#26a69a') : (p.pcDn || '#ef5350');
  return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, color: c, wickColor: c, borderColor: c };
}
let wasPainted = false;
function repaintBars(first) {              // after the SMMA changed (or was switched on / off / removed)
  const p = painter();
  if (!p && !wasPainted) return;
  if (!p) { wasPainted = false; series.setData(ha); return; }
  wasPainted = true;
  if (first == null) { series.setData(ha.map((b, i) => paintBar(b, i, p))); return; }
  for (let k = first; k < ha.length; k++) series.update(paintBar(ha[k], k, p));
}
function showBars(first) {                // push ha[] (from index first; all when null) to the chart
  const pp = painter();
  if (first == null) {
    series.setData(pp ? ha.map((b, i) => paintBar(b, i, pp)) : ha);
    lineSeries.setData(ctype === 'line' ? ha.map(lineData) : []);
  } else for (let k = first; k < ha.length; k++) {
    series.update(pp ? paintBar(ha[k], k, pp) : ha[k]);
    if (ctype === 'line') lineSeries.update(lineData(ha[k]));
  }
}
const bidLine = series.createPriceLine({ price: 0, color: '#2962ff', lineWidth: 1,
  lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: 'Bid' });

function haFrom(i) {
  i = Math.max(0, i);
  for (let k = i; k < raw.length; k++) {
    const [t, o, h, l, c] = raw[k];
    const hc = (o + h + l + c) / 4;
    const ho = k > 0 ? (ha[k - 1].open + ha[k - 1].close) / 2 : (o + c) / 2;
    ha[k] = { time: t, open: ho, high: Math.max(h, ho, hc), low: Math.min(l, ho, hc), close: hc };
  }
  ha.length = raw.length;
}

const fmt = v => (v == null || isNaN(v) ? '-' : Number(v).toFixed(digits));

function buildFrom(i) {                   // raw -> the bars the chart shows (and indicators use)
  if (ctype === 'ha') haFrom(i);
  else {
    for (let k = Math.max(0, i); k < raw.length; k++)
      ha[k] = { time: raw[k][0], open: raw[k][1], high: raw[k][2], low: raw[k][3], close: raw[k][4] };
    ha.length = raw.length;
  }
  if (ctype === 'kagi') buildKagi();
}
// Kagi: thick (yang) after price rises above the previous shoulder, thin (yin) after it falls below the previous waist
function buildKagi() {
  kagiSegs = [];
  let yang = raw.length ? raw[0][4] >= raw[0][1] : true, peak = null, trough = null;
  for (let i = 0; i < raw.length; i++) {
    const o = raw[i][1], c = raw[i][4], up = c >= o, segs = [], conn = yang;
    if (up) {
      if (!yang && peak != null && c > peak) { segs.push([o, peak, false], [peak, c, true]); yang = true; }
      else segs.push([o, c, yang]);
      peak = c;
    } else {
      if (yang && trough != null && c < trough) { segs.push([o, trough, true], [trough, c, false]); yang = false; }
      else segs.push([o, c, yang]);
      trough = c;
    }
    kagiSegs.push({ segs, conn });
  }
}
function styleSeries() {
  const clear = 'rgba(0,0,0,0)', k = ctype === 'kagi' || ctype === 'line' || vcOn() || hideC;
  lineSeries.applyOptions({ visible: ctype === 'line' && !hideC });
  const hb = $('hidebtn'); if (hb) { hb.innerHTML = hideC ? '&#128065; Show candles' : '&#128065; Hide candles'; hb.style.background = hideC ? '#546e7a' : ''; hb.style.color = hideC ? '#fff' : ''; }
  $('vcwrap').style.display = ctype === 'ha' || ctype === 'candle' ? '' : 'none';
  $('vcbox').checked = volCandles;
  $('under').style.display = vcOn() ? 'block' : 'none';
  applyTheme();
  series.applyOptions({ upColor: k ? clear : '#26a69a', downColor: k ? clear : '#ef5350',
                        wickUpColor: k ? clear : '#26a69a', wickDownColor: k ? clear : '#ef5350' });
}

