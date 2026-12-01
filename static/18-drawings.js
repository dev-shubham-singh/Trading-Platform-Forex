/* ---------------- drawings ---------------- */
const PALETTE = ['#2962ff', '#26a69a', '#ef5350', '#ff9800', '#e040fb', '#ffeb3b', '#ffffff'];
let tool = 'cursor', drawings = [], sel = null, pending = null, drag = null;
let curColor = '#2962ff', curWidth = 2;
const chartEl = $('chart'), cv = $('overlay');
let ctx = cv.getContext('2d');                       // swapped for the cached layer while indicators are drawn
const mainCtx = ctx, bcv = document.createElement('canvas'), bctx = bcv.getContext('2d');   // bcv: cached layer with every indicator overlay
const ucv = $('under'), uctx = ucv.getContext('2d');

function saveDrawings() { store.set('gc_draw_' + symbol, drawings); send({ type: 'draw', symbol, drawings }); bump(); }
/* ---- sync between chart windows (monitor + laptop screen) ----
   Windows of this chart in the same browser talk over a BroadcastChannel: drawings, the crosshair (shown as a
   dashed line in the other windows), the symbol and the theme. On/off with the Sync button. */
let syncOn = store.get('gc_sync', true), symSync = store.get('gc_symsync', false), remoteCross = null, booted = false;
const ME = Math.random().toString(36).slice(2);
const bc = 'BroadcastChannel' in window ? new BroadcastChannel('gc_sync') : null;
function send(m) { if (bc && syncOn) try { bc.postMessage({ ...m, from: ME, src: SRC }); } catch (e) {} }
if (bc) bc.onmessage = e => {
  const m = e.data || {};
  if (!syncOn || m.from === ME || m.src !== SRC) return;
  if (m.type === 'draw' && m.symbol === symbol && !drag && !pending) {
    drawings = m.drawings || []; if (sel && !drawings.some(d => d.id === sel)) sel = null;
  } else if (m.type === 'cross') {
    remoteCross = m.symbol === symbol && m.t != null ? { t: m.t, p: m.p } : null;
  } else if (m.type === 'symbol' && symSync && m.symbol && m.symbol !== symbol) {
    setSymbol(m.symbol, true);
  } else if (m.type === 'theme' && m.theme !== theme) {
    theme = m.theme; store.set('gc_theme', theme); applyTheme();
  }
  bump();
};
function applySync() {
  $('syncbtn').classList.toggle('on', syncOn);
  $('syncbtn').title = syncOn ? 'Sync is ON: drawings, crosshair and theme follow your other chart windows. Click to turn off.'
                              : 'Sync is OFF. Click to sync drawings, crosshair and theme between chart windows.';
  if (!syncOn) remoteCross = null;
  bump();
}
$('syncbtn').onclick = () => {
  syncOn = !syncOn; store.set('gc_sync', syncOn); applySync();
  if (syncOn) { send({ type: 'draw', symbol, drawings }); }
};
function applySymSync() {
  $('symsyncbtn').classList.toggle('on', symSync);
  $('symsyncbtn').title = symSync ? 'Symbol sync is ON: changing the symbol in one chart changes it in all your chart windows. Click to turn off.'
                                  : 'Symbol sync is OFF: each chart window keeps its own symbol. Click to make all windows follow one symbol.';
}
$('symsyncbtn').onclick = () => { symSync = !symSync; store.set('gc_symsync', symSync); applySymSync(); };
window.addEventListener('message', e => {             // the grid page tells its tiles when the symbol-sync switch changes
  if (e.origin !== location.origin) return;
  const m = e.data || {};
  if (m.gc === 'symsync') { symSync = !!m.on; applySymSync(); }
});
$('winbtn').onclick = () => {                         // a new window opens on the same symbol and timeframe; change either there (symbol sync is off by default)
  let n = Number(store.get('gc_winseq', 1)) + 1; if (n >= 100) n = 2;
  store.set('gc_winseq', n);
  window.open(`${location.pathname}?w=${n}&sym=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(tf)}`, 'gc_win_' + n, 'popup=yes,width=1280,height=800');
};
$('gridbtn').onclick = () => window.open('/grid', 'gc_grid', 'popup=yes,width=1700,height=950');
$('hidebtn').onclick = () => {
  hideC = !hideC; try { localStorage.setItem('gc_hidecandles', hideC ? '1' : '0'); } catch (e) {}
  styleSeries(); repaintBars(null); bump();
};
$('themebtn').onclick = () => {
  theme = theme === 'dark' ? 'light' : 'dark'; store.set('gc_theme', theme); applyTheme();
  send({ type: 'theme', theme });
};
function drawRemoteCross(pw, ph) {
  if (!remoteCross || !syncOn) return;
  const l = t2l(remoteCross.t), x = l == null ? null : l2x(l), y = series.priceToCoordinate(remoteCross.p);
  ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeStyle = rgba('#2962ff', 0.85);
  if (x != null && x >= 0 && x <= pw) { ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, ph); ctx.stroke(); }
  if (y != null && y >= 0 && y <= ph) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(pw, y + 0.5); ctx.stroke(); }
  ctx.setLineDash([]);
  if (x != null && x >= 0 && x <= pw) {
    const txt = fullTime(remoteCross.t).slice(-8); ctx.font = '11px sans-serif';
    const tw = ctx.measureText(txt).width + 8;
    ctx.fillStyle = '#2962ff'; ctx.fillRect(x - tw / 2, ph - 18, tw, 16);
    ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x - tw / 2 + 4, ph - 10); ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();
}
function paneW() { return chartEl.clientWidth - chart.priceScale('right').width(); }
function paneH() { return chartEl.clientHeight - ts.height(); }

