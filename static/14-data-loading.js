/* ---------------- data loading ---------------- */
let rWick = store.get('gc_rwick', true), rWm = Number(store.get('gc_rwm', 35));
function query(since) {
  const p = kind === 'time' || kind === 'tick' ? ivN : box;
  return `/api/bars?symbol=${encodeURIComponent(symbol)}&kind=${kind}&p=${p}${kind === 'renko' && rWick ? '&wick=1&wm=' + rWm / 100 : ''}` + (since != null ? `&since=${since}` : isSecs() && secHours > 0 ? `&hours=${secHours}` : '');
}
/* Second charts: how many hours of candles to load (0 = as many as possible). Remembered PER timeframe, so two windows can differ:
   1s keeps 2 hours and 15s keeps 8 hours unless you choose otherwise. */
const SEC_DEF = { '1s': 2, '15s': 8 };
function secFor(t) { const m = store.get('gc_sechours_tf', {}); return t in m ? +m[t] : t in SEC_DEF ? SEC_DEF[t] : +store.get('gc_sechours', 12); }
let secHours = secFor(typeof tf === 'string' ? tf : '15s');
function isSecs() { return kind === 'time' && tfSec < 60; }
function syncControls() {
  const iv = parseIv(tf) || { kind: 'time', n: 15 };
  kind = ctype === 'renko' || ctype === 'kagi' ? ctype : iv.kind;
  ivN = iv.n; tfSec = kind === 'time' ? iv.n : 1;
  $('ctype').value = ctype;
  $('secwin').style.display = kind === 'time' && tfSec < 60 && ctype !== 'renko' && ctype !== 'kagi' ? '' : 'none';
  secHours = secFor(tf);
  $('secwin').value = String(secHours);
  const customs = store.get('gc_custom_iv', []);
  $('tfs').innerHTML = [...PRESETS, ...customs.filter(c => !PRESETS.includes(c))]
    .map(t => `<button data-tf="${t}" class="${t === tf && kind !== 'renko' && kind !== 'kagi' ? 'on' : ''}">${t}</button>`).join('');
  document.querySelectorAll('#tfs button').forEach(b => b.onclick = () => { tf = b.dataset.tf; saveView(); load(); });
  const rk = ctype === 'renko' || ctype === 'kagi';
  $('tfs').style.display = $('ivin').style.display = rk ? 'none' : '';
  $('boxwrap').style.display = rk ? '' : 'none';
  $('rwickwrap').style.display = ctype === 'renko' ? '' : 'none';
  $('rwick').checked = rWick; $('rwm').value = rWm; $('rwmwrap').style.display = ctype === 'renko' && rWick ? '' : 'none';
  $('boxlbl').textContent = ctype === 'renko' ? 'Brick' : 'Reversal';
  $('boxin').value = box;
  chart.applyOptions({ timeScale: { secondsVisible: kind !== 'time' || tfSec < 60 } });
  styleSeries();
  applyInvert();
}
function saveView() { store.set('gc_view' + WK, { symbol, ctype, tf, vc: volCandles }); }
const BARCACHE = new Map();                                     // last few time-chart bar sets (key = request), reused for 90 s when you switch back
let curKey = '', curKeyT = 0, loadingInds = false, loadCtl = null;
function clearIndData() {
  try { series.setMarkers([]); } catch (e) { /* none */ }
  inds.forEach(ind => (ind.series || []).forEach(s => { try { s.setData([]); } catch (e) { /* none */ } }));
  inds.forEach(ind => { ind.piv = []; ind.pivCount = 0; ind.drawT = null; });
}
const yieldUI = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
async function load() {
  if (!KEEP_IND && lastTf && lastTf !== tf) swapTfInds(lastTf, tf);
  lastTf = tf;
  if (ctype === 'renko' || ctype === 'kagi') box = store.get(`gc_box_${symbol}_${ctype}`, symMeta ? symMeta.box : box);
  syncControls();
  if (RP.on) replayPause();                        // replay: don't step while the new candles load
  const id = ++reqId;
  if (raw.length && curKey && kind === 'time') BARCACHE.set(curKey, { t: curKeyT, bars: raw, cnt: tickCnt });     // keep the chart we leave: coming back to it is instant
  while (BARCACHE.size > 3) BARCACHE.delete(BARCACHE.keys().next().value);
  loadingInds = false;
  try { if (loadCtl) loadCtl.abort(); } catch (e) { /* already done */ }       // the chart we are leaving no longer needs its answer: frees the connection and the server thread
  loadCtl = new AbortController();
  raw = []; ha = []; flowReset(); for (const k in LTF) delete LTF[k];
  clearIndData();                                                   // no lines of the old symbol / timeframe stay on screen while the new ones load
  $('msg').style.display = 'flex';
  $('msg').textContent = kind === 'time' && tfSec >= 60 && tfSec % 60 === 0 ? `Loading ${symbol} bars from ${SRC}...`
    : `Loading ${symbol} ticks... (the first time for a symbol can take a few seconds)`;
  try {
    const key = query(), hit = kind === 'time' && !RP.on && key !== curKey ? BARCACHE.get(key) : null;
    if (hit) BARCACHE.delete(key);
    const j = hit && Date.now() - hit.t < 90000 ? { bars: hit.bars, cnt: hit.cnt, status: status, cached: true } : await fetchJ(key, 90000, loadCtl.signal);
    if (id !== reqId) return;
    if (j.error) { $('msg').textContent = j.error; return; }
    curKey = key; curKeyT = Date.now();
    if (isSecs() && secHours > 0 && j.bars.length) {           // also trim here, so it works even if the server window is an older version
      const cut = j.bars[j.bars.length - 1][0] - secHours * 3600; let lo = 0, hi = j.bars.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (j.bars[m][0] < cut) lo = m + 1; else hi = m; }
      if (lo > 0) j.bars = j.bars.slice(lo);
    }
    if (RP.on) { RP.full = j.bars; raw = RP.full.slice(0, replayCount(RP.full, RP.t)); }
    else raw = j.bars;
    ha = []; tickCnt = j.cnt || 0; buildFrom(0);
    if (kind === 'renko' && rWick && j.wick !== true) tbNote('Renko wicks need the new server: close the black server window, start it again, then reload this page.', 'pl-dn');
    showBars(null);
    lastClosedCount = ha.length - 1;
    if (RP.on) rpStatus(); else if (!j.cached) setStatus(j.status);
    const n = ha.length;
    if (n) ts.setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 10 });
    $('msg').style.display = n ? 'none' : 'flex';
    hoverIdx = null; bump();
    /* The candles are on screen now. The indicators are filled in a few at a time, letting the browser draw between them, so
       the page never freezes for seconds when a symbol with a lot of history is opened. */
    loadingInds = true;
    await yieldUI(); if (id !== reqId) return;
    let t0 = performance.now();
    for (const ind of inds) {
      try { fullData(ind); } catch (e) { console.warn('indicator', ind.type, e); }
      if (performance.now() - t0 > 25) { await yieldUI(); if (id !== reqId) return; t0 = performance.now(); }
    }
    if (!(await refreshBosAsync(id))) return;
    lastClosedCount = ha.length - 1;
    loadingInds = false;
    legend(null); bump();
    setTimeout(flowTick, 50);
    if (!n) $('msg').textContent = kind === 'renko' || kind === 'kagi'
      ? `No ${ctype === 'renko' ? 'bricks' : 'columns'} yet. Price hasn't moved ${fmt(box)} in the loaded ticks; try a smaller size.`
      : SRC === 'MT5' ? 'No candles returned. Is the market open and MT5 logged in?'
      : kind === 'time' && tfSec >= 60 ? 'No candles returned for this instrument.'
      : 'No candles yet. Second, tick, Renko and Kagi charts are built from ticks this app records while the market is open. ' +
        'Keep it running during market hours (minute charts like 1m have full history now).';
  } catch (e) {
    if (id === reqId) {
      $('msg').style.display = 'flex'; $('msg').textContent = `No answer from the chart server yet - trying again... (is its window still open?)`;
      setTimeout(() => { if (id === reqId && !raw.length) load(); }, 3000);     // keep trying instead of staying empty
    }
  }
}

