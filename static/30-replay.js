/* ---------------- bar replay ---------------- */
function barEnd(rows, i) {                // real time (s) by which bar i had closed
  if (kind === 'time') return rows[i][5] + tfSec;
  if (kind === 'renko') return rows[i][5];
  return i + 1 < rows.length ? rows[i + 1][5] : Infinity;
}
function replayCount(rows, t) {           // how many bars had closed by time t
  let n = 0;
  while (n < rows.length && barEnd(rows, n) <= t + 1e-9) n++;
  return n;
}
function replayBegin() {                  // Replay button: choose the start candle
  if (!raw.length) return;
  if (plan) closePlan();
  RP.picking = true; RP.hx = null;
  $('replaybtn').classList.add('on'); chartEl.style.cursor = 'crosshair'; $('rpbar').style.display = 'none';
  $('hint').textContent = 'Replay: click the candle to start from (Esc cancels)';
  bump();
}
function rpReset() {                      // a fresh practice account
  const real = RP.accReal;
  const b = Number($('rp_bal').value) > 0 ? Number($('rp_bal').value) : real && real.balance > 0 ? +real.balance.toFixed(2) : 100;
  $('rp_bal').value = b;
  RP.bal = RP.startBal = b; RP.pos = []; RP.pend = []; RP.next = 1;
  RP.deals = [{ ticket: 0, time: RP.t, type: 2, entry: 0, symbol: '', volume: 0, price: 0, profit: b, commission: 0, swap: 0, fee: 0, position: 0, comment: 'practice balance' }];
}
function replayStart(i) {
  RP.picking = false; RP.hx = null; chartEl.style.cursor = ''; $('hint').textContent = '';
  if (!RP.on) {
    RP.on = true; RP.full = raw.slice(); RP.accReal = ACC;
    RP.spread = status && status.ask != null ? Math.max(0, status.ask - status.bid) : 0;
    $('rp_bal').value = '';
  }
  replayPause();
  RP.t = barEnd(RP.full, i);
  if (!isFinite(RP.t)) RP.t = RP.full[i][5];
  rpReset();
  ++reqId; flowReset();
  raw = RP.full.slice(0, Math.max(1, replayCount(RP.full, RP.t)));
  ha = []; buildFrom(0); showBars(null); inds.forEach(fullData); refreshBos(); lastClosedCount = ha.length - 1;
  rpStatus(); hoverIdx = null; legend(null);
  const n = raw.length; ts.setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 10 });
  $('rpbar').style.display = 'flex'; $('replaybtn').classList.add('on');
  setTimeout(flowTick, 50); bump();
}
function rpStatus() {                     // the replay price = close of the last shown candle (+ the spread for the ask)
  if (!raw.length) return;
  const bid = raw[raw.length - 1][4];
  rpMark(bid, bid + RP.spread);
  setStatus({ bid, ask: bid + RP.spread, server_ms: RP.t * 1000 });
  $('rp_time').textContent = fullTime(RP.t) + (raw.length >= RP.full.length - (kind === 'time' ? 1 : 0) ? '  (end of loaded data)' : '');
  rpView();
}
function replayStep() {
  if (!RP.on || !raw.length) return false;
  const n = raw.length;
  if (n >= RP.full.length || !isFinite(barEnd(RP.full, n))) { replayPause(); tbNote('Replay reached the newest closed candle', ''); return false; }
  RP.t = barEnd(RP.full, n);
  const first = n;
  while (raw.length < RP.full.length && barEnd(RP.full, raw.length) <= RP.t + 1e-9) {
    const row = RP.full[raw.length];
    raw.push(row);
    rpCheckBar(row);                      // practice SL / TP hit inside this candle?
  }
  applyNewBars(first);
  rpStatus();
  return true;
}
function replayPlay() {
  if (!RP.on) return;
  if (RP.timer) return replayPause();
  RP.timer = setInterval(() => { if (!replayStep()) replayPause(); }, 1000 / RP.speed);
  $('rp_play').innerHTML = '&#10074;&#10074;';
}
function replayPause() {
  if (RP.timer) clearInterval(RP.timer);
  RP.timer = null; $('rp_play').innerHTML = '&#9654;';
}
function replayExit(noLoad) {
  replayPause();
  const was = RP.on;
  RP.on = false; RP.picking = false; RP.hx = null; RP.full = []; RP.pos = [];
  if (plan) closePlan();
  $('rpbar').style.display = 'none'; $('replaybtn').classList.remove('on'); $('hint').textContent = ''; chartEl.style.cursor = '';
  ACC = RP.accReal; HIST = null; RP.accReal = null;
  if (was && !noLoad) load();
  accTick(); histTick(); bump();
}
// ---- practice account
function rpVpp() { return RP.on ? (RP.accReal && RP.accReal.sym ? RP.accReal.sym.vpp : 1) : SRC !== 'MT5' ? paperSym().vpp : 1; }
// Practice trading: in bar replay it uses RP (the replay clock); on the Fyers chart, outside replay, it is a saved paper account PA
// (Fyers' data-only app cannot place orders). A() is whichever one is in use.
let PA = { bal: 100000, startBal: 100000, pos: [], pend: [], next: 1, deals: [] };
const paperOn = () => SRC !== 'MT5' && !RP.on;           // the Fyers chart outside replay
const practice = () => RP.on || SRC !== 'MT5';           // any trade here is a practice trade
const A = () => RP.on ? RP : PA;
const nowT = () => RP.on ? RP.t : status && status.server_ms ? Math.floor(status.server_ms / 1000) : Math.floor(Date.now() / 1000);
function paperSave() { try { store.set('gc_paper', { bal: PA.bal, startBal: PA.startBal, pos: PA.pos, pend: PA.pend, next: PA.next, deals: PA.deals.slice(-2000) }); } catch (e) {} }
function paperReset(b) {
  b = b > 0 ? b : 100000;
  PA.bal = PA.startBal = b; PA.pos = []; PA.pend = []; PA.next = 1;
  PA.deals = [{ ticket: 0, time: nowT(), type: 2, entry: 0, symbol: '', volume: 0, price: 0, profit: b, commission: 0, swap: 0, fee: 0, position: 0, comment: 'paper balance' }];
  paperSave();
}
function paperSym() {           // 1 lot = the exchange lot size; a price move of 1 is worth `lot` rupees per lot
  const m = symMeta || {}, pt = m.point || Math.pow(10, -digits);
  return { digits, point: pt, vmin: 1, vmax: 10000, vstep: 1, stops: 0, vpp: m.lot > 0 ? m.lot : 1 };
}
function paperTick() {          // mark open paper positions to the live price and fill their SL / TP
  if (!paperOn() || !status || status.bid == null) return;
  let changed = rpFillLimits(status.bid, status.ask) > 0;
  for (const p of PA.pos.slice()) {
    if (p.symbol !== symbol) continue;
    const buy = p.side === 'buy', px = buy ? status.bid : status.ask;
    const slHit = p.sl && (buy ? px <= p.sl : px >= p.sl), tpHit = p.tp && (buy ? px >= p.tp : px <= p.tp);
    if (slHit || tpHit) {
      const fill = slHit ? (buy ? Math.min(p.sl, px) : Math.max(p.sl, px)) : p.tp;
      const pl = rpClose(p, fill, slHit ? 'sl' : 'tp');
      tbNote(`Paper ${p.side} hit its ${slHit ? 'stop loss' : 'take profit'}: ${pl >= 0 ? '+' : ''}${money(pl)}`, pl >= 0 ? 'pl-up' : 'pl-dn');
      changed = true;
    }
  }
  rpMark(status.bid, status.ask);
  rpView();
  if (changed || Date.now() - (paperTick.at || 0) > 3000) { paperTick.at = Date.now(); paperSave(); }
}
function rpOpen(side, lot, sl, tp, at) {
  const a = A(), buy = side === 'buy', price = at != null ? at : buy ? status.ask : status.bid, t = a.next++;
  const comm = commLot() * lot;           // round-trip commission, charged when the trade opens
  const p = { ticket: t, symbol, side, volume: lot, open: price, cur: buy ? status.bid : status.ask, sl, tp, profit: 0, swap: 0,
              magic: 0, time: nowT(), digits, commission: -comm };
  p.profit = (p.cur - p.open) * (buy ? 1 : -1) * lot * rpVpp();
  a.bal -= comm;
  a.pos.push(p);
  a.deals.push({ ticket: 10000 + a.deals.length, time: nowT(), type: buy ? 0 : 1, entry: 0, symbol, volume: lot, price,
                 profit: 0, commission: -comm, swap: 0, fee: 0, position: t, comment: 'practice' });
  rpView(); bump(); if (!RP.on) paperSave();
  return p;
}
function rpPlace(o) {                   // a practice limit order waits until the price reaches it
  const a = A(); a.pend = a.pend || [];
  const q = { ticket: a.next++, symbol, side: o.side, volume: o.lot, price: o.price, sl: o.sl, tp: o.tp || 0, kind: o.type === 'stop' ? 'stop' : 'limit', time: nowT() };
  a.pend.push(q); if (!RP.on) paperSave(); rpView(); bump();
  return q;
}
function rpCancel(ticket) { const a = A(); a.pend = (a.pend || []).filter(q => q.ticket !== ticket); if (!RP.on) paperSave(); rpView(); bump(); }
function rpFillLimits(bid, ask) {        // live paper account: fill a limit when the price reaches it
  const a = A(); let n = 0;
  for (const q of (a.pend || []).slice()) {
    if (q.symbol !== symbol) continue;
    const buy = q.side === 'buy';
    const stop = q.kind === 'stop', hit = stop ? (buy ? ask >= q.price : bid <= q.price) : (buy ? ask <= q.price : bid >= q.price);
    if (hit) {
      a.pend = a.pend.filter(x => x !== q);
      rpOpen(q.side, q.volume, q.sl, q.tp, stop ? (buy ? Math.max(q.price, ask) : Math.min(q.price, bid)) : (buy ? Math.min(q.price, ask) : Math.max(q.price, bid))); n++;
      tbNote(`Paper ${q.side} ${q.kind || 'limit'} filled at ${fmt(q.price)}`, '');
    }
  }
  return n;
}
function rpClose(p, price, why) {
  const a = A(), buy = p.side === 'buy', pl = (price - p.open) * (buy ? 1 : -1) * p.volume * rpVpp();
  a.bal += pl;
  a.deals.push({ ticket: 10000 + a.deals.length, time: nowT(), type: buy ? 1 : 0, entry: 1, symbol: p.symbol, volume: p.volume,
                 price, profit: pl, commission: 0, swap: 0, fee: 0, position: p.ticket, comment: why });
  a.pos = a.pos.filter(q => q !== p);
  if (!RP.on) paperSave();
  return pl;
}
function rpCheckBar(row) {                // real candle [id, o, h, l, c, t]: SL first if both are inside (worst case)
  const sp = RP.spread;
  for (const q of (RP.pend || []).slice()) {                           // limit orders reached by this candle
    const buy = q.side === 'buy';
    const stop = q.kind === 'stop', o1 = row[1] + (buy ? 0 : sp);
    if (stop ? (buy ? row[2] >= q.price : row[3] + sp <= q.price) : (buy ? row[3] <= q.price : row[2] + sp >= q.price)) {
      RP.pend = RP.pend.filter(x => x !== q);
      rpOpen(q.side, q.volume, q.sl, q.tp, stop ? (buy ? Math.max(q.price, o1) : Math.min(q.price, o1)) : (buy ? Math.min(q.price, o1) : Math.max(q.price, o1)));
      tbNote(`Practice ${q.side} ${q.kind || 'limit'} filled at ${fmt(q.price)}`, '');
    }
  }
  for (const p of RP.pos.slice()) {
    const buy = p.side === 'buy', o = row[1] + (buy ? 0 : sp), hi = row[2] + (buy ? 0 : sp), lo = row[3] + (buy ? 0 : sp);
    const slHit = p.sl && (buy ? lo <= p.sl : hi >= p.sl), tpHit = p.tp && (buy ? hi >= p.tp : lo <= p.tp);
    if (slHit) {
      const fill = buy ? Math.min(p.sl, o) : Math.max(p.sl, o);          // a gap past the stop fills at the open
      const pl = rpClose(p, fill, 'sl');
      tbNote(`Practice ${p.side} hit its stop loss: ${money(pl)}`, 'pl-dn');
    } else if (tpHit) {
      const fill = buy ? Math.max(p.tp, o) : Math.min(p.tp, o);
      const pl = rpClose(p, fill, 'tp');
      tbNote(`Practice ${p.side} hit its take profit: +${money(pl)}`, 'pl-up');
    }
  }
}
function rpMark(bid, ask) {               // open practice positions at the current replay / live price
  for (const p of A().pos) {
    p.cur = p.side === 'buy' ? bid : ask;
    p.profit = (p.cur - p.open) * (p.side === 'buy' ? 1 : -1) * p.volume * rpVpp();
  }
}
function rpView() {                       // the trades panel / position lines show the practice account
  if (!RP.on && !paperOn()) return;
  const a = A(), real = RP.on ? (RP.accReal || {}) : { currency: 'INR', sym: paperSym() };
  let fl = 0; a.pos.forEach(p => fl += p.profit);
  ACC = { ...real, error: null, allow: true, algo: true, accTrade: true, currency: real.currency || 'USD',
          sym: real.sym || { digits, point: Math.pow(10, -digits), vmin: 0.01, vmax: 1000, vstep: 0.01, stops: 0, vpp: 1 },
          balance: a.bal, equity: a.bal + fl, profit: fl,
          positions: a.pos.filter(p => p.symbol === symbol), all: a.pos.slice(),
          orders: (a.pend || []).filter(q => q.symbol === symbol) };
  HIST = a.deals;
  if (tbTab === 'hist') renderHist();
  fslScan();
}
function drawReplayPick(pw, ph) {          // while choosing the start: a line at the candle, the future greyed out
  if (!RP.picking || RP.hx == null) return;
  const l = Math.round(ts.coordinateToLogical(RP.hx)); if (l == null || !isFinite(l)) return;
  const x = ts.logicalToCoordinate(Math.max(0, Math.min(raw.length - 1, l))); if (x == null) return;
  ctx.fillStyle = rgba('#ff9800', 0.08); ctx.fillRect(x, 0, pw - x, ph);
  ctx.strokeStyle = '#ff9800'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ph); ctx.stroke();
}
$('replaybtn').onclick = () => {
  if (RP.picking) { RP.picking = false; $('hint').textContent = ''; chartEl.style.cursor = ''; if (!RP.on) $('replaybtn').classList.remove('on'); else $('rpbar').style.display = 'flex'; bump(); }
  else replayBegin();
};
$('rp_pick').onclick = replayBegin;
$('rp_play').onclick = replayPlay;
$('rp_step').onclick = () => { replayPause(); replayStep(); };
$('rp_speed').onchange = () => { RP.speed = Number($('rp_speed').value) || 2; if (RP.timer) { replayPause(); replayPlay(); } };
$('rp_bal').onchange = () => { if (RP.on && Number($('rp_bal').value) > 0) { rpReset(); rpView(); renderBar(true); tbNote('New practice session', ''); bump(); } };
$('rp_exit').onclick = () => replayExit(false);

