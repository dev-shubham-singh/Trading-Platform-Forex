/* ---------------- Telegram alerts ----------------
   The page decides when to alert (price levels, push-count signals, scan results), takes the screenshot and hands it to the
   chart server, which sends it to your Telegram bot (tg_alerts.py). It only works while the chart page is open. */
const ALC = Object.assign({ price: true, push: true, scan: true, shot: true, pushMin: 1, winOn: false, winFrom: '09:00', winTo: '23:30', winPush: true, winPrice: false, winTz: 'Asia/Kolkata', snd: true, sndVol: 100, sndSpeak: true, sndBeep: true, sndRep: 1, sndVoice: '', sndHidden: false, alzOnce: true }, store.get('gc_alcfg', {}))
if (!ALC.sndv2) { ALC.sndv2 = true; ALC.sndRep = 1; store.set('gc_alcfg', ALC); }          // the voice was set to repeat twice before;
/* Active hours in India time (IST = UTC + 5:30, whatever time zone the PC is set to). Doji alerts always follow the window;
   push-count and price alerts follow it when ticked. Outside the window nothing is sent, and the watchers start again by themselves. */
const AL_TZ = [['Asia/Kolkata', 'India (IST)'], ['local', 'This PC\'s time zone'], ['UTC', 'UTC'], ['Europe/London', 'London'], ['America/New_York', 'New York'], ['Asia/Dubai', 'Dubai'], ['Asia/Singapore', 'Singapore'], ['Asia/Tokyo', 'Tokyo'], ['Australia/Sydney', 'Sydney']];
function istMinutes() {                                       // minutes since midnight in the time zone chosen for the active hours
  try {
    if (ALC.winTz && ALC.winTz !== 'local') {
      const p = new Intl.DateTimeFormat('en-GB', { timeZone: ALC.winTz, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      return (+p.find(x => x.type === 'hour').value % 24) * 60 + +p.find(x => x.type === 'minute').value;
    }
    const d = new Date(); return d.getHours() * 60 + d.getMinutes();
  } catch (e) { const d = new Date(Date.now() + 19800000); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
}
function alWinOpen(kind) {
  if (!ALC.winOn) return true;
  if (kind === 'push' && !ALC.winPush) return true;
  if (kind === 'price' && !ALC.winPrice) return true;
  const m = t => { const [h, n] = String(t).split(':').map(Number); return (h || 0) * 60 + (n || 0); }, a = m(ALC.winFrom), b = m(ALC.winTo), now = istMinutes();
  return a === b ? true : a < b ? now >= a && now < b : now >= a || now < b;      // a window like 22:00-06:00 runs over midnight
}
let ALS = store.get('gc_alerts', []);                       // price alerts: { id, sym, price, dir: 'above' | 'below', note, once, on }
let ALLOG = store.get('gc_allog', []);                      // last alerts: { t, text, res }
let TG = { configured: false, chat: false, bot: '', token: '' };
const alSave = () => { store.set('gc_alerts', ALS); store.set('gc_alcfg', ALC); bump(); alUI(); };
async function tgStatus() { try { TG = await fetchJ('/api/tg'); } catch (e) { /* server busy */ } alUI(); }
async function tgPost(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chart-Token': TG.token || '' }, body: JSON.stringify(body || {}) });
  return r.json();
}
function alShot(title) {                                    // PNG (base64) of the chart as you see it, with a title strip; null if it cannot be made
  try {
    if (!chart.takeScreenshot) return null;
    const shot = chart.takeScreenshot(), w = shot.width, h = shot.height, out = document.createElement('canvas');
    out.width = w; out.height = h; const c = out.getContext('2d');
    c.fillStyle = TH().bg; c.fillRect(0, 0, w, h);
    [ucv, shot, cv].forEach(src => { try { c.drawImage(src, 0, 0, w, h); } catch (e) { /* layer not drawable */ } });
    const k = w / Math.max(1, chartEl.clientWidth), fs = Math.round(13 * k);
    c.font = `600 ${fs}px sans-serif`; c.fillStyle = 'rgba(0,0,0,.65)'; c.fillRect(0, 0, w, fs * 2.1);
    c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.fillText(String(title).replace(/\s*\n\s*/g, '   ').slice(0, 140), 10 * k, fs * 1.05);
    return out.toDataURL('image/png').split(',')[1];
  } catch (e) { return null; }
}
