/* ---------------- Profit lock: when a trade reaches a profit, move the stop to lock a minimum profit ---------------- */
let LK = Object.assign({ on: false, trigger: 1.5, lock: 1, once: false, close: true }, store.get('gc_lock', {}));
const lkArmed = new Set(), lkDone = new Set(); let lkLastId = null, lkErr = '';
function lkSave() { store.set('gc_lock', LK); }
function lkMsg() {
  const t = Number(LK.trigger), l = Number(LK.lock);
  $('lk_msg').innerHTML = lkErr ? `<span style="color:#ef5350">${lkErr}</span>` :
    `When a trade is <b>${money(t)}</b> in profit, the stop is raised to lock <b>${money(l)}</b>. If it then reverses you keep about ${money(l)}. If you drag the stop higher than that, yours is kept.` +
    (SRC === 'MT5' && !RP.on ? '' : '<br><span style="color:var(--muted)">Practice / paper trades are handled by this page (the page must stay open).</span>');
}
function lkUI() {
  $('lkst').textContent = LK.on ? 'ON' : 'off'; $('lkbtn').style.background = LK.on ? '#26a69a' : ''; $('lkbtn').style.color = LK.on ? '#fff' : '';
  const set = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v; };
  set('lk_trig', LK.trigger); set('lk_lock', LK.lock); $('lk_on').checked = !!LK.on; $('lk_close').checked = !!LK.close; $('lk_once').checked = !!LK.once; lkMsg();
}
async function lkPush() {                                    // send the settings to the server (live MT5), which does the real work
  lkSave(); lkErr = '';
  if (Number(LK.lock) >= Number(LK.trigger)) lkErr = 'The locked profit must be smaller than the trigger (e.g. trigger 1.5, lock 1).';
  else if (SRC === 'MT5' && ACC && ACC.token) { const r = await postJSON('/api/lockcfg', LK); if (r.error) lkErr = r.error; }
  lkUI();
}
function lkRead() {
  const t = Number($('lk_trig').value), l = Number($('lk_lock').value);
  if (t > 0) LK.trigger = t; if (l > 0) LK.lock = l;
  LK.on = $('lk_on').checked; LK.close = $('lk_close').checked; LK.once = $('lk_once').checked; lkPush();
}
['lk_on', 'lk_close', 'lk_once'].forEach(id => $(id).onchange = lkRead); ['lk_trig', 'lk_lock'].forEach(id => $(id).oninput = lkRead);
$('lkbtn').onclick = () => { LK.on = !LK.on; lkPush(); };
$('lkcfg').onclick = e => {
  e.stopPropagation(); const p = $('lkpop');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('lkbtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 400)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  lkUI(); p.style.display = 'block';
};
document.addEventListener('mousedown', e => { if (!$('lkpop').contains(e.target) && !$('lkcfg').contains(e.target)) $('lkpop').style.display = 'none'; });
async function lkPoll() {                                    // live account: take the server's settings and show what it did
  if (SRC !== 'MT5' || !ACC || !ACC.token) return;
  try {
    const j = await (await fetch('/api/lock')).json(); if (!j || !j.cfg) return;
    if (lkLastId === null) { lkLastId = j.log.length ? j.log[j.log.length - 1].id : 0; if (!store.get('gc_lock', null)) { Object.assign(LK, j.cfg); lkSave(); } else await lkPush(); lkUI(); return; }
    j.log.filter(x => x.id > lkLastId).forEach(x => { lkLastId = x.id; tbNote('Profit lock: ' + x.msg, 'pl-up'); });
    if (!lkErr && j.cfg.on !== LK.on && document.activeElement && !$('lkpop').contains(document.activeElement)) { LK.on = j.cfg.on; lkSave(); lkUI(); }
  } catch (e) { /* server busy */ }
}
setInterval(lkPoll, 1500);
function lkPractice() {                                      // replay / paper trades live in this page, so the page does the locking
  if (!LK.on || !practice() || !status || status.bid == null || Number(LK.lock) >= Number(LK.trigger)) return;
  const vpp = rpVpp(), live = new Set(A().pos.map(p => p.ticket));
  [lkArmed, lkDone].forEach(st => st.forEach(t => { if (!live.has(t)) st.delete(t); }));
  for (const q of A().pos) {
    if (!RP.on && q.symbol !== symbol) continue;
    const buy = q.side === 'buy', px = buy ? status.bid : status.ask, d = buy ? 1 : -1, unit = q.volume * vpp;
    if (!(unit > 0)) continue;
    const pr = (px - q.open) * d * unit;
    if (!lkArmed.has(q.ticket)) { if (pr >= Number(LK.trigger)) lkArmed.add(q.ticket); else continue; }
    if (LK.once && lkDone.has(q.ticket)) continue;
    const k = Math.pow(10, digits), raw = q.open + d * Number(LK.lock) / unit, sl = (buy ? Math.ceil(raw * k - 1e-6) : Math.floor(raw * k + 1e-6)) / k;
    if (q.sl && (buy ? q.sl >= sl : q.sl <= sl)) { lkDone.add(q.ticket); continue; }
    if (buy ? sl < px : sl > px) { q.sl = sl; lkDone.add(q.ticket); if (!RP.on) paperSave(); tbNote(`Profit lock: #${q.ticket} stop moved to ${fmt(sl)} (locks ${money(Number(LK.lock))})`, 'pl-up'); renderBar(true); bump(); }
    else if (LK.close && pr > 0) { const pl = rpClose(q, px, 'closed'); tbNote(`Profit lock: #${q.ticket} price fell through the lock level, closed for ${pl >= 0 ? '+' : ''}${money(pl)}`, 'pl-up'); rpView(); renderBar(true); bump(); }
  }
}
setInterval(lkPractice, 250);
setTimeout(lkUI, 0);                                        // after the rest of the page has loaded (money() is defined further down)

let fslFast = 0;                                       // after any order: check the account quickly so the stop moves at once
setInterval(() => { if ((FSL.on || PM.on) && SRC === 'MT5' && !RP.on && !paperOn() && (Date.now() < fslFast || (ACC && ACC.orders && ACC.orders.length))) accTick(); }, 400);
async function accTick() {
  if (paperOn() && symbol) { paperTick(); if (plan) updatePlan(); renderBar(); bump(); return; }
  if (SRC !== 'MT5' || accBusy || !symbol || RP.on) return;          // replay: ACC is the practice account
  accBusy = true;
  try {
    const sym = symbol, j = await (await fetch(`/api/account?symbol=${encodeURIComponent(sym)}`)).json();
    if (sym === symbol) { ACC = j; accAt = Date.now(); fslScan(); }
  } catch (e) { /* server busy; next tick retries */ }
  finally { accBusy = false; }
  if (plan) updatePlan();
  renderBar();
  bump();
}
setInterval(() => {                                   // quick while planning or a position is open, else every 10 s
  const busy = plan || (ACC && ACC.all && ACC.all.length) || $('tradebar').style.display !== 'none';
  if (busy || Date.now() - accAt > 10000) accTick();
}, 1500);
setInterval(() => { if (plan) updatePlan(); }, 300);  // follow the live price
const money = v => ACC && !ACC.error ? `${(+v).toFixed(2)} ${ACC.currency}` : (+v).toFixed(2);
function riskAmount() { return !ACC || ACC.error ? 0 : RISK.mode === 'pct' ? ACC.balance * RISK.pct / 100 : RISK.usd; }
function roundPx(p, dir) { const k = Math.pow(10, ACC.sym.digits); return dir > 0 ? Math.ceil(p * k - 1e-6) / k : dir < 0 ? Math.floor(p * k + 1e-6) / k : Math.round(p * k) / k; }
function avgRange(n) {              // average candle size (high - low) of the last n candles
  let t = 0, c = 0;
  for (let i = raw.length - 1; i >= 0 && c < n; i--, c++) t += raw[i][2] - raw[i][3];
  return c ? t / c : 0;
}
function defaultSL(buy, ref) {          // just beyond the lowest low (buy) / highest high (sell) of the last N candles
  const n = raw.length, S = ACC.sym, px = ref != null ? ref : buy ? status.bid : status.ask, need = Math.max(S.stops, S.point) * 2;
  let v = buy ? Infinity : -Infinity;
  for (let i = n - 1, c = 0; i >= 0 && i >= n - 200; i--, c++) {
    v = buy ? Math.min(v, raw[i][3]) : Math.max(v, raw[i][2]);
    if (c + 1 >= Math.max(1, RISK.slBars) && (buy ? px - v : v - px) >= need) break;
  }
  if (!isFinite(v)) v = buy ? px - need * 5 : px + need * 5;
  return buy ? roundPx(v - S.point, -1) : roundPx(v + S.point, 1);    // rounded away from price: always beyond the candles
}
function slCandle(buy, sl) {       // the most recent candle whose real low (buy) / high (sell) reached the SL price
  for (let i = raw.length - 1; i >= 0 && i >= raw.length - 5000; i--)
    if (buy ? raw[i][3] <= sl : raw[i][2] >= sl) return i;
  return -1;
}
function pendKind(buy, price, stops) {   // below the price a buy waits as a LIMIT, above it as a STOP (a sell is the reverse)
  const ref = buy ? status.ask : status.bid;
  if (buy) return price < ref - stops ? 'limit' : price > ref + stops ? 'stop' : null;
  return price > ref + stops ? 'limit' : price < ref - stops ? 'stop' : null;
}
function computePlan() {
  if (!plan || !ACC || ACC.error || !ACC.sym || !status || status.bid == null) return null;
  const S = ACC.sym, buy = plan.side === 'buy', lim = plan.type === 'pending' && plan.limit > 0, entry = lim ? plan.limit : buy ? status.ask : status.bid, risk = riskAmount(), vpp = S.vpp;
  const r = { buy, entry, risk, warn: [], ok: true, limit: lim };
  if (lim) r.kind = pendKind(buy, entry, S.stops);
  if (!(vpp > 0)) { r.warn.push('MT5 did not give the value of a price move for this symbol.'); r.ok = false; return r; }
  if (!(risk > 0)) { r.warn.push('Set your risk per trade.'); r.ok = false; return r; }
  const c = commLot();                    // round-trip commission per 1.00 lot: part of what you lose at the SL
  r.commLot = c;
  if (RISK.lotMode === 'fixed') {
    r.lot = Math.max(S.vmin, Math.min(S.vmax, Math.round((+RISK.lot || S.vmin) / S.vstep) * S.vstep));
    r.lot = +r.lot.toFixed(8);
    const left = risk - r.lot * c;        // risk left for the price move after paying commission
    if (!(left > 0)) {
      r.warn.push(`The commission alone (${money(r.lot * c)}) is your whole risk of ${money(risk)}. Raise your risk or use a smaller lot.`);
      r.ok = false;
    }
    const dist = Math.max(left, 0) / (r.lot * vpp) || Math.max(S.point, S.stops) * 2;
    r.sl = buy ? roundPx(entry - dist, 1) : roundPx(entry + dist, -1);      // rounded toward entry: never over your risk
  } else {
    r.sl = plan.slManual != null ? plan.slManual : defaultSL(buy, lim ? entry : null);
    const dist = Math.abs(entry - r.sl), perLot = dist * vpp + c;            // money lost per 1.00 lot at the SL
    let lot = dist > 0 ? Math.floor(risk / perLot / S.vstep + 1e-9) * S.vstep : 0;
    lot = Math.min(S.vmax, lot);
    if (lot < S.vmin - 1e-9) {
      r.warn.push(`The smallest lot (${S.vmin}) would lose ${money(S.vmin * perLot)} at this SL` + (c ? ' (commission included)' : '') +
                  `, more than your ${money(risk)}. Drag the SL closer or raise your risk.`);
      lot = S.vmin; r.ok = false;
    }
    r.lot = +lot.toFixed(8);
  }
  r.dist = Math.abs(entry - r.sl); r.comm = r.lot * c;
  r.priceLoss = r.lot * r.dist * vpp; r.loss = r.priceLoss + r.comm;
  if (lim && !r.kind) {
    r.warn.push(`The entry is too close to the current price (${fmt(buy ? status.ask : status.bid)})` + (S.stops ? `: keep at least ${fmt(S.stops)} away.` : '. Move it away, or use Buy / Sell for a market order.'));
    r.ok = false; r.wrongSide = true;
  }
  if (r.ok && (lim ? (buy ? !(r.sl < entry - S.stops) : !(r.sl > entry + S.stops)) : (buy ? !(r.sl < status.bid - S.stops) : !(r.sl > status.ask + S.stops)))) {
    r.warn.push(`The SL must be ${buy ? 'below' : 'above'} the price` + (S.stops ? ` by at least ${fmt(S.stops)} (broker minimum).` : '.'));
    r.ok = false;
  }
  if (RISK.rr > 0) {                      // TP where the profit AFTER commission = R:R x your total loss at the SL
    const gross = RISK.rr * r.loss + r.comm, d = gross / (r.lot * vpp);
    r.tp = buy ? roundPx(entry + d, 1) : roundPx(entry - d, -1);            // rounded away: never under the R:R
    r.gain = r.lot * Math.abs(r.tp - entry) * vpp - r.comm;
  }
  r.slc = slCandle(buy, r.sl);
  for (const ci of inds.filter(i => i.type === 'chop' && i.visible !== false && (i.warn || i.block))) {
    const now = chopNow(ci), side = now.filter(x => x.st === 2).map(x => x.iv);
    const against = now.filter(x => x.st === (buy ? -1 : 1)).map(x => x.iv);
    if (side.length) {
      r.warn.push(`Sideways on ${side.join(', ')} (chop filter)` + (ci.block ? ': trades are blocked until it trends.' : '.'));
      if (ci.block) r.ok = false;
    }
    if (against.length && ci.warn) r.warn.push(`Against the ${buy ? 'down' : 'up'} trend on ${against.join(', ')}.`);
  }
  if (!ACC.allow) { r.warn.push('Trading is turned off in gold_chart.py (ALLOW_TRADING = False).'); r.ok = false; }
  if (!ACC.algo) { r.warn.push("Algo Trading is OFF in MT5. Click the 'Algo Trading' button in the MT5 toolbar (it turns green)."); r.ok = false; }
  if (ACC.accTrade === false) { r.warn.push('This MT5 account is not allowed to trade (investor / read-only login?).'); r.ok = false; }
  return r;
}
function openPlan(side, pend) {
  if (plan && !plan.sending && (pend ? plan.type === 'pending' : plan.type !== 'pending' && plan.side === side)) return closePlan();
  if (RP.on) replayPause();
  plan = { side, type: pend ? 'pending' : 'market', limit: null, slManual: null, sending: false, done: false, id: Date.now().toString(36) + Math.random().toString(36).slice(2) };
  $('buybtn').classList.toggle('on', !pend && side === 'buy'); $('sellbtn').classList.toggle('on', !pend && side === 'sell'); $('pendbtn').classList.toggle('on', !!pend);
  $('tp_title').textContent = (side === 'buy' ? 'BUY ' : 'SELL ') + symbol;
  $('tp_title').style.color = side === 'buy' ? '#26a69a' : '#ef5350';
  $('tp_rm').value = RISK.mode; $('tp_rv').value = RISK.mode === 'pct' ? RISK.pct : RISK.usd;
  $('tp_lm').value = RISK.lotMode; $('tp_lot').value = RISK.lot; $('tp_slb').value = RISK.slBars; $('tp_rr').value = RISK.rr;
  if (pend) { $('tp_side').value = side; pendDefault(); } $('tp_live').checked = !!RISK.live; $('tp_live').parentElement.style.display = practice() ? 'none' : ''; $('tp_msg').textContent = '';
  showComm();
  $('tradep').style.display = 'block';
  layoutPlanForm(); accTick(); updatePlan(); keepPanelOnScreen(); bump();
}
function closePlan() {
  plan = null; planCur = null;
  $('tradep').style.display = 'none'; $('buybtn').classList.remove('on'); $('sellbtn').classList.remove('on'); $('pendbtn').classList.remove('on');
  if (drag && drag.kind === 'plansl') { drag = null; lockChart(false); }
  bump();
}
function layoutPlanForm() {
  $('tp_pendrow').style.display = plan && plan.type === 'pending' ? 'flex' : 'none';
  $('tp_lot').style.display = RISK.lotMode === 'fixed' ? '' : 'none';
  $('tp_slrow').style.display = RISK.lotMode === 'auto' ? '' : 'none';
}
function updatePlan() {
  if (!plan) return;
  showComm();
  const old = planCur, r = planCur = computePlan(), buy = plan.side === 'buy';
  if (plan.type === 'pending') {
    const kd = r && r.kind ? r.kind.toUpperCase() : 'PENDING';
    $('tp_title').textContent = `${buy ? 'BUY' : 'SELL'} ${kd} ${symbol}`;
    $('tp_kind').textContent = r && r.kind ? (r.kind === 'limit' ? `waits for a ${buy ? 'dip' : 'rally'}` : `triggers on a ${buy ? 'rise' : 'fall'}`) : '';
  }
  if (!old || !r || old.sl !== r.sl || old.entry !== r.entry || old.lot !== r.lot || old.tp !== r.tp || old.slc !== r.slc) bump();
  $('tp_acc').textContent = ACC && !ACC.error ? `Balance ${money(ACC.balance)}` : ACC && ACC.error ? ACC.error : 'reading account...';
  let h = '';
  if (r) {
    const pc = ACC.balance > 0 ? ` (${(r.loss / ACC.balance * 100).toFixed(1)}% of balance)` : '';
    h += r.limit ? `<div>${r.kind === 'stop' ? 'Stop' : 'Limit'} entry <b style="color:#2962ff">${fmt(r.entry)}</b> <span class="m">${r.kind === 'stop' ? 'fires when the price reaches it' : 'waits for the price'} &middot; drag the blue line</span></div>`
      : `<div>Entry &asymp; <b>${fmt(r.entry)}</b> <span class="m">${buy ? 'ask' : 'bid'}, market price</span></div>`;
    if (FSL.on) { const fl = fslLevel(buy); h += `<div style="color:#ff9800">&#9889; Flip SL is ON: once filled, the stop moves to the ${buy ? 'low of the last red' : 'high of the last green'} candle` + (fl ? ` (now ${fmt(fl.price)})` : '') + (fslRR() ? ` and TP to ${fslRR()}R` : '') + '.</div>'; }
    h += `<div>Stop loss <b style="color:#ef5350">${fmt(r.sl)}</b> <span class="m">${fmt(r.dist)} away &middot; ` +
         (RISK.lotMode === 'fixed' ? 'moves with price' : plan.slManual != null ? 'you placed it' : 'drag the red line to move it') + '</span></div>';
    h += r.slc >= 0
      ? `<div>SL candle <b style="color:#ff9800">${tstr(raw[r.slc][0])}</b> <span class="m">${raw.length - 1 - r.slc} candles back, the last one whose ${buy ? 'low' : 'high'} reached your SL</span></div>`
      : `<div>SL candle <span class="m">no candle in the last ${Math.min(raw.length, 5000)} reached this level</span></div>`;
    h += `<div>Lot <b>${r.lot}</b> &middot; loss at SL <b style="color:#ef5350">${money(r.loss)}</b><span class="m">${pc}</span></div>`;
    if (r.comm > 0) h += `<div class="m">= ${money(r.priceLoss)} price move + ${money(r.comm)} commission</div>`;
    if (r.tp) h += `<div>Take profit <b style="color:#26a69a">${fmt(r.tp)}</b> &middot; gain <b style="color:#26a69a">${money(r.gain)}</b>` +
                   (r.comm > 0 ? ' <span class="m">after commission</span>' : '') + ` <span class="m">(${(r.gain / r.loss).toFixed(2)} R)</span></div>`;
    h += `<div class="m">Your risk: ${money(r.risk)}${RISK.mode === 'pct' ? ` (${RISK.pct}% of balance)` : ''}</div>`;
    r.warn.forEach(w => h += `<div class="w">${w}</div>`);
    if (r.wrongSide) h += `<div style="margin-top:4px"><button class="tomkt" style="background:#2962ff;color:#fff;border:0;border-radius:4px;padding:4px 8px;cursor:pointer">${buy ? 'Buy' : 'Sell'} at market instead</button></div>`;
  } else h = '<div class="m">Waiting for the account and price...</div>';
  if ($('tp_info').innerHTML !== h) $('tp_info').innerHTML = h;
  const go = $('tp_go');
  go.style.background = buy ? '#26a69a' : '#ef5350';
  go.textContent = plan.done ? (practice() ? 'Practice trade placed' : 'Order placed') : plan.sending ? 'Sending...' :
    `Confirm ${buy ? 'BUY' : 'SELL'}${plan.type === 'pending' ? ' ' + (r && r.kind ? r.kind.toUpperCase() : 'PENDING') : ''}${r && r.lot ? ' ' + r.lot + ' lot' : ''}${practice() ? ' (practice)' : ''}`;
  go.disabled = !r || !r.ok || plan.sending || plan.done || (!RISK.live && !practice());   // done: never send the same plan twice
  go.title = !RISK.live ? 'Tick "Live orders on" first' : '';
}
/* One place that sends an order (market or limit): a practice trade on replay / Fyers, a real order on MT5. */
async function submitOrder(o) {
  const buy = o.side === 'buy', lim = o.type !== 'market', kw = o.type;
  if (practice()) {
    if (lim) {
      const q = rpPlace(o);
      return { ok: true, msg: `Practice ${buy ? 'buy' : 'sell'} ${kw} ${q.volume} at ${fmt(q.price)}, SL ${fmt(o.sl)}` + (o.tp ? `, TP ${fmt(o.tp)}` : '') +
        ` (risk ${money(o.loss)}). ${RP.on ? 'Not sent to MT5.' : 'Paper order: nothing is sent to Fyers.'}` };
    }
    const p = rpOpen(o.side, o.lot, o.sl, o.tp || 0); renderBar(true);
    return { ok: true, msg: `Practice ${buy ? 'buy' : 'sell'} ${p.volume} at ${fmt(p.open)}, SL ${fmt(o.sl)}` + (o.tp ? `, TP ${fmt(o.tp)}` : '') + ` (risk ${money(o.loss)}).` };
  }
  if (!RISK.live) return { ok: false, msg: 'Tick "Live orders on" first.' };
  fslFast = Date.now() + 20000;
  let res;
  try {
    res = await (await fetch('/api/order', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chart-Token': ACC.token },
      body: JSON.stringify({ symbol, side: o.side, type: o.type, price: lim ? o.price : undefined, volume: o.lot, sl: o.sl, tp: o.tp || 0,
                             risk: o.loss, commission: o.commLot, id: o.id || (Date.now().toString(36) + Math.random().toString(36).slice(2)) }) })).json();
  } catch (e) { res = { error: 'Lost connection to the chart server. Check MT5 to see if the order went through.' }; }
  if (!res.ok) return { ok: false, msg: res.error || 'The order was not placed.' };
  accTick(); histTick();
  return { ok: true, msg: lim ? `${buy ? 'Buy' : 'Sell'} ${kw} ${res.volume} ${symbol} at ${fmt(res.price)} placed (ticket ${res.ticket}), SL ${fmt(o.sl)}` + (o.tp ? `, TP ${fmt(o.tp)}` : '') + `, risk ${money(res.risk)}`
    : `${buy ? 'Bought' : 'Sold'} ${res.volume} ${symbol} at ${fmt(res.price)}, SL ${fmt(o.sl)}` + (o.tp ? `, TP ${fmt(o.tp)}` : '') + ` (ticket ${res.ticket}, risk ${money(res.risk)})` };
}
async function cancelPending(ticket) {
  if (practice()) { rpCancel(ticket); return; }
  try {
    const res = await (await fetch('/api/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chart-Token': ACC.token }, body: JSON.stringify({ ticket }) })).json();
    if (res.error) tbNote('Could not cancel: ' + res.error, 'pl-dn'); else tbNote('Pending order cancelled', '');
  } catch (e) { tbNote('Lost connection to the chart server', 'pl-dn'); }
  accTick();
}
let ordHits = [], ordLines = [], ordDrag = null, ordBusy = {};   // cancel boxes, draggable lines and the drag in progress for pending orders
function drawPending(pw) {
  ordHits = []; ordLines = [];
  if (!ACC || !ACC.orders || !ACC.sym) return;
  const vpp = ACC.sym.vpp, c = commLot();
  for (const o0 of ACC.orders) {
    const dg = ordDrag && ordDrag.ticket === o0.ticket && ordDrag.price != null ? ordDrag : null;       // the line being dragged shows at the mouse
    const o = dg ? Object.assign({}, o0, { [dg.which]: dg.price }) : o0;
    const y = series.priceToCoordinate(o.price); if (y == null) continue;
    ordLines.push({ y, ticket: o.ticket, which: 'price' });
    const loss = o.sl ? o.volume * Math.abs(o.price - o.sl) * vpp + o.volume * c : 0;
    const txt = `${o.side.toUpperCase()} ${(o.kind || 'limit').toUpperCase()} ${o.volume}` + (loss ? `  risk ${money(loss)}` : '') + (ordBusy[o.ticket] ? '  saving...' : dg ? '' : '  \u2195');
    hLine(y, pw, '#2962ff', 1.5, [6, 3]); priceTag(y, pw, txt, '#2962ff', true);
    ctx.font = '11px sans-serif';
    const tw = ctx.measureText(txt).width + 10, bx = pw - tw - 4 - 22;
    ctx.fillStyle = TH().text; ctx.fillRect(bx, y - 9, 18, 18);
    ctx.fillStyle = TH().bg; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText('\u2715', bx + 9, y); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ordHits.push({ x: bx, y: y - 9, w: 18, h: 18, ticket: o.ticket });
    for (const [k, col] of [['sl', '#ef5350'], ['tp', '#26a69a']]) {
      if (!o[k]) continue;
      const yy = series.priceToCoordinate(o[k]); if (yy == null) continue;
      ordLines.push({ y: yy, ticket: o.ticket, which: k });
      const m = k === 'sl' ? -loss : o.volume * Math.abs(o.tp - o.price) * vpp - o.volume * c;
      hLine(yy, pw, col, 1, [3, 4]); priceTag(yy, pw, `${k.toUpperCase()} ${fmt(o[k])}  ${m >= 0 ? '+' : ''}${money(m)}`, col, true);
    }
  }
}

