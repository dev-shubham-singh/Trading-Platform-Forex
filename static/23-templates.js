/* ---------------- templates: a saved set of indicators (+ chart type + timeframe) you can switch to in one click ---------------- */
let TPL = store.get('gc_templates', []), tplCur = store.get('gc_tplcur' + WK, '');
const flatInds = () => inds.map(ind => Object.fromEntries(Object.entries(ind).filter(([k, v]) => k !== 'id' && (v === null || typeof v !== 'object'))));
function tplSave() { store.set('gc_templates', TPL); setTimeout(renderQuick, 0); }
/* quick switch bar on the chart: the templates of one group as buttons, one click loads one (no need to open Templates) */
let QG = store.get('gc_qgrp', '');
function renderQuick() {
  const bar = $('tqbar'); if (!bar) return;
  const groups = [...new Set(TPL.map(t => t.g || '').filter(Boolean))]; if (TPL.some(t => !t.g)) groups.push('');
  if (TPL.length < 2 || !groups.length) { bar.style.display = 'none'; return; }
  const curT = TPL.find(t => t.name === tplCur);
  if (curT && groups.includes(curT.g || '')) QG = curT.g || ''; else if (!groups.includes(QG)) QG = groups[0];
  const items = TPL.filter(t => (t.g || '') === QG);
  const pre = (() => { const p = items.map(t => (t.name.indexOf(' - ') > 0 ? t.name.slice(0, t.name.indexOf(' - ') + 3) : '')); return items.length > 1 && p[0] && p.every(x => x === p[0]) ? p[0] : ''; })();
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  bar.innerHTML = `<button class="qg" data-q="grp" title="Group: ${esc(QG || 'No group')}. Click to show the next group (${groups.length} group${groups.length === 1 ? '' : 's'}).">\u25A4 ${esc(QG || 'Templates')}${groups.length > 1 ? ' \u25BE' : ''}</button>` +
    items.map(t => `<button data-n="${esc(t.name)}" class="${t.name === tplCur ? 'cur' : ''}" title="${esc(t.name)} \u00B7 ${esc(tplSummary(t))}">${esc(pre ? t.name.slice(pre.length) : t.name)}</button>`).join('') +
    (items.length > 1 ? `<button data-q="next" title="Load the next template of this group">\u25B6</button>` : '');
  bar.style.display = 'flex';
}
$('tqbar').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const groups = [...new Set(TPL.map(t => t.g || '').filter(Boolean))]; if (TPL.some(t => !t.g)) groups.push('');
  if (b.dataset.q === 'grp') { QG = groups[(groups.indexOf(QG) + 1) % groups.length]; store.set('gc_qgrp', QG); const f = TPL.find(t => (t.g || '') === QG); if (f && !TPL.some(t => t.name === tplCur && (t.g || '') === QG)) { renderQuickForce(); } else renderQuick(); return; }
  const items = TPL.filter(t => (t.g || '') === QG);
  if (b.dataset.q === 'next') { const k = items.findIndex(t => t.name === tplCur); applyTemplate(items[(k + 1) % items.length]); return; }
  const t = TPL.find(x => x.name === b.dataset.n); if (t) { QG = t.g || ''; store.set('gc_qgrp', QG); applyTemplate(t); }
};
function renderQuickForce() {                   // show another group's buttons although the loaded template belongs to a different group
  const keep = tplCur; tplCur = ''; renderQuick(); tplCur = keep;
  $('tqbar').querySelectorAll('button[data-n]').forEach(x => x.classList.toggle('cur', x.dataset.n === tplCur));
}
setTimeout(renderQuick, 0);
function tplSummary(t) {
  const n = t.inds.length;
  return [t.tf, t.ct ? ({ ha: 'Heikin Ashi', candle: 'Candles', line: 'Line', renko: 'Renko', kagi: 'Kagi' })[t.ct] : '', `${n} indicator${n === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
}
let TPLC = store.get('gc_tplcollapsed', {});
const tplCopyText = list => JSON.stringify({ gcTemplates: 1, templates: list });
async function tplCopy(list, what) {                          // copy to the clipboard (or show the text to copy by hand)
  const txt = tplCopyText(list);
  try { await navigator.clipboard.writeText(txt); tplMsg(`Copied ${what}. Now open the other chart (gold / India), Templates > Paste templates.`); }
  catch (e) { $('tplbox').style.display = 'block'; $('tplbox').value = txt; $('tplbox').select(); tplMsg('Select all of the text above and copy it (Ctrl+C), then paste it on the other chart.'); }
}
function renderTpl() {
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const names = [...new Set(TPL.map(t => t.g || '').filter(Boolean))];
  $('tplgroups').innerHTML = names.map(g => `<option value="${esc(g)}">`).join('');
  const order = TPL.some(t => !t.g) ? [...names, ''] : names, showHead = names.length > 0;
  const row = (t, i, ing) => `<div class="tplrow${t.name === tplCur ? ' cur' : ''}${ing ? ' ing' : ''}" data-i="${i}"><div><b>${esc(t.name)}</b><br><small>${tplSummary(t)}</small></div>
    <div class="acts"><button data-a="upd" title="Replace this template with what is on the chart now">Update</button><button data-a="cp" title="Copy just this template, then paste it on the other chart (Templates > Paste templates)">Copy</button><button data-a="grp" title="Move this template to a group">Group</button><button data-a="del" title="Delete this template">&times;</button></div></div>`;
  $('tpllist').innerHTML = TPL.length ? order.map(g => {
    const items = TPL.map((t, i) => [t, i]).filter(([t]) => (t.g || '') === g), shut = !!TPLC[g];
    const head = showHead ? `<div class="tplgrp" data-g="${esc(g)}"><span class="car">${shut ? '&#9656;' : '&#9662;'}</span><b>${g ? esc(g) : 'No group'}</b><small>${items.length}</small>` +
      (g ? `<span class="acts"><button data-ga="cp" title="Copy every template of this group for the other chart">Copy group</button><button data-ga="ren" title="Rename this group (empty name = take the templates out of the group)">Rename</button></span>` : '') + `</div>` : '';
    return head + (shut ? '' : items.map(([t, i]) => row(t, i, showHead)).join(''));
  }).join('') : '<div class="symhead" style="text-transform:none">No templates yet. Set up the chart (timeframe, indicators, pivots), type a name below and save.</div>';
  $('tpllist').querySelectorAll('.tplgrp').forEach(h => h.onclick = e => {
    const g = h.dataset.g, a = e.target.dataset.ga;
    if (a === 'cp') { const l = TPL.filter(t => (t.g || '') === g); tplCopy(l, `${l.length} template${l.length === 1 ? '' : 's'} of "${g}"`); return; }
    if (a === 'ren') {
      const n = prompt(`New name for the group "${g}" (leave empty to take its templates out of the group):`, g); if (n === null) return;
      TPL.forEach(t => { if ((t.g || '') === g) { if (n.trim()) t.g = n.trim().slice(0, 40); else delete t.g; } });
      if (TPLC[g]) { TPLC[n.trim()] = true; delete TPLC[g]; store.set('gc_tplcollapsed', TPLC); }
      tplSave(); renderTpl(); return;
    }
    TPLC[g] = !TPLC[g]; store.set('gc_tplcollapsed', TPLC); renderTpl();
  });
  $('tpllist').querySelectorAll('.tplrow').forEach(r => r.onclick = e => {
    const i = +r.dataset.i, a = e.target.dataset.a;
    if (a === 'del') { if (confirm(`Delete template "${TPL[i].name}"?`)) { TPL.splice(i, 1); tplSave(); renderTpl(); } return; }
    if (a === 'upd') { tplFromChart(TPL[i].name, TPL[i].tf != null, TPL[i].ct != null, TPL[i].g || ''); renderTpl(); return; }
    if (a === 'cp') { tplCopy([TPL[i]], `the template "${TPL[i].name}"`); return; }
    if (a === 'grp') {
      const have = [...new Set(TPL.map(t => t.g || '').filter(Boolean))];
      const n = prompt(`Group for "${TPL[i].name}"${have.length ? ` (existing: ${have.join(', ')})` : ''}.\nType a name to create or use a group; leave empty for no group:`, TPL[i].g || ''); if (n === null) return;
      if (n.trim()) TPL[i].g = n.trim().slice(0, 40); else delete TPL[i].g;
      tplSave(); renderTpl(); return;
    }
    if (a) return;
    applyTemplate(TPL[i]);
  });
}
function tplFromChart(name, withTf, withCt, group) {
  const old = TPL.find(x => x.name === name), t = { name, inds: flatInds(), vc: volCandles };
  const g = group != null ? group : old ? old.g : ''; if (g) t.g = g;
  if (withTf) t.tf = tf;
  if (withCt) t.ct = ctype;
  const i = TPL.findIndex(x => x.name === name);
  if (i >= 0) TPL[i] = t; else TPL.push(t);
  tplCur = name; store.set('gc_tplcur' + WK, tplCur); tplSave();
}
async function applyTemplate(t) {
  if (POP) closePop();
  inds.forEach(i => i.series.forEach(x => { try { chart.removeSeries(x); } catch (e) {} }));
  inds = t.inds.map(x => ({ ...(IND_DEFAULTS[x.type] || {}), ...x, id: Date.now() + Math.random(), series: [], vals: null, res: null }));
  inds.forEach(makeSeries); layoutPanes(); saveInds();
  if (t.ct && ['ha', 'candle', 'line', 'renko', 'kagi'].includes(t.ct)) { ctype = t.ct; volCandles = !!t.vc; }
  if (t.tf && parseIv(t.tf)) tf = t.tf;
  if ((ctype === 'ha' || ctype === 'candle' || ctype === 'line') && !parseIv(tf)) tf = '15s';
  tplCur = t.name; store.set('gc_tplcur' + WK, tplCur);
  lastTf = tf; saveInds();                           // the template's indicators belong to the timeframe it sets
  saveView(); closeTpl();
  await load();
  renderPanel(); legend(null); bump(); renderQuick();
}
/* Ready-made pair for 15 second execution (added once, to the group "15s execution"): the 1d / 1h-SMMA / 360d-pivot bias view and the
   1h / 5m-SMMA / 30d-pivot execution view, both scaled down by 240 (1h -> 15s): bias = 6m chart, 15s SMMA, 36h pivot;
   execution = 15s chart, 1s SMMA (length x 1.25 because 1.25s is not possible), 3h pivot. Pivots R1-R8 / S1-S8. Edit and Update them freely. */
(function seedTemplates() {
  if (store.get('gc_seed_exec15', false)) return;
  const mk = (type, o) => ({ type, src: 'ha', width: type === 'pivot' ? 1 : 2, visible: true, ...IND_DEFAULTS[type], ...o });
  const SEED = [
    { name: '15s exec - Bias (6m chart)', g: '15s execution', tf: '6m', ct: 'ha', vc: false, inds: [mk('smma', { len: 50, tf: '15s' }), mk('pivot', { iv: '36h', nlev: 8 })] },
    { name: '15s exec - Execution (15s chart)', g: '15s execution', tf: '15s', ct: 'ha', vc: false, inds: [mk('smma', { len: 63, tf: '1s' }), mk('pivot', { iv: '3h', nlev: 8 })] },
  ];
  SEED.forEach(t => { if (!TPL.some(x => x.name === t.name)) TPL.push(t); });
  tplSave(); store.set('gc_seed_exec15', true);
})();
function closeTpl() { $('tplpop').style.display = 'none'; }
$('tplbtn').onclick = e => {
  e.stopPropagation();
  const p = $('tplpop');
  if (p.style.display === 'block') { closeTpl(); return; }
  const r = $('tplbtn').getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(r.left, innerWidth - 400)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  $('tplname').value = tplCur; $('tplgroup').value = (TPL.find(t => t.name === tplCur) || {}).g || ''; renderTpl(); p.style.display = 'block';
};
$('tplgo').onclick = () => {
  const name = $('tplname').value.trim();
  if (!name) { $('tplname').focus(); return; }
  if (TPL.some(t => t.name === name) && !confirm(`A template called "${name}" exists. Replace it?`)) return;
  tplFromChart(name, $('tpl_tf').checked, $('tpl_ct').checked, $('tplgroup').value.trim().slice(0, 40)); renderTpl();
};
$('tplname').addEventListener('keydown', e => { if (e.key === 'Enter') $('tplgo').click(); });
/* move templates between the gold and India charts (each runs on its own address, so they cannot see each other's saved data) */
const tplMsg = t => { $('tplxmsg').textContent = t; };
$('tplexp').onclick = async () => {
  if (!TPL.length) { tplMsg('No templates to copy yet.'); return; }
  const txt = JSON.stringify({ gcTemplates: 1, templates: TPL });
  try { await navigator.clipboard.writeText(txt); tplMsg(`Copied ${TPL.length} template${TPL.length === 1 ? '' : 's'}. Now open the other chart, Templates > Paste templates.`); }
  catch (e) { $('tplbox').style.display = 'block'; $('tplbox').value = txt; $('tplbox').select(); tplMsg('Select all of the text above and copy it (Ctrl+C), then paste it in the other chart.'); }
};
async function tplImport(txt) {
  let d; try { d = JSON.parse(txt); } catch (e) { d = null; }
  const list = d && d.gcTemplates && Array.isArray(d.templates) ? d.templates.filter(t => t && typeof t.name === 'string' && Array.isArray(t.inds)) : null;
  if (!list || !list.length) { tplMsg('That is not a copied template list. Use Copy all templates on the other chart first.'); return; }
  let added = 0, replaced = 0, skipped = 0;
  for (const t of list) {
    const i = TPL.findIndex(x => x.name === t.name);
    if (i < 0) { TPL.push(t); added++; }
    else if (confirm(`A template called "${t.name}" is already here. Replace it with the copied one?`)) { TPL[i] = t; replaced++; }
    else skipped++;
  }
  tplSave(); renderTpl();
  $('tplbox').style.display = $('tplimpgo').style.display = 'none'; $('tplbox').value = '';
  tplMsg(`Imported: ${added} new, ${replaced} replaced${skipped ? `, ${skipped} kept as they were` : ''}.`);
}
$('tplimp').onclick = async () => {
  let txt = '';
  try { txt = await navigator.clipboard.readText(); } catch (e) {}
  if (txt && txt.includes('gcTemplates')) { tplImport(txt); return; }
  $('tplbox').style.display = $('tplimpgo').style.display = 'block'; $('tplbox').focus();
  tplMsg(txt ? 'The clipboard does not hold copied templates. Paste them below.' : 'Paste the copied templates below.');
};
$('tplimpgo').onclick = () => tplImport($('tplbox').value);
document.addEventListener('mousedown', e => { if (!$('tplpop').contains(e.target) && e.target !== $('tplbtn')) closeTpl(); });