async function poll() {
  if (!raw.length || RP.on || loadingInds) return;                             // replay: no live candles
  if (polling && Date.now() - pollAt < 20000) return;
  polling = true; pollAt = Date.now();
  const id = reqId, since = raw[raw.length - 1][0];
  try {
    const j = await fetchJ(query(since));
    pollDiag = { n: j.bars ? j.bars.length : -1, newest: j.bars && j.bars.length ? j.bars[j.bars.length - 1][0] : null, err: j.error || '', at: Date.now() };
    if (id !== reqId || j.error || RP.on) return;
    setStatus(j.status);
    if (j.cnt != null) tickCnt = j.cnt;
    let first = -1;
    for (const c of j.bars) {
      const lastT = raw[raw.length - 1][0];
      if (c[0] === lastT) { raw[raw.length - 1] = c; if (first < 0) first = raw.length - 1; }
      else if (c[0] > lastT) { raw.push(c); if (first < 0) first = raw.length - 1; }
    }
    if (first >= 0) { applyNewBars(first); curKeyT = Date.now(); }
    staleCheck();
  } catch (e) { pollDiag.err = String((e && e.message) || e).slice(0, 120); console.warn('poll:', e); }     // server busy or restarting: next poll retries
  finally { polling = false; }
}
ticker(poll, 500);
['visibilitychange', 'focus', 'pageshow', 'online'].forEach(ev => window.addEventListener(ev, () => { if (!document.hidden) poll(); }));
/* Safety net: on a time chart the newest candle closes at the live bid. If they stay apart for 20 s the candles have stopped
   (server hiccup, sleeping tab...): say so and reload the bars, at most once every 45 s. */
