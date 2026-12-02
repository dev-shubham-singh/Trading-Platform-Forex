/* ---------------- Pivot touch alerts ----------------
   Rules: symbol + pivot period + the levels to watch. Levels come from the symbol's real candles (1 minute, or 1 hour for periods of 4h
   or more) with the chosen pivot formula, so they match the pivots on the chart. Price is polled every few seconds for every symbol
   in an active rule. A level counts as touched when price comes within the tolerance or crosses it between two looks. */
let ALZ = store.get('gc_alz', []);
ALZ.forEach(a => { if (a.unit === 'pct' && a.tol === 0.03) { a.tol = 0; a.unit = 'abs'; } });          // the old default (0.03 % = about 1 dollar on gold) was too loose
const ALZFIRED = store.get('gc_alzfired', {});
const alzState = {}, ZPIV = {}, ZQ = {}, ZMEMO = {};
const alzSave = () => { store.set('gc_alz', ALZ); store.set('gc_alzfired', ALZFIRED); alUI(); };
const zFmt = v => String(+Number(v).toPrecision(8));
async function zQuote(sym) {
  const q = ZQ[sym] || (ZQ[sym] = { status: null, at: 0, busy: false, err: '' });
  if (q.busy) return q; q.busy = true;
  try {
    const j = await fetchJ(`/api/bars?symbol=${encodeURIComponent(sym)}&kind=time&p=60&since=9999999999`, 15000);
    if (j.error) q.err = String(j.error).slice(0, 80); else { q.err = ''; q.status = j.status; q.at = Date.now(); }
  } catch (e) { q.err = 'no answer from the server'; }
  q.busy = false; return q;
}
async function zPivRows(sym, T) {
  const base = T >= 14400 ? 3600 : 60, key = sym + '|' + base, e = ZPIV[key] || (ZPIV[key] = { rows: null, at: 0, busy: false, err: '', ver: 0 });
  if (e.busy || Date.now() - e.at < (e.rows ? 30000 : 8000)) return e;
  e.busy = true; e.at = Date.now();
  try {
    const j = await fetchJ(`/api/bars?symbol=${encodeURIComponent(sym)}&kind=time&p=${base}` + (e.rows && e.rows.length ? `&since=${e.rows[e.rows.length - 1][0]}` : ''), 60000);
    if (j.error || !j.bars) e.err = String(j.error || 'no candles').slice(0, 80);
    else {
      e.err = ''; if (!e.rows) e.rows = [];
      for (const c of j.bars) { const l = e.rows.length ? e.rows[e.rows.length - 1][0] : -1; if (c[0] === l) e.rows[e.rows.length - 1] = c; else if (c[0] > l) e.rows.push(c); }
      if (e.rows.length > 30000) e.rows = e.rows.slice(-25000);
      e.ver++;
    }
  } catch (x) { e.err = 'no answer from the server'; }
  e.busy = false; return e;
}
function alzShot(rule, rows, lv, hits, price, title) {          // picture: candles of the chosen timeframe with the watched levels, the touched ones bold
  const div = document.createElement('div'); div.style.cssText = 'position:fixed;left:-12000px;top:0;width:1000px;height:540px';
  document.body.appendChild(div);
  let c = null;
  try {
    if (!LightweightCharts.createChart) return null;
    c = LightweightCharts.createChart(div, {
      width: 1000, height: 540, layout: { background: { type: 'solid', color: TH().bg }, textColor: TH().text, fontSize: 12 },
      grid: { vertLines: { color: TH().grid }, horzLines: { color: TH().grid } }, rightPriceScale: { borderColor: TH().border },
      timeScale: { borderColor: TH().border, timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 9,
        tickMarkFormatter: (t, type) => { const d = new Date(disp(t) * 1000); return type === 2 ? `${d.getUTCDate()} ${MON[d.getUTCMonth()]}` : type === 0 ? String(d.getUTCFullYear()) : type === 1 ? MON[d.getUTCMonth()] : `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; } },
      localization: { timeFormatter: t => fullTime(t) },
    });
    const bars = rows.map(r => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] })).slice(-110);
    const s = c.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', borderVisible: false, wickUpColor: '#26a69a', wickDownColor: '#ef5350', priceLineVisible: false });
    s.setData(bars);
    const lo = Math.min(...bars.map(b => b.low), price), hi = Math.max(...bars.map(b => b.high), price);
    const span = hi - lo || 1, show = Object.entries(lv).filter(([n, v]) => hits.includes(n) || rule.levels.includes(n) || n === 'P').filter(([n, v]) => hits.includes(n) || (v > lo - span * 0.6 && v < hi + span * 0.6));
    let mn = lo, mx = hi;
    show.forEach(([n, v]) => { if (hits.includes(n)) { mn = Math.min(mn, v); mx = Math.max(mx, v); } });
    s.applyOptions({ autoscaleInfoProvider: orig => { const r = orig(); const a = Math.min(mn, r ? r.priceRange.minValue : mn), b = Math.max(mx, r ? r.priceRange.maxValue : mx), pad = (b - a) * 0.08; return { priceRange: { minValue: a - pad, maxValue: b + pad } }; } });
    show.forEach(([n, v]) => { const hit = hits.includes(n); s.createPriceLine({ price: v, color: hit ? '#ffd54f' : n === 'P' ? '#f7c948' : n[0] === 'R' ? '#ef5350' : '#26a69a', lineWidth: hit ? 3 : 1, lineStyle: hit ? 0 : 2, axisLabelVisible: true, title: n + (hit ? ' TOUCHED' : '') }); });
    s.setMarkers([{ time: bars[bars.length - 1].time, position: 'aboveBar', color: '#ffd54f', shape: 'arrowDown', text: zFmt(price) }]);
    c.timeScale().fitContent();
    const shot = c.takeScreenshot(), w = shot.width, h = shot.height, out = document.createElement('canvas');
    out.width = w; out.height = h; const x = out.getContext('2d'); x.drawImage(shot, 0, 0);
    const k = w / 1000, fs = Math.round(13 * k);
    x.font = `600 ${fs}px sans-serif`; x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(0, 0, w, fs * 2.1);
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(title.slice(0, 150), 10 * k, fs * 1.05);
    c.remove(); return out.toDataURL('image/png').split(',')[1];
  } catch (e) { return null; } finally { try { if (c) c.remove(); } catch (z) { /* nothing */ } div.remove(); }
}
async function alzFire(rule, cur, m, hits, price, prev) {
  const iv = parseIv(rule.shot || '1m'), sv = iv && iv.kind === 'time' ? iv : parseIv('1m');
  let rows = null;
  if (ALC.shot) { try { const j = await fetchJ(`/api/bars?symbol=${encodeURIComponent(rule.sym)}&kind=time&p=${sv.n}`, 30000); if (j.bars && j.bars.length) rows = j.bars; } catch (e) { /* alert goes without a picture */ } }
  const names = hits.join(' + '), side = prev == null ? '' : prev < m[hits[0]] ? ' from below' : ' from above';
  const title = `${rule.sym}  ${names} touched${side}  price ${zFmt(price)}  (${rule.per} ${PIVOT_TYPES[rule.ptype] || ''} pivots)`;
  const img = rows ? alzShot(rule, rows, m, hits, price, title) : null;
  const lvl = ['R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3'].filter(n => m[n] != null).map(n => `${n} ${zFmt(m[n])}`).join('  ');
  alFireImg(`📍 Pivot touch: ${rule.sym}  ${names}${side}\nPrice ${zFmt(price)}  |  ${rule.per} ${PIVOT_TYPES[rule.ptype] || ''} pivots\n${hits.map(n => `${n} = ${zFmt(m[n])} (${zFmt(Math.abs(price - m[n]))} away)`).join('  ')}\n${lvl}`, img, `${spokenSym(rule.sym)}, ${hits.map(n => n.replace(/([RS])(\d)/, '$1 $2')).join(' and ')} touched${side}, ${spokenPer(rule.per)} pivot`);
}
async function alzCheck(r) {
  const st = alzState[r.id] || (alzState[r.id] = { prev: null, first: true, msg: '' });
  const iv = parseIv(r.per); if (!iv || iv.kind !== 'time') { st.msg = 'pivot period must be a time like 1h'; return; }
  const q = ZQ[r.sym]; if (!q || !q.status || q.status.bid == null) { st.msg = q && q.err ? q.err : 'waiting for a price'; return; }
  const e = await zPivRows(r.sym, iv.n); if (!e.rows || e.rows.length < 3) { st.msg = e.err || 'loading candles...'; return; }
  const mk = [e.ver, e.rows.length, iv.n, r.ptype].join('|'), key = r.id;
  if (!ZMEMO[key] || ZMEMO[key].mk !== mk) { const per = pivotCalc(e.rows, iv.n, r.ptype, 8, anchor); ZMEMO[key] = { mk, per }; }
  const per = ZMEMO[key].per, cur = per[per.length - 1];
  if (!cur) { st.msg = 'not enough history for this pivot period'; return; }
  st.msg = '';
  if (st.per !== cur.start) { st.per = cur.start; st.prev = null; }                // the levels just moved to a new period: price did not cross anything
  const m = Object.fromEntries(cur.lv), price = q.status.bid, prev = st.prev, fired = ALZFIRED[r.id] || (ALZFIRED[r.id] = {});
  const hits = [], rep = ALC.alzOnce !== false ? 'once' : r.rep; let near = null, nd = Infinity;
  for (const name of r.levels) {
    const L = m[name]; if (L == null) continue;
    const tol = r.unit === 'abs' ? r.tol : Math.abs(L) * r.tol / 100, d = Math.abs(price - L);
    if (d < nd) { nd = d; near = `${name} ${zFmt(L)}`; }
    const hit = d <= tol || (prev != null && (prev - L) * (price - L) < 0), k = cur.start + '|' + name;
    if (hit) { if (!fired[k]) { fired[k] = Date.now(); if (!st.first) hits.push(name); } }
    else if (rep === 'again' && fired[k] && d > Math.max(tol * 3, Math.abs(L) * 0.05 / 100)) delete fired[k];
  }
  st.prev = price; st.price = zFmt(price); st.near = near; st.first = false;
  st.tip = ['R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3'].filter(n => m[n] != null).map(n => `${n} ${zFmt(m[n])}`).join('  ');
  const cut = Date.now() - 3 * 86400000; for (const k in fired) if (fired[k] < cut) delete fired[k];
  if (hits.length) { store.set('gc_alzfired', ALZFIRED); alzFire(r, cur, m, hits, price, prev); }
}
let alzBusy = false;
async function alzRun() {
  if (!alLeader()) return;
  if (alzBusy) return; const act = ALZ.filter(r => r.on); if (!act.length) return;
  alzBusy = true;
  try {
    if (!alWinOpen('pivot')) { act.forEach(r => { (alzState[r.id] || (alzState[r.id] = {})).msg = 'paused: outside your active hours'; (alzState[r.id]).prev = null; }); return; }
    await Promise.all([...new Set(act.map(r => r.sym))].map(zQuote));
    for (const r of act) { try { await alzCheck(r); } catch (e) { (alzState[r.id] || (alzState[r.id] = {})).msg = 'could not check: ' + (e.message || e); } }
  } finally { alzBusy = false; if ($('alpop').style.display === 'block') alUI(); }
}
ticker(alzRun, 1000);
function alzResolve(t) {                                     // BTCUSD -> BTCUSDm etc.: exact, then ignoring case, then a single symbol that starts with it
  const all = (symbols || []).map(x => typeof x === 'string' ? x : x.name).filter(Boolean), u = t.toLowerCase();
  if (all.includes(t)) return t;
  const ci = all.find(x => x.toLowerCase() === u); if (ci) return ci;
  const st = all.filter(x => x.toLowerCase().startsWith(u)); return st.length === 1 ? st[0] : t;
}

let alDrag = null;
const alNear = (px, py) => { const r = chartEl.getBoundingClientRect(); if (tool !== 'cursor' || px - r.left >= paneW() || py - r.top > paneH()) return null;
  return ALS.find(a => a.on && a.sym === symbol && (y => y != null && Math.abs(y - (py - r.top)) <= 5)(series.priceToCoordinate(a.price))) || null; };
$('chart').addEventListener('mousedown', e => {                 // drag an alert line to a new price (like TradingView)
  if (e.button !== 0) return; const a = alNear(e.clientX, e.clientY); if (!a) return;
  alDrag = a; e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
}, true);
window.addEventListener('mousemove', e => {
  if (alDrag) { const r = chartEl.getBoundingClientRect(), p = series.coordinateToPrice(e.clientY - r.top); if (p != null && isFinite(p)) { alDrag.price = +p.toFixed(digits); bump(); } e.stopPropagation(); return; }
  chartEl.style.cursor = alNear(e.clientX, e.clientY) ? 'ns-resize' : '';
}, true);
window.addEventListener('mouseup', () => { if (alDrag) { alDrag = null; alSave(); } }, true);
function alUI() {
  const p = $('alpop'); if (!p || p.style.display !== 'block') { $('albtn').classList.toggle('on', ALS.some(a => a.on)); return; }
  const esc = x => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const ok = TG.configured && TG.chat;
  $('al_tg').innerHTML = ok ? `<span style="color:var(--up,#26a69a)">&#9679; Connected</span> to your bot <b>@${esc(TG.bot || '?')}</b>${TG.name ? ' (chat with ' + esc(TG.name) + ')' : ''}`
    : TG.configured ? `<span style="color:#ffb74d">&#9679; Bot saved (@${esc(TG.bot || '?')}) but no chat found yet.</span> Open the bot in Telegram, press <b>Start</b>, then press <b>Find my chat</b>.`
    : '<span style="color:#ef5350">&#9679; Not set up.</span> Steps are below.';
  $('al_setup').style.display = TG.configured ? 'none' : '';
  $('al_find').style.display = TG.configured && !TG.chat ? '' : 'none';
  $('al_test').style.display = ok ? '' : 'none'; $('al_forget').style.display = TG.configured ? '' : 'none';
  ['price', 'push', 'scan', 'shot'].forEach(k => { $('al_' + k).checked = !!ALC[k]; });
  $('al_pmin').value = ALC.pushMin;
  $('al_win').checked = !!ALC.winOn; $('al_wfrom').value = ALC.winFrom; $('al_wto').value = ALC.winTo; $('al_wpush').checked = !!ALC.winPush; $('al_wprice').checked = !!ALC.winPrice;
  $('al_wtz').innerHTML = AL_TZ.map(([v, l]) => `<option value="${v}">${l}</option>`).join(''); $('al_wtz').value = ALC.winTz;
  $('alz_once').checked = ALC.alzOnce !== false; $('al_snd').checked = !!ALC.snd; $('al_sndvol').value = ALC.sndVol; $('al_sndv').textContent = ALC.sndVol; $('al_sndbeep').checked = !!ALC.sndBeep; $('al_sndspeak').checked = !!ALC.sndSpeak;
  $('al_sndrep').value = String(ALC.sndRep); $('al_sndhid').checked = !!ALC.sndHidden; sndUI();
  { const vs = (window.speechSynthesis ? speechSynthesis.getVoices() : []), cur = ALC.sndVoice;
    $('al_sndvoice').innerHTML = '<option value="">Default voice</option>' + vs.map(v => `<option value="${esc(v.name)}">${esc(v.name)} (${esc(v.lang)})</option>`).join(''); $('al_sndvoice').value = cur; }
  $('al_sndinfo').textContent = !window.speechSynthesis ? 'This browser cannot speak.' : !alWinOpen('sound') ? 'Quiet now: outside your active hours.' : ALC.snd ? 'Ready. Turn your laptop volume up too; this slider sets the loudness of the tone and the voice.' : 'Sound is off.';
  { const m = istMinutes(), hh = `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
    $('al_wnow').innerHTML = ALC.winOn ? `Now ${hh} (${esc((AL_TZ.find(z => z[0] === ALC.winTz) || [0, ALC.winTz])[1])}): ${alWinOpen('doji') ? '<span style="color:var(--up,#26a69a)">inside the window - doji alerts are on</span>' : '<span style="color:#ffb74d">outside the window - doji alerts are paused and start by themselves at ' + esc(ALC.winFrom) + '</span>'}` : 'Off: alerts are sent at any hour.'; }
  $('al_list').innerHTML = ALS.length ? ALS.map(a => `<div style="display:flex;gap:6px;align-items:center;margin:3px 0;opacity:${a.on ? 1 : .5}"><input type="checkbox" data-i="${a.id}" class="al_on" ${a.on ? 'checked' : ''} title="On / off"><b>${esc(a.sym)}</b><span>${a.dir === 'above' ? 'above' : 'below'} ${fmt(a.price)}</span><span style="color:var(--muted);flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(a.note || '')}</span><i class="al_x" data-i="${a.id}" style="cursor:pointer;font-style:normal" title="Delete">&#10005;</i></div>`).join('')
    : '<div style="color:var(--muted)">No price alerts yet. Right-click the price scale and choose "Add alert here", or use the box above.</div>';
  $('alp_list').innerHTML = ALP.length ? ALP.map(a => { const st = alpState[a.id] || {}; return `<div style="display:flex;gap:6px;align-items:center;margin:3px 0;opacity:${a.on ? 1 : .5}"><input type="checkbox" class="alp_on" data-i="${a.id}" ${a.on ? 'checked' : ''}><b>${esc(a.sym)}</b><span>${esc(a.tf)} ${a.ha !== false ? 'HA' : 'normal'} doji</span><span style="color:${st.msg ? '#ef5350' : 'var(--muted)'};flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${st.msg ? esc(st.msg) : st.lastT != null ? 'watching' : a.on ? 'starting...' : ''}</span><i class="alp_x" data-i="${a.id}" style="cursor:pointer;font-style:normal" title="Delete">&#10005;</i></div>`; }).join('') : '<div style="color:var(--muted)">No pattern alerts yet.</div>';
  $('alz_list').innerHTML = ALZ.length ? ALZ.map(a => { const st = alzState[a.id] || {}; return `<div style="display:flex;gap:6px;align-items:center;margin:3px 0;opacity:${a.on ? 1 : .5}"><input type="checkbox" class="alz_on" data-i="${a.id}" ${a.on ? 'checked' : ''}><b>${esc(a.sym)}</b><span>${esc(a.per)} ${esc(a.levels.join(' '))}</span><span style="color:${st.msg ? '#ef5350' : 'var(--muted)'};flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(st.tip || '')}">${st.msg ? esc(st.msg) : st.price != null ? 'price ' + st.price + (st.near ? ' &middot; nearest ' + esc(st.near) : '') : a.on ? 'starting...' : ''}</span><i class="alz_x" data-i="${a.id}" style="cursor:pointer;font-style:normal" title="Delete">&#10005;</i></div>`; }).join('') : '<div style="color:var(--muted)">No pivot touch alerts yet.</div>';
  $('al_log').innerHTML = ALLOG.length ? ALLOG.slice(0, 6).map(l => `<div style="margin:2px 0"><span style="color:var(--muted)">${new Date(l.t).toLocaleTimeString()}</span> ${esc(l.text.slice(0, 70))} <span style="color:${l.res === 'sent' ? 'var(--up,#26a69a)' : '#ef5350'}">${esc(l.res)}</span></div>`).join('') : '<div style="color:var(--muted)">Nothing sent yet.</div>';
}
$('albtn').onclick = async e => {
  e.stopPropagation(); const p = $('alpop');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('albtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 400)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  p.style.display = 'block'; if (!alzSelSym.size && !$('alz_find').value) alzFill(); if (!$('alp_sym').value) $('alp_sym').value = symbol; $('al_price_in').value = status && status.bid != null ? fmt(status.bid) : ''; alUI(); await tgStatus();
};
document.addEventListener('mousedown', e => { if (!$('alpop').contains(e.target) && !$('albtn').contains(e.target)) $('alpop').style.display = 'none'; });
const alMsg = t => { $('al_msg').textContent = t || ''; };
$('al_connect').onclick = async () => {
  alMsg('Checking the token...'); const t = $('al_token').value.trim();
  const r = await tgPost('/api/tgsetup', { token: t }).catch(e => ({ error: String(e) }));
  if (r.error) return alMsg(r.error);
  $('al_token').value = ''; TG = r; alUI(); alMsg(r.chat ? 'Connected.' : 'Token saved. Now open your bot in Telegram, press Start and press "Find my chat".');
};
$('al_find').onclick = async () => { const r = await tgPost('/api/tgchat').catch(e => ({ error: String(e) })); if (r.token) TG = r; alUI(); alMsg(r.error || 'Chat found.'); };
$('al_test').onclick = () => { alMsg('Sending a test with a screenshot...'); alFire(`✅ Test alert from your chart: ${symbol} ${tf}`, { force: true }); setTimeout(() => alMsg(''), 4000); };
$('al_forget').onclick = async () => { if (!confirm('Forget the Telegram bot on this PC? (alerts stop until you connect again)')) return; TG = await tgPost('/api/tgclear'); alUI(); alMsg('Bot forgotten.'); };
['price', 'push', 'scan', 'shot'].forEach(k => $('al_' + k).onchange = () => { ALC[k] = $('al_' + k).checked; alSave(); });
$('al_win').onchange = () => { ALC.winOn = $('al_win').checked; alSave(); };
$('al_wtz').onchange = () => { ALC.winTz = $('al_wtz').value; alSave(); };
$('alz_once').onchange = () => { ALC.alzOnce = $('alz_once').checked; alSave(); };
$('al_snd').onchange = () => { ALC.snd = $('al_snd').checked; if (ALC.snd) sndUnlock(); else sndStop(); alSave(); sndUI(); };
$('al_sndvol').oninput = () => { ALC.sndVol = +$('al_sndvol').value; $('al_sndv').textContent = ALC.sndVol; store.set('gc_alcfg', ALC); };
$('al_sndbeep').onchange = () => { ALC.sndBeep = $('al_sndbeep').checked; alSave(); };
$('al_sndspeak').onchange = () => { ALC.sndSpeak = $('al_sndspeak').checked; alSave(); };
$('al_sndrep').onchange = () => { ALC.sndRep = +$('al_sndrep').value; alSave(); };
$('al_sndhid').onchange = () => { ALC.sndHidden = $('al_sndhid').checked; alSave(); };
$('al_sndvoice').onchange = () => { ALC.sndVoice = $('al_sndvoice').value; alSave(); };
$('al_sndtest').onclick = () => { sndUnlock(); if (!ALC.snd) { tbNote('Sound is off. Turn it on to hear the test.', 'pl-dn'); return; } alSound('', `${spokenSym(symbol)}, S 1 touched, 15 minute pivot. This is a test`); };
$('sndbtn').onclick = () => { ALC.snd = !ALC.snd; if (ALC.snd) sndUnlock(); else sndStop(); alSave(); sndUI(); };
if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { if ($('alpop').style.display === 'block') alUI(); };
sndUI();
$('al_wpush').onchange = () => { ALC.winPush = $('al_wpush').checked; alSave(); };
$('al_wprice').onchange = () => { ALC.winPrice = $('al_wprice').checked; alSave(); };
['from', 'to'].forEach(k => $('al_w' + k).onchange = () => { if (/^\d\d:\d\d$/.test($('al_w' + k).value)) { ALC['win' + (k === 'from' ? 'From' : 'To')] = $('al_w' + k).value; alSave(); } });
setInterval(() => { if ($('alpop').style.display === 'block') alUI(); }, 30000);
$('al_pmin').onchange = () => { const v = Math.floor(+$('al_pmin').value); if (v >= 1) { ALC.pushMin = v; alSave(); } };
$('al_addbtn').onclick = () => {
  const v = Number($('al_price_in').value); if (!(v > 0)) return alMsg('Type the price for the alert.');
  alAdd(v, $('al_dir').value === 'auto' ? null : $('al_dir').value, $('al_note').value.trim()); $('al_note').value = ''; alMsg('Alert added.');
};
$('al_list').onclick = e => {
  const x = e.target.closest('.al_x'), o = e.target.closest('.al_on');
  if (x) { ALS = ALS.filter(a => a.id !== x.dataset.i); alSave(); }
  else if (o) { const a = ALS.find(q => q.id === o.dataset.i); if (a) { a.on = o.checked; alSave(); } }
};
$('alp_add').onclick = () => {
  const sym = ($('alp_sym').value.trim() || symbol), tfs = $('alp_tf').value.split(',').map(x => x.trim()).filter(Boolean);
  if (!tfs.length) return alMsg('Type one or more timeframes, e.g. 6m, 15m.');
  const bad = tfs.find(t => { const v = parseIv(t); return !v || v.kind !== 'time'; }); if (bad) return alMsg(`"${bad}" is not a time length (use 30s, 6m, 1h ...).`);
  tfs.forEach(t => { const v = parseIv(t); if (!ALP.some(r => r.sym === sym && r.tf === v.label && (r.ha !== false) === ($('alp_ha').value === 'ha'))) ALP.push({ id: String(Date.now()) + Math.floor(Math.random() * 99), sym, tf: v.label, ha: $('alp_ha').value === 'ha', pat: 'doji', on: true }); });
  alpSave(); alMsg(`Watching ${tfs.length} timeframe${tfs.length === 1 ? '' : 's'}.`); ALP.forEach(r => { if (r.on) alpRun(r); });
};
$('alp_list').onclick = e => {
  const x = e.target.closest('.alp_x'), o = e.target.closest('.alp_on');
  if (x) { ALP = ALP.filter(a => a.id !== x.dataset.i); delete alpState[x.dataset.i]; alpSave(); }
  else if (o) { const a = ALP.find(q => q.id === o.dataset.i); if (a) { a.on = o.checked; if (!a.on) delete alpState[a.id]; alpSave(); } }
};
{
  $('alz_type').innerHTML = Object.entries(PIVOT_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('alz_lv').innerHTML = ['R4', 'R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3', 'S4'].map(n => `<label style="display:inline-flex;gap:3px;align-items:center;cursor:pointer"><input type="checkbox" class="alz_lvc" value="${n}" ${['R1', 'R2', 'S1', 'S2'].includes(n) ? 'checked' : ''}>${n}</label>`).join('') +
    `<span style="color:var(--muted)">&nbsp;more:</span><input id="alz_more" placeholder="R5, S6..." style="width:78px" title="Other levels, up to R8 / S8, separated by commas">`;
}
const alzSelSym = new Set(), alzSelPer = new Set();
const ALZ_PERS = ['5m', '15m', '30m', '1h', '2h', '3h', '4h', '1d'];
function alzFill() {
  const q = $('alz_find').value.trim().toLowerCase(), all = (symbols || []).map(x => typeof x === 'string' ? x : x.name).filter(Boolean);
  const list = [...new Set([...alzSelSym, ...all])].filter(n => alzSelSym.has(n) || !q || n.toLowerCase().includes(q)).slice(0, 150);
  $('alz_symlist').innerHTML = list.length ? list.map(n => `<label style="display:inline-flex;gap:3px;align-items:center;cursor:pointer"><input type="checkbox" class="alz_sc" value="${n}" ${alzSelSym.has(n) ? 'checked' : ''}>${n}</label>`).join('') : '<span style="color:var(--muted)">No symbols loaded yet (open the symbol list once) or none match.</span>';
  $('alz_perlist').innerHTML = ALZ_PERS.map(p => `<label style="display:inline-flex;gap:3px;align-items:center;cursor:pointer"><input type="checkbox" class="alz_pc" value="${p}" ${alzSelPer.has(p) ? 'checked' : ''}>${p}</label>`).join('');
  $('alz_symsum').textContent = alzSelSym.size ? [...alzSelSym].join(', ') : 'none ticked';
  $('alz_persum').textContent = alzSelPer.size ? [...alzSelPer].join(', ') : 'none ticked';
}
$('alz_find').oninput = alzFill;
$('alz_symlist').onchange = e => { const c = e.target.closest('.alz_sc'); if (c) { c.checked ? alzSelSym.add(c.value) : alzSelSym.delete(c.value); $('alz_symsum').textContent = alzSelSym.size ? [...alzSelSym].join(', ') : 'none ticked'; } };
$('alz_perlist').onchange = e => { const c = e.target.closest('.alz_pc'); if (c) { c.checked ? alzSelPer.add(c.value) : alzSelPer.delete(c.value); $('alz_persum').textContent = alzSelPer.size ? [...alzSelPer].join(', ') : 'none ticked'; } };
$('alz_add').onclick = async () => {
  const syms = [...alzSelSym];
  const pers = [...new Set([...alzSelPer, ...$('alz_per').value.split(',').map(x => x.trim()).filter(Boolean)])];
  const lv = [...document.querySelectorAll('.alz_lvc:checked')].map(x => x.value);
  $('alz_more').value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean).forEach(n => { if (/^[RS][1-8]$/.test(n) && !lv.includes(n)) lv.push(n); });
  const tol = Number($('alz_tol').value), msg = t => { $('alz_msg').textContent = t; };
  if (!syms.length) return msg('Tick one or more symbols.');
  if (!pers.length) return msg('Tick one or more pivot periods.');
  const bad = pers.find(t => { const v = parseIv(t); return !v || v.kind !== 'time' || v.n < 60; }); if (bad) return msg(`"${bad}" is not a pivot period (use 15m, 1h, 4h, 1d ...).`);
  if (!lv.length) return msg('Tick at least one level.');
  if (!(tol >= 0)) return msg('Type the touch distance as a number (0 = only when price crosses the level).');
  msg('Checking the symbols...');
  const okSyms = [], notFound = [];
  for (const sy of syms) { try { const j = await fetchJ(`/api/bars?symbol=${encodeURIComponent(sy)}&kind=time&p=60&since=9999999999`, 15000); if (j.error) notFound.push(sy); else okSyms.push(sy); } catch (e) { notFound.push(sy); } }
  let n = 0;
  okSyms.forEach(sy => pers.forEach(p => {
    const per = parseIv(p).label, levels = lv.slice().sort((a, b) => (b[0] === 'R' ? 1 : 0) - (a[0] === 'R' ? 1 : 0) || a.localeCompare(b));
    const rule = { id: String(Date.now()) + Math.floor(Math.random() * 999), sym: sy, per, ptype: $('alz_type').value, levels, tol, unit: $('alz_unit').value, rep: 'again', shot: ($('alz_shot').value.trim() || '1m'), on: true };
    if (!ALZ.some(a => a.sym === sy && a.per === per && a.ptype === rule.ptype && a.levels.join() === levels.join())) { ALZ.push(rule); n++; }
  }));
  $('alz_per').value = ''; alzSelSym.clear(); alzSelPer.clear(); alzFill();
  alzSave(); msg(`Watching ${n} new rule${n === 1 ? '' : 's'} (${okSyms.length} symbol${okSyms.length === 1 ? '' : 's'} x ${pers.length} period${pers.length === 1 ? '' : 's'}).` + (notFound.length ? ` Not found: ${notFound.join(', ')}.` : ''));
  alzRun();
};
$('alz_list').onclick = e => {
  const x = e.target.closest('.alz_x'), o = e.target.closest('.alz_on');
  if (x) { ALZ = ALZ.filter(a => a.id !== x.dataset.i); delete alzState[x.dataset.i]; delete ALZFIRED[x.dataset.i]; alzSave(); }
  else if (o) { const a = ALZ.find(q => q.id === o.dataset.i); if (a) { a.on = o.checked; if (!a.on) { delete alzState[a.id]; } alzSave(); } }
};
setTimeout(tgStatus, 0);

