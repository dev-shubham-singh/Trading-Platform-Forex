/* ---------------- status / countdown ---------------- */
function setStatus(s) {
  if (!s || s.bid == null) return;
  status = s; statusAt = Date.now(); lastOk = Date.now();
  $('bid').textContent = fmt(s.bid); $('ask').textContent = fmt(s.ask);
  $('spr').textContent = fmt(s.ask - s.bid);
  bidLine.applyOptions({ price: s.bid });
  if (typeof alCheck === 'function') alCheck(s);
  if (typeof renderBar === 'function' && ACC) { renderBar(); if (plan) updatePlan(); }   // P/L, panel and chart move together
}
setInterval(() => {
  if (kind === 'tick') { $('cdl').textContent = 'Ticks'; $('cd').textContent = `${tickCnt}/${ivN}`; }
  else if (kind !== 'time') { $('cdl').textContent = ctype === 'renko' ? 'Brick' : 'Reversal'; $('cd').textContent = fmt(box); }
  else if (status && status.server_ms) {
    $('cdl').textContent = 'Closes in';
    const now = status.server_ms + (Date.now() - statusAt);
    const left = periodStart(now / 1000, tfSec, anchor) + tfSec - now / 1000;
    $('cd').textContent = left >= 3600 ? `${Math.floor(left / 3600)}h ${Math.floor(left % 3600 / 60)}m`
      : left >= 60 ? `${Math.floor(left / 60)}m ${Math.floor(left % 60)}s` : `${left.toFixed(1)}s`;
  }
  $('dot').classList.toggle('live', Date.now() - lastOk < 3000);
}, 100);