let staleSince = 0, staleReload = 0, pollDiag = { n: 0, newest: null, err: '', at: 0 };
function staleCheck() {
  const b = $('stale');
  if (kind !== 'time' || !status || status.bid == null || !raw.length || RP.on) { staleSince = 0; b.style.display = 'none'; return; }
  const c = raw[raw.length - 1][4], tol = Math.max(Math.abs(status.ask - status.bid) * 3, Math.abs(c) * 1e-4);
  if (Math.abs(status.bid - c) <= tol) { staleSince = 0; b.style.display = 'none'; return; }
  if (!staleSince) staleSince = Date.now();
  if (Date.now() - staleSince < 20000) return;
  const hm = t => { const d = new Date(disp(realOf(t)) * 1000); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`; };
  b.textContent = `\u26A0 candles behind the live price - reloading   (last candle ${hm(raw[raw.length - 1][0])}; server sent ${pollDiag.n} bars${pollDiag.newest != null ? ', newest ' + hm(pollDiag.newest) : ''}${pollDiag.err ? '; problem: ' + pollDiag.err : ''})`;
  b.style.display = 'block';
  if (Date.now() - staleReload > 45000) { staleReload = Date.now(); load(); }
}
function applyNewBars(first) {                   // raw grew / changed from index `first`: update chart + indicators
  buildFrom(first);
  showBars(first);
  inds.forEach(i => tailData(i, first));
  tailPivots(first); tailHL(first);
  if (ha.length - 1 !== lastClosedCount) { lastClosedCount = ha.length - 1; refreshBos(); }
  else inds.forEach(i => { if (i.type === 'htf') htfCalc(i); });      // the forming higher candle follows every tick
  legend(null); bump();
}

// ---- time zone menu + clock ----
tzName = store.get('gc_tz', 'Asia/Kolkata');
if (!TZS.some(z => z[0] === tzName)) tzName = 'Asia/Kolkata';
$('tzsel').innerHTML = TZS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
function tzChanged() {
  const now = Date.now() / 1000;
  [...$('tzsel').options].forEach(o => {
    const off = o.value === 'exchange' ? srvOffset : tzOffset(o.value, now);
    o.textContent = `(${utcLabel(off)}) ${TZS.find(z => z[0] === o.value)[1]}`;
  });
  $('tzsel').value = tzName;
  chart.applyOptions({ localization: { timeFormatter: t => fullTime(realOf(t)) },
                       timeScale: { tickMarkFormatter: (t, type) => axisLabel(t, type) } });
  updClock();
  if (raw.length) legend(null);
  bump();
}
function updClock() {
  const off = tzNowOffset(), d = new Date(Date.now() + off * 1000);
  $('clock').textContent = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} ${utcLabel(off)}`;
}
$('tzsel').onchange = () => { tzName = $('tzsel').value; store.set('gc_tz', tzName); tzChanged(); };
setInterval(updClock, 1000);
tzChanged();

let inverted = store.get('gc_invert', false);
function applyInvert() {
  chart.applyOptions({ rightPriceScale: { invertScale: inverted } });
  $('invbtn').classList.toggle('on', inverted);
  document.title = `${symbol} ${modeLabel().replace(' · ', ' ')}${inverted ? ' (inverted)' : ''}`;
}
function toggleInvert() { inverted = !inverted; store.set('gc_invert', inverted); applyInvert(); }
$('invbtn').onclick = toggleInvert;
document.addEventListener('keydown', e => { if (e.altKey && (e.key === 'i' || e.key === 'I')) { e.preventDefault(); toggleInvert(); } });
applyInvert();
/* Right-click on the price scale (like TradingView): Invert scale / Auto / Logarithmic */
let logScale = store.get('gc_log', false);
function applyLog() { chart.applyOptions({ rightPriceScale: { mode: logScale ? 1 : 0 } }); }
applyLog();
const scMenu = document.createElement('div'); scMenu.className = 'pop'; scMenu.style.cssText = 'display:none;min-width:190px;padding:4px 0;font-size:12px';
document.body.appendChild(scMenu);
function scItem(txt, on, fn) {
  const d = document.createElement('div'); d.style.cssText = 'padding:6px 14px;cursor:pointer;display:flex;gap:8px;align-items:center;white-space:nowrap';
  d.innerHTML = `<span style="width:12px;color:var(--accent,#2962ff)">${on ? '&#10003;' : ''}</span><span>${txt}</span>`;
  d.onmouseenter = () => d.style.background = 'var(--bg)'; d.onmouseleave = () => d.style.background = '';
  d.onclick = () => { scMenu.style.display = 'none'; fn(); }; scMenu.appendChild(d);
}
$('chart').addEventListener('contextmenu', e => {
  const r = $('chart').getBoundingClientRect(), x = e.clientX - r.left;
  const onScale = x >= paneW();
  if (!onScale && (e.clientY - r.top > paneH() || tool !== 'cursor')) return;      // below the pane (time axis) or while drawing: untouched
  e.preventDefault(); scMenu.innerHTML = '';
  if (!onScale) {                                                // right-click on the chart: add / remove a price alert at that height
    const ay = e.clientY - r.top, ap = series.coordinateToPrice(ay);
    if (ap != null && isFinite(ap)) scItem(`\uD83D\uDD14 Add alert at ${fmt(ap)}`, false, () => alAdd(+ap.toFixed(digits)));
    ALS.filter(a => a.on && a.sym === symbol).forEach(a => { const y = series.priceToCoordinate(a.price); if (y != null && Math.abs(y - ay) <= 12) scItem(`Remove alert at ${fmt(a.price)}`, false, () => { ALS = ALS.filter(q => q !== a); alSave(); }); });
    scItem('Alert settings (Telegram)...', false, () => $('albtn').click());
    scMenu.style.display = 'block';
    scMenu.style.left = Math.max(4, Math.min(e.clientX, innerWidth - scMenu.offsetWidth - 4)) + 'px';
    scMenu.style.top = Math.max(4, Math.min(e.clientY, innerHeight - scMenu.offsetHeight - 4)) + 'px';
    return;
  }
  scItem('Invert scale <span style="color:var(--muted)">&nbsp;Alt+I</span>', inverted, toggleInvert);
  scItem('Auto (fit data to screen)', chart.priceScale('right').options().autoScale, () => { chart.priceScale('right').applyOptions({ autoScale: true }); bump(); });
  const ay = e.clientY - r.top, ap = series.coordinateToPrice(ay);
  if (ap != null && isFinite(ap)) scItem(`\uD83D\uDD14 Add alert at ${fmt(ap)}`, false, () => alAdd(+ap.toFixed(digits)));
  scItem('Logarithmic', logScale, () => { logScale = !logScale; store.set('gc_log', logScale); applyLog(); bump(); });
  scMenu.style.display = 'block';
  scMenu.style.left = Math.max(4, Math.min(e.clientX - scMenu.offsetWidth, innerWidth - scMenu.offsetWidth - 4)) + 'px';
  scMenu.style.top = Math.max(4, Math.min(e.clientY, innerHeight - scMenu.offsetHeight - 4)) + 'px';
}, true);
document.addEventListener('mousedown', e => { if (!scMenu.contains(e.target)) scMenu.style.display = 'none'; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') scMenu.style.display = 'none'; });
$('fit').onclick = () => ts.fitContent();
$('latest').onclick = () => ts.scrollToRealTime();

