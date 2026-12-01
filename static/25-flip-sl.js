/* ---------------- Flip SL: after an order fills, move the stop to the last opposite-colour candle and reset the take profit ---------------- */
let FSL = Object.assign({ on: false, src: 'auto', rr: '2', rrc: 2, hl: 'shown', buf: 0, max: 20, tight: false }, store.get('gc_flipsl', {}));
const fslSeen = new Set(), fslBusy = new Set(), fslFinished = new Set();
let fslBase = false;
function fslSave() { store.set('gc_flipsl', FSL); }
function fslSmma() {                                   // the SMMA whose colours decide: the one you picked, else the one painting the candles
  const list = inds.filter(i => i.type === 'smma' && i.vals && i.vals[0]);
  if (FSL.src !== 'auto') { const f = list.find(i => String(i.id) === String(FSL.src)); if (f) return f; }
  return painter() || list.find(i => i.paint) || list[0] || null;
}
function fslColour(ind, i) {                           // 'up' (green) / 'down' (red) for candle i, same rule as the candle colours
  const b = ha[i], v = ind.vals[0][i];
  if (!b) return null;
  if (isNaN(v) || b.close === v) return b.close >= b.open ? 'up' : 'down';
  return b.close > v ? 'up' : 'down';
}
function fslLevel(buy) {                               // SELL: high of the last green candle. BUY: low of the last red candle
  const ind = fslSmma(); if (!ind || !ha.length) return null;
  const want = buy ? 'down' : 'up';
  for (let i = ha.length - 1; i >= 0 && i >= ha.length - 3000; i--) {
    if (fslColour(ind, i) !== want) continue;
    const hi = FSL.hl === 'real' && raw[i] ? raw[i][2] : ha[i].high, lo = FSL.hl === 'real' && raw[i] ? raw[i][3] : ha[i].low;
    return { price: buy ? lo : hi, idx: i, time: ha[i].time };
  }
  return null;
}
function fslRR() { return FSL.rr === 'custom' ? Number(FSL.rrc) || 0 : FSL.rr === 'keep' ? null : Number(FSL.rr); }
function fslCompute(p) {                               // -> { sl, tp, note } or { skip: 'why' }
  const S = ACC && ACC.sym; if (!S || !status || status.bid == null) return { skip: 'waiting for the price' };
  const buy = p.side === 'buy', lv = fslLevel(buy);
  if (!lv) return { skip: 'no SMMA on the chart to read colours from: add one (Indicators > SMMA)' };
  const k = Math.pow(10, S.digits), buf = (Number(FSL.buf) || 0) * S.point;
  let sl = buy ? lv.price - buf : lv.price + buf; sl = (buy ? Math.floor(sl * k + 1e-6) : Math.ceil(sl * k - 1e-6)) / k;     // rounded away from price
  const px = buy ? status.bid : status.ask, st = S.stops || 0;
  if (buy ? !(sl < px - st) : !(sl > px + st)) return { skip: `the ${buy ? 'red' : 'green'} candle's ${buy ? 'low' : 'high'} (${fmt(sl)}) is on the wrong side of the price` };
  const dist = Math.abs(p.open - sl);
  if (FSL.tight && p.sl && (buy ? sl < p.sl : sl > p.sl)) return { skip: `the new stop (${fmt(sl)}) would be wider than your ${fmt(p.sl)}` };
  const c = commLot(), vpp = S.vpp || 0, loss = p.volume * dist * vpp + p.volume * c;
  if (Number(FSL.max) > 0 && vpp > 0 && loss > Number(FSL.max) + 1e-9) return { skip: `the new stop would lose ${money(loss)}, over your ${money(FSL.max)} limit` };
  const rr = fslRR(); let tp = p.tp || 0, tpNote = 'TP kept';
  if (rr === 0) { tp = 0; tpNote = 'TP removed'; }
  else if (rr > 0) {
    tp = p.open + (buy ? 1 : -1) * dist * rr; tp = Math.round(tp * k) / k; tpNote = `TP ${rr}R = ${fmt(tp)}`;
    if (buy ? !(tp > px + st) : !(tp < px - st)) { tp = p.tp || 0; tpNote = 'price is already past the new TP, TP kept'; }
  }
  return { sl, tp, loss, dist, tpNote, lv };
}
async function fslApply(p) {
  if (fslBusy.has(p.ticket)) return; fslBusy.add(p.ticket);
  try {
    for (let tries = 0; tries < 2; tries++) {
      const r = fslCompute(p);
      if (r.skip) { tbNote(`Flip SL left ${p.side.toUpperCase()} #${p.ticket} alone: ${r.skip}`, 'pl-dn'); return; }
      const msg = `Flip SL: ${p.side.toUpperCase()} stop ${p.sl ? fmt(p.sl) + ' \u2192 ' : ''}${fmt(r.sl)} (${tstr(r.lv.time)} ${p.side === 'buy' ? 'red low' : 'green high'}), risk ${money(r.loss)}, ${r.tpNote}`;
      if (practice()) {
        const q = A().pos.find(x => x.ticket === p.ticket); if (!q) return;
        q.sl = r.sl; q.tp = r.tp; if (!RP.on) paperSave();
        tbNote(msg, 'pl-up'); renderBar(true); bump(); return;
      }
      const res = await postJSON('/api/modify', { ticket: p.ticket, sl: r.sl, tp: r.tp });
      if (res.ok) { p.sl = r.sl; p.tp = r.tp; tbNote(msg, 'pl-up'); renderBar(true); bump(); accTick(); return; }
      if (tries === 1) tbNote(`Flip SL could not move #${p.ticket}: ${res.error || 'MT5 did not accept it'}`, 'pl-dn');
      else await new Promise(r2 => setTimeout(r2, 250));
    }
  } finally { fslBusy.delete(p.ticket); fslFinished.add(p.ticket); }
}
function fslScan() {                                   // called whenever the positions list refreshes
  if (!ACC || !ACC.positions) return;
  if (!fslBase) { ACC.positions.forEach(p => fslSeen.add(p.ticket)); fslBase = true; return; }   // positions that already existed are not touched
  for (const p of ACC.positions) {
    if (fslSeen.has(p.ticket)) continue;
    fslSeen.add(p.ticket);
    if (FSL.on) fslApply(p); else fslFinished.add(p.ticket);
  }
}
function fslUI() {
  $('fslst').textContent = FSL.on ? 'ON' : 'off'; $('fslbtn').style.background = FSL.on ? '#ff9800' : ''; $('fslbtn').style.color = FSL.on ? '#000' : '';
  const sm = inds.filter(i => i.type === 'smma' && i.vals && i.vals[0]);
  const opts = '<option value="auto">Automatic (the SMMA that colours the candles)</option>' + sm.map(i => `<option value="${i.id}">SMMA ${i.len || ''}${i.paint ? ' (colours the candles)' : ''}</option>`).join('');
  if ($('fsl_src').innerHTML !== opts) $('fsl_src').innerHTML = opts;
  $('fsl_src').value = FSL.src; if ($('fsl_src').value !== String(FSL.src)) $('fsl_src').value = 'auto';
  $('fsl_rr').value = FSL.rr; $('fsl_rrc').style.display = FSL.rr === 'custom' ? '' : 'none'; $('fsl_rrc').value = FSL.rrc;
  $('fsl_hl').value = FSL.hl; $('fsl_buf').value = FSL.buf; $('fsl_max').value = FSL.max; $('fsl_tight').checked = !!FSL.tight;
  const ind = fslSmma(), sellL = fslLevel(false), buyL = fslLevel(true);
  $('fsl_info').innerHTML = !ind ? '<span style="color:#ef5350">No SMMA on the chart. Add one in Indicators.</span>'
    : `Reading SMMA ${ind.len || ''} &middot; right now: SELL stop would go to <b>${sellL ? fmt(sellL.price) : '-'}</b>, BUY stop to <b>${buyL ? fmt(buyL.price) : '-'}</b>` +
      `<div style="color:var(--muted)">Works for market, limit, stop and drawing orders, on the live and practice accounts. It never touches positions that were already open.</div>`;
}
function fslToggle(on) {
  FSL.on = on; fslSave();
  if (on && ACC && ACC.positions) ACC.positions.forEach(p => fslSeen.add(p.ticket));        // only new fills from now on
  fslUI(); bump();
}
$('toolsbtn').onclick = e => {
  e.stopPropagation(); const p = $('toolsmenu');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('toolsbtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 345)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  p.style.display = 'block';
};
document.addEventListener('mousedown', e => { const p = $('toolsmenu'); if (p.style.display === 'block' && !p.contains(e.target) && !$('toolsbtn').contains(e.target) && !e.target.closest('.pop')) p.style.display = 'none'; });
$('toolsmenu').addEventListener('click', e => { if (e.target.closest('#fslcfg, #pmcfg, #lkcfg, #tlbtn, #gridbtn')) setTimeout(() => { $('toolsmenu').style.display = 'none'; }, 0); });
setInterval(() => { const on = ['fslst', 'pmst', 'lkst'].some(i => $(i) && $(i).textContent.trim().toLowerCase() !== 'off'); $('toolsbtn').classList.toggle('on', on); }, 1000);
/* ---- trade log: the page only tells the server whether it can be seen; the server watches MT5 and takes the pictures ---- */
let TLS = null;
function tlBeat() { if (SRC !== 'MT5') return; fetch(`/api/viz?w=${WIN || 0}&v=${document.hidden ? 0 : 1}`).catch(() => { /* server busy */ }); }
if (SRC === 'MT5') {
  $('tlbtn').style.display = '';
  setInterval(tlBeat, 1000); tlBeat();
  document.addEventListener('visibilitychange', tlBeat);
}
const escH = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
async function tlLoad() {
  try { TLS = await (await fetch('/api/tradelog')).json(); } catch (e) { return; }
  $('tl_on').checked = !!TLS.enabled; $('tl_fmt').value = TLS.format || 'png';
  $('tl_info').innerHTML = `Folder: <b style="word-break:break-all">${escH(TLS.dir)}</b><br>Screenshots now: <b style="color:${TLS.visible ? 'var(--up)' : 'var(--down)'}">${TLS.visible ? 'on (chart visible)' : 'paused (chart not visible)'}</b>`;
  $('tl_list').innerHTML = TLS.recent.length ? TLS.recent.map(r => `<div><span style="color:var(--muted)">${escH(r.day)}</span> ${escH(r.name)} <span style="color:var(--muted)">(${r.shots} pictures)</span></div>`).join('') : '<span style="color:var(--muted)">No trades logged yet.</span>';
}
$('tlbtn').onclick = e => {
  e.stopPropagation(); const p = $('tlpop');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('tlbtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 420)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  p.style.display = 'block'; tlLoad();
};
document.addEventListener('mousedown', e => { if (!$('tlpop').contains(e.target) && !$('tlbtn').contains(e.target)) $('tlpop').style.display = 'none'; });
$('tl_on').onchange = async () => { await postJSON('/api/tradelog', { enabled: $('tl_on').checked }); tlLoad(); };
$('tl_fmt').onchange = async () => { await postJSON('/api/tradelog', { format: $('tl_fmt').value }); tlLoad(); };
setInterval(() => { if ($('tlpop').style.display === 'block') tlLoad(); }, 3000);
$('fslbtn').onclick = () => fslToggle(!FSL.on);
$('fslcfg').onclick = e => {
  e.stopPropagation(); const p = $('fslpop');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('fslbtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 360)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  fslUI(); p.style.display = 'block';
};
document.addEventListener('mousedown', e => { if (!$('fslpop').contains(e.target) && !$('fslcfg').contains(e.target)) $('fslpop').style.display = 'none'; });
$('fsl_src').onchange = () => { FSL.src = $('fsl_src').value; fslSave(); fslUI(); };
$('fsl_rr').onchange = () => { FSL.rr = $('fsl_rr').value; fslSave(); fslUI(); };
$('fsl_rrc').oninput = () => { FSL.rrc = Number($('fsl_rrc').value); fslSave(); };
$('fsl_hl').onchange = () => { FSL.hl = $('fsl_hl').value; fslSave(); fslUI(); };
$('fsl_buf').oninput = () => { FSL.buf = Number($('fsl_buf').value) || 0; fslSave(); };
$('fsl_max').oninput = () => { FSL.max = Number($('fsl_max').value) || 0; fslSave(); };
$('fsl_tight').onchange = () => { FSL.tight = $('fsl_tight').checked; fslSave(); };
setInterval(() => { if ($('fslpop').style.display === 'block') fslUI(); }, 1000);
