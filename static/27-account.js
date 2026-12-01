/* ---------------- Account switcher: demo <-> real (MT5 logs in with the password saved in the terminal) ---------------- */
let acctArm = null;
function acctBadge() {                                         // the toolbar button always shows which account is live
  const b = $('acctbtn'); if (!b) return;
  if (!ACC || !ACC.login) { b.textContent = 'Account'; b.style.background = ''; b.style.color = ''; return; }
  const real = ACC.kind === 'real';
  b.textContent = (real ? 'REAL ' : 'DEMO ') + ACC.login; b.style.background = real ? '#ef5350' : '#26a69a'; b.style.color = '#fff';
}
async function acctRender() {
  let j; try { j = await (await fetch('/api/accounts')).json(); } catch (e) { $('ac_cur').textContent = 'Could not reach the chart server.'; return; }
  const cur = j.current, esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  $('ac_cur').innerHTML = cur ? `Connected: <b style="color:${cur.kind === 'real' ? '#ef5350' : '#26a69a'}">${cur.kind === 'real' ? 'REAL' : 'DEMO'}</b> account <b>${cur.login}</b> on ${esc(cur.server)}<br>Balance ${cur.balance.toFixed(2)} ${esc(cur.currency)} &middot; Equity ${cur.equity.toFixed(2)}` +
    ((ACC && ACC.all && ACC.all.length) ? `<br><span style="color:var(--muted)">${ACC.all.length} open trade${ACC.all.length > 1 ? 's' : ''} on this account (they stay open if you switch)</span>` : '') : 'No account connected.';
  const others = (j.saved || []).filter(a => !(cur && +a.login === cur.login && a.server === cur.server));
  $('ac_list').innerHTML = others.length ? others.map(a => {
    const real = a.kind === 'real', armed = acctArm === a.login + '|' + a.server;
    return `<div style="display:flex;gap:6px;align-items:center;margin:3px 0"><span style="flex:1"><b style="color:${real ? '#ef5350' : '#26a69a'}">${real ? 'REAL' : 'DEMO'}</b> ${a.login} <span style="color:var(--muted)">${esc(a.server)}</span></span>` +
      `<button class="tool" data-sw="${a.login}|${esc(a.server)}" style="${armed ? 'background:#ef5350;color:#fff' : ''}">${armed ? 'Confirm: switch to REAL' : 'Switch'}</button>` +
      `<button class="tool" data-rm="${a.login}|${esc(a.server)}" title="Remove from this list" style="padding:4px 6px">&times;</button></div>`;
  }).join('') : '<div style="color:var(--muted)">No other account saved yet. Log into your other account once in MT5 (with Save password ticked) or add it below.</div>';
  $('ac_list').querySelectorAll('[data-sw]').forEach(el => el.onclick = () => acctSwitch(el.dataset.sw, others));
  $('ac_list').querySelectorAll('[data-rm]').forEach(el => el.onclick = async () => { const [l, sv] = el.dataset.rm.split('|'); const r = await postJSON('/api/acctremove', { login: +l, server: sv }); $('ac_msg').innerHTML = r.error ? `<span style="color:#ef5350">${r.error}</span>` : ''; acctRender(); });
}
async function acctSwitch(key, list) {
  const [l, sv] = key.split('|'), a = list.find(x => +x.login === +l && x.server === sv); if (!a) return;
  if (a.kind === 'real' && acctArm !== key) { acctArm = key; acctRender(); clearTimeout(acctSwitch.t); acctSwitch.t = setTimeout(() => { acctArm = null; if ($('acctpop').style.display === 'block') acctRender(); }, 6000); return; }
  acctArm = null; $('ac_msg').innerHTML = '<span style="color:var(--muted)">Switching... (MT5 is logging in)</span>';
  const r = await postJSON('/api/acctswitch', { login: +l, server: sv });
  if (r.error) { $('ac_msg').innerHTML = `<span style="color:#ef5350">${r.error}</span>`; acctRender(); return; }
  $('ac_msg').innerHTML = '<span style="color:#26a69a">Switched. Reloading the chart...</span>'; setTimeout(() => location.reload(), 400);
}
$('acctbtn').onclick = e => {
  e.stopPropagation(); const p = $('acctpop');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('acctbtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 420)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  acctArm = null; $('ac_msg').innerHTML = ''; acctRender(); p.style.display = 'block';
};
document.addEventListener('mousedown', e => { if (!$('acctpop').contains(e.target) && !$('acctbtn').contains(e.target)) $('acctpop').style.display = 'none'; });
$('ac_add').onclick = async () => {
  const r = await postJSON('/api/acctadd', { login: $('ac_login').value.trim(), server: $('ac_server').value.trim(), kind: $('ac_kind').value });
  $('ac_msg').innerHTML = r.error ? `<span style="color:#ef5350">${r.error}</span>` : '<span style="color:#26a69a">Added.</span>'; if (!r.error) { $('ac_login').value = ''; $('ac_server').value = ''; } acctRender();
};
setInterval(acctBadge, 1000);