// time <-> logical index (works between bars and beyond the last bar)
// drawings are anchored to real time (raw[i][5]), so they stay put across chart types and intervals
function gapSec() {
  const n = raw.length;
  if (kind === 'time') return tfSec;
  return n > 1 ? Math.max(1e-3, (raw[n - 1][5] - raw[0][5]) / (n - 1)) : 1;
}
// Screen x of a (possibly fractional) bar position. The chart library only converts whole bar numbers (a
// fractional one comes back as 0, the left edge), so fractions are interpolated between neighbouring bars.
function l2x(l) {
  if (l == null || !isFinite(l)) return null;
  const i = Math.floor(l), f = l - i, x0 = ts.logicalToCoordinate(i);
  if (x0 == null || !f) return x0;
  const x1 = ts.logicalToCoordinate(i + 1);
  return x1 == null ? null : x0 + f * (x1 - x0);
}
function t2l(t) {
  const n = raw.length; if (!n) return null;
  if (t >= raw[n - 1][5]) return n - 1 + (t - raw[n - 1][5]) / gapSec();
  if (t <= raw[0][5]) return (t - raw[0][5]) / gapSec();
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (raw[m][5] <= t) lo = m; else hi = m; }
  const d = raw[hi][5] - raw[lo][5];
  return d > 0 ? lo + (t - raw[lo][5]) / d : lo;
}
function l2t(l) {
  const n = raw.length;
  if (l >= n - 1) return raw[n - 1][5] + (l - (n - 1)) * gapSec();
  if (l <= 0) return raw[0][5] + l * gapSec();
  const i = Math.floor(l);
  return raw[i][5] + (l - i) * (raw[i + 1][5] - raw[i][5]);
}
function toXY(pt) {
  const l = t2l(pt.t); if (l == null) return null;
  const x = l2x(l), y = series.priceToCoordinate(pt.p);
  return x == null || y == null ? null : { x, y };
}
function rawAt(x, y) {
  const l = ts.coordinateToLogical(x), p = series.coordinateToPrice(y);
  return l == null || p == null ? null : { l, p };
}
function ptAt(x, y) {   // snaps time to the nearest candle, like TradingView
  const r = rawAt(x, y); return r ? { t: l2t(Math.round(r.l)), p: r.p } : null;
}
function local(e) { const r = chartEl.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
function lockChart(on) { chart.applyOptions({ handleScroll: !on, handleScale: !on }); }

let STAY = store.get('gc_stay', false) === true;
function stayUI() { const b = $('staybtn'); if (b) b.classList.toggle('on', STAY); }
function setTool(t) {
  tool = t; pending = null;
  document.querySelectorAll('#tools [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  const hints = { trend: 'Click and drag (or click twice) to draw a trend line', hline: 'Click to place a horizontal line',
                  rect: 'Click and drag (or click twice) to draw a box',
                  rr_long: 'Click where you want to BUY: drag the green / red lines to set target and stop', rr_short: 'Click where you want to SELL: drag the green / red lines to set target and stop' };
  $('hint').textContent = hints[t] || ''; $('hint').style.display = hints[t] ? 'block' : 'none';
  chartEl.style.cursor = t === 'cursor' ? '' : 'crosshair';
}
function selected() { return drawings.find(d => d.id === sel) || null; }
function commit(d) {
  const keep = STAY && tool && tool !== 'cursor' && !String(tool).startsWith('rr_') ? tool : 'cursor';
  drawings.push(d); sel = keep === 'cursor' ? d.id : null; pending = null; saveDrawings(); setTool(keep); lockChart(false);
}

function segDist(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  let t = L ? ((px - a.x) * dx + (py - a.y) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}
function rectCorners(d) {
  return [
    { pt: { t: d.p1.t, p: d.p1.p }, h: { t: 'p1', p: 'p1' } }, { pt: { t: d.p2.t, p: d.p2.p }, h: { t: 'p2', p: 'p2' } },
    { pt: { t: d.p1.t, p: d.p2.p }, h: { t: 'p1', p: 'p2' } }, { pt: { t: d.p2.t, p: d.p1.p }, h: { t: 'p2', p: 'p1' } },
  ];
}
function hit(x, y) {
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    if (d.type === 'rr') { const hh = rrHit(d, x, y); if (hh) return hh; continue; }
    if (d.type === 'trend') {
      const a = toXY(d.p1), b = toXY(d.p2); if (!a || !b) continue;
      if (Math.hypot(x - a.x, y - a.y) < 8) return { d, kind: 'handle', h: 'p1' };
      if (Math.hypot(x - b.x, y - b.y) < 8) return { d, kind: 'handle', h: 'p2' };
      if (segDist(x, y, a, b) < 6) return { d, kind: 'body' };
    } else if (d.type === 'hline') {
      const yy = series.priceToCoordinate(d.p1.p); if (yy == null) continue;
      if (Math.abs(y - yy) < 6) return { d, kind: 'body' };
    } else if (d.type === 'rect') {
      for (const c of rectCorners(d)) {
        const q = toXY(c.pt); if (q && Math.hypot(x - q.x, y - q.y) < 8) return { d, kind: 'corner', h: c.h };
      }
      const a = toXY(d.p1), b = toXY(d.p2); if (!a || !b) continue;
      const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x), y1 = Math.min(a.y, b.y), y2 = Math.max(a.y, b.y);
      if (x >= x1 - 5 && x <= x2 + 5 && y >= y1 - 5 && y <= y2 + 5) return { d, kind: 'body' };
    }
  }
  return null;
}

