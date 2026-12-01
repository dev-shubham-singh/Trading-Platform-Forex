/* ---------------- scan: price between two pivot levels ---------------- */
const PVLV = ['R8', 'R7', 'R6', 'R5', 'R4', 'R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];
const SCANV = Object.assign({ pvIv: '1d', pvType: 'traditional', pvMin: 0, pvPct: 15, pv2On: false, pv2Iv: '1h', pv2Type: 'traditional', pv2Min: 0, pv2Pct: 15, pvMode: 'near', pvA: 'S1', pvB: 'S2', pv2Mode: 'near', pv2A: 'S1', pv2B: 'S2' }, store.get('gc_scanpv', {}));
const PV_LEVELS = ['R8', 'R7', 'R6', 'R5', 'R4', 'R3', 'R2', 'R1', 'P', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8'];
function pvModeRows(p, row) {                   // "near a level" or "between two levels" for one pivot condition
  const lv = sel => PV_LEVELS.map(n => `<option value="${n}"${sel === n ? ' selected' : ''}>${n}</option>`).join('');
  return row('Look for price', `<select id="${p}_mode" style="flex:1"><option value="near"${SCANV[p + 'Mode'] === 'near' ? ' selected' : ''}>Near a level (percent range)</option><option value="zone"${SCANV[p + 'Mode'] === 'zone' ? ' selected' : ''}>Between two levels (a zone)</option></select>`, 'Near a level: within a percent range of any level. Between two levels: the close is inside the zone, e.g. between S1 and S2.');
}
function pvZoneRows(p, row) {
  const lv = sel => PV_LEVELS.map(n => `<option value="${n}"${sel === n ? ' selected' : ''}>${n}</option>`).join('');
  return row('Between', `<select id="${p}_a"><option value="*"${SCANV[p + 'A'] === '*' ? ' selected' : ''}>Any zone</option>${lv(SCANV[p + 'A'])}</select><span style="color:var(--muted)">and</span><select id="${p}_b">${lv(SCANV[p + 'B'])}</select>`, 'Pick two levels, e.g. S1 and S2 or R1 and R2: the symbol is listed when its last close is between them (the order does not matter). Choose Any zone to list a symbol sitting inside any zone between neighbouring levels.') +
    `<div style="color:var(--muted);margin:2px 0 4px;line-height:1.5">Lists symbols whose last close is between the two levels. With Any zone every symbol qualifies, so use it together with the AND condition below.</div>`;
}
function scanPvBuild() {
  const row = (lab, ctl, tip) => `<div class="tpr" style="display:flex;gap:6px;align-items:center;margin:3px 0" title="${tip || ''}"><label style="width:140px;color:var(--muted)">${lab}</label>${ctl}</div>`;
  $('sc_pvbox').innerHTML =
    row('Pivot period', `<input id="pv_iv" type="text" value="${SCANV.pvIv}" style="width:80px">`, 'The pivot period: 15m, 1h, 1d, 360d ... any length. The levels used are the current ones (made from the previous period). Separate from the candle Timeframe above.') +
    row('Pivot type', `<select id="pv_type" style="flex:1">${Object.entries(PIVOT_TYPES).map(([v, t]) => `<option value="${v}"${SCANV.pvType === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`) +
    pvModeRows('pv', row) + `<div id="pv_zone">${pvZoneRows('pv', row)}</div><div id="pv_near">` +
    row('More than (%)', `<input id="pv_min" type="number" step="any" min="0" value="${SCANV.pvMin}" style="width:70px">`, 'Price must be MORE than this percent away from the level. 0 = no lower limit (price right on the level counts).') +
    row('Less than (%)', `<input id="pv_pct" type="number" step="any" min="0" value="${SCANV.pvPct}" style="width:70px">`, 'Price must be LESS than this percent away from the level.') +
    `<div style="color:var(--muted);margin:4px 0;line-height:1.5">Finds symbols whose last close is between these two percents away from ANY current pivot level (P, R1-R8, S1-S8), above or below it. The percent is of the distance between that level and the next level on the same side. Examples: 0 and 15 = close to a level; 15 and 85 = away from both levels, in the middle.</div>` +
    `</div>` +
    `<label class="tpr" style="display:flex;gap:6px;align-items:center;margin:8px 0 3px;cursor:pointer" title="Optional. The symbol is listed only if BOTH conditions are true at the same time."><input type="checkbox" id="pv2_on"${SCANV.pv2On ? ' checked' : ''}> <b>AND also check another pivot period</b> (optional)</label>` +
    `<div id="pv2_box" style="display:${SCANV.pv2On ? 'block' : 'none'}">` +
    row('2nd pivot period', `<input id="pv2_iv" type="text" value="${SCANV.pv2Iv}" style="width:80px">`, 'Second pivot period, e.g. 1h when the first is 1d. Both must be true for a symbol to be listed.') +
    row('2nd pivot type', `<select id="pv2_type" style="flex:1">${Object.entries(PIVOT_TYPES).map(([v, t]) => `<option value="${v}"${SCANV.pv2Type === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`) +
    pvModeRows('pv2', row) + `<div id="pv2_zone">${pvZoneRows('pv2', row)}</div><div id="pv2_near">` +
    row('More than (%)', `<input id="pv2_min" type="number" step="any" min="0" value="${SCANV.pv2Min}" style="width:70px">`) +
    row('Less than (%)', `<input id="pv2_pct" type="number" step="any" min="0" value="${SCANV.pv2Pct}" style="width:70px">`) +
    `</div></div>` +
    `<button class="tool" id="pv_copy" style="width:100%;margin-top:4px" title="Fill the pivot period and type from the Pivots indicator on your chart">Copy period and type from my chart pivots</button>`;
  $('pv2_on').onchange = () => { $('pv2_box').style.display = $('pv2_on').checked ? 'block' : 'none'; };
  const modeUI = () => ['pv', 'pv2'].forEach(p => { const z = $(p + '_mode').value === 'zone'; $(p + '_zone').style.display = z ? 'block' : 'none'; $(p + '_near').style.display = z ? 'none' : 'block'; });
  $('pv_mode').onchange = $('pv2_mode').onchange = modeUI; modeUI();
  $('pv_copy').onclick = () => {
    const ind = inds.find(i => i.type === 'pivot'); if (!ind) { $('sc_msg').textContent = 'No Pivots indicator on this chart yet.'; return; }
    SCANV.pvIv = ind.iv; SCANV.pvType = ind.ptype; scanPvBuild(); $('sc_msg').textContent = `Copied: ${ind.iv} ${PIVOT_TYPES[ind.ptype]} pivots.`;
  };
}
function scanPvRead() {
  const iv = parseIv($('pv_iv').value.trim());
  if (!iv || iv.kind !== 'time') return 'Pivot period: use a time like 15m, 1h, 1d or 360d.';
  const zone1 = $('pv_mode').value === 'zone', pc = Number($('pv_pct').value), mn = Number($('pv_min').value);
  if (zone1) { if ($('pv_a').value !== '*' && $('pv_a').value === $('pv_b').value) return 'Pick two different levels, e.g. S1 and S2.'; }
  else {
    if (!isFinite(pc) || pc < 0 || !isFinite(mn) || mn < 0) return 'Type the percents as numbers, e.g. 0 and 15.';
    if (mn > pc) return '"More than" must not be bigger than "Less than".';
  }
  const on2 = $('pv2_on').checked, iv2 = parseIv($('pv2_iv').value.trim()), pc2 = Number($('pv2_pct').value), mn2 = Number($('pv2_min').value);
  if (on2) {
    if (!iv2 || iv2.kind !== 'time') return '2nd pivot period: use a time like 15m, 1h, 1d or 360d.';
    if ($('pv2_mode').value === 'zone') { if ($('pv2_a').value !== '*' && $('pv2_a').value === $('pv2_b').value) return '2nd condition: pick two different levels.'; }
    else {
      if (!isFinite(pc2) || pc2 < 0 || !isFinite(mn2) || mn2 < 0) return '2nd condition: type the percents as numbers.';
      if (mn2 > pc2) return '2nd condition: "More than" must not be bigger than "Less than".';
    }
  }
  Object.assign(SCANV, { pvIv: iv.label, pvType: $('pv_type').value, pvMode: $('pv_mode').value, pvA: $('pv_a').value, pvB: $('pv_b').value, pv2On: on2 });
  if (!zone1) Object.assign(SCANV, { pvMin: mn, pvPct: pc });
  if (on2) {
    Object.assign(SCANV, { pv2Iv: iv2.label, pv2Type: $('pv2_type').value, pv2Mode: $('pv2_mode').value, pv2A: $('pv2_a').value, pv2B: $('pv2_b').value });
    if ($('pv2_mode').value !== 'zone') Object.assign(SCANV, { pv2Min: mn2, pv2Pct: pc2 });
  }
  store.set('gc_scanpv', SCANV); return '';
}
function scanPivotHits(rows, P, form) {          // -> null = no pivots could be made, [] = no match, else [{ side, note }]
  const T = pushIvSec(P.pvIv), L = rows.length - 1 - (form ? 0 : 1);
  if (L < 0 || !T) return null;
  const per = pivotCalc(rows, T, P.pvType, 8, anchor), t = rows[L][5], cur = per.find(p => t >= p.start && t < p.end);
  if (!cur) return null;
  const lv = Object.entries(cur.map).filter(e => isFinite(e[1])).sort((x, y) => x[1] - y[1]), px = rows[L][4];
  if (lv.length < 2) return null;
  const f = v => (+v.toPrecision(7)).toString(), pc = P.pvPct, mn = P.pvMin || 0, hits = [];
  if (P.pvMode === 'zone') {                                      // price inside the zone between two chosen levels (or inside any zone)
    if (P.pvA === '*') {
      for (let q = 0; q + 1 < lv.length; q++) if (px >= lv[q][1] && px < lv[q + 1][1]) return [{ side: 'zone', note: `price ${f(px)} is between ${lv[q][0]} (${f(lv[q][1])}) and ${lv[q + 1][0]} (${f(lv[q + 1][1])})` }];
      return [];
    }
    const a = cur.map[P.pvA], b = cur.map[P.pvB];
    if (!isFinite(a) || !isFinite(b)) return null;                // this pivot type has no such level
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return px >= lo && px <= hi ? [{ side: 'zone', note: `price ${f(px)} is between ${P.pvA} (${f(a)}) and ${P.pvB} (${f(b)})` }] : [];
  }
  for (let q = 0; q < lv.length; q++) {
    const [n, v] = lv[q];
    if (px >= v) {                                                // price above this level: gap = up to the next level (or the one below for the top level)
      const gap = q + 1 < lv.length ? lv[q + 1][1] - v : v - lv[q - 1][1], d = (px - v) / gap * 100;
      if (d >= mn && d <= pc && (q + 1 >= lv.length || px < lv[q + 1][1])) hits.push({ d, side: 'above', n, v, m: q + 1 < lv.length ? lv[q + 1] : lv[q - 1] });
    } else {                                                      // price below this level: gap = down to the previous level (or the one above for the bottom level)
      const gap = q > 0 ? v - lv[q - 1][1] : lv[1][1] - v, d = (v - px) / gap * 100;
      if (d >= mn && d <= pc && (q === 0 || px >= lv[q - 1][1])) hits.push({ d, side: 'below', n, v, m: q > 0 ? lv[q - 1] : lv[1] });
    }
  }
  hits.sort((x, y) => x.d - y.d);
  return hits.map(h => ({ side: h.side, note: `${h.d.toFixed(0)}% ${h.side} ${h.n} of the ${h.n}-${h.m[0]} range (${f(h.v)} to ${f(h.m[1])}), price ${f(px)}` }));
}
function scanPivotAll(rows, P, form) {            // first condition, and (optional) the second one: both must be true
  const h1 = scanPivotHits(rows, P, form);
  if (!P.pv2On) return h1;
  const h2 = scanPivotHits(rows, { pvIv: P.pv2Iv, pvType: P.pv2Type, pvMin: P.pv2Min, pvPct: P.pv2Pct, pvMode: P.pv2Mode, pvA: P.pv2A, pvB: P.pv2B }, form);
  if (h1 === null || h2 === null) return null;
  if (!h1.length || !h2.length) return [];
  return h1.map(h => ({ side: h.side, note: `${P.pvIv}: ${h.note}  AND  ${P.pv2Iv}: ${h2[0].note}` }));
}
let scanAbort = false, scanRunning = false;
function scanSave() { store.set('gc_scancfg', SCAN); }
async function scanSources() {
  const out = [{ id: 'fav', label: `Favorites (${favs.length})`, get: async () => favs.slice() }];
  if (!symbols.length) { try { symbols = (await (await fetch('/api/symbols')).json()).symbols || []; } catch (e) {} }
  if (SRC === 'MT5' && symbols.length) out.push({ id: 'all', label: `All broker symbols (${symbols.length})`, get: async () => symbols.map(x => ({ name: x.name, desc: x.desc })) });
  const mw = symbols.filter(x => x.mw);
  if (mw.length) out.push({ id: 'mw', label: `${watchLabel} (${mw.length})`, get: async () => mw.map(x => ({ name: x.name, desc: x.desc })) });
  WL.forEach(l => out.push({ id: 'w:' + l.id, label: `Watchlist: ${l.name} (${l.items.length})`, get: async () => l.items.map(x => ({ name: x.name, desc: x.desc })) }));
  LISTS.forEach(l => out.push({ id: 'l:' + l.id, label: l.label, get: async () => {
    for (let t = 0; t < 60; t++) {                                  // a server list can still be loading
      const d = await (await fetch('/api/list?id=' + encodeURIComponent(l.id))).json();
      if (d.status !== 'loading') return d.symbols || [];
      $('sc_msg').textContent = `Loading the ${l.label} list...`; await new Promise(r => setTimeout(r, 2000));
    }
    return [];
  } }));
  return out;
}
function scanHA(rows) {                                             // Heikin Ashi, same maths as the chart
  const o = [], h = [], l = [], c = [];
  for (let k = 0; k < rows.length; k++) {
    const [, ro, rh, rl, rc] = rows[k], hc = (ro + rh + rl + rc) / 4, ho = k ? (o[k - 1] + c[k - 1]) / 2 : (ro + rc) / 2;
    o.push(ho); c.push(hc); h.push(Math.max(rh, ho, hc)); l.push(Math.min(rl, ho, hc));
  }
  return { h, l, c };
}
function scanCheck(rows, cfg) {                                     // -> { below: run, above: run } (candles in a row, counted back from the last one used)
  const cd = cfg.ha === 'ha' ? scanHA(rows) : { h: rows.map(r => r[2]), l: rows.map(r => r[3]), c: rows.map(r => r[4]) };
  const sm = smma(cd.c, cfg.len), last = rows.length - 1 - (cfg.form ? 0 : 1);
  const run = side => {
    let k = last, n = 0;
    while (k >= 0 && !isNaN(sm[k])) {
      const v = side === 'below' ? (cfg.whole === 'whole' ? cd.h[k] : cd.c[k]) < sm[k] : (cfg.whole === 'whole' ? cd.l[k] : cd.c[k]) > sm[k];
      if (!v) break; n++; k--;
    }
    return n;
  };
  return { below: run('below'), above: run('above'), have: last >= 0 && !isNaN(sm[last]) };
}
async function scanRunNow() {
  if (scanRunning) return;
  const iv = parseIv($('sc_tf').value.trim());
  if (!iv || iv.kind !== 'time') { $('sc_msg').textContent = 'Type a time frame like 1s, 15s, 5m, 1h or 1d.'; return; }
  SCAN.tf = $('sc_tf').value.trim(); SCAN.len = Math.max(1, Math.floor(+$('sc_len').value) || 50); SCAN.n = Math.max(1, Math.floor(+$('sc_n').value) || 1); SCAN.max = Math.max(0, Math.floor(+$('sc_max').value) || 0);
  if ($('sc_type').value === 'smma' && SCAN.max && SCAN.max < SCAN.n) { $('sc_msg').textContent = '"No more than" must be at least as big as "For at least".'; return; }
  SCAN.type = $('sc_type').value;
  if (SCAN.type === 'pivot') { const bad = scanPvRead(); if (bad) { $('sc_msg').textContent = bad; return; } }
  if (SCAN.type === 'push') { const bad = scanPushRead(); if (bad) { $('sc_msg').textContent = bad; return; } if (SCANP.kMax && SCANP.kMax < SCANP.kMin) { $('sc_msg').textContent = '"and at most" must be at least as big as "Push count at least".'; return; } }
  SCAN.src = $('sc_src').value; SCAN.side = $('sc_side').value; SCAN.ha = $('sc_ha').value; SCAN.whole = $('sc_whole').value; SCAN.form = $('sc_form').checked; scanSave();
  const src = (await scanSources()).find(x => x.id === SCAN.src); if (!src) { $('sc_msg').textContent = 'Pick a list to check.'; return; }
  scanRunning = true; scanAbort = false; $('sc_run').disabled = true; $('sc_stop').style.display = ''; $('sc_open').style.display = 'none';
  const t0 = new Date();
  try {
    $('sc_msg').textContent = 'Reading the list...';
    const list = await src.get(), found = []; let nodata = 0, errs = 0, i = 0;
    const push = SCAN.type === 'push', piv = SCAN.type === 'pivot', pT = pushIvSec(SCANP.pIv), sT = pushIvSec(SCANP.sIv);
    const need = piv ? Math.ceil(2.3 * Math.max(pushIvSec(SCANV.pvIv), SCANV.pv2On ? pushIvSec(SCANV.pv2Iv) : 0) / iv.n) + 20 : push ? Math.ceil(Math.max((SCANP.pN + 2) * pT, SCANP.smLen * 8 * Math.max(sT, iv.n), 1500 * iv.n) / iv.n)   // enough history for the bias candles and for the SMMA to settle
      : SCAN.len * 6 + SCAN.n + 10;                                  // enough candles for the SMMA to settle
    let next = 0;
    const work = async () => {                                       // a few symbols at a time, so 500 or 1000 symbols finish in reasonable time
      while (!scanAbort) {
        const sym = list[next++]; if (!sym) return;
        let tries = 0;
        for (;;) {
          try {
            const hrs = iv.n < 60 ? Math.max(1, Math.ceil(need * iv.n / 3600 * 1.3)) : 0;
            const j = await fetchJ(`/api/bars?symbol=${encodeURIComponent(sym.name)}&kind=time&p=${iv.n}` + (hrs ? `&hours=${hrs}` : ''), 120000);
            if (j.error || !j.bars || j.bars.length < (piv ? 10 : push ? Math.max(100, SCANP.smLen + 5) : SCAN.len + SCAN.n + 1)) { nodata++; break; }
            if (piv) {
              const hits = scanPivotAll(j.bars, SCANV, SCAN.form);
              if (hits === null) nodata++; else for (const h of hits) found.push({ name: sym.name, desc: sym.desc || '', side: h.side, note: h.note });
              break;
            }
            if (push) {
              const hits = scanPushHits(j.bars, SCANP, iv.n, SCAN.form);
              for (const h of hits) found.push({ name: sym.name, desc: sym.desc || '', side: h.side, note: h.note });
              break;
            }
            const r = scanCheck(j.bars, SCAN);
            if (!r.have) { nodata++; break; }
            const sides = SCAN.side === 'both' ? ['below', 'above'] : [SCAN.side];
            for (const sd of sides) if (r[sd] >= SCAN.n && (!SCAN.max || r[sd] <= SCAN.max)) found.push({ name: sym.name, desc: sym.desc || '', side: sd, note: `${sd === 'below' ? '\u25BC below' : '\u25B2 above'} ${r[sd]}` });
            break;
          } catch (e) { if (++tries > 2) { errs++; break; } await new Promise(r => setTimeout(r, 1500 * tries)); }   // rate limit or hiccup: wait and retry
        }
        done++; $('sc_msg').textContent = `Checked ${done} of ${list.length}   -   ${found.length} found  (${SCAN.tf}, last: ${sym.name})`;
      }
    };
    let done = 0;
    await Promise.all(Array.from({ length: SRC === 'MT5' ? 2 : 4 }, work));
    const p2 = n => String(n).padStart(2, '0');
    const title = `${t0.getFullYear()}-${p2(t0.getMonth() + 1)}-${p2(t0.getDate())} ${p2(t0.getHours())}:${p2(t0.getMinutes())} · ${SCAN.tf}`;
    const detail = piv ? `Pivots ${SCANV.pvIv} ${PIVOT_TYPES[SCANV.pvType]}: ${SCANV.pvMode === 'zone' ? (SCANV.pvA === '*' ? 'inside any zone' : `between ${SCANV.pvA} and ${SCANV.pvB}`) : `${SCANV.pvMin || 0}% to ${SCANV.pvPct}% away from any level`}${SCANV.pv2On ? ` AND ${SCANV.pv2Iv} ${PIVOT_TYPES[SCANV.pv2Type]}: ${SCANV.pv2Mode === 'zone' ? (SCANV.pv2A === '*' ? 'inside any zone' : `between ${SCANV.pv2A} and ${SCANV.pv2B}`) : `${SCANV.pv2Min || 0}% to ${SCANV.pv2Pct}%`}` : ''}` : push ? `Push ${SCANP.side === 'both' ? 'HH / LL' : SCANP.side === 'long' ? 'HH' : 'LL'} ${SCANP.kMax ? (SCANP.kMax === SCANP.kMin ? `exactly ${SCANP.kMin}` : `${SCANP.kMin}-${SCANP.kMax}`) : `\u2265${SCANP.kMin}`}, bias ${SCANP.pIv ? SCANP.pIv + ' x' + SCANP.pN : 'off'}, SMMA ${SCANP.smLen}${SCANP.sIv ? ' ' + SCANP.sIv : ''}${SCANP.recent ? `, last ${SCANP.recent} candles` : ''}` : `SMMA ${SCAN.len} ${SCAN.side === 'both' ? 'below/above' : SCAN.side} ${SCAN.max ? (SCAN.max === SCAN.n ? `exactly ${SCAN.n}` : `${SCAN.n}-${SCAN.max}`) : `≥${SCAN.n}`} candles${SCAN.ha === 'ha' ? ' (HA)' : ''}`;
    if (!scanAbort || found.length) {
      SCANS.unshift({ id: String(t0.getTime()), title, detail, items: found }); SCANS = SCANS.slice(0, 30); store.set('gc_scans', SCANS); favUI();
      if (!scanAbort) alScan(title, found);
    }
    $('sc_msg').textContent = `${scanAbort ? 'Stopped' : 'Done'}: ${found.length} of ${list.length} symbols matched` + (nodata ? `, ${nodata} had too little data for this timeframe` : '') + (errs ? `, ${errs} failed` : '') + `. Saved as "${title}".`;
    $('sc_open').style.display = '';
  } catch (e) { $('sc_msg').textContent = 'The scan stopped: ' + (e && e.message || e); }
  finally { scanRunning = false; $('sc_run').disabled = false; $('sc_stop').style.display = 'none'; }
}
$('scanbtn').onclick = async e => {
  e.stopPropagation(); const p = $('scanpop');
  if (p.style.display === 'block') { p.style.display = 'none'; return; }
  const r = $('scanbtn').getBoundingClientRect(); p.style.left = Math.max(8, Math.min(r.left, innerWidth - 400)) + 'px'; p.style.top = (r.bottom + 6) + 'px';
  const srcs = await scanSources();
  $('sc_src').innerHTML = srcs.map(x => `<option value="${x.id}">${x.label}</option>`).join('');
  if (!srcs.some(x => x.id === SCAN.src)) SCAN.src = srcs[0].id;
  $('sc_src').value = SCAN.src; $('sc_tf').value = SCAN.tf || (parseIv(tf) && parseIv(tf).kind === 'time' ? tf : '15s');
  $('sc_tfl').innerHTML = ['1s', ...PRESETS].map(t => `<option value="${t}">`).join('');
  const sm = inds.find(i => i.type === 'smma');
  $('sc_type').value = SCAN.type || 'smma'; scanPushBuild(); scanPvBuild(); scanTypeUI();
  $('sc_len').value = SCAN.len || (sm ? sm.len : 50); $('sc_n').value = SCAN.n; $('sc_max').value = SCAN.max || ''; $('sc_side').value = SCAN.side; $('sc_ha').value = SCAN.ha; $('sc_whole').value = SCAN.whole; $('sc_form').checked = !!SCAN.form;
  if (!scanRunning) { $('sc_msg').textContent = 'Second timeframes (1s, 5s...) are slower: each symbol has to build its candles from ticks.'; $('sc_open').style.display = 'none'; }
  p.style.display = 'block';
};
function scanTypeUI() {
  const ty = $('sc_type').value, plain = ty === 'smma';
  document.querySelectorAll('#scanpop .sc_smma').forEach(e => e.style.display = plain ? (e.tagName === 'SPAN' ? 'inline' : 'flex') : 'none');
  $('sc_pushbox').style.display = ty === 'push' ? 'block' : 'none';
  $('sc_pvbox').style.display = ty === 'pivot' ? 'block' : 'none';
}
$('sc_type').onchange = () => { SCAN.type = $('sc_type').value; scanSave(); scanTypeUI(); };
$('sc_run').onclick = scanRunNow;
$('sc_stop').onclick = () => { scanAbort = true; };
$('sc_open').onclick = () => { $('scanpop').style.display = 'none'; scanTab = true; watchTab = false; store.set('gc_scantab', true); favUI(); openSymbols(); };
document.addEventListener('mousedown', e => { if (!$('scanpop').contains(e.target) && !$('scanbtn').contains(e.target)) $('scanpop').style.display = 'none'; });
$('symbtn').onclick = e => { e.stopPropagation(); $('sympop').style.display === 'block' ? closeSymbols() : openSymbols(); };
$('symq').addEventListener('input', () => { symSel = 0; renderSymbols(); });
$('symq').addEventListener('keydown', e => {
  const hits = renderSymbols();
  if (e.key === 'ArrowDown') { symSel = Math.min(hits.length - 1, symSel + 1); renderSymbols(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { symSel = Math.max(0, symSel - 1); renderSymbols(); e.preventDefault(); }
  else if (e.key === 'Enter' && hits[symSel]) { closeSymbols(); setSymbol(hits[symSel].name); }
  else if (e.key === 'Escape') closeSymbols();
});
document.addEventListener('mousedown', e => { if (!$('sympop').contains(e.target) && e.target !== $('symbtn')) closeSymbols(); });
$('secwin').onchange = () => { secHours = +$('secwin').value; const m = store.get('gc_sechours_tf', {}); m[tf] = secHours; store.set('gc_sechours_tf', m); load(); };
$('ctype').onchange = () => {
  ctype = $('ctype').value;
  if ((ctype === 'ha' || ctype === 'candle' || ctype === 'line') && !parseIv(tf)) tf = '15s';
  saveView(); load();
};
$('keepbox').checked = KEEP_IND;
$('keepbox').onchange = () => {
  KEEP_IND = $('keepbox').checked; store.set('gc_keepind' + WK, KEEP_IND);
  if (!KEEP_IND) saveInds();                         // what is on the chart now becomes this timeframe's own set
  legend(null);
};
$('vcbox').onchange = () => {
  volCandles = $('vcbox').checked; saveView();
  styleSeries(); applyInvert(); legend(null); bump();
};
$('ivin').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const iv = parseIv($('ivin').value);
  $('ivin').classList.toggle('bad', !iv);
  if (!iv) { $('ivin').title = 'Use a number and a unit: 20s, 7m, 2h, 1d, 1w, or ticks like 100t'; return; }
  tf = iv.label;
  const customs = store.get('gc_custom_iv', []);
  if (!PRESETS.includes(tf) && !customs.includes(tf)) store.set('gc_custom_iv', [...customs, tf].slice(-6));
  $('ivin').value = ''; saveView(); load();
});
$('ivin').addEventListener('input', () => $('ivin').classList.remove('bad'));
$('rwick').onchange = () => { rWick = $('rwick').checked; store.set('gc_rwick', rWick); $('rwmwrap').style.display = rWick ? '' : 'none'; load(); };
$('rwm').addEventListener('keydown', e => { if (e.key !== 'Enter') return; const v = Number($('rwm').value); if (!(v >= 0)) { $('rwm').value = rWm; return; } rWm = v; store.set('gc_rwm', v); load(); });
$('rwm').addEventListener('change', () => { const v = Number($('rwm').value); if (v >= 0 && v !== rWm) { rWm = v; store.set('gc_rwm', v); load(); } });
$('boxin').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const v = Number($('boxin').value);
  if (!(v > 0)) { $('boxin').value = box; return; }
  box = v; store.set(`gc_box_${symbol}_${ctype}`, box); saveView(); load();
});

