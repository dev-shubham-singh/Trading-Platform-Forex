if (!window.LightweightCharts) {
  document.getElementById('msg').textContent = 'Could not load the chart library. Check your internet connection and refresh.';
  throw new Error('lightweight-charts not loaded');
}
const $ = id => document.getElementById(id);
const PRESETS = ['100t', '5s', '15s', '30s', '1m', '5m', '15m', '1h', '4h', '1d'];
let digits = 2, symbol = '', tf = '15s', tfSec = 15, raw = [], ha = [], reqId = 0;
let SRC = 'MT5', anchor = 0;           // data source name; session start (seconds after midnight) for period alignment
let volCandles = false;               // volume candles: width = volume (Heikin Ashi / Candles only)
// Bar replay: the chart shows only candles that had closed by RP.t (real time); practice trades instead of orders
const RP = { on: false, picking: false, t: 0, full: [], timer: null, speed: 2, spread: 0, hx: null,
             bal: 0, startBal: 0, pos: [], pend: [], deals: [], next: 1, accReal: null };
let ctype = 'ha', kind = 'time', ivN = 15, box = 1, tickCnt = 0, kagiSegs = [], symMeta = null;
// raw rows: [id, open, high, low, close, real time in seconds]; id = time for time charts, a counter otherwise
function parseIv(s) {
  const m = String(s).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(t|s|m|h|d|w)$/);
  if (!m) return null;
  const v = Number(m[1]), mult = { s: 1, m: 60, h: 3600, d: 86400, w: 604800 }[m[2]];
  if (m[2] === 't') return Number.isInteger(v) && v >= 1 ? { kind: 'tick', n: v, label: v + 't' } : null;
  const sec = v * mult;
  return Number.isInteger(sec) && sec >= 1 ? { kind: 'time', n: sec, label: m[1] + m[2] } : null;
}
function ivLabel() {
  return ctype === 'renko' ? `Renko ${fmt(box)}` : ctype === 'kagi' ? `Kagi ${fmt(box)}` : tf;
}
function typeLabel() {
  const t = { ha: 'Heikin Ashi', candle: 'Candles', line: 'Line', renko: 'Renko', kagi: 'Kagi' }[ctype];
  return vcOn() ? t + ' (volume)' : t;
}
let hideC = false; try { hideC = localStorage.getItem('gc_hidecandles') === '1'; } catch (e) {}   // hide the candles (indicators, drawings and orders stay)
function vcOn() { return volCandles && !hideC && (ctype === 'ha' || ctype === 'candle'); }
function modeLabel() { return ctype === 'renko' || ctype === 'kagi' ? ivLabel() : `${tf} · ${typeLabel()}`; }
let status = null, statusAt = 0, lastOk = 0, polling = false, pollAt = 0, lastClosedCount = 0;

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
// Each extra window (?w=2, ?w=3 ...) keeps its own interval / chart type / indicators; drawings are per symbol and shared.
const URLQ = new URLSearchParams(location.search);
const WIN = (URLQ.get('w') || '').replace(/\D/g, ''), WK = WIN ? '_w' + WIN : '';
const TILE = URLQ.get('tile') === '1';            // one tile of the multi-chart grid page (/grid)
if (TILE) document.documentElement.classList.add('tile');
// Redraw only when something changed (saves CPU / battery): anything that can move the overlay calls bump().
let needDraw = true, needBase = true;
function bump() { needDraw = true; needBase = true; }            // something changed: redraw everything
function bumpLite() { needDraw = true; }                          // only the mouse moved: redraw drawings, orders and lines (indicator layer is reused)

/* (moved here from the order-flow part: later parts call it while they load, and a function can only be used once its file has loaded) */
/* A timer that keeps its pace in a window that is hidden, minimised or on another screen: browsers slow ordinary timers in
   such windows to once a minute (so a second chart window stopped getting candles); a worker's timer is not slowed. */
function ticker(fn, ms) {
  try { const w = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`]))); w.onmessage = fn; return; } catch (e) {}
  setInterval(fn, ms);
}
