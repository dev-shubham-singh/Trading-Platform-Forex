/* ---------------- legend ---------------- */
let hoverIdx = null;
function legend(idx) {
  if (POP && inds.includes(POP)) $('pop_title').textContent = label(POP) + ' settings';
  if (idx == null) idx = hoverIdx != null ? hoverIdx : ha.length - 1;
  const bar = ha[idx];
  if (!bar) { $('legend').innerHTML = ''; return; }
  const col = bar.close >= bar.open ? 'var(--up)' : 'var(--down)';
  let html = `<div><span class="t">${symbol} &middot; ${modeLabel()}</span>` +
    ['open', 'high', 'low', 'close'].map(k =>
      `<span>${k[0].toUpperCase()} <b style="color:${col};font-weight:500">${fmt(bar[k])}</b></span>`).join('') +
    (vcOn() ? `<span>V <b style="color:${col};font-weight:500">${raw[idx] && raw[idx][6] != null ? raw[idx][6].toLocaleString() : '-'}</b></span>` +
      (raw.some(r => r[6] > 0) ? '' : ` <span style="color:var(--down)">no volume on this chart, so all candles are the same width</span>`) : '') + '</div>';
  inds.filter(i => i.type === 'pivot' && i.visible !== false && i.piv).forEach(i => {
    const rt = raw[idx] ? raw[idx][5] : null, pv = i.piv.find(p => rt >= p.start && rt < p.end) || i.piv[i.piv.length - 1];
    const col = n => n === 'P' ? i.cP : n[0] === 'R' ? i.cR : i.cS;
    html += `<div>${eye(i)}<span style="color:var(--text)">Pivots ${i.iv} ${PIVOT_TYPES[i.ptype]}</span> ` + (i.pivWarn
      ? `<span style="color:var(--down)">${i.pivWarn}</span>`
      : pv ? [...pv.lv].sort((a, b) => b[1] - a[1]).map(([n, v]) => `<span style="color:${col(n)}">${n}</span> ${fmt(v)}`).join(' ')
           : 'needs one full period of data') + '</div>';
  });
  inds.filter(i => i.type === 'hl' && i.visible !== false && i.hl).forEach(i => {
    const lastH = [...i.hl].reverse().find(g => g.side === 'H'), lastL = [...i.hl].reverse().find(g => g.side === 'L');
    const ev = i.hlEv.filter(e => i.show === 'all' || e.type === 'sweep').slice(-1)[0];
    const live = i.hl.filter(g => g.active).length;
    html += `<div>${eye(i)}<span style="color:var(--text)">Candle H/L ${i.iv}</span> ` + (i.hlWarn
      ? `<span style="color:var(--down)">${i.hlWarn}</span>`
      : lastH ? `last candle <span style="color:${i.cH}">H</span> ${fmt(lastH.v)} <span style="color:${i.cL}">L</span> ${fmt(lastL.v)}` +
        ` &middot; ${live} untouched &middot; ` + (ev
          ? `last <b style="color:${ev.side === 'H' ? i.cH : i.cL}">${ev.side === 'H' ? 'high' : 'low'} ${ev.type}</b> ${fmt(ev.v)} at ${tstr(raw[ev.idx][0])}`
          : 'no sweep yet')
      : 'needs one full candle of data') + '</div>';
  });
  inds.filter(i => i.type === 'stretch' && i.visible !== false && i.res).forEach(i => {
    const g = gapAt(i.res, idx), hot = Math.abs(g) >= i.k;
    const last = i.res.sig[i.res.sig.length - 1];
    const lines = i.vals ? `<span style="color:${i.c1}">EMA ${i.fast}</span> ${fmt(i.vals[0][idx])} ` +
      `<span style="color:${i.c2}">EMA ${i.slow}</span> ${fmt(i.vals[1][idx])} ` +
      `<span style="color:${i.c3}">SMMA ${i.base}</span> ${fmt(i.vals[2][idx])} &middot; ` : '';
    if ((i.trade === 'momentum' || i.trade === 'limit') && i.mom) {
      const lt = [...i.mom].reverse().find(m => m.j != null);
      html += `<div>${eye(i)}<span style="color:var(--text)">Stretch ${i.trade === 'limit' ? 'limit + breakout' : 'momentum'}</span> ${lines}gap ` +
        `<b style="color:${hot ? '#f7c948' : 'var(--text)'}">${isNaN(g) ? '-' : (g > 0 ? '+' : '') + g.toFixed(1)} ATR</b>` +
        ` (arms at ${i.k}) &middot; ` + (lt
          ? `last <b style="color:${lt.side === 'sell' ? i.sellColor : i.buyColor}">${lt.side.toUpperCase()}${lt.fill ? ' ' + lt.fill : ''}</b> ${tstr(raw[lt.j][0])}` +
            ` entry ${fmt(lt.entry)} SL ${fmt(lt.sl)} TP ${fmt(lt.tp)}${lt.outcome ? ' &rarr; ' + lt.outcome : ' (open)'}`
          : 'no entry yet') + '</div>';
      return;
    }
    html += `<div>${eye(i)}<span style="color:var(--text)">Stretch</span> ${lines}gap ` +
      `<b style="color:${hot ? '#f7c948' : 'var(--text)'}">${isNaN(g) ? '-' : (g > 0 ? '+' : '') + g.toFixed(1)} ATR</b>` +
      ` (arms at ${i.k}) &middot; ` + (last
        ? `last <b style="color:${last.side === 'sell' ? i.sellColor : i.buyColor}">${last.side.toUpperCase()}</b> ${tstr(raw[last.idx][0])}` +
          ` SL ${fmt(last.sl)} TP ${last.tp == null ? 'none found' : fmt(last.tp)}`
        : 'no setup yet') + '</div>';
  });
  inds.filter(i => i.type === 'bos' && i.visible !== false && i.res).forEach(i => {
    const r = i.res, c = r.bias === 'sell' ? i.sellColor : i.buyColor;
    html += `<div>${eye(i)}<span style="color:var(--text)">HA BOS</span> ` + (r.bias
      ? `bias <b style="color:${c}">${r.bias.toUpperCase()}</b> since ${tstr(raw[r.since][0])} &middot; ${r.sig.length} breaks in loaded history`
      : 'no break of structure yet') + '</div>';
  });
  inds.filter(i => i.type === 'macd' && i.visible !== false && i.vals).forEach(i => {
    const [h, m, sg] = i.vals, f = v => isNaN(v) ? '-' : v.toFixed(Math.min(8, digits + 2));
    const dj = i.doji !== 'off' && raw[idx] && dojiAt(i, idx);
    html += `<div>${eye(i)}<span style="color:var(--text)">${label(i)}</span> <span style="color:${histColor(i, h, idx)}">${f(h[idx])}</span> ` +
      `<span style="color:${i.cMacd}">${f(m[idx])}</span> <span style="color:${i.cSig}">${f(sg[idx])}</span>` +
      (dj ? ` <b style="color:${i.cDoji}">doji</b>` : '') +
      ` <b class="eye dj${i.doji === 'off' ? ' off' : ''}" data-act="doji" data-i="${inds.indexOf(i)}" title="Doji dots on the MACD: click to switch between Heikin Ashi candles, normal candles and off">` +
      `doji dots: ${i.doji === 'candle' ? 'normal' : i.doji === 'off' ? 'off' : 'HA'}</b></div>`;
  });
  inds.filter(i => i.type === 'rko' && i.visible !== false).forEach(i => {
    const c = rkoCalc(i);
    html += `<div>${eye(i)}<span style="color:var(--text)">Renko overlay</span> ` + (c.warn ? `<span style="color:var(--down)">${c.warn}</span>` : `brick ${fmt(c.box)}${i.mode === 'atr' ? ` (ATR ${i.atrLen} x ${i.atrMult})` : ''} &middot; ${c.br.length} bricks, about ${c.avg.toFixed(1)} candles each`) + '</div>';
  });
  inds.filter(i => i.type === 'cpiv' && i.visible !== false).forEach(i => {
    const c = cpivCalc(i);
    html += `<div>${eye(i)}<span style="color:var(--text)">Candle pivots ${i.n}</span> ` + (c.warn ? `<span style="color:var(--down)">${c.warn}</span>` : `H ${fmt(c.H)} L ${fmt(c.L)} C ${fmt(c.C)}`) + '</div>';
  });
  inds.filter(i => i.type === 'ztrade' && i.visible !== false).forEach(i => {
    const z = ztradeCalc(i), w = z.trades.filter(t => t.rMax >= 1 && !t.hitSL).length;
    html += `<div>${eye(i)}<span style="color:var(--text)">Zone trades</span> ` + (z.warn ? `<span style="color:var(--down)">${z.warn}</span>` : `${z.trades.length} entries in the last ${i.hist} periods, ${z.trades.filter(t => t.hitSL).length} stopped out, ${w} ran 1R or more`) + '</div>';
  });
  inds.filter(i => i.type === 'pconf' && i.visible !== false).forEach(i => {
    const c = pconfCalc(i);
    html += `<div>${eye(i)}<span style="color:var(--text)">Pivot confluence</span> ` + (c.warn ? `<span style="color:var(--down)">${c.warn}</span>` : `${i.fvgOn !== false ? c.fvg.length + ' FVG' : ''}${i.volOn !== false && c.lv.length ? ' &middot; ' + c.lv.filter(l => l.tag).map(l => `${l.name} ${l.tag}`).join(' ') : ''}`) + '</div>';
  });
  inds.filter(i => i.type === 'sess' && i.visible !== false).forEach(i => {
    html += `<div>${eye(i)}<span style="color:var(--text)">Sessions</span> ${sessWarn() ? `<span style="color:var(--down)">${sessWarn()}</span>` : [['a', 'Asia'], ['l', 'London'], ['n', 'New York']].filter(([p]) => i[p + 'On'] !== false).map(([p, nm]) => `<span style="color:${i[p + 'Col']}">${nm}</span>`).join(' ')}</div>`;
  });
  inds.filter(i => i.type === 'pdhl' && i.visible !== false && i.piv).forEach(i => {
    const rt = raw[idx] ? raw[idx][5] : null, pv = i.piv.find(p => rt >= p.start && rt < p.end) || i.piv[i.piv.length - 1];
    html += `<div>${eye(i)}<span style="color:var(--text)">Prev day</span> ` + (i.pivWarn ? `<span style="color:var(--down)">${i.pivWarn}</span>`
      : pv ? pv.lv.map(([n, v]) => `<span style="color:${pivotColor(i, n)}">${n.slice(2)}</span> ${fmt(v)}`).join(' ') : 'needs one full day of data') + '</div>';
  });
  inds.filter(i => i.type === 'vwap' && i.visible !== false && i.vals && raw[idx]).forEach(i => {
    const v = i.vals[0][idx], sd = i.vals.length > 1 ? i.vals[1][idx] - v : NaN;
    html += `<div>${eye(i)}<span style="color:${i.color}">VWAP</span> ${isNaN(v) ? '-' : fmt(v)}` +
      (i.vals.length > 1 && !isNaN(sd) ? ` <span style="color:${i.cBand}">&plusmn;${fmt(sd)}</span>` : '') +
      (i.noVol ? ' <span style="color:var(--muted)">(no volume: equal weights)</span>' : '') + '</div>';
  });
  inds.filter(i => i.type === 'atr' && i.visible !== false && i.vals && raw[idx]).forEach(i => {
    const v = i.vals[0][idx];
    html += `<div>${eye(i)}<span style="color:${i.color}">${label(i)}</span> ${isNaN(v) ? '-' : v.toFixed(Math.min(8, digits + 1))}</div>`;
  });
  inds.filter(i => i.type === 'vprof' && i.visible !== false).forEach(i => {
    let pr = null;
    if (i.mode === 'visible') pr = FLOW.prof.get(i.visKey);
    else if (raw[idx]) pr = FLOW.prof.get(`ses|${periodStart(raw[idx][5], 86400, dayAnchor(i))}|${Math.max(4, Math.min(200, i.rows | 0))}|${i.day}`);
    const st = profStats(i, pr);
    html += `<div>${eye(i)}<span style="color:var(--text)">${label(i)}</span> ` + (st
      ? `<span style="color:${i.cPoc}">POC</span> ${fmt(st.pocP)} &middot; VAH ${fmt(st.vah)} &middot; VAL ${fmt(st.val)} &middot; ${pr.ticks.toLocaleString()} ticks` +
        (pr.covered === false ? ' <span style="color:var(--muted)">(only the part inside the 3-day tick history)</span>' : '')
      : '<span style="color:var(--muted)">loading / no ticks for this range</span>') + '</div>';
  });
  inds.filter(i => i.type === 'foot' && i.visible !== false).forEach(i => {
    const sp = ts.logicalToCoordinate(1) - ts.logicalToCoordinate(0), fp = raw[idx] && FLOW.foot.get(`${FLOW.footStep}|${raw[idx][0]}`);
    const B = fp ? fp[1].reduce((x, y) => x + y, 0) : 0, S_ = fp ? fp[2].reduce((x, y) => x + y, 0) : 0;
    html += `<div>${eye(i)}<span style="color:var(--text)">Footprint</span> ` + (!(sp >= 14) ? '<span style="color:var(--muted)">zoom in to see order flow</span>'
      : fp ? `<span style="color:${i.cBuy}">buys ${B}</span> &middot; <span style="color:${i.cSell}">sells ${S_}</span> &middot; delta <b style="color:${B >= S_ ? i.cBuy : i.cSell}">${B - S_ > 0 ? '+' : ''}${B - S_}</b>` +
        (sp < 34 ? ' <span style="color:var(--muted)">(zoom in more for prices)</span>' : '')
      : '<span style="color:var(--muted)">no ticks for this candle</span>') + '</div>';
  });
  inds.filter(i => i.type === 'cvd' && i.visible !== false && i.vals && raw[idx]).forEach(i => {
    const v = i.vals[0][idx];
    html += `<div>${eye(i)}<span style="color:${i.color}">${i.show === 'delta' ? 'Delta' : 'CVD'}</span> ${isNaN(v) ? '<span style="color:var(--muted)">no ticks</span>' : (v > 0 ? '+' : '') + v.toLocaleString()}</div>`;
  });
  inds.filter(i => i.type === 'vol' && i.visible !== false && raw[idx]).forEach(i => {
    html += `<div>${eye(i)}<span style="color:var(--text)">Vol</span> <span style="color:${volColor(i, idx)}">${(raw[idx][6] || 0).toLocaleString()}</span></div>`;
  });
  inds.filter(i => i.type === 'burke' && i.visible !== false).forEach(i => {
    const g = i.sig && i.sig.length ? i.sig[i.sig.length - 1] : null;
    html += `<div>${eye(i)}<span style="color:var(--text)">Burke setups @ ${i.iv} pivots</span> ` + (i.bWarn ? `<span style="color:var(--down)">${i.bWarn}</span>`
      : g ? `<span style="color:var(--muted)">${i.sig.length} on chart, last:</span> <b style="color:${g.side === 'sell' ? i.cSell : i.cBuy}">${g.kind === '3P' ? '3 pushes' : g.kind} ${g.side} @ ${g.lv}</b> <span style="color:var(--muted)">${tstr(raw[g.k][0])}</span>`
      : '<span style="color:var(--muted)">no setup at a pivot yet</span>') + '</div>';
  });
  inds.filter(i => i.type === 'htf' && i.visible !== false && i.hd).forEach(i => {
    const d = raw[idx] && i.hd.find(x => idx >= x.a && idx <= x.b), col = d && (d.up ? i.cUp : i.cDn);
    html += `<div>${eye(i)}<span style="color:var(--text)">Higher TF ${i.hName || ''} ${i.style === 'candle' ? '(normal)' : '(HA)'}</span> ` + (i.hWarn
      ? `<span style="color:var(--down)">${i.hWarn}</span>`
      : d ? `O ${fmt(d.o)} H ${fmt(d.hi)} L ${fmt(d.lo)} C <b style="color:${col}">${fmt(d.c)}</b> <b style="color:${col}">${d.up ? 'up' : 'down'}</b>` +
            `${d.forming ? ' <span style="color:var(--muted)">(forming)</span>' : ''} <span style="color:var(--muted)">${tstr(raw[d.a][0])}</span>`
        : '<span style="color:var(--muted)">no higher candle here</span>') + '</div>';
  });
  inds.filter(i => i.type === 'hdoji' && i.visible !== false && i.hdTf).forEach(i => {
    const parts = i.hdTf.map(t => {
      if (t.warn) return `<span style="color:${t.color}">${t.iv}</span> <span style="color:var(--muted)">${t.warn}</span>`;
      const here = raw[idx] && t.all.find(d => idx >= d.a && idx <= d.b);
      const times = t.all.filter(d => !d.forming).slice(-3).map(d => hhmm(d.start));
      return `<b style="color:${t.color}">${t.iv}</b> ` + (here ? `<b style="color:${t.color}">&#9632; this candle${here.forming ? ' so far' : ''}</b> ` : '') +
        (times.length ? times.join(', ') : 'none');
    });
    html += `<div>${eye(i)}<span style="color:var(--text)">Doji ${i.doji === 'candle' ? '(normal)' : '(HA)'}</span> ${parts.join(' &nbsp;&middot;&nbsp; ') || 'tick a timeframe'}</div>`;
  });
  inds.filter(i => i.type === 'chop' && i.visible !== false && i.chTf).forEach(i => {
    const name = { 1: '<span style="color:var(--up)">up trend</span>', '-1': '<span style="color:var(--down)">down trend</span>', 2: '<b style="color:#bdbdbd">SIDEWAYS</b>' };
    const parts = i.chTf.map(t => {
      if (t.warn) return `<span style="color:${t.color}">${t.iv}</span> <span style="color:var(--muted)">${t.warn}</span>`;
      const code = raw[idx] ? t.at[idx] : 0;
      if (!code) return `<b style="color:${t.color}">${t.iv}</b> <span style="color:var(--muted)">needs more history (${t.have} of ${t.need} candles)</span>`;
      let k = t.per.findIndex(p => idx >= p.a && idx <= p.b); const v = k > 0 ? t.vals[k - 1] : null;
      const det = !v ? '' : i.method === 'ci' ? ` CI ${v.ci == null ? '-' : v.ci.toFixed(0)}` : i.method === 'adx' ? ` ADX ${v.adx == null ? '-' : v.adx.toFixed(0)}`
        : i.method === 'vote' ? ` CI ${v.ci == null ? '-' : v.ci.toFixed(0)} ADX ${v.adx == null ? '-' : v.adx.toFixed(0)}`
        : ` gap ${v.atr > 0 ? ((Math.min(Math.abs(v.eF - v.sm), Math.abs(v.eM - v.sm))) / v.atr).toFixed(1) : '-'} ATR`;
      return `<b style="color:${t.color}">${t.iv}</b> ${name[code]}<span style="color:var(--muted)">${det}</span>`;
    });
    html += `<div>${eye(i)}<span style="color:var(--text)">Sideways filter</span> ${parts.join(' &nbsp;&middot;&nbsp; ') || 'tick a timeframe'}</div>`;
  });
  inds.filter(i => i.type === 'hswitch' && i.visible !== false && i.hdTf).forEach(i => {
    const parts = i.hdTf.map(t => {
      if (t.warn) return `<span style="color:${t.color}">${t.iv}</span> <span style="color:var(--muted)">${t.warn}</span>`;
      const here = raw[idx] && t.all.find(d => idx >= d.a && idx <= d.b);
      const arrow = d => `<span style="color:${d.up ? 'var(--up)' : 'var(--down)'}">${d.up ? '&#9650;' : '&#9660;'}</span>`;
      const last = t.all.filter(d => !d.forming).slice(-3).map(d => `${arrow(d)}${hhmm(d.start)}`);
      return `<b style="color:${t.color}">${t.iv}</b> ` + (here ? `<b style="color:${t.color}">&#9632; this candle switched ${arrow(here)}${here.forming ? ' so far' : ''}</b> ` : '') +
        (last.length ? last.join(' ') : 'none');
    });
    html += `<div>${eye(i)}<span style="color:var(--text)">Switch ${i.doji === 'candle' ? '(normal)' : '(HA)'}</span> ${parts.join(' &nbsp;&middot;&nbsp; ') || 'tick a timeframe'}</div>`;
  });
  inds.filter(i => i.type === 'push' && i.visible !== false && i.res).forEach(i => {
    const r = i.res, k = idx == null ? raw.length - 1 : idx, b = r.bias ? r.bias[k] : 0, u = r.up.cnt[k], dn = r.dn.cnt[k];
    const bt = !r.bias ? 'no filter' : b > 0 ? `<b style="color:${i.cBuy}">${i.pIv} green</b>` : b < 0 ? `<b style="color:${i.cSell}">${i.pIv} red</b>` : `${i.pIv} mixed`;
    const st = u ? `<b style="color:${i.cBuy}">&#9650; HH${u}</b>` : dn ? `<b style="color:${i.cSell}">&#9660; LL${dn}</b>` : 'no push running';
    const zf = Math.max(1, i.zoneFrom || 1), zn = (r.zones || []).filter(z => z.k >= zf && (!i.zoneTo || z.k <= i.zoneTo) && !((i.side === 'long' && z.d < 0) || (i.side === 'short' && z.d > 0))).length;
    const zinfo = i.zones === false ? 'zones off' : zn ? `<b>${zn} zone${zn > 1 ? 's' : ''}</b>` : `<span style="color:var(--muted)">no zone yet (needs HH${zf}; try bias 0 or zone from 1)</span>`;
    html += `<div>${eye(i)}<span style="color:${i.color}">${label(i)}</span> <span style="color:var(--text)">${fmt(r.smma[k])}</span> &nbsp;&middot;&nbsp; bias ${bt} &nbsp;&middot;&nbsp; ${st} &nbsp;&middot;&nbsp; ${zinfo}</div>`;
  });
  inds.filter(i => !['bos', 'stretch', 'pivot', 'pdhl', 'vwap', 'atr', 'hl', 'macd', 'vol', 'hdoji', 'hswitch', 'chop', 'htf', 'burke', 'vprof', 'foot', 'cvd', 'push', 'sess', 'pconf', 'ztrade', 'cpiv', 'rko', 'xover'].includes(i.type) && i.visible !== false && i.vals).forEach(i => {
    const v = i.vals.map(a => fmt(a[idx])).join(' / ');
    html += `<div>${eye(i)}<span style="color:${i.color}">${label(i)}</span> <span style="color:var(--text)">${v}</span></div>`;
  });
  inds.filter(i => i.type === 'xover' && i.visible !== false && i.vals && i.st).forEach(i => {
    const s = i.st[idx], f = i.vals[0][idx], e = i.vals[1][idx];
    const run = i.runFrom >= 0 && raw[i.runFrom] ? ` since ${tstr(raw[i.runFrom][0])}` : '';
    html += `<div>${eye(i)}<span style="color:var(--text)">${label(i)}</span> <span style="color:${i.cSm}">SMMA ${i.smLen}</span> ${fmt(f)} ` +
      `<span style="color:${i.cEm}">EMA ${i.emLen}</span> ${fmt(e)} &middot; ` +
      (s ? `<b style="color:${s > 0 ? i.cUp : i.cDn}">${s > 0 ? 'GREEN' : 'RED'}</b>${idx === ha.length - 1 ? run : ''}` : '<span style="color:var(--muted)">needs more candles</span>') + '</div>';
  });
  inds.filter(i => i.visible === false).forEach(i => {
    html += `<div style="opacity:.6">${eye(i)}<span style="text-decoration:line-through">${label(i)}</span><span>hidden</span></div>`;
  });
  $('legend').innerHTML = html;
}
/* eye icon in front of every indicator line: click to hide / show it, like TradingView */
function eye(i) {
  const off = i.visible === false;
  return `<b class="eye" data-i="${inds.indexOf(i)}" title="${off ? 'Show' : 'Hide'} this indicator">` +
    `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    `<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>` +
    (off ? `<path d="M3 3l18 18"/>` : '') + `</svg></b>` +
    `<b class="eye" data-act="gear" data-i="${inds.indexOf(i)}" title="Settings"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
    `<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></b>` +
    `<b class="eye" data-act="del" data-i="${inds.indexOf(i)}" title="Remove this indicator"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></b>`;
}
function toggleInd(n) {
  const ind = inds[n]; if (!ind) return;
  renderPanel();                                   // the panel's own show/hide checkbox does the per-type work
  const row = $('ilist').children[n], cb = row && row.querySelector('[data-k="visible"]');
  if (!cb) return;
  cb.checked = !(ind.visible !== false);
  cb.dispatchEvent(new Event('change'));
  legend(null); bump();
}
$('legend').addEventListener('mousedown', e => {
  const el = e.target.closest && e.target.closest('.eye');
  if (!el) return;
  e.preventDefault(); e.stopPropagation();
  const n = Number(el.dataset.i), act = el.dataset.act || 'eye';
  if (act === 'gear') openPop(n, e);
  else if (act === 'doji') {
    const ind = inds[n]; if (!ind) return;
    ind.doji = ind.doji === 'ha' ? 'candle' : ind.doji === 'candle' ? 'off' : 'ha';
    ind.dojiN = -1; saveInds(); renderPanel(); legend(null); bump();
  }
  else if (act === 'del') { if (inds[n] && confirm(`Remove ${label(inds[n])} from the chart?`)) removeInd(inds[n]); }
  else toggleInd(n);
});
function removeInd(ind) {
  ind.series.forEach(s => chart.removeSeries(s));
  inds = inds.filter(i => i !== ind); layoutPanes(); refreshBos(); saveInds(); renderPanel(); legend(null); repaintBars(null);
}
function clearInds() {
  if (POP) closePop();
  inds.forEach(i => i.series.forEach(x => { try { chart.removeSeries(x); } catch (e) {} }));
  inds = []; tplCur = ''; store.set('gc_tplcur' + WK, tplCur);
  layoutPanes(); refreshBos(); saveInds(); renderPanel(); legend(null); repaintBars(null); bump();
}
$('clrbtn').onclick = clearInds;
/* settings of one indicator, opened from its gear in the legend: the same fields as the Indicators panel, applied live */
let POP = null;
function openPop(n, ev) {
  const ind = inds[n]; if (!ind) return;
  $('panel').style.display = 'none';
  POP = ind; renderPanel();
  const p = $('indpop'); p.style.display = 'block';
  const x = ev ? ev.clientX + 14 : 60, y = ev ? ev.clientY + 12 : 60;
  p.style.left = Math.max(8, Math.min(x, innerWidth - p.offsetWidth - 8)) + 'px';
  p.style.top = Math.max(8, Math.min(y, innerHeight - p.offsetHeight - 8)) + 'px';
}
function closePop() { POP = null; $('indpop').style.display = 'none'; $('pop_body').innerHTML = ''; renderPanel(); }
$('pop_close').onclick = closePop;
document.addEventListener('keydown', e => { if (e.key === 'Escape' && POP) closePop(); });
chart.subscribeCrosshairMove(p => {
  hoverIdx = p && p.time != null ? idxOfTime(p.time) : null;
  legend(null); bump();
  if (typeof send === 'function') {
    const y = p && p.point ? p.point.y : null, pr = y != null ? series.coordinateToPrice(y) : null;
    send({ type: 'cross', symbol, t: p && p.time != null ? realOf(p.time) : null, p: pr });
  }
});
function idxOfTime(t) {
  let lo = 0, hi = raw.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (raw[m][0] === t) return m; if (raw[m][0] < t) lo = m + 1; else hi = m - 1; }
  return null;
}