chartEl.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  const { x, y } = local(e);
  if (x > paneW() || y > paneH()) return;            // leave price/time scales to the chart
  if (RP.picking) {                                     // replay: this candle is the starting point
    e.stopPropagation(); e.preventDefault();
    const l = Math.round(ts.coordinateToLogical(x));
    if (l != null && isFinite(l) && raw.length) replayStart(Math.max(0, Math.min(raw.length - 1, l)));
    return;
  }
  const ph_ = posHits.find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
  if (ph_) {                                           // close box on a position line: one click closes it
    e.stopPropagation(); e.preventDefault();
    if (!closing.has(ph_.ticket)) closeTickets([ph_.ticket]);
    bump(); return;
  }
  const oh_ = ordHits.find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
  if (oh_) { e.stopPropagation(); e.preventDefault(); cancelPending(oh_.ticket); return; }
  const ol_ = !plan && tool === 'cursor' ? ordLineAt(x, y) : null;
  if (ol_ && (ACC.orders || []).some(q => q.ticket === ol_.ticket)) {         // grab a pending order's entry / SL / TP line
    e.stopPropagation(); e.preventDefault(); lockChart(true);
    ordDrag = { ticket: ol_.ticket, which: ol_.which, price: null, sy: y };
    drag = { kind: 'ordline' }; bump(); return;
  }
  const pl_ = !plan && tool === 'cursor' ? posLineAt(x, y) : null;
  if (pl_) {                                           // grab an open position's SL / TP (or its entry line)
    const p = (ACC.positions || []).find(q => q.ticket === pl_.ticket);
    if (p) {
      e.stopPropagation(); e.preventDefault(); lockChart(true);
      posDrag = { ticket: p.ticket, which: pl_.which === 'entry' ? null : pl_.which, fromEntry: pl_.which === 'entry', price: null, sy: y };
      drag = { kind: 'posline' }; bump(); return;
    }
  }
  if (plan && planCur && RISK.lotMode === 'auto') {    // grab the planned stop-loss line
    const ys = series.priceToCoordinate(planCur.sl);
    if (ys != null && Math.abs(y - ys) < 7) { e.stopPropagation(); e.preventDefault(); lockChart(true); drag = { kind: 'plansl' }; return; }
  }
  if (plan && planCur && plan.type === 'pending') {      // grab the planned entry price line
    const ye = series.priceToCoordinate(planCur.entry);
    if (ye != null && Math.abs(y - ye) < 7) { e.stopPropagation(); e.preventDefault(); lockChart(true); drag = { kind: 'planlimit' }; return; }
  }
  if (tool === 'rr_long' || tool === 'rr_short') {     // risk / reward drawing: one click puts it on the chart
    e.stopPropagation(); e.preventDefault();
    const pt = ptAt(x, y); if (!pt) return;
    const long = tool === 'rr_long', unit = Math.max(avgRange(50) * 1.5, ACC && ACC.sym ? ACC.sym.point * 20 : Math.pow(10, -digits) * 20), k = Math.pow(10, digits);
    const e0 = Math.round(pt.p * k) / k;
    commit({ id: Date.now(), type: 'rr', long, color: '#2962ff', width: 1, p1: { t: pt.t, p: e0 }, p2: { t: l2t(t2l(pt.t) + 40), p: e0 },
             sl: Math.round((long ? e0 - unit : e0 + unit) * k) / k, tp: Math.round((long ? e0 + 2 * unit : e0 - 2 * unit) * k) / k,
             risk: SRC === 'MT5' ? 10 : 1000, rmode: 'usd' });
    return;
  }
  if (tool !== 'cursor') {
    e.stopPropagation(); e.preventDefault(); lockChart(true);
    const pt = ptAt(x, y); if (!pt) return;
    if (tool === 'hline') { commit({ id: Date.now(), type: 'hline', p1: pt, color: curColor, width: curWidth }); return; }
    if (pending) { pending.p2 = pt; commit(pending); return; }
    pending = { id: Date.now(), type: tool, p1: pt, p2: { ...pt }, color: curColor, width: curWidth };
    drag = { kind: 'create', sx: x, sy: y };
    return;
  }
  const h = hit(x, y);
  if (h) {
    e.stopPropagation(); e.preventDefault(); lockChart(true);
    sel = h.d.id; syncStyleUI(h.d);
    drag = { ...h, start: rawAt(x, y), orig: JSON.parse(JSON.stringify(h.d)) };
  } else {
    sel = null;
  }
}, { capture: true });
chartEl.addEventListener('mousedown', e => { if (drag || tool !== 'cursor') e.stopPropagation(); }, { capture: true });

