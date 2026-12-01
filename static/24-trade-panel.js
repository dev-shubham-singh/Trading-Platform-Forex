/* ---------------- trade panel: risk-based lot size / stop loss, Buy / Sell (MT5 only) ---------------- */
// Buy / Sell opens a plan: entry, stop loss and lot size from your risk, updated with every price tick.
//   Auto lot:  you place the SL (starts beyond the last N candles, drag the red line) -> lot = risk / loss per lot
//   Fixed lot: SL = the price where your fixed lot loses exactly your risk -> moves with price; the "SL candle"
//              is the most recent candle that reached that level
// Nothing is sent until Confirm, and only with "Live orders on". The server re-checks everything on fresh prices.
const RISK = Object.assign({ mode: 'pct', pct: 5, usd: 1, lotMode: 'auto', lot: 0.01, rr: 0, slBars: 2, live: false, commMan: {} },
                           store.get('gc_risk', {}));
let ACC = null, plan = null, planCur = null, accBusy = false, accAt = 0;
function saveRisk() { store.set('gc_risk', RISK); }