(async () => {
  try {
    const list = await (await fetch('/api/symbols')).json();
    symbols = list.symbols;
    if (list.source) { SRC = list.source; document.title = `${SRC} Chart`; }
    symSearch = !!list.search; if (list.watchLabel) watchLabel = list.watchLabel;
    LISTS = list.lists || []; buildTabs(); favUI();
    if (list.srvOffset != null) srvOffset = list.srvOffset;
    tzChanged();
    PA = Object.assign({ bal: 100000, startBal: 100000, pos: [], pend: [], next: 1, deals: [] }, store.get('gc_paper', {}));
    if (!PA.deals.length) paperReset(PA.bal);
    const view = store.get('gc_view' + WK, null) || { ...store.get('gc_view', {}), ...(WIN ? { tf: '5m' } : {}) };
    const savedView = store.get('gc_view' + WK, null);
    if (URLQ.get('tf') && !(WIN && savedView)) view.tf = URLQ.get('tf');        // a window keeps its own timeframe once it has one
    if (URLQ.get('sym') && !(WIN && savedView)) view.symbol = URLQ.get('sym');
    if (WIN) document.title = `${SRC} Chart (window ${WIN})`;
    ctype = ['ha', 'candle', 'line', 'renko', 'kagi'].includes(view.ctype) ? view.ctype : 'ha';
    volCandles = !!view.vc;
    tf = parseIv(view.tf) ? view.tf : '15s';
    const want = view.symbol && (symSearch || symbols.some(s => s.name === view.symbol)) ? view.symbol : list.default;
    inds.forEach(makeSeries);
    await setSymbol(want);
    if (!symMeta && want !== list.default) await setSymbol(list.default);    // e.g. an expired contract
    booted = true; applySync(); applySymSync();
    if (store.get('gc_tbar', true)) showBar(true);
  } catch (e) {
    $('msg').textContent = 'Could not reach the chart server. Start it first, then refresh this page.';
  }
})();