/* ---- Risk / Reward drawing (long / short): pips, lot from your risk, commission, money at the stop and at the target ---- */
function pipSize() { const S = ACC && ACC.sym; return !S ? 0 : SRC === 'MT5' ? (S.digits >= 2 ? S.point * 10 : S.point) : 1; }
function pipsTxt(dist) { const ps = pipSize(); return ps ? (SRC === 'MT5' ? (dist / ps).toFixed(1) + ' pips' : dist.toFixed(2) + ' pts') : ''; }
function rrCalc(d, entryOv) {
  if (!ACC || ACC.error || !ACC.sym) return null;
  const S = ACC.sym, vpp = S.vpp, c = commLot(), e = entryOv != null ? entryOv : d.p1.p, long = !!d.long;
  const r = { long, e, warn: [], ok: true, c };
  r.rdist = long ? e - d.sl : d.sl - e; r.gdist = long ? d.tp - e : e - d.tp;
  if (!(vpp > 0)) { r.ok = false; r.warn.push('MT5 did not give the value of a price move for this symbol.'); return r; }
  if (!(r.rdist > 0)) { r.ok = false; r.warn.push(`The stop loss must be ${long ? 'below' : 'above'} the entry.`); return r; }
  if (!(r.gdist > 0)) { r.warn.push(`The take profit should be ${long ? 'above' : 'below'} the entry.`); }
  r.risk = d.rmode === 'pct' ? ACC.balance * d.risk / 100 : d.risk;
  if (!(r.risk > 0)) { r.ok = false; r.warn.push('Set an amount to risk.'); return r; }
  const perLot = r.rdist * vpp + c;
  let lot = Math.floor(r.risk / perLot / S.vstep + 1e-9) * S.vstep; lot = Math.min(S.vmax, lot);
  if (lot < S.vmin - 1e-9) { lot = S.vmin; r.warn.push(`The smallest lot (${S.vmin}) already risks ${money(lot * perLot)}, more than your ${money(r.risk)}. Move the stop closer or raise the risk.`); r.over = true; }
  r.lot = +lot.toFixed(8); r.comm = r.lot * c;
  r.loss = r.lot * r.rdist * vpp + r.comm;
  r.gain = r.gdist > 0 ? r.lot * r.gdist * vpp - r.comm : null;
  r.rr = r.gain != null ? r.gain / r.loss : null;
  return r;
}
function rrHit(d, x, y) {
  const a = toXY(d.p1), b = toXY(d.p2), yS = series.priceToCoordinate(d.sl), yT = series.priceToCoordinate(d.tp);
  if (!a || !b || yS == null || yT == null) return null;
  const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x), top = Math.min(yS, yT, a.y), bot = Math.max(yS, yT, a.y);
  if (x < xl - 6 || x > xr + 8 || y < top - 6 || y > bot + 6) return null;
  if (Math.abs(x - xr) < 8 && y >= top && y <= bot) return { d, kind: 'rr', h: 't2' };
  if (Math.abs(y - yT) < 6) return { d, kind: 'rr', h: 'tp' };
  if (Math.abs(y - yS) < 6) return { d, kind: 'rr', h: 'sl' };
  if (x >= xl && x <= xr) return { d, kind: 'body' };
  return null;
}
function drawRR(d, pw, isSel) {
  const a = toXY(d.p1), b = toXY(d.p2), yS = series.priceToCoordinate(d.sl), yT = series.priceToCoordinate(d.tp), ph = paneH();
  if (!a || !b || yS == null || yT == null) return;
  const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x), yE = a.y, w = xr - xl, q = rrCalc(d);
  ctx.fillStyle = rgba('#26a69a', 0.2); ctx.fillRect(xl, Math.min(yE, yT), w, Math.abs(yT - yE));
  ctx.fillStyle = rgba('#ef5350', 0.2); ctx.fillRect(xl, Math.min(yE, yS), w, Math.abs(yS - yE));
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#26a69a'; ctx.beginPath(); ctx.moveTo(xl, yT); ctx.lineTo(xr, yT); ctx.stroke();
  ctx.strokeStyle = '#ef5350'; ctx.beginPath(); ctx.moveTo(xl, yS); ctx.lineTo(xr, yS); ctx.stroke();
  ctx.strokeStyle = d.color; ctx.beginPath(); ctx.moveTo(xl, yE); ctx.lineTo(xr, yE); ctx.stroke();
  if (xr < 0 || xl > pw) return;
  const tx = Math.max(xl, 0) + 8, e = d.p1.p, mid = ya => Math.max(14, Math.min(ph - 8, ya));
  const zone = (yA, yB, l1, l2, col) => {
    const top = Math.max(Math.min(yA, yB), 0), bot = Math.min(Math.max(yA, yB), ph), cy = mid((top + bot) / 2);
    ctx.font = 'bold 11px sans-serif'; ctx.fillStyle = col; ctx.fillText(l1, tx, cy - 3);
    ctx.font = '11px sans-serif'; ctx.fillText(l2, tx, cy + 11);
  };
  const pct = dist => (dist / e * 100).toFixed(2) + '%';
  const sg = d.long ? 1 : -1;
  zone(yE, yT, `Target ${fmt(d.tp)}  ${q && q.gain != null ? '+' + money(q.gain) : ''}`, `${pipsTxt(Math.abs(d.tp - e))}  ${pct(Math.abs(d.tp - e))}${sg * (d.tp - e) < 0 ? '  (wrong side)' : ''}`, '#26a69a');
  zone(yE, yS, `Stop ${fmt(d.sl)}  ${q && q.loss != null ? '-' + money(q.loss) : ''}`, `${pipsTxt(Math.abs(d.sl - e))}  ${pct(Math.abs(d.sl - e))}${sg * (e - d.sl) < 0 ? '  (wrong side)' : ''}`, '#ef5350');
  const lab = `${d.long ? 'LONG' : 'SHORT'} ${fmt(e)}` + (q && q.lot ? `  Lot ${q.lot}` : '') + (q && q.rr != null ? `  R:R ${q.rr.toFixed(2)}` : '') + (q && q.risk ? `  Risk ${money(q.loss)}` : '');
  ctx.font = 'bold 11px sans-serif';
  const lw = ctx.measureText(lab).width + 10, ly = mid(yE);
  ctx.fillStyle = d.color; ctx.fillRect(tx - 4, ly - 9, lw, 18); ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(lab, tx + 1, ly); ctx.textBaseline = 'alphabetic';
  if (isSel) { handle({ x: xr, y: yE }); handle({ x: (xl + xr) / 2, y: yT }); handle({ x: (xl + xr) / 2, y: yS }); handle({ x: xl, y: yE }); }
}
let rrBusy = false;
function rrPanel() {
  const d = selected(), P = $('rrp'), show = d && d.type === 'rr' && tool === 'cursor' && !(plan && plan.side);
  if (!show) { if (P.style.display !== 'none') P.style.display = 'none'; return; }
  if (P.style.display === 'none') { P.style.display = 'block'; $('rrp_msg').textContent = ''; }
  const q = rrCalc(d), set = (id, v) => { const el = $(id); if (document.activeElement !== el && String(el.value) !== String(v)) el.value = v; };
  set('rrp_rv', d.risk); set('rrp_rm', d.rmode); set('rrp_rr', q && q.rr != null ? +q.rr.toFixed(2) : '');
  $('rrp_live').checked = !!RISK.live; $('rrp_live').parentElement.style.display = practice() ? 'none' : '';
  $('rrp_sub').textContent = `${d.long ? 'Long' : 'Short'} ${symbol}`;
  let h = '';
  if (q && q.lot) {
    h += `<div>Lot <b>${q.lot}</b> &middot; loss at stop <b style="color:#ef5350">-${money(q.loss)}</b> <span class="m">${ACC.balance > 0 ? '(' + (q.loss / ACC.balance * 100).toFixed(2) + '% of balance)' : ''}</span></div>`;
    h += `<div>Profit at target <b style="color:#26a69a">${q.gain != null ? '+' + money(q.gain) : '-'}</b>` + (q.rr != null ? ` <span class="m">(${q.rr.toFixed(2)} R)</span>` : '') + '</div>';
    h += `<div class="m">Stop ${pipsTxt(q.rdist)} &middot; target ${q.gdist > 0 ? pipsTxt(q.gdist) : '-'}` + (SRC === 'MT5' ? ` &middot; ${Math.round(q.rdist / ACC.sym.point)} / ${q.gdist > 0 ? Math.round(q.gdist / ACC.sym.point) : '-'} points` : '') + '</div>';
    if (q.comm > 0) h += `<div class="m">Commission ${money(q.comm)} is inside those numbers.</div>`;
  } else h += '<div class="m">Waiting for the account...</div>';
  if (q) q.warn.forEach(w => h += `<div class="w">${w}</div>`);
  if ($('rrp_info').innerHTML !== h) $('rrp_info').innerHTML = h;
  const px = status && status.bid != null ? (d.long ? status.ask : status.bid) : null;
  const kd = px != null && ACC && ACC.sym ? pendKind(!!d.long, d.p1.p, ACC.sym.stops) : null, limOK = q && q.ok && q.lot && kd;
  $('rrp_lim').disabled = rrBusy || !limOK; $('rrp_lim').textContent = kd || !q || px == null ? `Place ${d.long ? 'BUY' : 'SELL'} ${kd ? kd.toUpperCase() : 'pending'}` : 'Entry is too close to the price';
  $('rrp_mkt').disabled = rrBusy || !q || !q.ok || px == null; $('rrp_mkt').textContent = `${d.long ? 'Buy' : 'Sell'} at market`;
}
async function rrSend(type) {
  const d = selected(); if (!d || d.type !== 'rr' || rrBusy) return;
  const px = d.long ? status.ask : status.bid, k = Math.pow(10, digits), rd = v => Math.round(v * k) / k;
  const kd = type === 'market' ? 'market' : pendKind(!!d.long, rd(d.p1.p), ACC && ACC.sym ? ACC.sym.stops : 0); if (!kd) return; type = kd;
  const q = rrCalc(d, type !== 'market' ? rd(d.p1.p) : px); if (!q || !q.ok || !q.lot) return;
  rrBusy = true; rrPanel(); $('rrp_msg').style.color = 'var(--muted)'; $('rrp_msg').textContent = 'Sending...';
  const res = await submitOrder({ side: d.long ? 'buy' : 'sell', type, price: rd(d.p1.p), lot: q.lot, sl: rd(d.sl), tp: rd(d.tp), loss: q.loss, commLot: q.c });
  rrBusy = false;
  $('rrp_msg').style.color = res.ok ? (practice() ? '#ff9800' : '#26a69a') : '#ef5350'; $('rrp_msg').textContent = res.msg; rrPanel(); bump();
}
$('rrp_lim').onclick = () => rrSend('pending');
$('rrp_mkt').onclick = () => rrSend('market');
$('rrp_rv').oninput = () => { const d = selected(), v = Number($('rrp_rv').value); if (d && d.type === 'rr' && v >= 0) { d.risk = v; saveDrawings(); } };
$('rrp_rm').onchange = () => { const d = selected(); if (d && d.type === 'rr') { d.rmode = $('rrp_rm').value; d.risk = d.rmode === 'pct' ? 1 : (SRC === 'MT5' ? 10 : 1000); $('rrp_rv').value = d.risk; saveDrawings(); } };
$('rrp_rr').oninput = () => {
  const d = selected(), v = Number($('rrp_rr').value);
  if (d && d.type === 'rr' && v > 0) { const e = d.p1.p, dist = Math.abs(e - d.sl) * v, k = Math.pow(10, digits); d.tp = Math.round((d.long ? e + dist : e - dist) * k) / k; saveDrawings(); }
};
$('rrp_live').onchange = () => { RISK.live = $('rrp_live').checked; saveRisk(); };
async function sendOrder() {
  const r = computePlan();
  if (!plan || !r || !r.ok || plan.sending || plan.done || (!RISK.live && !practice())) return;
  const side = plan.side, buy = side === 'buy';
  if (plan.type === 'pending') {                   // pending order at your price
    plan.sending = true; updatePlan();
    $('tp_msg').style.color = 'var(--muted)'; $('tp_msg').textContent = 'Sending the limit order...';
    const res = await submitOrder({ side, type: r.kind, price: r.entry, lot: r.lot, sl: r.sl, tp: r.tp || 0, loss: r.loss, commLot: r.commLot, id: plan.id });
    if (!plan) return;
    plan.sending = false; if (res.ok) plan.done = true;
    $('tp_msg').style.color = res.ok ? (practice() ? '#ff9800' : '#26a69a') : '#ef5350'; $('tp_msg').textContent = res.msg;
    updatePlan();
    if (res.ok) setTimeout(() => { if (plan && plan.done) closePlan(); }, 2500);
    return;
  }
  if (practice()) {                                // replay / Fyers: a practice trade at the current price, nothing sent
    const p = rpOpen(side, r.lot, r.sl, r.tp || 0);
    plan.done = true;
    $('tp_msg').style.color = '#ff9800';
    $('tp_msg').textContent = `Practice ${buy ? 'buy' : 'sell'} ${p.volume} at ${fmt(p.open)}, SL ${fmt(r.sl)}` + (r.tp ? `, TP ${fmt(r.tp)}` : '') +
      ` (risk ${money(r.loss)}). ${RP.on ? 'Not sent to MT5.' : 'Paper trade: nothing is sent to Fyers.'}`;
    updatePlan(); renderBar(true);
    setTimeout(() => { if (plan && plan.done) closePlan(); }, 1500);
    return;
  }
  plan.sending = true; updatePlan();
  $('tp_msg').style.color = 'var(--muted)'; $('tp_msg').textContent = 'Sending the order to MT5...';
  let res;
  try {
    res = await (await fetch('/api/order', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Chart-Token': ACC.token },
      body: JSON.stringify({ symbol, side, volume: r.lot, sl: r.sl, tp: r.tp || 0, risk: r.loss, commission: r.commLot, id: plan.id }) })).json();
  } catch (e) { res = { error: 'Lost connection to the chart server. Check MT5 to see if the order went through.' }; }
  if (!plan) return;
  if (res.ok) plan.done = true;
  plan.sending = false;
  if (res.ok) {
    $('tp_msg').style.color = '#26a69a';
    $('tp_msg').textContent = `${buy ? 'Bought' : 'Sold'} ${res.volume} ${symbol} at ${fmt(res.price)}, SL ${fmt(r.sl)}` +
      (r.tp ? `, TP ${fmt(r.tp)}` : '') + ` (ticket ${res.ticket}, risk ${money(res.risk)})`;
    updatePlan(); accTick(); histTick();
    setTimeout(() => { if (plan && plan.done) closePlan(); }, 3000);
  } else {
    $('tp_msg').style.color = '#ef5350'; $('tp_msg').textContent = res.error || 'The order was not placed.';
    updatePlan();
  }
}
function keepPanelOnScreen() {
  const P = $('tradep'), W = P.parentElement.clientWidth, H = P.parentElement.clientHeight;
  P.style.left = Math.max(0, Math.min(W - P.offsetWidth, P.offsetLeft)) + 'px';
  P.style.top = Math.max(0, Math.min(H - P.offsetHeight, P.offsetTop)) + 'px';
}
window.addEventListener('resize', () => { if (plan) keepPanelOnScreen(); });
(function panelDrag() {                       // move the panel by its header; position is remembered
  const P = $('tradep'), pos = store.get('gc_tradep_pos', null);
  if (pos) { P.style.left = pos.x + 'px'; P.style.top = pos.y + 'px'; }
  let st = null;
  $('tp_head').addEventListener('pointerdown', e => {
    if (e.target.tagName === 'BUTTON') return;
    st = { x: e.clientX, y: e.clientY, l: P.offsetLeft, t: P.offsetTop }; $('tp_head').setPointerCapture(e.pointerId); e.preventDefault();
  });
  $('tp_head').addEventListener('pointermove', e => {
    if (!st) return;
    const W = P.parentElement.clientWidth, H = P.parentElement.clientHeight;
    P.style.left = Math.max(0, Math.min(W - P.offsetWidth, st.l + e.clientX - st.x)) + 'px';
    P.style.top = Math.max(0, Math.min(H - P.offsetHeight, st.t + e.clientY - st.y)) + 'px';
  });
  $('tp_head').addEventListener('pointerup', () => { if (st) store.set('gc_tradep_pos', { x: P.offsetLeft, y: P.offsetTop }); st = null; });
})();
$('buybtn').onclick = () => openPlan('buy');
$('sellbtn').onclick = () => openPlan('sell');
$('pendbtn').onclick = () => openPlan('buy', true);
fslUI(); pmUI();
$('tp_x').onclick = $('tp_cancel').onclick = closePlan;
$('tp_go').onclick = sendOrder;
$('tp_rm').onchange = () => { RISK.mode = $('tp_rm').value; $('tp_rv').value = RISK.mode === 'pct' ? RISK.pct : RISK.usd; saveRisk(); updatePlan(); bump(); };
$('tp_rv').oninput = () => { const v = Number($('tp_rv').value); if (v >= 0) { RISK[RISK.mode === 'pct' ? 'pct' : 'usd'] = v; saveRisk(); updatePlan(); bump(); } };
function pendDefault() {                       // start the entry a little way from the price (a limit); drag or type it anywhere
  if (!plan || !status || status.bid == null) return;
  const off = Math.max(avgRange(50) * 3, ACC && ACC.sym ? ACC.sym.point * 20 : Math.pow(10, -digits) * 20), k = Math.pow(10, digits);
  plan.limit = Math.round((plan.side === 'buy' ? status.ask - off : status.bid + off) * k) / k; plan.slManual = null;
  $('tp_lp').value = plan.limit;
}
$('tp_side').onchange = () => {
  if (!plan || plan.type !== 'pending') return;
  plan.side = $('tp_side').value; pendDefault();
  $('tp_title').style.color = plan.side === 'buy' ? '#26a69a' : '#ef5350';
  layoutPlanForm(); updatePlan(); bump();
};
$('tp_info').addEventListener('click', e => {
  if (!plan) return;
  if (e.target.classList.contains('tomkt')) { plan.type = 'market'; $('tp_title').textContent = (plan.side === 'buy' ? 'BUY ' : 'SELL ') + symbol; $('pendbtn').classList.remove('on'); $(plan.side === 'buy' ? 'buybtn' : 'sellbtn').classList.add('on'); layoutPlanForm(); updatePlan(); bump(); }
});
$('tp_lp').oninput = () => { const v = Number($('tp_lp').value); if (plan && v > 0) { plan.limit = v; plan.slManual = null; updatePlan(); bump(); } };
$('tp_lm').onchange = () => { RISK.lotMode = $('tp_lm').value; saveRisk(); layoutPlanForm(); updatePlan(); bump(); };
$('tp_lot').oninput = () => { const v = Number($('tp_lot').value); if (v > 0) { RISK.lot = v; saveRisk(); updatePlan(); bump(); } };
$('tp_slb').oninput = () => { const v = Math.round(Number($('tp_slb').value)); if (v >= 1) { RISK.slBars = Math.min(50, v); if (plan) plan.slManual = null; saveRisk(); updatePlan(); bump(); } };
$('tp_rr').oninput = () => { const v = Number($('tp_rr').value); if (v >= 0) { RISK.rr = v; saveRisk(); updatePlan(); bump(); } };
$('tp_live').onchange = () => { RISK.live = $('tp_live').checked; saveRisk(); updatePlan(); };
// ---- commission: typed by you (per symbol) or detected from your last closed trade on the symbol
function commLot() {
  const man = (RISK.commMan || {})[symbol];
  if (man != null) return man;
  return ACC && ACC.commDetected > 0 ? ACC.commDetected : 0;
}
function showComm() {                     // the Buy/Sell panel and the trades toolbar show (and edit) the same number
  const man = (RISK.commMan || {})[symbol];
  for (const id of ['tp_comm', 'tb_comm']) if (document.activeElement !== $(id)) $(id).value = +commLot().toFixed(4);
  $('tp_commsrc').textContent = man != null ? 'per lot, round trip (yours)'
    : ACC && ACC.commDetected > 0 ? 'per lot, round trip (from your last trade)'
    : ACC && ACC.commDetected === 0 ? 'none on your last trade' : 'no closed trade found: type yours';
  $('tb_commsrc').textContent = man != null ? '(yours)' : ACC && ACC.commDetected > 0 ? '(from your last trade)'
    : ACC && ACC.commDetected === 0 ? '(none on your last trade)' : '(type yours)';
  $('tp_commauto').style.display = $('tb_commauto').style.display = man != null ? '' : 'none';
}
function setComm(src) {
  const v = Number($(src).value);
  if ($(src).value !== '' && v >= 0) { RISK.commMan = RISK.commMan || {}; RISK.commMan[symbol] = v; saveRisk(); showComm(); updatePlan(); renderBar(true); bump(); }
}
function autoComm() { if (RISK.commMan) delete RISK.commMan[symbol]; saveRisk(); $('tp_comm').blur(); $('tb_comm').blur(); showComm(); updatePlan(); renderBar(true); bump(); }
$('tp_comm').oninput = () => setComm('tp_comm');
$('tb_comm').oninput = () => setComm('tb_comm');
$('tp_commauto').onclick = $('tb_commauto').onclick = autoComm;
// Commission one position pays over its whole life (open + close, a positive number). MT5 only shows what it has charged so far
// (often just the opening half), so the larger of that and your round-trip commission x lots is used.
function posComm(p) {
  const charged = Math.abs(p.commission || 0);
  if (practice()) return charged;
  return Math.max(charged, p.symbol === symbol ? commLot() * p.volume : 0);
}
function priceTag(y, pw, txt, col, solid) {
  ctx.font = '11px sans-serif';
  const w = ctx.measureText(txt).width + 10, x = pw - w - 4;
  ctx.fillStyle = col; ctx.globalAlpha = solid ? 1 : 0.85; ctx.fillRect(x, y - 9, w, 18); ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + 5, y); ctx.textBaseline = 'alphabetic';
}
function hLine(y, pw, col, width, dash) {
  ctx.strokeStyle = col; ctx.lineWidth = width; ctx.setLineDash(dash || []);
  ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(pw, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
}
function drawPlan(pw) {
  const r = planCur; if (!plan || !r) return;
  const ye = series.priceToCoordinate(r.entry), ys = series.priceToCoordinate(r.sl);
  if (ye == null || ys == null) return;
  // shaded risk (red) / reward (green) zones from the last candle to the right edge
  const xl = Math.max(0, (l2x(raw.length - 1) || 0) - 20);
  ctx.fillStyle = rgba('#ef5350', 0.12); ctx.fillRect(xl, Math.min(ye, ys), pw - xl, Math.abs(ys - ye));
  if (r.tp) { const yt = series.priceToCoordinate(r.tp); if (yt != null) {
    ctx.fillStyle = rgba('#26a69a', 0.12); ctx.fillRect(xl, Math.min(ye, yt), pw - xl, Math.abs(yt - ye));
    hLine(yt, pw, '#26a69a', 1.5); priceTag(yt, pw, `TP ${fmt(r.tp)}  +${money(r.gain)}`, '#26a69a', true);
  } }
  if (r.slc >= 0) {                                   // box around the SL candle
    const x = l2x(r.slc), x2 = l2x(r.slc + 1), b = ha[r.slc];
    if (x != null && b) {
      const half = Math.max(4, ((x2 != null ? x2 - x : 8) * 0.6));
      const hi = Math.max(raw[r.slc][2], b.high), lo = Math.min(raw[r.slc][3], b.low);
      const y1 = series.priceToCoordinate(hi), y2 = series.priceToCoordinate(lo);
      if (y1 != null && y2 != null) {
        ctx.strokeStyle = '#ff9800'; ctx.lineWidth = 2; ctx.strokeRect(x - half, Math.min(y1, y2) - 3, half * 2, Math.abs(y2 - y1) + 6);
        ctx.fillStyle = '#ff9800'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('SL candle', x, r.buy ? Math.max(y1, y2) + 16 : Math.min(y1, y2) - 8); ctx.textAlign = 'left';
        ctx.strokeStyle = rgba('#ff9800', 0.6); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);   // link the candle to the SL line
        ctx.beginPath(); ctx.moveTo(x, ys); ctx.lineTo(xl, ys); ctx.stroke(); ctx.setLineDash([]);
      }
    }
  }
  hLine(ye, pw, '#2962ff', 1, [5, 4]);
  priceTag(ye, pw, `${r.buy ? 'BUY' : 'SELL'}${r.limit ? ' ' + (r.kind || 'pending').toUpperCase() : ''} ${r.lot} @ ${fmt(r.entry)}` + (r.limit ? '  \u2195 drag' : ''), '#2962ff', true);
  hLine(ys, pw, '#ef5350', 2);
  priceTag(ys, pw, `SL ${fmt(r.sl)}  -${money(r.loss)}` + (RISK.lotMode === 'auto' ? '  ↕ drag' : ''), '#ef5350', true);
}
let posHits = [];                              // clickable close boxes on the chart
function drawPositions(pw) {
  posHits = []; posLines = [];
  if (!ACC || !ACC.positions) return;
  for (const p of ACC.positions) {
    const y = series.priceToCoordinate(p.open); if (y == null) continue;
    const cm = posComm(p), pl = livePL(p).pl - cm, col = pl >= 0 ? '#26a69a' : '#ef5350';     // net of commission
    const armed = closing.has(p.ticket);                // closing: show it on the tag
    hLine(y, pw, TH().text, 1, [2, 3]);
    const txt = `${p.side.toUpperCase()} ${p.volume}  ${pl >= 0 ? '+' : ''}${money(pl)}${cm > 0 ? ' net' : ''}`;
    priceTag(y, pw, txt, col, true);
    ctx.font = '11px sans-serif';
    const tw = ctx.measureText(txt).width + 10, bx = pw - tw - 4 - (armed ? 70 : 22), bw = armed ? 66 : 18;
    ctx.fillStyle = armed ? '#ef5350' : TH().text; ctx.fillRect(bx, y - 9, bw, 18);
    ctx.fillStyle = armed ? '#fff' : TH().bg; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    ctx.fillText(armed ? 'closing...' : '\u2715', bx + bw / 2, y); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    posHits.push({ x: bx, y: y - 9, w: bw, h: 18, ticket: p.ticket });
    posLines.push({ ticket: p.ticket, which: 'entry', y });
    const dragging = posDrag && posDrag.ticket === p.ticket ? posDrag : null;
    for (const which of ['sl', 'tp']) {
      const moving = dragging && dragging.which === which && dragging.price != null;
      const price = moving ? dragging.price : p[which];
      if (!price) continue;
      const yy = series.priceToCoordinate(price); if (yy == null) continue;
      const m = levelMoney(p, price), ok = !moving || levelOK(p, which, price);
      const col = !ok ? '#9e9e9e' : which === 'sl' ? '#ef5350' : '#26a69a';
      hLine(yy, pw, col, moving ? 2 : 1.5, moving ? [] : [6, 3]);
      const pct = ACC.balance > 0 ? ` (${m >= 0 ? '+' : ''}${(m / ACC.balance * 100).toFixed(1)}%)` : '';
      const pend = posPending[p.ticket + which];
      priceTag(yy, pw, `${which.toUpperCase()} ${fmt(price)}  ${m >= 0 ? '+' : ''}${money(m)}${pct}` +
        (!ok ? '  wrong side of price' : pend ? '  saving...' : moving ? '' : '  \u2195'), col, true);
      posLines.push({ ticket: p.ticket, which, y: yy });
    }
  }
}
// ---- drag an open position's SL / TP (or pull a new one out of its entry line); sent to MT5 on release
let posLines = [], posDrag = null, posPending = {};
function levelMoney(p, price) {        // account money at this price, after commission: negative = loss if hit
  const vpp = ACC && ACC.sym ? ACC.sym.vpp : 0;
  return (price - p.open) * (p.side === 'buy' ? 1 : -1) * p.volume * vpp - commLot() * p.volume;
}
function levelOK(p, which, price) {    // SL / TP must be on the right side of the price that triggers them
  if (!status || status.bid == null) return true;
  const px = p.side === 'buy' ? status.bid : status.ask, st = ACC && ACC.sym ? ACC.sym.stops : 0;
  const below = (which === 'sl') === (p.side === 'buy');
  return below ? price < px - st : price > px + st;
}
function posLineAt(x, y) {
  let best = null, bd = 6;
  for (const l of posLines) { const d = Math.abs(y - l.y); if (d < bd || (d === bd && l.which !== 'entry')) { bd = d; best = l; } }
  return best;
}
function ordLineAt(x, y) {
  let best = null, bd = 6;
  for (const l of ordLines) { const d = Math.abs(y - l.y); if (d < bd || (d === bd && l.which !== 'price')) { bd = d; best = l; } }
  return best;
}
async function saveOrderLevel(ticket, which, price) {            // drag finished on a pending order: entry price, SL or TP
  const o = (ACC.orders || []).find(q => q.ticket === ticket); if (!o) return;
  const k = Math.pow(10, digits); price = Math.round(price * k) / k;
  const nw = { price: o.price, sl: o.sl || 0, tp: o.tp || 0 };
  if (which === 'price' && (o.sl || o.tp)) {                       // moving the entry keeps the stop and target the same distance away
    const dlt = price - o.price; if (o.sl) nw.sl = Math.round((o.sl + dlt) * k) / k; if (o.tp) nw.tp = Math.round((o.tp + dlt) * k) / k;
  }
  nw[which] = price;
  const buy = o.side === 'buy';
  if (nw.sl && (buy ? nw.sl >= nw.price : nw.sl <= nw.price)) { tbNote('Not moved: the stop loss must be ' + (buy ? 'below' : 'above') + ' the entry', 'pl-dn'); return; }
  if (nw.tp && (buy ? nw.tp <= nw.price : nw.tp >= nw.price)) { tbNote('Not moved: the take profit must be ' + (buy ? 'above' : 'below') + ' the entry', 'pl-dn'); return; }
  if (practice()) {
    const q = (A().pend || []).find(x => x.ticket === ticket); if (q) Object.assign(q, nw); if (!RP.on) paperSave();
    tbNote(`Practice pending order moved to ${fmt(nw.price)}`, ''); rpView(); renderBar(true); bump(); return;
  }
  const old = { price: o.price, sl: o.sl, tp: o.tp }; Object.assign(o, nw); ordBusy[ticket] = true; bump();
  const res = await postJSON('/api/ordmodify', { ticket, price: nw.price, sl: nw.sl, tp: nw.tp });
  delete ordBusy[ticket];
  if (res.ok) tbNote(`Pending order moved to ${fmt(nw.price)}` + (nw.sl ? `, SL ${fmt(nw.sl)}` : '') + (nw.tp ? `, TP ${fmt(nw.tp)}` : ''), '');
  else { Object.assign(o, old); tbNote(res.error || 'MT5 did not accept the change', 'pl-dn'); }
  await accTick(); renderBar(true); bump();
}
async function savePosLevel(p, which, price) {
  const k = Math.pow(10, digits); price = Math.round(price * k) / k;
  if (practice()) {                                // practice position: just move it
    const q = A().pos.find(x => x.ticket === p.ticket); if (q) q[which] = price; if (!RP.on) paperSave();
    tbNote(`Practice ${which.toUpperCase()} moved to ${fmt(price)}: ${levelMoney(p, price) >= 0 ? '+' : ''}${money(levelMoney(p, price))} if hit`,
           levelMoney(p, price) >= 0 ? 'pl-up' : 'pl-dn');
    rpView(); renderBar(true); bump(); return;
  }
  const sl = which === 'sl' ? price : p.sl || 0, tp = which === 'tp' ? price : p.tp || 0;
  const old = p[which]; p[which] = price; posPending[p.ticket + which] = true; bump();
  const res = await postJSON('/api/modify', { ticket: p.ticket, sl, tp });
  delete posPending[p.ticket + which];
  if (res.ok) tbNote(`${which.toUpperCase()} moved to ${fmt(price)}: ${levelMoney(p, price) >= 0 ? '+' : ''}${money(levelMoney(p, price))} if hit`,
                     levelMoney(p, price) >= 0 ? 'pl-up' : 'pl-dn');
  else { p[which] = old; tbNote(res.error || 'MT5 did not accept the change', 'pl-dn'); }
  await accTick(); renderBar(true); bump();
}
chartEl.addEventListener('pointermove', e => { if (RP.picking) { RP.hx = local(e).x; bump(); } });
chartEl.addEventListener('pointermove', e => {           // hover: show that the line can be dragged
  if (posDrag || ordDrag || drag || tool !== 'cursor' || !(posLines.length || ordLines.length)) return;
  const { x, y } = local(e);
  const on = x < paneW() && y < paneH() && (posLineAt(x, y) || ordLineAt(x, y)) && !posHits.some(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) && !ordHits.some(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h);
  chartEl.style.cursor = on ? 'ns-resize' : '';
});

