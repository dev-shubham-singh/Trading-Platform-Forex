/* ---------------- start ---------------- */
/* ---------------- symbol, chart type and interval controls ---------------- */
let favs = store.get('gc_favs', []), favTab = store.get('gc_favtab', false);
let scanTab = store.get('gc_scantab', false), SCANS = store.get('gc_scans', []);
let watchTab = false, WL = store.get('gc_watch', []), wlLast = store.get('gc_wllast', '');   // own watchlists: [{ id, name, items: [{ name, desc, note }] }]
const wlSave = () => { store.set('gc_watch', WL); favUI(); };
let LISTS = [], listTab = store.get('gc_listtab', ''), LDATA = {}, listTimer = 0;   // server lists (Indian chart): F&O, Nifty 50 / 100 / 500, top gainers
const isFav = n => favs.some(f => f.name === n);
function toggleFav(n, d) {
  if (isFav(n)) favs = favs.filter(f => f.name !== n); else favs.push({ name: n, desc: d || '' });
  store.set('gc_favs', favs); favUI();
}
function favUI() {
  const on = isFav(symbol);
  $('favbtn').innerHTML = on ? '&#9733;' : '&#9734;'; $('favbtn').classList.toggle('on', on);
  $('favbtn').title = on ? 'Remove from favorites' : 'Add this symbol to your favorites';
  $('symtab_fav').innerHTML = '&#9733; Favorites' + (favs.length ? ` (${favs.length})` : '');
  $('symtab_all').classList.toggle('on', !favTab && !listTab && !scanTab); $('symtab_fav').classList.toggle('on', favTab && !listTab && !scanTab); $('symtab_scan').classList.toggle('on', scanTab);
  $('symtab_scan').innerHTML = '&#128269; Scans' + (SCANS.length ? ` (${SCANS.length})` : '');
  document.querySelectorAll('#symtabs button[data-l]').forEach(b => b.classList.toggle('on', b.dataset.l === listTab && !scanTab));
  $('symtab_wl').innerHTML = '&#9776; Watchlists' + (WL.length ? ` (${WL.length})` : '');
  if (watchTab) { document.querySelectorAll('#symtabs button').forEach(b => b.classList.remove('on')); $('symtab_wl').classList.add('on'); }
  else $('symtab_wl').classList.remove('on');
}
function buildTabs() {
  $('symtabs').querySelectorAll('button[data-l]').forEach(b => b.remove());
  LISTS.forEach(l => {
    const b = document.createElement('button'); b.dataset.l = l.id; b.textContent = l.label; b.title = l.title || l.label;
    b.onclick = () => { scanTab = false; watchTab = false; store.set('gc_scantab', false); listTab = l.id; favTab = false; store.set('gc_listtab', listTab); symSel = 0; favUI(); loadList(l.id); renderSymbols(); $('symq').focus(); };
    $('symtabs').appendChild(b);
  });
  if (listTab && !LISTS.some(l => l.id === listTab)) listTab = '';
}
async function loadList(id) {
  clearTimeout(listTimer);
  try { LDATA[id] = await (await fetch('/api/list?id=' + encodeURIComponent(id))).json(); }
  catch (e) { LDATA[id] = { status: 'error', msg: 'Could not reach the chart server.', symbols: [] }; }
  if (listTab === id) renderSymbols();
  if (LDATA[id].status === 'loading' && listTab === id && $('sympop').style.display === 'block') listTimer = setTimeout(() => loadList(id), 2500);
}
let symbols = [], symSel = 0, symSearch = false, watchLabel = 'Market Watch', found = [], findQ = '', findTimer = 0;
async function setSymbol(name, fromSync) {
  if (booted && !fromSync) if (symSync) send({ type: 'symbol', symbol: name });
  remoteCross = null;
  const id = ++reqId;
  $('msg').style.display = 'flex'; $('msg').textContent = `Opening ${name}...`;
  const m = await (await fetch(`/api/meta?symbol=${encodeURIComponent(name)}`)).json();
  if (id !== reqId) return;
  if (m.error) { $('msg').textContent = m.error; return; }
  symMeta = m; digits = m.digits; symbol = m.symbol; anchor = m.anchor || 0;
  if (m.srvOffset != null && m.srvOffset !== srvOffset) { srvOffset = m.srvOffset; tzChanged(); }
  series.applyOptions({ priceFormat: { type: 'price', precision: digits, minMove: Math.pow(10, -digits) } });
  $('symname').textContent = m.symbol; $('symdesc').textContent = m.desc || ''; favUI();
  $('boxin').step = m.point;
  drawings = store.get('gc_draw_' + symbol, []); sel = null;
  if (plan) closePlan();
  if (RP.on || RP.picking) replayExit(true);
  ACC = null; setTimeout(accTick, 0);
  saveView();
  await load();
}
function renderSymbols() {
  if (watchTab) return renderWatch();
  if (scanTab) return renderScans();
  const q = $('symq').value.trim().toLowerCase();
  const LD = listTab ? (LDATA[listTab] || { status: 'loading', symbols: [] }) : null;
  const hits = LD ? LD.symbols.filter(s => !q || s.name.toLowerCase().includes(q) || (s.desc || '').toLowerCase().includes(q))
    : favTab ? favs.filter(s => !q || s.name.toLowerCase().includes(q) || (s.desc || '').toLowerCase().includes(q))
    : symSearch && q ? (findQ === q ? found : [])
    : symbols.filter(s => !q || s.name.toLowerCase().includes(q) || s.desc.toLowerCase().includes(q)).slice(0, 300);
  if (!listTab && !favTab && symSearch && q && findQ !== q) {                     // big instrument lists are searched on the server
    clearTimeout(findTimer);
    findTimer = setTimeout(async () => {
      try { const r = await (await fetch('/api/search?q=' + encodeURIComponent(q))).json(); found = r.symbols || []; }
      catch (e) { found = []; }
      findQ = q; if ($('symq').value.trim().toLowerCase() === q) renderSymbols();
    }, 150);
    $('symlist').innerHTML = '<div class="symhead">Searching...</div>';
    return hits;
  }
  symSel = Math.min(symSel, Math.max(0, hits.length - 1));
  let html = '', section = null;
  if (!listTab && !favTab && !q && favs.length) {                      // favorites pinned at the top of the full list
    html += '<div class="symhead">&#9733; Favorites</div>';
    favs.forEach(f => { html += `<div class="symrow fv" data-n="${f.name}"><b>${f.name}</b><span>${f.desc || ''}</span><i class="star on" data-s="${f.name}" title="Remove from favorites">&#9733;</i></div>`; });
  }
  if (LD) {
    const pr = LD.progress && LD.progress[1] ? ` (${LD.progress[0]} of ${LD.progress[1]})` : '';
    if (LD.status === 'loading') html += `<div class="symhead">${LD.msg || 'Loading'}${pr}...</div>`;
    else if (LD.status === 'error') html += `<div class="symhead" style="text-transform:none;color:#ef5350">${LD.msg || 'Could not load this list'}</div>`;
    else if (LD.note) html += `<div class="symhead" style="text-transform:none">${LD.note}</div>`;
  }
  hits.forEach((s, i) => {
    if (LD) { html += `<div class="symrow${i === symSel ? ' on' : ''}" data-i="${i}"><b>${s.name}</b><span>${s.desc || ''}</span>${s.note ? `<em style="margin-left:auto;font-style:normal;font-size:12px;color:${String(s.note).startsWith('-') ? '#ef5350' : '#26a69a'}">${s.note}</em>` : ''}<i class="star${isFav(s.name) ? ' on' : ''}" ${s.note ? '' : 'style="margin-left:auto"'} data-s="${s.name}" title="${isFav(s.name) ? 'Remove from' : 'Add to'} favorites">${isFav(s.name) ? '&#9733;' : '&#9734;'}</i></div>`; return; }
    if (favTab) { if (i === 0) html += ''; html += `<div class="symrow${i === symSel ? ' on' : ''}" data-i="${i}"><b>${s.name}</b><span>${s.desc || ''}</span><i class="star on" data-s="${s.name}" title="Remove from favorites">&#9733;</i></div>`; return; }
    const sec = s.mw ? watchLabel : (s.path.split('\\')[0] || 'Other');
    if (sec !== section) { html += `<div class="symhead">${sec}</div>`; section = sec; }
    html += `<div class="symrow${i === symSel ? ' on' : ''}" data-i="${i}"><b>${s.name}</b><span>${s.desc}</span><i class="star${isFav(s.name) ? ' on' : ''}" data-s="${s.name}" title="${isFav(s.name) ? "Remove from" : "Add to"} favorites">${isFav(s.name) ? '&#9733;' : '&#9734;'}</i></div>`;
  });
  $('symlist').innerHTML = html || (LD ? '' : `<div class="symhead">${favTab ? 'No favorites yet - click the star next to a symbol' : 'No matching symbols'}</div>`);
  const all = favTab ? hits : hits;
  $('symlist').querySelectorAll('.symrow').forEach(r => r.onclick = () => { closeSymbols(); setSymbol(r.dataset.n || hits[+r.dataset.i].name); });
  $('symlist').querySelectorAll('.star').forEach(st => st.onclick = e => {
    e.stopPropagation(); const n = st.dataset.s, h = hits.find(x => x.name === n) || favs.find(x => x.name === n);
    toggleFav(n, h && h.desc); const top = $('symlist').scrollTop; renderSymbols(); $('symlist').scrollTop = top;
  });
  return hits;
}
async function openSymbols() {
  const p = $('sympop'), r = $('symbtn').getBoundingClientRect();
  p.style.left = Math.max(8, r.left) + 'px'; p.style.top = (r.bottom + 6) + 'px'; p.style.display = 'block';
  $('symq').value = ''; symSel = 0;
  if (!symbols.length) {
    $('symlist').innerHTML = '<div class="symhead">Loading symbols...</div>';
    try { symbols = (await (await fetch('/api/symbols')).json()).symbols; } catch (e) { symbols = []; }
  }
  if (listTab) loadList(listTab);
  renderSymbols(); $('symq').focus();
}
function closeSymbols() { $('sympop').style.display = 'none'; }
$('favbtn').onclick = () => toggleFav(symbol, symMeta && symMeta.desc);
$('symtab_all').onclick = () => { scanTab = false; watchTab = false; store.set('gc_scantab', false); favTab = false; listTab = ''; store.set('gc_listtab', ''); store.set('gc_favtab', false); symSel = 0; favUI(); renderSymbols(); $('symq').focus(); };
$('symtab_fav').onclick = () => { scanTab = false; watchTab = false; store.set('gc_scantab', false); favTab = true; listTab = ''; store.set('gc_listtab', ''); store.set('gc_favtab', true); symSel = 0; favUI(); renderSymbols(); $('symq').focus(); };
