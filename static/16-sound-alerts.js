/* ---------------- Sound alerts: every alert that goes to Telegram is also spoken here (loud tone + voice, many symbols at once) ---------------- */
const SPOKEN = { XAUUSD: 'gold', XAGUSD: 'silver', BTCUSD: 'bitcoin', ETHUSD: 'ethereum', USOIL: 'US oil', UKOIL: 'UK oil', US30: 'US 30', US500: 'US 500', USTEC: 'Nasdaq', NAS100: 'Nasdaq 100', NIFTY50: 'Nifty 50', BANKNIFTY: 'Bank Nifty', FINNIFTY: 'Fin Nifty' };
function spokenSym(sym) {
  let t = String(sym).replace(/^(NSE|BSE|MCX):/, '').replace(/-(EQ|BE|INDEX|SM|BZ)$/, '');
  if (/^[A-Z0-9]{5,}m$/.test(t)) t = t.slice(0, -1);
  return SPOKEN[t] || t.replace(/([A-Z])([0-9])/g, '$1 $2');
}
function spokenPer(p) { const m = /^(\d+)([mhd])$/.exec(String(p)); return m ? `${m[1]} ${{ m: 'minute', h: 'hour', d: 'day' }[m[2]]}` : String(p); }
function sayClean(text) {
  let t = String(text).split('\n')[0].replace(/\b(?:NSE|BSE|MCX):[A-Z0-9&_-]+/g, x => spokenSym(x));
  t = t.replace(/\b([A-Z0-9]{5,})m\b/g, (x, a) => spokenSym(a + 'm')).replace(/\b(XAUUSD|XAGUSD|BTCUSD|ETHUSD|USOIL|UKOIL|US30|US500|USTEC|NAS100)\b/g, (x, a) => SPOKEN[a]);
  t = t.replace(/\b([RS])([1-8])\b/g, '$1 $2').replace(/[^\p{L}\p{N}\s.,:%+\-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return t.slice(0, 160);
}
let AUC = null, sndQ = [], sndBusy = false;
function sndCtx() { try { if (!AUC) AUC = new (window.AudioContext || window.webkitAudioContext)(); if (AUC.state === 'suspended') AUC.resume(); } catch (e) { /* no audio */ } return AUC; }
function sndUnlock() { sndCtx(); try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* no speech */ } }
['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, sndUnlock, { once: true, capture: true }));
function sndBeep() {                                          // three loud two-tone pulses
  return new Promise(res => {
    const ac = sndCtx(); if (!ac) return res();
    try {
      const v = Math.max(0.05, Math.min(1, ALC.sndVol / 100)), comp = ac.createDynamicsCompressor(), g = ac.createGain();
      g.gain.value = v; g.connect(comp); comp.connect(ac.destination);
      let t = ac.currentTime + 0.02;
      for (let i = 0; i < 3; i++) {
        [880, 1320].forEach((f, j) => { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(g); const a = t + i * 0.36 + j * 0.16; o.start(a); o.stop(a + 0.14); });
      }
      setTimeout(res, 1150);
    } catch (e) { res(); }
  });
}
function sndSpeak(text) {
  return new Promise(res => {
    try {
      const u = new SpeechSynthesisUtterance(text); u.volume = Math.max(0.05, Math.min(1, ALC.sndVol / 100)); u.rate = 0.95;
      const v = ALC.sndVoice && speechSynthesis.getVoices().find(x => x.name === ALC.sndVoice); if (v) { u.voice = v; u.lang = v.lang; }
      let done = false; const fin = () => { if (!done) { done = true; res(); } };
      u.onend = fin; u.onerror = fin; setTimeout(fin, 3500 + text.length * 120);
      speechSynthesis.speak(u);
    } catch (e) { res(); }
  });
}
function sndOn() {                                          // the newest saved setting wins, so a mute in ANY window silences every window
  try { const c = JSON.parse(localStorage.getItem('gc_alcfg') || 'null'); if (c && typeof c.snd === 'boolean') ALC.snd = c.snd; } catch (e) { /* keep ours */ }
  return !!ALC.snd;
}
function sndStop() { sndQ.length = 0; try { speechSynthesis.cancel(); } catch (e) { /* none */ } }
window.addEventListener('storage', e => {                    // another window changed the alert settings
  if (e.key !== 'gc_alcfg' || !e.newValue) return;
  try { const c = JSON.parse(e.newValue); Object.assign(ALC, c); if (!c.snd) sndStop(); sndUI(); } catch (x) { /* ignore */ }
});
async function sndRun() {
  while (sndQ.length && sndOn()) {
    const phrase = sndQ.splice(0, 6).join('. ');           // alerts that arrive together are read out in one go
    if (ALC.sndBeep) await sndBeep();
    if (ALC.sndSpeak) for (let i = 0; i < (+ALC.sndRep || 1) && sndOn(); i++) await sndSpeak(phrase);
  }
  if (!ALC.snd) sndStop();
  sndBusy = false;
}
function alSound(text, say) {
  if (!sndOn() || !alWinOpen('sound')) return;
  if (ALC.sndHidden && document.hidden) return;
  const t = say ? String(say) : sayClean(text); if (!t) return;
  sndQ.push(t); sndLast = { t: Date.now(), text: t };
  if (!sndBusy) { sndBusy = true; sndRun(); }
}
let sndLast = null;
function sndUI() { const b = $('sndbtn'); if (b) { b.innerHTML = ALC.snd ? '&#128266;' : '&#128263;'; b.style.opacity = ALC.snd ? 1 : 0.5; } }
/* One window speaks and sends: the same page open in several windows / grid tiles used to fire the same alert once per window. */
const WINID = Math.random().toString(36).slice(2);
function alLeader() {
  if (TILE) return false;                                     // grid tiles never watch alerts
  const now = Date.now(), L = store.get('gc_alleader', null);
  if (!L || now - L.t > 4000 || L.id === WINID) { store.set('gc_alleader', { id: WINID, t: now }); return true; }
  return false;
}
function alGate(text, force, go) {                            // the same alert (first line) from two windows within 20 s is sent once
  if (force) return go();
  setTimeout(() => {
    const now = Date.now(), key = String(text).split('\n')[0].trim(), m = store.get('gc_aldup', {});
    for (const k in m) if (now - m[k] > 60000) delete m[k];
    if (m[key] && now - m[key] < 20000) return;
    m[key] = now; store.set('gc_aldup', m); go();
  }, Math.random() * 350);
}
const alQ = []; let alBusy = false;
function alFire(text, opt) {
  alGate(text, opt && opt.force, () => alFire2(text, opt));
}
function alFire2(text, opt) {
  alSound(text, opt && opt.say);
  const a = { text: `${text}\n${new Date().toLocaleString()}`, shot: !(opt && opt.shot === false) && ALC.shot };
  alQ.push(a); if (!alBusy) alRun();
}
async function alRun() {
  alBusy = true;
  while (alQ.length) {
    const a = alQ.shift(); let res = '';
    try {
      if (!TG.configured || !TG.chat) res = 'not sent: Telegram is not set up (Alerts > Telegram)';
      else {
        const r = await tgPost('/api/tgsend', { text: a.text, image: a.img ? a.img : a.shot ? alShot(a.text.split('\n')[0]) : null });
        res = r.error ? 'failed: ' + r.error : 'sent';
      }
    } catch (e) { res = 'failed: ' + (e.message || e); }
    ALLOG.unshift({ t: Date.now(), text: a.text.split('\n').slice(0, 2).join(' | '), res }); ALLOG = ALLOG.slice(0, 15); store.set('gc_allog', ALLOG); alUI();
  }
  alBusy = false;
}
let alPrev = {};
function alCheck(s) {                                       // called with every live price
  if (!ALC.price || !ALS.length || s.bid == null || !alWinOpen('price')) return;
  const px = s.ask != null && isFinite(s.ask) ? (s.bid + s.ask) / 2 : s.bid, p = alPrev[symbol], now = Date.now();
  alPrev[symbol] = { px, now };
  if (!p || now - p.now > 30000) return;                    // first price, or a gap (page was asleep): no false crossing
  ALS.forEach(a => {
    if (!a.on || a.sym !== symbol) return;
    const hit = a.dir === 'above' ? p.px < a.price && px >= a.price : p.px > a.price && px <= a.price;
    if (!hit) return;
    alFire(`🔔 ${symbol} crossed ${a.dir === 'above' ? 'above' : 'below'} ${fmt(a.price)}` + (a.note ? '\n' + a.note : '') + `\nPrice now ${fmt(px)}`);
    if (a.once !== false) a.on = false;
    alSave();
  });
}
function alAdd(price, dir, note) {
  const cur = status && status.bid != null ? status.bid : raw.length ? raw[raw.length - 1][4] : price;
  ALS.push({ id: String(Date.now()) + Math.floor(Math.random() * 99), sym: symbol, price: +price, dir: dir || (price >= cur ? 'above' : 'below'), note: note || '', once: true, on: true });
  alSave();
}
const alSeen = new Set(), alArmed = new Set();
function alPush() {                                         // new push-count breaks on the newest candles
  if (!ALC.push || !raw.length) return;
  inds.forEach((ind, n) => {
    if (ind.type !== 'push' || ind.visible === false || !ind.res) return;
    const ck = `${symbol}|${tf}|${ctype}|${n}|${PUSH_KEYS.map(k => ind[k]).join(',')}`, evs = [];
    [[ind.res.up, 1], [ind.res.dn, -1]].forEach(([r, d]) => { for (let i = Math.max(0, raw.length - 300); i < raw.length; i++) { const k = r.ev[i]; if (k) evs.push({ i, k, d, key: `${ck}|${raw[i][0]}|${d}|${k}` }); } });
    if (!alArmed.has(ck)) { alArmed.add(ck); evs.forEach(e => alSeen.add(e.key)); return; }   // first look: remember what is already there
    const quiet = !alWinOpen('push');
    evs.forEach(e => {
      if (alSeen.has(e.key)) return; alSeen.add(e.key);
      if (quiet || e.k < (ALC.pushMin || 1) || e.i < raw.length - 3) return;
      alFire(`${e.d > 0 ? '🟢 BUY side' : '🔴 SELL side'}: ${e.d > 0 ? 'HH' : 'LL'}${e.k} push  -  ${symbol} ${tf}\nClose ${fmt(raw[e.i][4])}   (${label(ind)})`);
    });
  });
}
function alScan(title, found) {
  if (!ALC.scan || !found.length) return;
  alFire(`🔍 Scan finished: ${found.length} match${found.length === 1 ? '' : 'es'}  (${title})\n` + found.slice(0, 25).map(x => `${x.name}${x.note ? '  ' + x.note : ''}`).join('\n') + (found.length > 25 ? `\n... and ${found.length - 25} more` : ''), { shot: false });
}
function drawAlerts() {                                     // thin dotted line for each active price alert of this symbol
  const pw = paneW(); let any = false;
  ALS.forEach(a => {
    if (!a.on || a.sym !== symbol) return;
    const y = series.priceToCoordinate(a.price); if (y == null || y < 0 || y > paneH()) return;
    if (!any) { any = true; ctx.save(); ctx.font = '11px sans-serif'; ctx.textBaseline = 'bottom'; }
    ctx.strokeStyle = '#ffd54f'; ctx.fillStyle = '#ffd54f'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pw, y); ctx.stroke(); ctx.setLineDash([]);
    const tx = `🔔 ${fmt(a.price)}${a.note ? '  ' + a.note : ''}`, tw = ctx.measureText(tx).width + 12;
    ctx.fillStyle = 'rgba(255,213,79,.95)'; ctx.fillRect(pw - tw - 6, y - 9, tw, 18);
    ctx.fillStyle = '#000'; ctx.textBaseline = 'middle'; ctx.fillText(tx, pw - tw, y); ctx.textBaseline = 'bottom';
  });
  if (any) ctx.restore();
}
/* ---- Candle pattern alerts: watch any symbol / timeframe in the background, whatever the screen shows ----
   Each rule fetches its own candles from the server, so the chart can be on another timeframe. A new CLOSED candle that is
   a doji (upper AND lower wick both longer than the body, on Heikin Ashi or normal candles) sends an alert with a picture
   of that timeframe's chart. Rules: { id, sym, tf, ha, pat: 'doji', on } */
let ALP = store.get('gc_alpat', []);
const alpState = {};                                         // id -> { rows, lastT, busy, msg }
const alpSave = () => { store.set('gc_alpat', ALP); alUI(); };
function alpHa(rows) {
  const out = []; let po = 0, pc = 0;
  rows.forEach((r, k) => {
    const c = (r[1] + r[2] + r[3] + r[4]) / 4, o = k ? (po + pc) / 2 : (r[1] + r[4]) / 2;
    out.push({ time: r[0], open: o, close: c, high: Math.max(r[2], o, c), low: Math.min(r[3], o, c) }); po = o; pc = c;
  });
  return out;
}
const alpBars = (rows, ha) => ha ? alpHa(rows) : rows.map(r => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4] }));
function alpShot(rule, bars, markIdx, title) {               // picture of this timeframe's candles (last ~110) with the doji marked
  const div = document.createElement('div'); div.style.cssText = 'position:fixed;left:-12000px;top:0;width:1000px;height:520px';
  document.body.appendChild(div);
  let c = null;
  try {
    if (!LightweightCharts.createChart) return null;
    c = LightweightCharts.createChart(div, {
      width: 1000, height: 520, layout: { background: { type: 'solid', color: TH().bg }, textColor: TH().text, fontSize: 12 },
      grid: { vertLines: { color: TH().grid }, horzLines: { color: TH().grid } }, rightPriceScale: { borderColor: TH().border },
      timeScale: { borderColor: TH().border, timeVisible: true, secondsVisible: false, rightOffset: 4, barSpacing: 9,
        tickMarkFormatter: (t, type) => { const d = new Date(disp(t) * 1000); return type === 2 ? `${d.getUTCDate()} ${MON[d.getUTCMonth()]}` : type === 0 ? String(d.getUTCFullYear()) : type === 1 ? MON[d.getUTCMonth()] : `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; } },
      localization: { timeFormatter: t => fullTime(t) },
    });
    const s = c.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', borderVisible: false, wickUpColor: '#26a69a', wickDownColor: '#ef5350', priceLineVisible: false });
    const from = Math.max(0, bars.length - 110); s.setData(bars.slice(from));
    s.setMarkers([{ time: bars[markIdx].time, position: 'aboveBar', color: '#ffd54f', shape: 'arrowDown', text: 'doji' }]);
    c.timeScale().fitContent();
    const shot = c.takeScreenshot(), w = shot.width, h = shot.height, out = document.createElement('canvas');
    out.width = w; out.height = h; const x = out.getContext('2d'); x.drawImage(shot, 0, 0);
    const k = w / 1000, fs = Math.round(13 * k);
    x.font = `600 ${fs}px sans-serif`; x.fillStyle = 'rgba(0,0,0,.65)'; x.fillRect(0, 0, w, fs * 2.1);
    x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(title, 10 * k, fs * 1.05);
    c.remove(); return out.toDataURL('image/png').split(',')[1];
  } catch (e) { return null; } finally { try { if (c) c.remove(); } catch (z) { /* nothing */ } div.remove(); }
}
async function alpRun(rule) {
  const st = alpState[rule.id] || (alpState[rule.id] = { rows: null, lastT: null, busy: false, msg: '' });
  if (!alWinOpen('doji')) { st.lastT = null; if (!st.paused) { st.msg = 'paused: outside your active hours'; st.paused = true; alUI(); } return; }       // starts again by itself; no alerts for the quiet hours
  if (st.paused) { st.paused = false; st.msg = ''; }
  if (st.busy) return; st.busy = true;
  try {
    const iv = parseIv(rule.tf); if (!iv || iv.kind !== 'time') { st.msg = 'timeframe must be a time like 6m'; return; }
    const url = `/api/bars?symbol=${encodeURIComponent(rule.sym)}&kind=time&p=${iv.n}` + (st.rows && st.rows.length ? `&since=${st.rows[st.rows.length - 1][0]}` : '');
    const j = await fetchJ(url, 30000);
    if (j.error) { st.msg = String(j.error).slice(0, 80); return; }
    if (!st.rows) st.rows = [];
    for (const c of j.bars) {
      const last = st.rows.length ? st.rows[st.rows.length - 1][0] : -1;
      if (c[0] === last) st.rows[st.rows.length - 1] = c; else if (c[0] > last) st.rows.push(c);
    }
    if (st.rows.length > 4000) st.rows = st.rows.slice(-3000);
    st.msg = '';
    if (st.rows.length < 3) return;
    const closedIdx = st.rows.length - 2, closedT = st.rows[closedIdx][0];
    if (st.lastT == null) { st.lastT = closedT; return; }       // first look: remember, no alert for the past
    if (closedT <= st.lastT) return;
    const bars = alpBars(st.rows, rule.ha !== false);
    let first = closedIdx; while (first > 0 && st.rows[first - 1][0] > st.lastT) first--;
    st.lastT = closedT;
    for (let i = Math.max(first, closedIdx - 2); i <= closedIdx; i++) {
      if (!isDoji(bars[i])) continue;
      const b = bars[i], d = new Date(disp(b.time) * 1000), when = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
      const title = `${rule.sym} ${rule.tf} ${rule.ha !== false ? 'Heikin Ashi' : 'candle'}: doji at ${when}`;
      const img = ALC.shot ? alpShot(rule, bars, i, title) : null;
      alFireImg(`🕯 Doji: ${rule.sym}  ${rule.tf} ${rule.ha !== false ? 'Heikin Ashi' : 'normal'} candle closed (${when})\nHigh ${fmt(b.high)}  Low ${fmt(b.low)}  Open ${fmt(b.open)}  Close ${fmt(b.close)}`, img);
    }
  } catch (e) { st.msg = 'could not check: ' + (e.message || e); }
  finally { st.busy = false; alUI(); }
}
function alFireImg(text, img, say) {                         // like alFire but with a picture that is already made
  alGate(text, false, () => alFireImg2(text, img, say));
}
function alFireImg2(text, img, say) {
  alSound(text, say);
  alQ.push({ text: `${text}\n${new Date().toLocaleString()}`, shot: false, img }); if (!alBusy) alRun();
}
ticker(() => { if (!alLeader()) return; ALP.forEach(r => { if (r.on) alpRun(r); }); }, 6000);

