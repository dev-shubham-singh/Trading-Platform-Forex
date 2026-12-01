/* ---------------- scanner: which symbols have price below / above an SMMA for N candles ---------------- */
$('symtab_scan').onclick = () => { scanTab = true; watchTab = false; store.set('gc_scantab', true); symSel = 0; favUI(); renderSymbols(); $('symq').focus(); };
const wlHas = n => WL.some(l => l.items.some(x => x.name === n));
function wlAdd(l, items) { let k = 0; items.forEach(it => { if (!l.items.some(x => x.name === it.name)) { l.items.push({ name: it.name, desc: it.desc || '', note: it.note || '' }); k++; } }); return k; }
function wlMenu(anchor, items, done) {                // small menu: pick the watchlist for these symbols (or make a new one)
  const m = $('wlmenu'), esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const one = items.length === 1 ? items[0].name : '';
  const lists = WL.slice().sort((a, b) => (a.id === wlLast ? -1 : b.id === wlLast ? 1 : 0));
  m.innerHTML = `<div class="hd">${one ? 'Save ' + esc(one) + ' to' : 'Save ' + items.length + ' symbols to'}</div>` +
    lists.map(l => { const has = one && l.items.some(x => x.name === one); return `<div data-id="${l.id}"><span style="flex:1">${esc(l.name)}</span><small style="color:var(--muted)">${l.items.length}</small>${has ? '<b style="color:#26a69a" title="Already in this list. Click to remove it.">&#10003;</b>' : ''}</div>`; }).join('') +
    '<div data-new="1" style="color:#2962ff"><b>+ New watchlist...</b></div>';
  const r = anchor.getBoundingClientRect();
  m.style.display = 'block'; m.style.left = Math.max(8, Math.min(r.left - 150, innerWidth - 310)) + 'px'; m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
  m.onclick = e => {
    const d = e.target.closest('div[data-id], div[data-new]'); if (!d) return;
    let l;
    if (d.dataset.new) {
      const n = prompt('Name of the new watchlist (e.g. "Tomorrow"):', ''); if (n === null || !n.trim()) return;
      l = WL.find(x => x.name.toLowerCase() === n.trim().toLowerCase());
      if (!l) { l = { id: String(Date.now()), name: n.trim().slice(0, 40), items: [] }; WL.push(l); }
    } else l = WL.find(x => x.id === d.dataset.id);
    if (!l) return;
    if (one && l.items.some(x => x.name === one) && !d.dataset.new) l.items = l.items.filter(x => x.name !== one); else wlAdd(l, items);
    wlLast = l.id; store.set('gc_wllast', wlLast); wlSave(); m.style.display = 'none'; if (done) done();
  };
}
document.addEventListener('mousedown', e => { const m = $('wlmenu'); if (m && !m.contains(e.target) && !e.target.classList.contains('wladd') && !e.target.classList.contains('wladdall')) m.style.display = 'none'; });
function renderWatch() {
  const q = $('symq').value.trim().toLowerCase(), hits = [], esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let html = '';
  WL.forEach(l => {
    const items = l.items.filter(x => !q || x.name.toLowerCase().includes(q) || (x.desc || '').toLowerCase().includes(q));
    html += `<div class="symhead" style="text-transform:none;display:flex;gap:8px;align-items:center"><b style="color:var(--text)">${esc(l.name)}</b><span style="flex:1">${l.items.length} symbol${l.items.length === 1 ? '' : 's'}</span><i class="wlren" data-id="${l.id}" title="Rename" style="cursor:pointer;font-style:normal">&#9998;</i><i class="wlclr" data-id="${l.id}" title="Empty this watchlist" style="cursor:pointer;font-style:normal">&#8635;</i><i class="wldel" data-id="${l.id}" title="Delete this watchlist" style="cursor:pointer;font-style:normal">&#10005;</i></div>`;
    items.forEach(x => { hits.push(x); html += `<div class="symrow" data-n="${esc(x.name)}"><b>${esc(x.name)}</b><span>${esc(x.desc || '')}</span><em style="margin-left:auto;font-style:normal;font-size:12px;color:var(--muted)">${esc(x.note || '')}</em><i class="wlrm" data-id="${l.id}" data-n="${esc(x.name)}" title="Remove from this watchlist" style="cursor:pointer;font-style:normal;margin-left:8px">&#10005;</i></div>`; });
    if (!items.length) html += '<div class="symhead" style="text-transform:none">Empty.</div>';
  });
  $('symlist').innerHTML = html || '<div class="symhead" style="text-transform:none">No watchlists yet. Run a scan, open Symbols &gt; Scans and press the + icon next to a result.</div>';
  $('symlist').querySelectorAll('.symrow').forEach(r => r.onclick = () => { closeSymbols(); setSymbol(r.dataset.n); });
  $('symlist').querySelectorAll('.wlrm').forEach(b => b.onclick = e => { e.stopPropagation(); const l = WL.find(x => x.id === b.dataset.id); l.items = l.items.filter(x => x.name !== b.dataset.n); wlSave(); renderWatch(); });
  $('symlist').querySelectorAll('.wldel').forEach(b => b.onclick = e => { e.stopPropagation(); const l = WL.find(x => x.id === b.dataset.id); if (confirm(`Delete the watchlist "${l.name}" (${l.items.length} symbols)?`)) { WL = WL.filter(x => x !== l); wlSave(); renderWatch(); } });
  $('symlist').querySelectorAll('.wlclr').forEach(b => b.onclick = e => { e.stopPropagation(); const l = WL.find(x => x.id === b.dataset.id); if (l.items.length && confirm(`Remove all ${l.items.length} symbols from "${l.name}"?`)) { l.items = []; wlSave(); renderWatch(); } });
  $('symlist').querySelectorAll('.wlren').forEach(b => b.onclick = e => { e.stopPropagation(); const l = WL.find(x => x.id === b.dataset.id), n = prompt('New name:', l.name); if (n && n.trim()) { l.name = n.trim().slice(0, 40); wlSave(); renderWatch(); } });
  return hits;
}
$('symtab_wl').onclick = () => { watchTab = true; scanTab = false; symSel = 0; favUI(); renderSymbols(); $('symq').focus(); };
function renderScans() {
  const q = $('symq').value.trim().toLowerCase(), hits = [];
  let html = '';
  SCANS.forEach(sc => {
    const items = sc.items.filter(x => !q || x.name.toLowerCase().includes(q) || (x.desc || '').toLowerCase().includes(q));
    html += `<div class="symhead" style="text-transform:none;display:flex;gap:6px;align-items:center"><b style="color:var(--text)">${sc.title}</b><span style="flex:1">${sc.detail} - ${sc.items.length} found</span><i class="wladdall" data-id="${sc.id}" title="Save all ${sc.items.length} results of this scan to a watchlist" style="cursor:pointer;font-style:normal;color:#26a69a;font-weight:600;white-space:nowrap">+ all</i><i class="scdel" data-id="${sc.id}" title="Delete this scan" style="cursor:pointer;font-style:normal">&#10005;</i></div>`;
    items.forEach(x => {
      hits.push(x);
      html += `<div class="symrow" data-n="${x.name}"><b>${x.name}</b><span>${x.desc || ''}</span>${x.note ? `<em style="margin-left:auto;font-style:normal;font-size:12px;color:${x.side === 'below' ? '#ef5350' : '#26a69a'}">${x.note}</em>` : '<em style="margin-left:auto"></em>'}<i class="wladd${wlHas(x.name) ? ' in' : ''}" data-n="${x.name}" title="Save to a watchlist">${wlHas(x.name) ? '&#10003;' : '+'}</i></div>`;
    });
    if (!items.length) html += '<div class="symhead" style="text-transform:none">No symbols matched.</div>';
  });
  $('symlist').innerHTML = html || '<div class="symhead" style="text-transform:none">No scans yet. Press the Scan button in the toolbar and run one.</div>';
  $('symlist').querySelectorAll('.symrow').forEach(r => r.onclick = () => { closeSymbols(); setSymbol(r.dataset.n); });
  $('symlist').querySelectorAll('.wladd').forEach(b => b.onclick = e => {
    e.stopPropagation(); const n = b.dataset.n, it = hits.find(x => x.name === n); wlMenu(b, [it || { name: n }], () => renderScans());
  });
  $('symlist').querySelectorAll('.wladdall').forEach(b => b.onclick = e => {
    e.stopPropagation(); const sc = SCANS.find(x => x.id === b.dataset.id); if (sc) wlMenu(b, sc.items, () => renderScans());
  });
  $('symlist').querySelectorAll('.scdel').forEach(b => b.onclick = e => {
    e.stopPropagation(); SCANS = SCANS.filter(x => x.id !== b.dataset.id); store.set('gc_scans', SCANS); favUI(); renderScans();
  });
  return hits;
}
const SCAN = Object.assign({ src: 'fav', tf: '', len: 50, side: 'below', n: 3, ha: 'ha', whole: 'close', form: false, max: 0 }, store.get('gc_scancfg', {}));
/* settings of the Push-count scan (same parameters as the indicator, so what you see on the chart is what is scanned) */
const SPF = [
  ['pIv', 'Bias candles', 'text', null, 'Higher timeframe whose candle colours give the bias (5m, 15m, 1h, 4h, 1d). Empty = no bias filter.'],
  ['pN', 'Last N same colour', 'number', null, 'How many of the last candles of that timeframe must be green (buy) / red (sell). 0 = no bias filter.', 0],
  ['pStyle', 'Colours from', 'select', [['ha', 'Heikin Ashi'], ['real', 'Normal candles']]],
  ['side', 'Side', 'select', [['both', 'Both'], ['long', 'Buy (HH / HL)'], ['short', 'Sell (LL / LH)']]],
  ['smLen', 'SMMA length', 'number'],
  ['sIv', 'SMMA timeframe', 'text', null, 'e.g. 15s on a 1s chart. Empty = the scan timeframe itself.'],
  ['smSrc', 'SMMA from', 'select', [['ha', 'Heikin Ashi'], ['real', 'Real close']]],
  ['smLive', 'SMMA value', 'select', [['closed', 'Closed candle'], ['live', 'Live']]],
  ['mode', 'Swing mode', 'select', [['candle', 'Candle swing (last red / green candle)'], ['pivot', 'Pivot swing (old)']], 'Candle swing: the swing is the last red candle (sell) / green candle (buy) before the retrace; its break = LL1 / HH1, the next = 2 ... The count restarts when a candle touches the SMMA.'],
  ['stTf', 'Swing candles of', 'text', null, 'Timeframe of the candles that make and break the swings, e.g. 15s. Empty = the scan timeframe itself.'],
  ['stStyle', 'Swing candles as', 'select', [['ha', 'Heikin Ashi'], ['real', 'Normal candles']]],
  ['touch', 'Touch SMMA by', 'select', [['wick', 'Wick'], ['close', 'Close']], 'Restart the count when a candle touches the SMMA with its wick, or only when it closes through it.'],
  ['rtMin', 'Retrace at least', 'number', null, 'Candles of the opposite colour that make a retrace (1 = one green candle is enough).'],
  ['sw', 'Swing size (pivot mode)', 'number', null, 'Candles on each side that make a swing low (higher low)'],
  ['minBelow', 'Dip at least', 'number', null, 'Candles in a row that must close beyond the SMMA before the first push'],
  ['brk', 'Break by', 'select', [['close', 'Close'], ['wick', 'Wick']]],
  ['reqHL', 'Need HL / LH', 'check'],
  ['reset', 'Restart on', 'select', [['smma', 'SMMA cross'], ['hl', 'HL break'], ['both', 'Either'], ['none', 'Never']]],
  ['look', 'Top within (candles)', 'number', null, '0 = the whole move above the SMMA before the dip', 0],
  ['biasMode', 'Bias must hold', 'select', [['entry', 'At push 1'], ['always', 'Always']]],
  ['kMin', 'Push count at least', 'number', null, 'Show symbols whose running push count is at least this (2 = HH2 or more)'],
  ['kMax', 'and at most', 'number', null, '0 = no upper limit. Use e.g. 2 and 4 to find pushes 2 to 4 only.', 0],
  ['recent', 'Last push within', 'number', null, 'Only if the latest push happened within this many candles. 0 = any time.', 0],
  ['inZone', 'Entry zone filter', 'select', [['off', 'Off'], ['inside', 'Price is inside the latest zone'], ['near', 'Price is inside or has just left it (within the extend candles)']], 'Uses the same rectangle zones as the chart: the pullback between the broken high and the higher low.'],
  ['zoneFrom', 'Zone from push', 'number', null, 'Only zones of this push number or later count (2 = the retrace after HH1 that breaks the previous high).'],
  ['zoneExt', 'Zone valid for (candles)', 'number', null, 'How many candles after the break the zone still counts.', 0],
];
const SCANP = Object.assign({}, IND_DEFAULTS.push, { kMin: 2, kMax: 0, recent: 0, inZone: 'off' }, store.get('gc_scanp', {}));
function scanPushBuild() {
  $('sc_pushbox').innerHTML = SPF.map(([k, lab, t, opts, tip]) => {
    const id = 'sp_' + k, v = SCANP[k];
    const ctl = t === 'select' ? `<select id="${id}" style="flex:1">${opts.map(([o, n]) => `<option value="${o}"${String(v) === o ? ' selected' : ''}>${n}</option>`).join('')}</select>`
      : t === 'check' ? `<input id="${id}" type="checkbox"${v !== false ? ' checked' : ''}>`
      : t === 'number' ? `<input id="${id}" type="number" min="${SPF.find(x => x[0] === k)[5] === 0 ? 0 : 1}" step="1" value="${v}" style="width:70px">`
      : `<input id="${id}" type="text" value="${v || ''}" style="width:80px" placeholder="off">`;
    return `<div class="tpr" style="display:flex;gap:6px;align-items:center;margin:3px 0" title="${tip || ''}"><label style="width:140px;color:var(--muted)">${lab}</label>${ctl}</div>`;
  }).join('') + `<button class="tool" id="sp_copy" style="width:100%;margin-top:4px" title="Fill these boxes from the Push count indicator on your chart">Copy settings from my chart indicator</button>`;
  $('sp_copy').onclick = () => {
    const ind = inds.find(i => i.type === 'push'); if (!ind) { $('sc_msg').textContent = 'No Push count indicator on this chart yet (Indicators > Push count).'; return; }
    SPF.forEach(([k]) => { if (k in ind) SCANP[k] = ind[k]; }); scanPushBuild(); $('sc_msg').textContent = 'Copied the settings of your Push count indicator.';
  };
}
function scanPushRead() {
  let bad = '';
  SPF.forEach(([k, lab, t]) => {
    const el = $('sp_' + k); if (!el) return;
    if (t === 'check') SCANP[k] = el.checked;
    else if (t === 'number') SCANP[k] = Math.max(SPF.find(x => x[0] === k)[5] === 0 ? 0 : 1, Math.floor(+el.value) || 0);
    else if (t === 'text') {
      const v = el.value.trim();
      if (v) { const iv = parseIv(v); if (!iv || iv.kind !== 'time') bad = `${lab}: use a time like 15s, 5m, 1h or 1d.`; else SCANP[k] = iv.label; } else SCANP[k] = '';
    } else SCANP[k] = el.value;
  });
  store.set('gc_scanp', SCANP);
  return bad;
}
function scanPushHits(rows, P, tfN, form) {       // -> [{ side, note }] for the last candle used
  const res = pushCalc(rows, P, tfN), L = rows.length - 1 - (form ? 0 : 1), out = [];
  if (L < 0 || isNaN(res.smma[L])) return out;
  const px = rows[L][4];
  for (const [d, nm, side] of [[1, 'up', 'above'], [-1, 'dn', 'below']]) {
    if ((P.side === 'long' && d < 0) || (P.side === 'short' && d > 0)) continue;
    const r = res[nm], k = r.cnt[L];
    if (P.inZone && P.inZone !== 'off') {                          // entry-zone scan: latest zone of this side
      let z = null;
      for (let q = (res.zones || []).length - 1; q >= 0; q--) { const zz = res.zones[q]; if (zz.d === d && zz.k >= (P.zoneFrom || 2) && zz.i1 <= L) { z = zz; break; } }
      if (!z || L - z.i1 > (P.zoneExt || 30)) continue;
      const inside = px <= z.hi && px >= z.lo;
      if (P.inZone === 'inside' && !inside) continue;
      if (P.inZone === 'near' && !inside && !(d > 0 ? px > z.hi : px < z.lo)) continue;
      const f = v => (+v.toPrecision(7)).toString();
      out.push({ side, note: `${d > 0 ? 'BUY' : 'SELL'} zone ${d > 0 ? "HH" : "LL"}${z.k} ${f(z.lo)}-${f(z.hi)}${inside ? ' (inside)' : ''}` });
      continue;
    }
    if (!k || k < P.kMin || (P.kMax && k > P.kMax)) continue;
    if (P.recent) { let ok = false; for (let m = L; m > L - P.recent && m >= 0; m--) if (r.ev[m]) { ok = true; break; } if (!ok) continue; }
    const pd = res.pend && res.pend[nm], f = v => (+v.toPrecision(7)).toString();
    out.push({ side, note: `${d > 0 ? '▲ HH' : '▼ LL'}${k}` + (pd ? ` · next ${d > 0 ? 'H' : 'L'}${pd.k} level ${f(pd.price)}` : '') });
  }
  return out;
}
