/* ---------------- trades panel: open positions, live P/L, close, history and account growth ---------------- */
let HIST = null, histBusy = false, tbTab = 'pos', tbKey = '', tbArm = {}, closing = new Set();
function livePL(p) {          // the server's P/L, moved on with every live tick for positions on this chart's symbol
  if (ACC && ACC.sym && p.symbol === symbol && status && status.bid != null && ACC.sym.vpp > 0 && p.cur) {
    const cur = p.side === 'buy' ? status.bid : status.ask;
    return { pl: p.profit + (cur - p.cur) * (p.side === 'buy' ? 1 : -1) * p.volume * ACC.sym.vpp, cur };
  }
  return { pl: p.profit, cur: p.cur };
}
async function postJSON(path, body) {
  try {
    return await (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chart-Token': ACC.token },
                                      body: JSON.stringify(body) })).json();
  } catch (e) { return { error: 'Lost connection to the chart server. Check MT5.' }; }
}
async function closeTickets(tickets) {            // tickets = null: close everything
  if (practice()) {                                // practice positions: close at the replay / live price
    const list = A().pos.filter(p => (!tickets || tickets.includes(p.ticket)) && (RP.on || p.symbol === symbol));
    let pl = 0; list.forEach(p => pl += rpClose(p, p.side === 'buy' ? status.bid : status.ask, 'closed'));
    if (list.length) tbNote(`${RP.on ? 'Practice' : 'Paper'}: closed ${list.length} position${list.length > 1 ? 's' : ''}: ${pl >= 0 ? '+' : ''}${money(pl)}`, pl >= 0 ? 'pl-up' : 'pl-dn');
    rpView(); renderBar(true); bump(); return;
  }
  if (!ACC || !ACC.token) return;
  (tickets || (ACC.all || []).map(p => p.ticket)).forEach(t => closing.add(t));
  tbNote('Closing...', '');
  renderBar(true);
  const res = await postJSON('/api/close', tickets ? { tickets } : {});
  (tickets || []).forEach(t => closing.delete(t)); if (!tickets) closing.clear();
  if (res.results && res.results.length) {
    const pl = res.results.filter(r => !r.error).reduce((a, r) => a + (r.profit || 0), 0), n = res.results.filter(r => !r.error).length;
    if (n) tbNote(`Closed ${n} position${n > 1 ? 's' : ''}: ${pl >= 0 ? '+' : ''}${money(pl)}`, pl >= 0 ? 'pl-up' : 'pl-dn');
  }
  if (res.error) tbNote(res.error, 'pl-dn');
  await accTick(); histTick(); renderBar(true);
}
function tbNote(t, cls) { $('tb_note').textContent = t; $('tb_note').className = cls || ''; clearTimeout(tbNote.t); tbNote.t = setTimeout(() => $('tb_note').textContent = '', 8000); }
async function histTick() {
  if (paperOn()) { HIST = PA.deals; if (tbTab === 'hist') renderHist(); return; }
  if (SRC !== 'MT5' || histBusy || $('tradebar').style.display === 'none' || RP.on) return;
  histBusy = true;
  try { const j = await (await fetch('/api/history?days=0')).json(); if (j.deals) { HIST = j.deals; renderHist(); } }
  catch (e) {} finally { histBusy = false; }
}
const dealNet = d => d.profit + d.commission + d.swap + (d.fee || 0);
const isTrade = d => d.type === 0 || d.type === 1;
function growthStats() {
  if (!HIST) return null;
  let dep = 0, wd = 0, trade = 0, today = 0, wins = 0, losses = 0, n = 0, comm = 0, commToday = 0;
  const day = Math.floor(disp(Date.now() / 1000 + srvOffset) / 86400);
  const opens = {}; HIST.forEach(d => { if (isTrade(d) && d.entry === 0) opens[d.position] = d; });
  for (const d of HIST) {
    if (d.type === 2) { if (d.profit >= 0) dep += d.profit; else wd -= d.profit; continue; }
    if (!isTrade(d) && d.type !== 2) {                                          // other money: commission charges, bonus...
      trade += dealNet(d);
      if (d.type >= 7 && d.type <= 11) { comm += d.profit; if (Math.floor(disp(d.time) / 86400) === day) commToday += d.profit; }
      continue;
    }
    trade += dealNet(d);
    const cm = d.commission + (d.fee || 0); comm += cm;
    if (d.entry !== 0) {
      n++; const o = opens[d.position], full = dealNet(d) + (o ? o.commission + (o.fee || 0) : 0);     // a win is judged after both commissions
      if (full >= 0) wins++; else losses++;
      if (Math.floor(disp(d.time) / 86400) === day) { today += dealNet(d); commToday += cm; }
    }
    else if (Math.floor(disp(d.time) / 86400) === day) { today += dealNet(d); commToday += cm; }     // entry commission today
  }
  return { dep, wd, trade, today, wins, losses, n, comm, commToday, growth: dep > 0 ? trade / dep * 100 : null };
}
function liveEquity() {
  if (!ACC || ACC.error) return null;
  let e = ACC.equity;
  for (const p of ACC.all || []) e += livePL(p).pl - p.profit;
  return e;
}
function renderBar(force) {
  if ($('tradebar').style.display === 'none' || !ACC || ACC.error) return;
  const all = ACC.all || [], eq = liveEquity();
  let fl = 0, fc = 0; all.forEach(p => { fl += livePL(p).pl; fc += posComm(p); });
  showComm();
  const g = growthStats(), cls = v => v >= 0 ? 'pl-up' : 'pl-dn', sg = v => (v >= 0 ? '+' : '') + money(v);
  let sum = `<span>Balance <b>${money(ACC.balance)}</b></span><span>Equity <b>${money(eq)}</b></span>` +
            `<span>Open P/L <b class="${cls(fl)}">${sg(fl)}</b></span>` +
            (fc > 0 ? `<span title="Open P/L minus the commission of the open positions (open + close)">After commission <b class="${cls(fl - fc)}">${sg(fl - fc)}</b></span>` : '');
  if (RP.on) sum = `<span style="color:#ff9800">Practice account (replay)</span>` + sum;
  else if (paperOn()) sum = `<span style="color:#ff9800" title="Fyers' data-only app cannot place orders, so Buy / Sell here is a practice account. It is saved in this browser.">Paper account</span>` + sum;
  if (g && g.comm) sum += `<span title="Commission paid in total, and today">Commission <b class="pl-dn">${money(g.comm)}</b>` + (g.commToday ? ` <span>(today ${money(g.commToday)})</span>` : '') + `</span>`;
  if (g) sum += (RP.on ? '' : `<span>Today <b class="${cls(g.today + fl)}">${sg(g.today + fl)}</b></span>`) +
                (g.growth != null ? `<span>Growth <b class="${cls(eq - g.dep + g.wd)}">${((eq - g.dep + g.wd) / g.dep * 100).toFixed(1)}%</b> <span title="deposits">of ${money(g.dep)}</span></span>` : '');
  if ($('tb_sum').innerHTML !== sum) $('tb_sum').innerHTML = sum;
  $('tb_n').textContent = all.length ? `(${all.length})` : '';
  $('tb_closeall').style.display = all.length ? '' : 'none';
  $('tb_paperreset').style.display = paperOn() ? '' : 'none';
  if (tbTab !== 'pos') return;
  const key = all.map(p => p.ticket).join(',');
  if (force || key !== tbKey) {
    tbKey = key;
    $('tb_pos').innerHTML = !all.length ? '<div id="tb_empty">No open positions. Use Buy / Sell at the top to place a trade.</div>' :
      `<table><tr><th>Symbol</th><th>Ticket</th><th>Time</th><th>Type</th><th>Lot</th><th>Open</th><th>Price</th><th>S/L</th><th>T/P</th><th>Profit</th><th title="Commission this position pays, open + close">Commission</th><th title="Profit minus commission">Net</th><th></th></tr>` +
      all.map(p => `<tr data-t="${p.ticket}"><td>${p.symbol}</td><td>${p.ticket}</td><td>${fullTime(p.time)}</td>` +
        `<td class="side-${p.side}">${p.side}</td><td>${p.volume}</td><td>${(+p.open).toFixed(p.digits)}</td><td class="c-cur"></td>` +
        `<td>${p.sl ? (+p.sl).toFixed(p.digits) : '-'}</td><td>${p.tp ? (+p.tp).toFixed(p.digits) : '-'}</td><td class="c-pl"></td><td class="c-cm"></td><td class="c-net"></td>` +
        `<td><button class="xbtn" data-close="${p.ticket}" title="Close at market">${closing.has(p.ticket) ? 'Closing...' : '&#10005; Close'}</button></td></tr>`).join('') + '</table>';
  }
  for (const p of all) {                                  // live cells, updated in place so buttons keep working
    const row = $('tb_pos').querySelector(`tr[data-t="${p.ticket}"]`); if (!row) continue;
    const { pl, cur } = livePL(p);
    row.querySelector('.c-cur').textContent = cur ? (+cur).toFixed(p.digits) : '-';
    const c = row.querySelector('.c-pl'); c.textContent = sg(pl); c.className = 'c-pl ' + cls(pl);
    const cm = posComm(p), cmEl = row.querySelector('.c-cm'), nt = row.querySelector('.c-net');
    cmEl.textContent = money(-cm); cmEl.className = 'c-cm' + (cm > 0 ? ' pl-dn' : '');
    nt.textContent = sg(pl - cm); nt.className = 'c-net ' + cls(pl - cm);
    const b = row.querySelector('.xbtn'), want = closing.has(p.ticket) ? 'Closing...' : '✕ Close';
    if (b.textContent !== want) { b.textContent = want; b.classList.toggle('arm', closing.has(p.ticket)); }
  }
  const ca = tbArm.all && Date.now() < tbArm.all;
  $('tb_closeall').textContent = ca ? `Confirm: close all ${all.length}` : 'Close all'; $('tb_closeall').classList.toggle('arm', !!ca);
}
function pxFmt(sym, v) {                          // a price with its symbol's decimals
  const p = (ACC && ACC.all || []).find(x => x.symbol === sym);
  const dg = sym === symbol ? digits : p ? p.digits : null;
  return dg != null ? (+v).toFixed(dg) : String(+(+v).toFixed(5));
}
function renderHist() {
  if (!HIST || tbTab !== 'hist') return;
  const opens = {}; HIST.forEach(d => { if (isTrade(d) && d.entry === 0) opens[d.position] = d; });
  const closes = HIST.filter(d => isTrade(d) && d.entry !== 0).slice(-200).reverse();
  $('tb_hlist').innerHTML = !closes.length ? '<div id="tb_empty">No closed trades yet.</div>' :
    '<table><tr><th>Closed</th><th>Symbol</th><th>Type</th><th>Lot</th><th>Open</th><th>Close</th><th title="Before commission (swap included)">Profit</th><th title="Commission paid, open + close">Commission</th><th title="Profit minus commission">Net</th></tr>' +
    closes.map(d => { const o = opens[d.position], side = d.type === 1 ? 'buy' : 'sell', cm = d.commission + (d.fee || 0) + (o ? o.commission + (o.fee || 0) : 0),
        gross = d.profit + d.swap, v = gross + cm, sg = x => (x >= 0 ? '+' : '') + money(x);
      return `<tr><td>${fullTime(d.time)}</td><td>${d.symbol}</td><td class="side-${side}">${side}</td><td>${d.volume}</td>` +
             `<td>${o ? pxFmt(d.symbol, o.price) : '-'}</td><td>${pxFmt(d.symbol, d.price)}</td><td class="${gross >= 0 ? 'pl-up' : 'pl-dn'}">${sg(gross)}</td>` +
             `<td class="${cm < 0 ? 'pl-dn' : ''}">${money(cm)}</td><td class="${v >= 0 ? 'pl-up' : 'pl-dn'}">${sg(v)}</td></tr>`; }).join('') + '</table>';
  const g = growthStats(), eq = liveEquity();
  if (g) $('tb_gstats').innerHTML = `Deposits <b>${money(g.dep)}</b>` + (g.wd ? ` &middot; withdrawals <b>${money(g.wd)}</b>` : '') +
    ` &middot; closed trades net <b class="${g.trade >= 0 ? 'pl-up' : 'pl-dn'}">${g.trade >= 0 ? '+' : ''}${money(g.trade)}</b>` +
    (g.comm ? ` (before commission ${g.trade - g.comm >= 0 ? '+' : ''}${money(g.trade - g.comm)}, commission paid <b class="pl-dn">${money(g.comm)}</b>)` : '') +
    ` &middot; ${g.n} trades, ${g.wins} won (${g.n ? Math.round(g.wins / g.n * 100) : 0}%)` +
    (g.growth != null && eq != null ? ` &middot; account growth <b class="${eq - g.dep + g.wd >= 0 ? 'pl-up' : 'pl-dn'}">${((eq - g.dep + g.wd) / g.dep * 100).toFixed(1)}%</b>` : '');
  drawCurve();
}
function drawCurve() {                             // balance after every deal, plus live equity at the end
  const c = $('tb_curve'), W = c.clientWidth, H = c.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!HIST || W < 20 || H < 20) return;
  c.width = W * dpr; c.height = H * dpr; const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const pts = []; let b = 0;
  for (const d of HIST) { b += dealNet(d); pts.push(b); }
  const eq = liveEquity(); if (eq != null) pts.push(eq);
  if (pts.length < 2) return;
  const lo = Math.min(...pts), hi = Math.max(...pts), pad = (hi - lo) * 0.1 || 1, y = v => H - 14 - (v - lo + pad) / (hi - lo + 2 * pad) * (H - 22);
  const x = i => 4 + i / (pts.length - 1) * (W - 96);
  const first = pts[0], col = pts[pts.length - 1] >= first ? '#26a69a' : '#ef5350';
  g.beginPath(); pts.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v)));
  g.lineTo(x(pts.length - 1), H - 2); g.lineTo(x(0), H - 2); g.closePath(); g.fillStyle = rgba(col, 0.12); g.fill();
  g.beginPath(); pts.forEach((v, i) => i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))); g.strokeStyle = col; g.lineWidth = 1.5; g.stroke();
  g.fillStyle = TH().text; g.font = '11px sans-serif'; g.textBaseline = 'middle';
  g.fillText(money(pts[pts.length - 1]), x(pts.length - 1) + 6, y(pts[pts.length - 1]));
  g.fillStyle = getComputedStyle(document.body).getPropertyValue('--muted'); g.textAlign = 'right'; g.fillText(`high ${money(hi)}`, W - 2, 8); g.textAlign = 'left';
}
function showBar(on) {
  $('tradebar').style.display = on ? 'flex' : 'none';
  $('tbtoggle').innerHTML = on ? 'Trades &#9662;' : 'Trades &#9652;';
  store.set('gc_tbar', on);
  if (on) { accTick(); histTick(); renderBar(true); }
}
$('tb_paperreset').onclick = () => {
  const v = prompt('Balance for a new paper account (INR). This clears the paper trades and history.', String(PA.startBal));
  if (v == null) return; const b = Number(v); if (!(b > 0)) return;
  paperReset(b); closePlan(); rpView(); HIST = PA.deals; tbKey = ''; renderBar(true); renderHist(); bump();
};
$('tbtoggle').onclick = () => showBar($('tradebar').style.display === 'none');
$('tb_hide').onclick = () => showBar(false);
document.querySelectorAll('#tradebar [data-tab]').forEach(b => b.onclick = () => {
  tbTab = b.dataset.tab;
  document.querySelectorAll('#tradebar [data-tab]').forEach(x => x.classList.toggle('on', x === b));
  $('tb_pos').style.display = tbTab === 'pos' ? '' : 'none'; $('tb_hist').style.display = tbTab === 'hist' ? '' : 'none';
  if (tbTab === 'hist') { histTick(); renderHist(); } else renderBar(true);
});
$('tb_pos').addEventListener('click', e => {
  const b = e.target.closest('[data-close]'); if (!b) return;
  const t = +b.dataset.close; if (closing.has(t)) return;
  closeTickets([t]);                                   // one click closes at market
});
$('tb_closeall').onclick = () => {
  if (tbArm.all && Date.now() < tbArm.all) { delete tbArm.all; closeTickets(null); }
  else { tbArm.all = Date.now() + 3000; renderBar(); }
};
setInterval(() => {
  if (paperOn()) paperTick();
  renderBar();
  if (tbTab === 'hist' && $('tradebar').style.display !== 'none') drawCurve();
  if (ACC && ACC.positions && ACC.positions.length) bump();      // keep the P/L on the chart's position lines live
}, 300);
setInterval(histTick, 15000);
let lastPosN = -1;
setInterval(() => {                                   // a position closed by SL / TP: refresh the history
  const n = ACC && ACC.all ? ACC.all.length : -1;
  if (n !== lastPosN) { if (lastPosN >= 0) histTick(); lastPosN = n; }
}, 1000);