window.addEventListener('pointermove', e => {
  const { x, y } = local(e);
  if (pending) { const pt = ptAt(x, y); if (pt) pending.p2 = pt; }
  if (drag && drag.kind === 'ordline' && ordDrag) {
    const pr = series.coordinateToPrice(y);
    if (pr != null && Math.abs(y - ordDrag.sy) > 2) { const k = Math.pow(10, digits); ordDrag.price = Math.round(pr * k) / k; bump(); }
    return;
  }
  if (drag && drag.kind === 'posline' && posDrag) {
    const pr = series.coordinateToPrice(y), p = (ACC.positions || []).find(q => q.ticket === posDrag.ticket);
    if (pr != null && p && Math.abs(y - posDrag.sy) > 2) {
      if (posDrag.fromEntry) {                          // from the entry line: profit side = TP, loss side = SL
        const up = pr > p.open; posDrag.which = (up === (p.side === 'buy')) ? 'tp' : 'sl';
      }
      posDrag.price = pr; bump();
    }
    return;
  }
  if (drag && drag.kind === 'planlimit') {
    const p = series.coordinateToPrice(y);
    if (p != null && plan) { const k = Math.pow(10, digits); plan.limit = Math.round(p * k) / k; plan.slManual = null; $('tp_lp').value = plan.limit; updatePlan(); bump(); }
    return;
  }
  if (drag && drag.kind === 'plansl') {
    const p = series.coordinateToPrice(y);
    if (p != null && plan) { const k = Math.pow(10, digits); plan.slManual = Math.round(p * k) / k; updatePlan(); bump(); }
    return;
  }
  if (!drag || drag.kind === 'create') return;
  const d = drag.d;
  if (drag.kind === 'handle') { const pt = ptAt(x, y); if (pt) d[drag.h] = pt; return; }
  if (drag.kind === 'corner') { const pt = ptAt(x, y); if (pt) { d[drag.h.t].t = pt.t; d[drag.h.p].p = pt.p; } return; }
  if (drag.kind === 'rr') {
    const k = Math.pow(10, digits);
    if (drag.h === 't2') { const pt = ptAt(x, y); if (pt && pt.t > d.p1.t) d.p2.t = pt.t; }
    else { const pr = series.coordinateToPrice(y); if (pr != null) d[drag.h] = Math.round(pr * k) / k; }
    return;
  }
  const cur = rawAt(x, y); if (!cur || !drag.start) return;
  const dl = Math.round(cur.l - drag.start.l), dp = cur.p - drag.start.p;
  ['p1', 'p2'].forEach(k => {
    if (!drag.orig[k]) return;
    d[k] = { t: d.type === 'hline' ? drag.orig[k].t : l2t(t2l(drag.orig[k].t) + dl), p: drag.orig[k].p + dp };
  });
  if (d.type === 'rr') { d.sl = drag.orig.sl + dp; d.tp = drag.orig.tp + dp; }
});
window.addEventListener('pointerup', e => {
  if (!drag) return;
  if (drag.kind === 'plansl' || drag.kind === 'planlimit') { drag = null; lockChart(false); return; }
  if (drag.kind === 'ordline') {
    drag = null; lockChart(false);
    const d = ordDrag; ordDrag = null; bump();
    if (d && d.price != null) saveOrderLevel(d.ticket, d.which, d.price);
    return;
  }
  if (drag.kind === 'posline') {
    drag = null; lockChart(false);
    const d = posDrag; posDrag = null; bump();
    const p = d && (ACC.positions || []).find(q => q.ticket === d.ticket);
    if (!p || d.price == null || !d.which) return;     // just a click: nothing changes
    if (!levelOK(p, d.which, d.price)) { tbNote(`${d.which.toUpperCase()} not moved: it would be on the wrong side of the price`, 'pl-dn'); return; }
    savePosLevel(p, d.which, d.price);
    return;
  }
  if (drag.kind === 'create') {
    const { x, y } = local(e);
    if (pending && Math.hypot(x - drag.sx, y - drag.sy) > 4) commit(pending);   // click-drag finished
    drag = null;                                                                 // else: wait for 2nd click
    return;
  }
  drag = null; saveDrawings(); lockChart(false);
});
document.addEventListener('keydown', e => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.key === 'Escape') {
    setTool('cursor'); sel = null; lockChart(false); if (plan) closePlan();
    if (posDrag) { posDrag = null; drag = null; bump(); }       // cancel a SL / TP drag
    if (ordDrag) { ordDrag = null; drag = null; bump(); }       // cancel a pending-order drag
    if (RP.picking) { RP.picking = false; RP.hx = null; $('hint').textContent = ''; chartEl.style.cursor = ''; if (!RP.on) $('replaybtn').classList.remove('on'); else $('rpbar').style.display = 'flex'; bump(); }
  }
  if (e.key === 'ArrowRight' && RP.on && !RP.picking) { replayPause(); replayStep(); e.preventDefault(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { deleteSel(); e.preventDefault(); }
});
function deleteSel() { drawings = drawings.filter(d => d.id !== sel); sel = null; saveDrawings(); }
$('del').onclick = deleteSel;
$('clear').onclick = () => { if (drawings.length && confirm('Remove all drawings on this chart?')) { drawings = []; sel = null; saveDrawings(); } };
document.querySelectorAll('#tools [data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('staybtn').onclick = () => { STAY = !STAY; store.set('gc_stay', STAY); stayUI(); $('hint').textContent = STAY ? 'Stay in drawing mode ON: the tool stays selected after each drawing (Esc or the cursor stops)' : 'Stay in drawing mode off'; $('hint').style.display = 'block'; setTimeout(() => { if (tool === 'cursor') $('hint').style.display = 'none'; }, 3500); };
stayUI();

// colors and widths
$('swatches').innerHTML = PALETTE.map(c => `<div class="sw" data-c="${c}" style="background:${c}" title="${c}"></div>`).join('');
function applyStyle() {
  document.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', s.dataset.c === curColor));
  document.querySelectorAll('.wbtn').forEach(b => b.classList.toggle('on', Number(b.dataset.w) === curWidth));
  const d = selected(); if (d) { d.color = curColor; d.width = curWidth; saveDrawings(); }
}
function syncStyleUI(d) {
  curColor = d.color; curWidth = d.width;
  document.querySelectorAll('.sw').forEach(s => s.classList.toggle('on', s.dataset.c === curColor));
  document.querySelectorAll('.wbtn').forEach(b => b.classList.toggle('on', Number(b.dataset.w) === curWidth));
  $('custom').value = curColor;
}
document.querySelectorAll('.sw').forEach(s => s.onclick = () => { curColor = s.dataset.c; $('custom').value = curColor; applyStyle(); });
$('custom').addEventListener('input', () => { curColor = $('custom').value; applyStyle(); });
document.querySelectorAll('.wbtn').forEach(b => b.onclick = () => { curWidth = Number(b.dataset.w); applyStyle(); });
applyStyle();

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

