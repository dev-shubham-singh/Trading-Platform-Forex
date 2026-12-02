"""
MT5 chart server: any symbol, custom intervals, tick charts, Renko and Kagi. Opens in your browser.

Reads prices. It places an order ONLY when you click Confirm Buy / Confirm Sell in the chart's trade panel
(market order with stop loss, sized by your risk settings). Set ALLOW_TRADING = False below to turn that off.

  - Symbols: everything your MT5 terminal offers (Market Watch symbols listed first)
  - Time intervals: any length, e.g. 5s, 20s, 1m, 7m, 2h, 1d
      * under a minute (or not a whole number of minutes) -> built from tick history
      * whole minutes / hours / days -> built from MT5 bar history (much longer history)
  - Tick intervals: e.g. 100t = one candle every 100 ticks
  - Renko (brick size) and Kagi (reversal amount), built from ticks
  - Prices are bid prices; times are broker server time.

Requirements: Windows, MT5 open and logged in,  pip install MetaTrader5 pandas numpy
Run:          python gold_chart.py      (close this window to stop)
"""

import json
import math
import os
import secrets
import sys
import threading
import time
import webbrowser
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import webstatic

import numpy as np
import pandas as pd

try:
    import MetaTrader5 as mt5
except ImportError:
    print("MetaTrader5 library not found. Run:  pip install MetaTrader5 pandas numpy")
    input("Press Enter to exit")
    sys.exit(1)

# ---------------- settings ----------------
TICK_HISTORY_DAYS = 3    # days of ticks loaded for second / tick / Renko / Kagi charts
BAR_HISTORY = 20000      # bars shown for minute-and-up intervals
MAX_BASE_BARS = 99000    # most MT5 bars requested at once (MT5 'Max bars in chart' may cap this)
PORT = 8765
POLL_SEC = 0.25          # how often new ticks are pulled from MT5
MAX_BARS_SENT = 60000    # newest bars sent to the browser for tick-built charts
MAX_RENKO_SENT = 150000  # Renko / Kagi send more: every brick of the history (small bricks make a lot of them)
KEEP_ROWS = 160000       # rows a builder keeps in memory (a bit more than the most that is ever sent); older ones are dropped
FEED_CHUNK = 250000      # ticks fed to a builder at a time: keeps the temporary memory small


def trim_rows(rows, keep=KEEP_ROWS):
    """Drop the oldest rows once a builder holds far more than anything the chart can use (tiny Renko boxes make millions)."""
    if len(rows) > keep + keep // 2:
        del rows[:len(rows) - keep]
ALLOW_TRADING = True     # False = the chart can never send orders (Buy / Sell panel only shows the plan)
ORDER_DEVIATION = 20     # minimum slippage allowed for market orders, in points
SLIPPAGE_SPREADS = 1     # ...or this many times the current spread, whichever is larger (avoids requotes on gold)
ORDER_RETRIES = 4        # requote / price changed: try again on a fresh price this many times
RISK_TOLERANCE = 1.25    # refuse an order if price moved so the loss at SL is over 1.25x the risk you confirmed
ORDER_MAGIC = 26110601   # tags this chart's orders in MT5
# ------------------------------------------

HERE = Path(__file__).resolve().parent
import tg_alerts
import trade_log
TRADE_LOG_DIR = Path(os.environ.get("TRADE_LOG_DIR") or (HERE / "trade_logs"))     # one folder per day, one per trade (see trade_log.py)
VIZ = {}               # chart window -> (last seen, visible): screenshots are only taken while a chart window is on screen
TLOG = None


def chart_visible():
    now = time.time()
    return any(now - t < 5 and v for t, v in list(VIZ.values()))


TGX = tg_alerts.Telegram(HERE, PORT)      # Telegram alerts (token in telegram_config.json)
MT5_LOCK = threading.Lock()   # MT5 library calls are made one at a time


def fail(msg):
    print(msg)
    input("Press Enter to exit")
    sys.exit(1)


def utc_dt(ms):
    # MT5 timestamps are broker-server time; we pass that same clock back.
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc)


def connect():
    if not mt5.initialize():
        fail(f"Could not connect to MetaTrader 5: {mt5.last_error()}\n"
             "Make sure MT5 is open and logged in, then run this again.")
    acc = mt5.account_info()
    if acc:
        print(f"Connected to MT5: account {acc.login} on {acc.server}")


def default_symbol():
    with MT5_LOCK:
        names = sorted((s.name for s in (mt5.symbols_get("*XAUUSD*") or [])), key=len)
    for n in names:
        with MT5_LOCK:
            if mt5.symbol_select(n, True):
                return n
    with MT5_LOCK:
        vis = [s.name for s in (mt5.symbols_get() or []) if s.visible]
    return vis[0] if vis else None


def symbol_list():
    with MT5_LOCK:
        syms = mt5.symbols_get() or []
    out = [{"name": s.name, "desc": getattr(s, "description", "") or "", "path": getattr(s, "path", "") or "",
            "mw": bool(s.visible)} for s in syms]
    out.sort(key=lambda x: (not x["mw"], x["name"]))
    return out


def ensure_symbol(sym):
    with MT5_LOCK:
        ok = mt5.symbol_select(sym, True)
        info = mt5.symbol_info(sym) if ok else None
    if not info:
        raise ValueError(f"Symbol {sym} is not available in MT5")
    return info


# ---------------- ticks ----------------
def fetch_ticks(sym, from_ms, to_ms=None):
    with MT5_LOCK:
        if to_ms is None:
            raw = mt5.copy_ticks_from(sym, utc_dt(from_ms), 500000, mt5.COPY_TICKS_INFO)
        else:
            raw = mt5.copy_ticks_range(sym, utc_dt(from_ms), utc_dt(to_ms), mt5.COPY_TICKS_INFO)
    if raw is None or len(raw) == 0:
        return np.empty(0, np.int64), np.empty(0)
    t = np.asarray(raw["time_msc"], dtype=np.int64)
    b = np.asarray(raw["bid"], dtype=float)
    keep = b > 0
    return t[keep], b[keep]


class TickStore:
    """All ticks of one symbol since TICK_HISTORY_DAYS ago, growing live. Never trimmed during a session."""

    def __init__(self, sym):
        self.sym, self.lock = sym, threading.Lock()
        self.t, self.b, self.n = np.empty(0, np.int64), np.empty(0), 0
        # order flow by the tick rule: a tick above the previous price is a buy, below is a sell, unchanged keeps
        # the last direction. sg = side per tick (+1 / -1 / 0 before the first move); cb / cs = running counts of
        # buys / sells (cb[k] = buys among the first k ticks), so any time range is two lookups.
        self.sg, self.cb, self.cs, self.lastsign = np.empty(0, np.int8), np.zeros(1, np.int64), np.zeros(1, np.int64), 0
        self.last_used = time.time()
        with MT5_LOCK:
            tick = mt5.symbol_info_tick(sym)
        latest = int(tick.time_msc) if tick and tick.time_msc else int(time.time() * 1000)
        start, day = latest - TICK_HISTORY_DAYS * 86_400_000, 86_400_000
        print(f"Loading {TICK_HISTORY_DAYS} days of {sym} ticks...")
        ts, bs = [], []
        while start < latest:
            end = min(start + day, latest)
            t, b = fetch_ticks(sym, start, end)
            ts.append(t); bs.append(b)
            start = end
        self._append(np.concatenate(ts) if ts else np.empty(0, np.int64), np.concatenate(bs) if bs else np.empty(0))
        print(f"  {self.n:,} ticks for {sym}")

    def _append(self, t, b):
        if len(t) == 0:
            return
        o = np.argsort(t, kind="stable")
        t, b = t[o], b[o]
        if self.n:
            keep = t > self.t[self.n - 1]
            t, b = t[keep], b[keep]
        if len(t) == 0:
            return
        need = self.n + len(t)
        if need > len(self.t):                         # grow capacity geometrically
            cap = max(need, int(len(self.t) * 1.5) + 100000)
            nt, nb, ns = np.empty(cap, np.int64), np.empty(cap), np.empty(cap, np.int8)
            ncb, ncs = np.zeros(cap + 1, np.int64), np.zeros(cap + 1, np.int64)
            nt[:self.n], nb[:self.n], ns[:self.n] = self.t[:self.n], self.b[:self.n], self.sg[:self.n]
            ncb[:self.n + 1], ncs[:self.n + 1] = self.cb[:self.n + 1], self.cs[:self.n + 1]
            self.t, self.b, self.sg, self.cb, self.cs = nt, nb, ns, ncb, ncs
        prev = self.b[self.n - 1] if self.n else b[0]
        d = np.sign(np.diff(np.concatenate(([prev], b)))).astype(np.int8)
        idx = np.where(d != 0, np.arange(len(d)), -1)
        np.maximum.accumulate(idx, out=idx)
        side = np.where(idx >= 0, d[np.maximum(idx, 0)], self.lastsign).astype(np.int8)
        self.lastsign = int(side[-1])
        self.t[self.n:need], self.b[self.n:need], self.sg[self.n:need] = t, b, side
        self.cb[self.n + 1:need + 1] = self.cb[self.n] + np.cumsum(side > 0)
        self.cs[self.n + 1:need + 1] = self.cs[self.n] + np.cumsum(side < 0)
        self.n = need

    def update(self):
        last = int(self.t[self.n - 1]) if self.n else int(time.time() * 1000) - 60000
        t, b = fetch_ticks(self.sym, last)
        with self.lock:
            self._append(t, b)

    def view(self, start=0):
        with self.lock:
            n = self.n
            return self.t[start:n], self.b[start:n], n

    def flow_view(self):
        with self.lock:
            n = self.n
            return self.t[:n], self.b[:n], self.sg[:n], self.cb[:n + 1], self.cs[:n + 1]


STORES, STORES_LOCK = {}, threading.Lock()
STORES_KEEP = 4            # symbols whose ticks stay in memory (the one on screen + the last few); each is days of ticks
STORE_BUILD = {}           # symbol -> lock: one load of a symbol's ticks at a time


def store_for(sym):
    with STORES_LOCK:
        st = STORES.get(sym)
        bl = None if st else STORE_BUILD.setdefault(sym, threading.Lock())
    if st is None:
        # Several requests for a symbol that is not loaded yet (the page's retry, live updates, order flow, the alert scanner)
        # used to each load its own 3 days of ticks at the same moment: lots of memory and the MT5 link jammed. Now the
        # first one loads, the others wait for it and use the same result.
        with bl:
            with STORES_LOCK:
                st = STORES.get(sym)
            if st is None:
                st = TickStore(sym)
                with STORES_LOCK:
                    STORES[sym] = st
    st.last_used = time.time()
    with STORES_LOCK:                                  # a scan of hundreds of symbols must not keep days of ticks for each one
        if len(STORES) > STORES_KEEP:
            idle = sorted((s for s in STORES.values() if s is not st and time.time() - s.last_used > 20), key=lambda s: s.last_used)
            for s in idle[:len(STORES) - STORES_KEEP]:
                STORES.pop(s.sym, None)
    return st


# ---------------- bar builders (incremental) ----------------
# Every builder keeps rows [id, open, high, low, close, real_time_seconds, tick_volume] and a 'done' tick position.
class TimeBuilder:
    """Fixed-length time candles built from ticks (any number of seconds)."""

    def __init__(self, sec):
        self.ms, self.rows, self.done = int(sec * 1000), [], 0

    def feed(self, t, b):
        if len(t) == 0:
            return
        bucket = (t // self.ms) * self.ms
        g = pd.DataFrame({"k": bucket, "p": b}).groupby("k", sort=True)["p"]
        agg = zip(g.first().index.to_numpy(), g.first().to_numpy(), g.max().to_numpy(), g.min().to_numpy(),
                  g.last().to_numpy(), g.size().to_numpy())
        for k, o, h, l, c, v in agg:
            sec = int(k) // 1000
            r = self.rows[-1] if self.rows else None
            if r and r[0] == sec:
                r[2] = max(r[2], h); r[3] = min(r[3], l); r[4] = c; r[6] += int(v)
            elif not r or sec > r[0]:
                self.rows.append([sec, o, h, l, c, sec, int(v)])
        trim_rows(self.rows)


class TickBuilder:
    """One candle every N ticks."""

    def __init__(self, n):
        self.n, self.rows, self.done = max(1, int(n)), [], 0
        self.cnt = 0                                   # ticks in the newest (forming) candle

    def feed(self, t, b):
        if len(t) == 0:
            return
        g = np.arange(self.done, self.done + len(t)) // self.n       # global candle number
        df = pd.DataFrame({"g": g, "p": b, "t": t}).groupby("g", sort=True)
        agg = zip(df["p"].first().index.to_numpy(), df["p"].first().to_numpy(), df["p"].max().to_numpy(),
                  df["p"].min().to_numpy(), df["p"].last().to_numpy(), df["t"].first().to_numpy(), df["p"].size().to_numpy())
        for k, o, h, l, c, t0, v in agg:
            cid = int(k) + 1
            r = self.rows[-1] if self.rows else None
            if r and r[0] == cid:
                r[2] = max(r[2], h); r[3] = min(r[3], l); r[4] = c; r[6] += int(v)
            else:
                self.rows.append([cid, o, h, l, c, int(t0) / 1000, int(v)])
        trim_rows(self.rows)
        self.cnt = (self.done + len(t)) % self.n or self.n


class RenkoBuilder:
    """Classic Renko on bid: a brick per `box` move; a reversal needs two boxes. With wick=True a brick also shows how far
    price went against it (the low of an up brick) and beyond it (the high of the last brick of a run) before the move was done."""

    def __init__(self, box, wick=False, wmin=0.0):
        self.box, self.rows, self.done = float(box), [], 0
        self.wick, self.lo, self.hi, self.wmin = bool(wick), None, None, float(wmin)      # wmin: smallest wick shown, as a part of the brick
        self.anchor, self.dir = None, 0                # anchor = close of the last brick
        self.pend = 0                                  # ticks since the last brick (its volume)
        self.nid = 0                                   # bricks made so far (ids keep counting when old rows are dropped)

    def feed(self, t, b):
        box = self.box
        rows = self.rows
        b = b.tolist() if hasattr(b, "tolist") else b
        t = t.tolist() if hasattr(t, "tolist") else t
        for i in range(len(b)):
            p = b[i]
            self.pend += 1
            if len(rows) > KEEP_ROWS * 2:
                trim_rows(rows)
            if self.anchor is None:
                self.anchor = round(p / box) * box
                self.lo = self.hi = p
                continue
            if p < self.lo:
                self.lo = p
            if p > self.hi:
                self.hi = p
            a, n0 = self.anchor, len(rows)
            if p >= a + box and self.dir >= 0 or (self.dir < 0 and p >= a + 2 * box):
                start = a if self.dir >= 0 else a + box
                while p >= start + box:
                    self.nid += 1
                    rows.append([self.nid, start, start + box, start, start + box, int(t[i]) / 1000, 0])
                    start += box
                self.anchor, self.dir = start, 1
            elif p <= a - box and self.dir <= 0 or (self.dir > 0 and p <= a - 2 * box):
                start = a if self.dir <= 0 else a - box
                while p <= start - box:
                    self.nid += 1
                    rows.append([self.nid, start, start, start - box, start - box, int(t[i]) / 1000, 0])
                    start -= box
                self.anchor, self.dir = start, -1
            if len(rows) > n0:
                rows[n0][6] = self.pend; self.pend = 0
                if self.wick:
                    m = self.wmin * box                                         # wicks shorter than this are left out
                    if self.dir > 0:
                        if rows[n0][3] - self.lo >= m:
                            rows[n0][3] = min(rows[n0][3], self.lo)             # the dip against the first brick
                        if self.hi - rows[-1][2] >= m:
                            rows[-1][2] = max(rows[-1][2], self.hi)             # the push beyond the last brick
                    else:
                        if self.hi - rows[n0][2] >= m:
                            rows[n0][2] = max(rows[n0][2], self.hi)
                        if rows[-1][3] - self.lo >= m:
                            rows[-1][3] = min(rows[-1][3], self.lo)
                self.lo = self.hi = p


class KagiBuilder:
    """Kagi on bid: the line follows price until it reverses by `rev`, then a new column starts.
    Each column = [id, start, high, low, end]. The newest column keeps extending live."""

    def __init__(self, rev):
        self.rev, self.rows, self.done = float(rev), [], 0
        self.dir, self.base, self.nid = 0, None, 0

    def feed(self, t, b):
        rev, rows = self.rev, self.rows
        b = b.tolist() if hasattr(b, "tolist") else b
        t = t.tolist() if hasattr(t, "tolist") else t
        for i in range(len(b)):
            p = b[i]
            ts = int(t[i]) / 1000
            if self.base is None:
                self.base = p
                continue
            if not rows:
                if abs(p - self.base) >= rev:
                    self.dir = 1 if p > self.base else -1
                    self.nid += 1
                    rows.append([self.nid, self.base, max(p, self.base), min(p, self.base), p, ts, 1])
                continue
            if len(rows) > KEEP_ROWS * 2:
                trim_rows(rows)
            r = rows[-1]
            if self.dir > 0:
                if p > r[4]:
                    r[4] = r[2] = p; r[6] += 1
                elif r[4] - p >= rev:
                    self.nid += 1; rows.append([self.nid, r[4], r[4], p, p, ts, 1]); self.dir = -1
                else:
                    r[6] += 1
            else:
                if p < r[4]:
                    r[4] = r[3] = p; r[6] += 1
                elif p - r[4] >= rev:
                    self.nid += 1; rows.append([self.nid, r[4], p, r[4], p, ts, 1]); self.dir = 1
                else:
                    r[6] += 1


BUILDERS, BUILDERS_LOCK = {}, threading.Lock()


def builder_for(sym, kind, p, wm=0.0):
    key = (sym, kind, p, wm) if kind == "renkow" else (sym, kind, p)
    with BUILDERS_LOCK:
        bd = BUILDERS.get(key)
        if bd is None:
            bd = {"time": TimeBuilder, "tick": TickBuilder, "renko": RenkoBuilder, "renkow": lambda b: RenkoBuilder(b, True, wm), "kagi": KagiBuilder}[kind](p)
            bd.lock = threading.Lock()
            BUILDERS[key] = bd
            if len(BUILDERS) > 6:                      # forget the oldest charts
                BUILDERS.pop(next(iter(BUILDERS)))
        bd.last = time.time()
        if len(BUILDERS) > 3:                          # charts nobody has asked for in 10 minutes give their memory back
            for k in [k for k, v in BUILDERS.items() if v is not bd and time.time() - getattr(v, "last", 0) > 600]:
                BUILDERS.pop(k, None)
    st = store_for(sym)
    with bd.lock:
        if kind in ("renko", "renkow", "kagi") and not getattr(bd, "seeded", False):
            bd.seeded = True                          # older history for Renko / Kagi: 1 minute bars turned into ticks
            try:
                t0, b0 = synth_ticks(sym, st)
                for i in range(0, len(t0), FEED_CHUNK):
                    bd.feed(t0[i:i + FEED_CHUNK], b0[i:i + FEED_CHUNK])
            except Exception as e:
                print("synth_ticks:", e)
        t, b, n = st.view(bd.done)
        for i in range(0, len(t), FEED_CHUNK):
            bd.feed(t[i:i + FEED_CHUNK], b[i:i + FEED_CHUNK])
            if i + FEED_CHUNK < len(t):
                bd.done += FEED_CHUNK                  # the tick candles number their ticks from here
        bd.done = n
    return bd


SYNTH_DAYS = 60            # how far back Renko / Kagi are built from 1 minute bars, before the recorded ticks start


def synth_ticks(sym, st):
    """Ticks are only kept for TICK_HISTORY_DAYS. For Renko / Kagi the older part comes from MT5 1 minute bars: each bar
    becomes four prices in the order open, low, high, close (up bar) or open, high, low, close (down bar)."""
    t, b, _ = st.view(0)
    until = int(t[0]) if len(t) else int(time.time() * 1000)
    with MT5_LOCK:
        r = mt5.copy_rates_range(sym, mt5.TIMEFRAME_M1, utc_dt(until - SYNTH_DAYS * 86400000), utc_dt(until))
    if r is None or not len(r):
        return np.empty(0, np.int64), np.empty(0)
    ts = r["time"].astype(np.int64) * 1000
    keep = ts + 60000 <= until
    o, h, l, c, ts = r["open"][keep], r["high"][keep], r["low"][keep], r["close"][keep], ts[keep]
    up = c >= o
    p1, p2 = np.where(up, l, h), np.where(up, h, l)
    price = np.column_stack([o, p1, p2, c]).ravel().astype(float)
    tm = (ts[:, None] + np.array([0, 15000, 30000, 45000], np.int64)[None, :]).ravel()
    return tm, price


# ---------------- minute+ intervals from MT5 bar history ----------------
def base_tf(sec):
    if sec % 86400 == 0:
        return mt5.TIMEFRAME_D1, 86400
    if sec % 3600 == 0:
        return mt5.TIMEFRAME_H1, 3600
    return mt5.TIMEFRAME_M1, 60


def rate_bars(sym, sec, since=None):
    tf, bsec = base_tf(sec)
    mult = sec // bsec
    count = min(MAX_BASE_BARS, BAR_HISTORY * mult) if since is None else max(10, mult * 3 + 2)
    r = None
    with MT5_LOCK:
        while count >= 10:
            r = mt5.copy_rates_from_pos(sym, tf, 0, int(count))
            if r is not None and len(r):
                break
            count //= 2
    if r is None or not len(r):
        return []
    vol = r["tick_volume"] if "tick_volume" in (r.dtype.names or ()) else np.zeros(len(r))
    df = pd.DataFrame({"k": (r["time"].astype(np.int64) // sec) * sec, "o": r["open"], "h": r["high"],
                       "l": r["low"], "c": r["close"], "v": vol})
    g = df.groupby("k", sort=True)
    a = pd.DataFrame({"o": g["o"].first(), "h": g["h"].max(), "l": g["l"].min(), "c": g["c"].last(), "v": g["v"].sum()})
    rows = [[int(k), float(o), float(h), float(l), float(c), int(k), int(v)]
            for k, o, h, l, c, v in zip(a.index, a["o"], a["h"], a["l"], a["c"], a["v"])]
    rows = patch_rates(sym, sec, rows)                       # fix a stalled MT5 minute feed BEFORE the "since" cut, so an empty answer is fixed too
    if since is not None:
        rows = [r for r in rows if r[0] >= int(since)]
    return rows


def patch_rates(sym, sec, rows):
    """MT5 can serve minute / hour bars that stop growing while ticks keep arriving (the price moves, the candles do not):
    the newest bar may be missing, or present but with an old close. The newest tick is the truth: missing time is rebuilt
    from the ticks, and the newest bar always ends on the latest price."""
    try:
        if not rows:
            return rows
        with MT5_LOCK:
            tk = mt5.symbol_info_tick(sym)
        if not tk or not tk.time_msc or not tk.bid:
            return rows
        live, bid, last_id = int(tk.time_msc), float(tk.bid), rows[-1][0]
        out = [list(r) for r in rows]
        if live >= (last_id + sec) * 1000:                  # one or more whole bars are missing
            t, b = fetch_ticks(sym, last_id * 1000, live + 1000)
            if len(t):
                ks = (t // 1000 // sec) * sec
                for k in np.unique(ks):
                    m = ks == k
                    bb = b[m]
                    k = int(k)
                    if k == out[-1][0]:
                        r = out[-1]
                        r[2], r[3], r[4] = max(r[2], float(bb.max())), min(r[3], float(bb.min())), float(bb[-1])
                    elif k > out[-1][0]:
                        prev_c = out[-1][4]
                        out.append([k, prev_c, max(prev_c, float(bb.max())), min(prev_c, float(bb.min())), float(bb[-1]), k, int(m.sum())])
        elif live // 1000 >= last_id and bid != out[-1][4]:   # the newest bar is the current one but its close is old
            r = out[-1]
            r[2], r[3], r[4] = max(r[2], bid), min(r[3], bid), bid
        return out
    except Exception as e:
        print("patch_rates:", e)
        return rows


def suggest_box(sym, point):
    """A starting Renko brick / Kagi reversal: about half the average 1-minute range, rounded."""
    with MT5_LOCK:
        r = mt5.copy_rates_from_pos(sym, mt5.TIMEFRAME_M1, 0, 300)
    if r is None or not len(r):
        return point * 100
    rng = float(np.median(r["high"] - r["low"])) / 2 or point * 10
    mag = 10 ** np.floor(np.log10(rng))
    for m in (1, 2, 5, 10):
        if rng <= m * mag:
            return float(round(m * mag, 10))
    return float(rng)


STORE_LAG = {}


def check_store_lag(st):
    """MT5 shows a fresh tick but the newest tick in the store is much older: the store stopped growing (a hiccup in the
    tick request), so every second / tick chart of that symbol would freeze while the price still moves. First ask for the
    missing range again; if that does not help, forget the store and its bar builders so they are rebuilt from MT5."""
    now = time.time()
    if now - STORE_LAG.get(("chk", st.sym), 0) < 2 or not st.n:
        return
    STORE_LAG[("chk", st.sym)] = now
    with MT5_LOCK:
        tk = mt5.symbol_info_tick(st.sym)
    if not tk or not tk.time_msc:
        return
    last, live = int(st.t[st.n - 1]), int(tk.time_msc)
    if live - last < 15000:
        STORE_LAG[st.sym] = 0
        return
    n = STORE_LAG[st.sym] = STORE_LAG.get(st.sym, 0) + 1
    if n < 4:
        t, b = fetch_ticks(st.sym, last - 2000, live + 2000)
        with st.lock:
            st._append(t, b)
        print(f"Tick store of {st.sym} was {(live - last) // 1000}s behind: asked MT5 again ({n}).")
        return
    print(f"Tick store of {st.sym} stays behind: rebuilding it.")
    STORE_LAG[st.sym] = 0
    with STORES_LOCK:
        STORES.pop(st.sym, None)
    with BUILDERS_LOCK:
        for k in [k for k in BUILDERS if k[0] == st.sym]:
            BUILDERS.pop(k, None)


def live_loop():
    while True:
        try:
            with STORES_LOCK:
                active = [s for s in STORES.values() if time.time() - s.last_used < 120]
        except Exception:
            active = []
        for st in active:                              # one bad symbol must not stop the others
            try:
                st.update()
                check_store_lag(st)
            except Exception as e:
                print(f"Live update problem for {st.sym} (retrying):", e)
        time.sleep(POLL_SEC)


# ---------------- broker clock ----------------
# MT5 times are the broker's server clock. Its offset from real UTC (Exness: usually 0) is measured from a fresh
# tick: tick time - real time, rounded to 15 minutes. Remembered in broker_tz.json for weekends / closed markets.
TZ_FILE = HERE / "broker_tz.json"
_tz = {"offset": None, "at": 0.0}


def broker_offset(sym=None):
    if _tz["offset"] is not None and time.time() - _tz["at"] < 600:
        return _tz["offset"]
    found = None
    try:
        with MT5_LOCK:
            names = ([sym] if sym else []) + [s.name for s in (mt5.symbols_get() or []) if getattr(s, "visible", False)][:80]
            for name in names:
                tk = mt5.symbol_info_tick(name)
                if not tk or not tk.time:
                    continue
                diff = tk.time - time.time()
                r = round(diff / 900) * 900
                if abs(diff - r) < 90 and abs(r) <= 14 * 3600:          # a tick from the last minute or so
                    found = int(r)
                    break
    except Exception as e:
        print("Could not read the broker clock:", e)
    if found is not None:
        if found != _tz["offset"]:
            try:
                TZ_FILE.write_text(json.dumps({"offset": found}))
            except Exception:
                pass
        _tz["offset"], _tz["at"] = found, time.time()
        return found
    if _tz["offset"] is None:
        try:
            _tz["offset"] = int(json.loads(TZ_FILE.read_text())["offset"])
        except Exception:
            _tz["offset"] = 0
    _tz["at"] = time.time()
    return _tz["offset"]


def status(sym):
    with MT5_LOCK:
        tk = mt5.symbol_info_tick(sym)
    return {"bid": tk.bid, "ask": tk.ask, "server_ms": tk.time_msc} if tk else {}


# ---------------- trading: account, risk, orders ----------------
TOKEN = secrets.token_hex(16)   # the page gets it from /api/account; other websites can't read it, so can't send orders
RETCODE_TEXT = {
    10004: "requote, try again", 10006: "rejected by the broker", 10013: "invalid request", 10014: "invalid lot size",
    10015: "invalid price", 10016: "invalid stop loss / take profit (too close to price?)", 10017: "trading is disabled for this account",
    10018: "market is closed", 10019: "not enough money (free margin)", 10020: "price changed, try again",
    10021: "no quotes, try again", 10024: "too many requests", 10026: "trading disabled by the server",
    10027: "Algo Trading is OFF in MT5: click the 'Algo Trading' button in the MT5 toolbar so it turns green, then try again",
    10030: "fill mode not supported", 10031: "no connection to the trade server", 10033: "too many pending orders",
    10040: "too many open positions",
}


def value_per_price(sym, info, price):
    """Account-currency loss for 1 lot when price moves 1.0 against you."""
    try:
        v = mt5.order_calc_profit(mt5.ORDER_TYPE_BUY, sym, 1.0, price, price - 1.0)
        if v is not None and v < 0:
            return -float(v)
    except Exception:
        pass
    tv = getattr(info, "trade_tick_value_loss", 0) or getattr(info, "trade_tick_value", 0)
    ts_ = getattr(info, "trade_tick_size", 0) or info.point
    return float(tv) / float(ts_) if tv and ts_ else 0.0


POS_COMM = {}          # (ticket, volume) -> commission + fees already charged on that position's deals (a negative number)


def position_commission(p):
    """Commission MT5 has charged so far on an open position (read from its deals; they never change while it stays open).
    Call with MT5_LOCK held."""
    key = (p.ticket, p.volume)
    if key in POS_COMM:
        return POS_COMM[key]
    try:
        ds = mt5.history_deals_get(position=p.ticket)
    except Exception:
        ds = None
    if not ds:
        return 0.0
    val = round(sum(d.commission + getattr(d, "fee", 0) for d in ds), 2)
    POS_COMM[key] = val
    return val


def pos_dict(p, comm=0.0):
    return {"ticket": p.ticket, "commission": comm, "symbol": p.symbol, "side": "buy" if p.type == mt5.POSITION_TYPE_BUY else "sell",
            "volume": p.volume, "open": p.price_open, "cur": getattr(p, "price_current", 0), "sl": p.sl, "tp": p.tp,
            "profit": p.profit, "swap": getattr(p, "swap", 0), "magic": p.magic, "time": p.time,
            "digits": SYMBOL_DIGITS.get(p.symbol, 5)}


SYMBOL_DIGITS = {}
COMM_CACHE = {}        # symbol -> (checked_at, round-trip commission per 1.00 lot or None)


def detect_commission(sym):
    """Round-trip commission per 1.00 lot, read from your most recent closed trade on this symbol
    (all its deals' commission / its lot size). None = no closed trade in the last 90 days. Call with MT5_LOCK held."""
    hit = COMM_CACHE.get(sym)
    if hit and time.time() - hit[0] < 60:
        return hit[1]
    val = None
    try:
        now = datetime.now(timezone.utc) + timedelta(days=2)
        deals = [d for d in (mt5.history_deals_get(now - timedelta(days=92), now) or ())
                 if d.symbol == sym and d.type in (0, 1)]
        by_pos = {}
        for d in deals:
            by_pos.setdefault(d.position_id, []).append(d)
        for pid in sorted(by_pos, key=lambda k: max(d.time for d in by_pos[k]), reverse=True):
            ds = by_pos[pid]
            ins = [d for d in ds if d.entry == 0]
            if not ins or not any(d.entry != 0 for d in ds):
                continue                                  # still open: its closing commission is not known yet
            vol = sum(d.volume for d in ins)
            if vol > 0:
                val = round(abs(sum(d.commission + getattr(d, "fee", 0) for d in ds)) / vol, 4)
                break
    except Exception:
        val = None
    COMM_CACHE[sym] = (time.time(), val)
    return val


def account(sym):
    with MT5_LOCK:
        acc = mt5.account_info()
        info = mt5.symbol_info(sym)
        tk = mt5.symbol_info_tick(sym)
        term = mt5.terminal_info()
        allpos = mt5.positions_get() or ()
        for p in allpos:
            if p.symbol not in SYMBOL_DIGITS:
                si = mt5.symbol_info(p.symbol)
                SYMBOL_DIGITS[p.symbol] = si.digits if si else 5
        vpp = value_per_price(sym, info, tk.bid) if info and tk else 0.0
        comm = detect_commission(sym)
        pcomm = {p.ticket: position_commission(p) for p in allpos}
        pend = mt5.orders_get(symbol=sym) or ()
    if not acc or not info:
        return {"error": "MT5 account or symbol not available"}
    algo = bool(getattr(term, "trade_allowed", True)) if term else True
    allp = [pos_dict(p, pcomm.get(p.ticket, 0.0)) for p in allpos]
    return {
        "token": TOKEN, "allow": ALLOW_TRADING, "algo": algo, "accTrade": bool(getattr(acc, "trade_allowed", True)),
        "login": acc.login, "server": acc.server, "kind": acct_kind(acc), "currency": acc.currency, "balance": acc.balance, "equity": acc.equity,
        "profit": getattr(acc, "profit", 0), "margin": getattr(acc, "margin", 0), "freeMargin": getattr(acc, "margin_free", 0),
        "marginLevel": getattr(acc, "margin_level", 0), "leverage": getattr(acc, "leverage", 0),
        "sym": {"name": sym, "digits": info.digits, "point": info.point, "vmin": info.volume_min, "vmax": info.volume_max,
                "vstep": info.volume_step, "stops": getattr(info, "trade_stops_level", 0) * info.point,
                "contract": getattr(info, "trade_contract_size", 0), "vpp": vpp,
                "tradeMode": getattr(info, "trade_mode", 4)},
        "commDetected": comm,
        "positions": [p for p in allp if p["symbol"] == sym],
        "all": allp,
        "orders": [{"ticket": o.ticket, "side": "buy" if o.type in (mt5.ORDER_TYPE_BUY_LIMIT, mt5.ORDER_TYPE_BUY_STOP) else "sell",
                    "kind": "limit" if o.type in (mt5.ORDER_TYPE_BUY_LIMIT, mt5.ORDER_TYPE_SELL_LIMIT) else "stop",
                    "volume": o.volume_current, "price": o.price_open, "sl": o.sl, "tp": o.tp, "symbol": o.symbol}
                   for o in pend],
    }


def history(days):
    """Every deal (trades, deposits, withdrawals) of the last `days` days, for the trade history and growth curve."""
    now = datetime.now(timezone.utc) + timedelta(days=2)          # broker clock may run ahead of UTC
    start = datetime(2000, 1, 1, tzinfo=timezone.utc) if days <= 0 else now - timedelta(days=days + 2)
    with MT5_LOCK:
        deals = mt5.history_deals_get(start, now) or ()
    out = []
    for d in deals:
        out.append({"ticket": d.ticket, "time": d.time, "type": d.type, "entry": d.entry, "symbol": d.symbol,
                    "volume": d.volume, "price": d.price, "profit": d.profit, "commission": d.commission,
                    "swap": d.swap, "fee": getattr(d, "fee", 0), "position": d.position_id, "comment": d.comment})
    out.sort(key=lambda d: (d["time"], d["ticket"]))
    return {"deals": out}


def round_step(v, step):
    return round(round(v / step) * step, 8)


RETRY_CODES = (10004, 10020, 10021)       # requote, price changed, no quotes: retry on a fresh price
SENT_IDS = {}                             # order ids that already went through (refuse a repeat click)


def market_deal(sym, info, buy, vol, sl=0.0, tp=0.0, position=None, comment="", check=None):
    """Send a market deal, retrying requotes on a fresh price. check(price) may veto (returns an error text).
    Slippage allowed: ORDER_DEVIATION points or SLIPPAGE_SPREADS x the current spread, whichever is larger.
    Call with MT5_LOCK held."""
    otype = mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL
    fm = getattr(info, "filling_mode", 0)
    fills = ([mt5.ORDER_FILLING_FOK] if fm & 1 else []) + ([mt5.ORDER_FILLING_IOC] if fm & 2 else []) + [mt5.ORDER_FILLING_RETURN]
    res, fi, tries = None, 0, 0
    while tries < ORDER_RETRIES:
        tries += 1
        tk = mt5.symbol_info_tick(sym)
        if not tk:
            return None, "no price for " + sym
        price = tk.ask if buy else tk.bid
        if check:
            err = check(tk, price)
            if err:
                return None, err
        dev = max(ORDER_DEVIATION, int(round(SLIPPAGE_SPREADS * (tk.ask - tk.bid) / info.point)))
        req = {"action": mt5.TRADE_ACTION_DEAL, "symbol": sym, "volume": vol, "type": otype, "price": price,
               "deviation": dev, "magic": ORDER_MAGIC, "comment": comment, "type_time": mt5.ORDER_TIME_GTC,
               "type_filling": fills[fi]}
        if position:
            req["position"] = position
        else:
            req["sl"] = round(sl, info.digits)
            req["tp"] = round(tp, info.digits) if tp else 0.0
        res = mt5.order_send(req)
        if res is None:
            return None, f"MT5 did not accept the order: {mt5.last_error()}"
        if res.retcode == 10030 and fi < len(fills) - 1:     # fill mode not supported: try the next one
            fi += 1; tries -= 1
            continue
        if res.retcode in RETRY_CODES:
            time.sleep(0.15)
            continue
        break
    return res, None


def deal_result(res):
    if res.retcode in (mt5.TRADE_RETCODE_DONE, 10008, 10010):
        return None
    return f"{RETCODE_TEXT.get(res.retcode, 'rejected')} (code {res.retcode}{', ' + res.comment if res.comment else ''})"


def place_order(req):
    """Market order with stop loss (and optional take profit). Every check is repeated here, on fresh prices."""
    if not ALLOW_TRADING:
        return {"error": "Trading is turned off in gold_chart.py (ALLOW_TRADING = False)."}
    sym, side = str(req.get("symbol", "")), req.get("side")
    vol, sl, tp = float(req.get("volume", 0)), float(req.get("sl", 0)), float(req.get("tp", 0) or 0)
    max_risk, oid = float(req.get("risk", 0)), str(req.get("id", ""))[:64]
    comm_lot = max(0.0, float(req.get("commission", 0) or 0))     # round-trip commission per 1.00 lot
    if side not in ("buy", "sell"):
        return {"error": "side must be buy or sell"}
    if not sl > 0:
        return {"error": "a stop loss is required"}
    if not max_risk > 0:
        return {"error": "risk amount missing"}
    if oid and oid in SENT_IDS:
        return {"error": "this order was already placed (ticket %s); press Buy / Sell again for a new one" % SENT_IDS[oid]}
    buy = side == "buy"
    with MT5_LOCK:
        info = mt5.symbol_info(sym)
        if not info:
            return {"error": f"symbol {sym} not available"}
        step = info.volume_step or 0.01
        vol = round_step(vol, step)
        if vol < info.volume_min - 1e-9 or vol > info.volume_max + 1e-9:
            return {"error": f"lot {vol} is outside {info.volume_min} - {info.volume_max}"}
        stops = getattr(info, "trade_stops_level", 0) * info.point
        otype = mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL
        cur = mt5.account_info().currency
        risk = [0.0]

        def check(tk, price):
            if buy and not sl < tk.bid - stops or not buy and not sl > tk.ask + stops:
                return f"stop loss {sl} is on the wrong side of price or closer than the broker allows ({stops:g}). Price moved? Try again."
            if tp and (buy and not tp > tk.ask + stops or not buy and not tp < tk.bid - stops):
                return f"take profit {tp} is on the wrong side of price"
            loss = mt5.order_calc_profit(otype, sym, vol, price, sl)
            loss = abs(loss) if loss is not None else vol * value_per_price(sym, info, price) * abs(price - sl)
            loss += comm_lot * vol                                  # what you really lose at the stop
            risk[0] = loss
            if loss > max_risk * RISK_TOLERANCE + 1e-9:
                return (f"price moved: the loss at your stop is now {loss:.2f} {cur}, over the {max_risk:.2f} you "
                        f"confirmed. Check the panel and confirm again.")
            return None

        res, err = market_deal(sym, info, buy, vol, sl, tp, comment="chart " + side, check=check)
    line = f"{datetime.now():%Y-%m-%d %H:%M:%S} {side.upper()} {vol} {sym} sl={sl} tp={tp} risk={risk[0]:.2f} -> "
    if err:
        log_order(line + err)
        return {"error": err}
    bad = deal_result(res)
    if bad:
        log_order(line + bad)
        return {"error": bad}
    if oid:
        SENT_IDS[oid] = res.order
    log_order(line + f"done ticket={res.order} price={res.price}")
    return {"ok": True, "ticket": res.order, "price": res.price, "volume": res.volume, "risk": risk[0]}


def place_limit(req):
    """Pending BUY LIMIT / SELL LIMIT with a stop loss (and optional take profit). Same checks and risk guard as the market order,
    worked out at the limit price."""
    if not ALLOW_TRADING:
        return {"error": "Trading is turned off in gold_chart.py (ALLOW_TRADING = False)."}
    sym, side = str(req.get("symbol", "")), req.get("side")
    vol, sl, tp = float(req.get("volume", 0)), float(req.get("sl", 0)), float(req.get("tp", 0) or 0)
    price = float(req.get("price", 0))
    kind = req.get("type") if req.get("type") in ("limit", "stop") else "limit"
    max_risk, oid = float(req.get("risk", 0)), str(req.get("id", ""))[:64]
    comm_lot = max(0.0, float(req.get("commission", 0) or 0))
    if side not in ("buy", "sell"):
        return {"error": "side must be buy or sell"}
    if not sl > 0 or not price > 0:
        return {"error": "a limit price and a stop loss are required"}
    if not max_risk > 0:
        return {"error": "risk amount missing"}
    if oid and oid in SENT_IDS:
        return {"error": "this order was already placed (ticket %s); make a new one" % SENT_IDS[oid]}
    buy = side == "buy"
    with MT5_LOCK:
        info = mt5.symbol_info(sym)
        tk = mt5.symbol_info_tick(sym)
        if not info or not tk:
            return {"error": f"symbol {sym} not available"}
        step = info.volume_step or 0.01
        vol = round_step(vol, step)
        if vol < info.volume_min - 1e-9 or vol > info.volume_max + 1e-9:
            return {"error": f"lot {vol} is outside {info.volume_min} - {info.volume_max}"}
        stops = getattr(info, "trade_stops_level", 0) * info.point
        price, sl = round(price, info.digits), round(sl, info.digits)
        tp = round(tp, info.digits) if tp else 0.0
        if kind == "limit":
            if buy and not price < tk.ask - stops:
                return {"error": f"a buy limit must be below the current price ({tk.ask}) by at least {stops:g}"}
            if not buy and not price > tk.bid + stops:
                return {"error": f"a sell limit must be above the current price ({tk.bid}) by at least {stops:g}"}
        else:
            if buy and not price > tk.ask + stops:
                return {"error": f"a buy stop must be above the current price ({tk.ask}) by at least {stops:g}"}
            if not buy and not price < tk.bid - stops:
                return {"error": f"a sell stop must be below the current price ({tk.bid}) by at least {stops:g}"}
        if buy and not sl < price - stops or not buy and not sl > price + stops:
            return {"error": f"stop loss {sl} must be {'below' if buy else 'above'} the limit price {price}"}
        if tp and (buy and not tp > price + stops or not buy and not tp < price - stops):
            return {"error": f"take profit {tp} must be {'above' if buy else 'below'} the limit price {price}"}
        otype = mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL
        loss = mt5.order_calc_profit(otype, sym, vol, price, sl)
        loss = abs(loss) if loss is not None else vol * value_per_price(sym, info, price) * abs(price - sl)
        loss += comm_lot * vol
        cur = mt5.account_info().currency
        if loss > max_risk * RISK_TOLERANCE + 1e-9:
            return {"error": f"the loss at your stop would be {loss:.2f} {cur}, over the {max_risk:.2f} you confirmed. Confirm again."}
        req2 = {"action": mt5.TRADE_ACTION_PENDING, "symbol": sym, "volume": vol,
                "type": (mt5.ORDER_TYPE_BUY_LIMIT if buy else mt5.ORDER_TYPE_SELL_LIMIT) if kind == "limit"
                else (mt5.ORDER_TYPE_BUY_STOP if buy else mt5.ORDER_TYPE_SELL_STOP), "price": price, "sl": sl, "tp": tp,
                "magic": ORDER_MAGIC, "comment": "chart " + kind, "type_time": mt5.ORDER_TIME_GTC,
                "type_filling": mt5.ORDER_FILLING_RETURN}
        res = mt5.order_send(req2)
    line = f"{datetime.now():%Y-%m-%d %H:%M:%S} {side.upper()} {kind.upper()} {vol} {sym} @ {price} sl={sl} tp={tp} risk={loss:.2f} -> "
    if res is None:
        err = f"MT5 did not accept the order: {mt5.last_error()}"
        log_order(line + err)
        return {"error": err}
    bad = deal_result(res)
    if bad:
        log_order(line + bad)
        return {"error": bad}
    if oid:
        SENT_IDS[oid] = res.order
    log_order(line + f"placed ticket={res.order}")
    return {"ok": True, "ticket": res.order, "price": price, "volume": vol, "risk": loss, "limit": True, "kind": kind}


def cancel_order(ticket):
    """Delete a pending order."""
    if not ALLOW_TRADING:
        return {"error": "Trading is turned off in gold_chart.py (ALLOW_TRADING = False)."}
    with MT5_LOCK:
        o = mt5.orders_get(ticket=int(ticket)) or ()
        if not o:
            return {"error": "that order is not pending any more"}
        res = mt5.order_send({"action": mt5.TRADE_ACTION_REMOVE, "order": int(ticket)})
    if res is None:
        return {"error": f"MT5 did not accept it: {mt5.last_error()}"}
    bad = deal_result(res)
    log_order(f"{datetime.now():%Y-%m-%d %H:%M:%S} CANCEL order {ticket} -> {bad or 'done'}")
    return {"error": bad} if bad else {"ok": True}


def modify_order(ticket, price, sl, tp):
    """Move a pending order: its entry price, stop loss and take profit (0 = none). Checked against the current price first."""
    if not ALLOW_TRADING:
        return {"error": "Trading is turned off in gold_chart.py (ALLOW_TRADING = False)."}
    with MT5_LOCK:
        od = mt5.orders_get(ticket=int(ticket)) or ()
        if not od:
            return {"error": "that order is not pending any more"}
        o = od[0]
        info = mt5.symbol_info(o.symbol)
        tk = mt5.symbol_info_tick(o.symbol)
        if not info or not tk:
            return {"error": f"no price for {o.symbol}"}
        buy = o.type in (mt5.ORDER_TYPE_BUY_LIMIT, mt5.ORDER_TYPE_BUY_STOP)
        limit = o.type in (mt5.ORDER_TYPE_BUY_LIMIT, mt5.ORDER_TYPE_SELL_LIMIT)
        if o.type not in (mt5.ORDER_TYPE_BUY_LIMIT, mt5.ORDER_TYPE_BUY_STOP, mt5.ORDER_TYPE_SELL_LIMIT, mt5.ORDER_TYPE_SELL_STOP):
            return {"error": "only limit and stop orders can be moved here"}
        stops = getattr(info, "trade_stops_level", 0) * info.point
        d = info.digits
        price, sl, tp = round(float(price or o.price_open), d), round(float(sl or 0), d), round(float(tp or 0), d)
        ref = tk.ask if buy else tk.bid
        below = (buy and limit) or (not buy and not limit)           # buy limit / sell stop wait BELOW the price
        if below and not price < ref - stops:
            return {"error": f"a {'buy limit' if buy else 'sell stop'} must be below the current price {ref}" + (f" by at least {stops:g}" if stops else "")}
        if not below and not price > ref + stops:
            return {"error": f"a {'buy stop' if buy else 'sell limit'} must be above the current price {ref}" + (f" by at least {stops:g}" if stops else "")}
        if sl and (buy and not sl < price - stops or not buy and not sl > price + stops):
            return {"error": f"stop loss {sl} must be {'below' if buy else 'above'} the entry {price}"}
        if tp and (buy and not tp > price + stops or not buy and not tp < price - stops):
            return {"error": f"take profit {tp} must be {'above' if buy else 'below'} the entry {price}"}
        res = mt5.order_send({"action": mt5.TRADE_ACTION_MODIFY, "order": o.ticket, "symbol": o.symbol, "price": price, "sl": sl, "tp": tp,
                              "type_time": o.type_time, "expiration": o.time_expiration, "stoplimit": o.price_stoplimit})
        err = None if res else f"MT5 did not accept the change: {mt5.last_error()}"
    bad = err or (None if res.retcode in (mt5.TRADE_RETCODE_DONE, 10008, 10025) else
                  f"{RETCODE_TEXT.get(res.retcode, 'rejected')} (code {res.retcode}{', ' + res.comment if res.comment else ''})")
    log_order(f"{datetime.now():%Y-%m-%d %H:%M:%S} MODIFY ORDER {o.ticket} {o.symbol} price={price} sl={sl} tp={tp} -> " + (bad or "done"))
    return {"error": bad} if bad else {"ok": True, "ticket": o.ticket, "price": price, "sl": sl, "tp": tp}


def modify_position(ticket, sl, tp):
    """Move an open position's stop loss / take profit (0 = none). Checked against the current price first."""
    if not ALLOW_TRADING:
        return {"error": "Trading is turned off in gold_chart.py (ALLOW_TRADING = False)."}
    with MT5_LOCK:
        pos = mt5.positions_get(ticket=int(ticket)) or ()
        if not pos:
            return {"error": "that position is not open any more"}
        p = pos[0]
        info = mt5.symbol_info(p.symbol)
        tk = mt5.symbol_info_tick(p.symbol)
        if not info or not tk:
            return {"error": f"no price for {p.symbol}"}
        buy = p.type == mt5.POSITION_TYPE_BUY
        stops = getattr(info, "trade_stops_level", 0) * info.point
        sl, tp = round(float(sl or 0), info.digits), round(float(tp or 0), info.digits)
        # a buy's SL / TP trigger on the bid, a sell's on the ask
        px = tk.bid if buy else tk.ask
        if sl and (buy and not sl < px - stops or not buy and not sl > px + stops):
            return {"error": f"stop loss {sl} must be {'below' if buy else 'above'} the current price {px}"
                             + (f" by at least {stops:g}" if stops else "")}
        if tp and (buy and not tp > px + stops or not buy and not tp < px - stops):
            return {"error": f"take profit {tp} must be {'above' if buy else 'below'} the current price {px}"
                             + (f" by at least {stops:g}" if stops else "")}
        res = mt5.order_send({"action": mt5.TRADE_ACTION_SLTP, "symbol": p.symbol, "position": p.ticket,
                              "sl": sl, "tp": tp, "magic": p.magic})
        err = None if res else f"MT5 did not accept the change: {mt5.last_error()}"
    bad = err or (None if res.retcode in (mt5.TRADE_RETCODE_DONE, 10008, 10025) else
                  f"{RETCODE_TEXT.get(res.retcode, 'rejected')} (code {res.retcode}{', ' + res.comment if res.comment else ''})")
    log_order(f"{datetime.now():%Y-%m-%d %H:%M:%S} MODIFY {p.ticket} {p.symbol} sl={sl} tp={tp} -> " + (bad or "done"))
    return {"error": bad} if bad else {"ok": True, "ticket": p.ticket, "sl": sl, "tp": tp}


def close_positions(tickets=None, symbol=None, volume=None):
    """Close positions at market (all of them, one symbol's, or the given tickets). Returns per-position results."""
    if not ALLOW_TRADING:
        return {"error": "Trading is turned off in gold_chart.py (ALLOW_TRADING = False)."}
    out = []
    with MT5_LOCK:
        pos = list(mt5.positions_get() or ())
        if tickets is not None:
            want = {int(t) for t in tickets}
            pos = [p for p in pos if p.ticket in want]
            if not pos:
                return {"error": "that position is not open any more"}
        if symbol:
            pos = [p for p in pos if p.symbol == symbol]
        for p in pos:
            info = mt5.symbol_info(p.symbol)
            vol = p.volume
            if volume and tickets is not None and len(pos) == 1:          # partial close: only this many lots
                step = info.volume_step or 0.01
                vol = min(p.volume, round_step(float(volume), step))
                if vol < info.volume_min - 1e-9 or p.volume - vol < info.volume_min - 1e-9 and vol < p.volume:
                    return {"error": f"cannot split {p.volume} lot: closing {vol} would leave less than the minimum {info.volume_min}"}
            res, err = market_deal(p.symbol, info, p.type != mt5.POSITION_TYPE_BUY, vol, position=p.ticket,
                                   comment="chart partial" if vol < p.volume else "chart close")
            bad = err or deal_result(res)
            pl = None
            if not bad:
                deals = mt5.history_deals_get(position=p.ticket) or ()
                outd = [d for d in deals if d.entry != 0]
                if outd:
                    pl = sum(d.profit + d.commission + d.swap + getattr(d, "fee", 0) for d in outd)
            log_order(f"{datetime.now():%Y-%m-%d %H:%M:%S} CLOSE {p.ticket} {vol} of {p.volume} {p.symbol} -> "
                      + (bad or f"done price={res.price} profit={pl if pl is not None else p.profit:.2f}"))
            out.append({"ticket": p.ticket, "symbol": p.symbol, "error": bad,
                        "price": None if bad else res.price, "profit": pl if pl is not None else p.profit})
    errs = [o for o in out if o["error"]]
    return {"ok": not errs, "results": out, "error": "; ".join(f"#{o['ticket']}: {o['error']}" for o in errs) or None}


def log_order(line):
    print(line)
    try:
        with open(HERE / "orders.log", "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except OSError:
        pass


# ---------------- Profit lock: a fast safety stop for open trades ----------------
# When a trade's profit has reached LOCK["trigger"] (money), its stop loss is moved to the price that locks in LOCK["lock"].
# A stop of yours that is already better than that is left alone; one that is worse (or missing) is raised to the lock.
# It runs here (not in the page), every 0.1 s, so it keeps working when the chart is minimised or closed. Settings: profit_lock.json.
LOCK_FILE = HERE / "profit_lock.json"
LOCK = {"on": False, "trigger": 1.5, "lock": 1.0, "once": False, "close": True}
LOCK_LOG, LOCK_STATE = [], {"armed": set(), "done": set(), "tries": {}, "next": 0}


def lock_load():
    try:
        LOCK.update({k: v for k, v in json.loads(LOCK_FILE.read_text()).items() if k in LOCK})
    except (OSError, ValueError):
        pass


def lock_save():
    try:
        LOCK_FILE.write_text(json.dumps(LOCK))
    except OSError:
        pass


def lock_note(msg):
    LOCK_STATE["next"] += 1
    LOCK_LOG.append({"id": LOCK_STATE["next"], "t": time.time(), "msg": msg})
    del LOCK_LOG[:-30]
    log_order(f"{datetime.now():%Y-%m-%d %H:%M:%S} PROFIT-LOCK {msg}")


def lock_config(body):
    """Validate and store new settings from the page. Returns an error string or None."""
    try:
        trig, lk = float(body.get("trigger", LOCK["trigger"])), float(body.get("lock", LOCK["lock"]))
    except (TypeError, ValueError):
        return "trigger and lock must be numbers"
    if not (trig > 0 and lk > 0):
        return "trigger and lock must be above 0"
    if lk >= trig:
        return "the locked profit must be smaller than the trigger (for example trigger 1.5, lock 1)"
    LOCK.update({"on": bool(body.get("on")), "trigger": trig, "lock": lk, "once": bool(body.get("once")), "close": bool(body.get("close", True))})
    if not LOCK["on"]:
        LOCK_STATE["armed"].clear(); LOCK_STATE["done"].clear(); LOCK_STATE["tries"].clear()
    lock_save()
    return None


def lock_step():
    if not LOCK["on"] or not ALLOW_TRADING:
        return
    todo = []
    with MT5_LOCK:
        pos = list(mt5.positions_get() or ())
        live = {p.ticket for p in pos}
        for k in ("armed", "done"):
            LOCK_STATE[k] &= live
        for t in [t for t in LOCK_STATE["tries"] if t not in live]:
            del LOCK_STATE["tries"][t]
        for p in pos:
            info, tk = mt5.symbol_info(p.symbol), mt5.symbol_info_tick(p.symbol)
            if not info or not tk:
                continue
            buy = p.type == mt5.POSITION_TYPE_BUY
            if p.ticket not in LOCK_STATE["armed"]:
                if p.profit >= LOCK["trigger"]:
                    LOCK_STATE["armed"].add(p.ticket)
                    LOCK_STATE.setdefault("peak", {})[p.ticket] = p.profit
                else:
                    continue
            if LOCK["once"] and p.ticket in LOCK_STATE["done"]:
                continue
            d = 1.0 if buy else -1.0
            unit = mt5.order_calc_profit(mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL, p.symbol, p.volume, p.price_open, p.price_open + d)
            if not unit or unit <= 0:
                continue
            k = 10 ** info.digits
            raw_sl = p.price_open + d * LOCK["lock"] / unit
            sl = (math.ceil(raw_sl * k - 1e-6) if buy else math.floor(raw_sl * k + 1e-6)) / k      # rounded in your favour
            if p.sl and (p.sl >= sl - 1e-9 if buy else p.sl <= sl + 1e-9):
                LOCK_STATE["done"].add(p.ticket)                      # your stop is already at least that good: respected
                continue
            stops = getattr(info, "trade_stops_level", 0) * info.point
            px = tk.bid if buy else tk.ask
            todo.append((p.ticket, sl, p.tp, p.profit, buy and sl < px - stops or (not buy) and sl > px + stops))
    for ticket, sl, tp, profit, valid in todo:
        n = LOCK_STATE["tries"].get(ticket, 0)
        if valid:
            if n >= 25:
                continue
            res = modify_position(ticket, sl, tp)
            if res.get("ok"):
                LOCK_STATE["done"].add(ticket); LOCK_STATE["tries"].pop(ticket, None)
                lock_note(f"#{ticket}: stop moved to {sl} (locks about {LOCK['lock']:g} profit after it reached {LOCK['trigger']:g})")
            else:
                LOCK_STATE["tries"][ticket] = n + 1
                if n + 1 == 25:
                    lock_note(f"#{ticket}: could not move the stop to {sl}: {res.get('error')}")
        elif LOCK["close"] and profit > 0 and n < 5:                  # price already fell through the lock level: take what is left
            LOCK_STATE["tries"][ticket] = n + 1
            res = close_positions([ticket])
            lock_note(f"#{ticket}: price fell back through the lock level, closed it at market (profit now about {profit:.2f})"
                      if res.get("ok") else f"#{ticket}: could not close it: {res.get('error')}")


def lock_loop():
    while True:
        try:
            lock_step()
        except Exception as e:                                         # never let the guard thread die
            print("profit lock:", e)
        time.sleep(0.1 if LOCK["on"] else 0.5)


# ---------------- Switch between your demo and real MT5 accounts ----------------
# Passwords are NEVER stored or typed here: mt5.login() is called with the login number and server only, so MT5 uses the
# password saved in your terminal (File > Login to Trade Account, tick "Save password"). The list of accounts is remembered in
# mt5_accounts.json (login numbers and server names only, not committed). Any account you log into in MT5 is added automatically.
ACCTS_FILE = HERE / "mt5_accounts.json"
ACCT_SWITCH_LOCK = threading.Lock()


def acct_kind(acc):
    return "real" if getattr(acc, "trade_mode", 0) == 2 else "demo"        # 0 demo, 1 contest, 2 real


def accts_load():
    try:
        v = json.loads(ACCTS_FILE.read_text())
        return [a for a in v if isinstance(a, dict) and a.get("login") and a.get("server")]
    except (OSError, ValueError):
        return []


def accts_save(lst):
    try:
        ACCTS_FILE.write_text(json.dumps(lst, indent=1))
    except OSError:
        pass


def accts_current():
    with MT5_LOCK:
        acc = mt5.account_info()
    if not acc:
        return None
    return {"login": int(acc.login), "server": acc.server, "kind": acct_kind(acc), "currency": acc.currency,
            "balance": acc.balance, "equity": acc.equity, "name": getattr(acc, "name", "") or "", "company": getattr(acc, "company", "") or ""}


def accts_remember(cur=None):
    cur = cur or accts_current()
    if not cur:
        return
    lst = accts_load()
    for a in lst:
        if int(a["login"]) == cur["login"] and a["server"] == cur["server"]:
            if a.get("kind") != cur["kind"] or a.get("currency") != cur["currency"]:
                a.update(kind=cur["kind"], currency=cur["currency"]); accts_save(lst)
            return
    lst.append({"login": cur["login"], "server": cur["server"], "kind": cur["kind"], "currency": cur["currency"]})
    accts_save(lst)


def accounts_info():
    cur = accts_current()
    accts_remember(cur)
    return {"current": cur, "saved": accts_load()}


def account_add(login, server, kind):
    try:
        login = int(login)
    except (TypeError, ValueError):
        return {"error": "the login must be the account number (digits only)"}
    server = str(server or "").strip()
    if not server:
        return {"error": "type the server name exactly as MT5 shows it (for example Exness-MT5Trial9)"}
    lst = accts_load()
    if not any(int(a["login"]) == login and a["server"] == server for a in lst):
        lst.append({"login": login, "server": server, "kind": "real" if kind == "real" else "demo"})
        accts_save(lst)
    return {"ok": True, **accounts_info()}


def account_remove(login, server):
    cur = accts_current()
    if cur and int(login) == cur["login"] and server == cur["server"]:
        return {"error": "that is the account you are connected to; switch to another one first"}
    accts_save([a for a in accts_load() if not (int(a["login"]) == int(login) and a["server"] == server)])
    return {"ok": True, **accounts_info()}


def account_switch(login, server):
    """Log the MT5 terminal into another saved account (the password saved in MT5 is used) and reset the chart's caches."""
    if not ACCT_SWITCH_LOCK.acquire(blocking=False):
        return {"error": "an account switch is already running"}
    try:
        try:
            login = int(login)
        except (TypeError, ValueError):
            return {"error": "bad login"}
        ent = next((a for a in accts_load() if int(a["login"]) == login and (not server or a["server"] == server)), None)
        if not ent:
            return {"error": "that account is not in your list"}
        cur = accts_current()
        if cur and cur["login"] == login and cur["server"] == ent["server"]:
            return {"ok": True, **accounts_info()}
        with MT5_LOCK:
            ok = mt5.login(login, server=ent["server"])
            err = None if ok else mt5.last_error()
        if not ok:
            return {"error": f"MT5 would not log in to {login} on {ent['server']} ({err}). Open MT5 once, File > Login to Trade Account, "
                             "choose this account and tick 'Save password', then try again."}
        now = None
        for _ in range(40):                                           # wait (up to ~8 s) until the terminal reports the new account
            now = accts_current()
            with MT5_LOCK:
                term = mt5.terminal_info()
            if now and now["login"] == login and (term is None or getattr(term, "connected", True)):
                break
            time.sleep(0.2)
        else:
            return {"error": f"MT5 did not finish connecting to {login} in time. Check MT5; the chart may still be on the old account."}
        with STORES_LOCK:
            STORES.clear()
        with BUILDERS_LOCK:
            BUILDERS.clear()
        SYMBOL_DIGITS.clear()
        _tz["offset"] = None
        for k in ("armed", "done"):
            LOCK_STATE[k].clear()
        LOCK_STATE["tries"].clear()
        accts_remember(now)
        sym = default_symbol()
        log_order(f"{datetime.now():%Y-%m-%d %H:%M:%S} ACCOUNT switched to {login} {ent['server']} ({now['kind']})")
        return {"ok": True, "symbol": sym, **accounts_info()}
    finally:
        ACCT_SWITCH_LOCK.release()


# ---------------- order flow (tick rule) ----------------
def nice_step(x, point):
    """Round a price step to 1 / 2 / 2.5 / 5 x 10^k, never below the symbol's point."""
    if not x > 0:
        return point
    mag = 10 ** np.floor(np.log10(x))
    for m in (1, 2, 2.5, 5, 10):
        if x <= m * mag:
            return float(max(point, round(m * mag, 10)))
    return float(max(point, x))


def bar_bounds(sym, kind, p, since=None):
    """(ids, start_ms, end_ms) of the chart's bars: time bars run [start, start + interval); tick / Kagi bars
    run until the next bar starts; a Renko brick holds the ticks after the previous brick up to its own."""
    rows, _ = get_bars(sym, kind, p, None if kind in ("renko",) else since)
    if not rows:
        return np.empty(0, np.int64), np.empty(0, np.int64), np.empty(0, np.int64)
    ids = np.array([r[0] for r in rows], dtype=float)
    rt = np.array([r[5] for r in rows], dtype=float) * 1000
    now = time.time() * 1000 + 86_400_000 * 365
    if kind == "time":
        st = rt.astype(np.int64); en = st + int(round(float(p) * 1000))
    elif kind == "renko":
        st = np.concatenate(([0.0], rt[:-1])).astype(np.int64) + 1; en = rt.astype(np.int64) + 1
        if since is not None:
            keep = ids >= since; ids, st, en = ids[keep], st[keep], en[keep]
    else:
        st = rt.astype(np.int64); en = np.concatenate((rt[1:], [now])).astype(np.int64)
    return ids, st, en


def flow_delta(sym, kind, p, since=None):
    st = store_for(sym)
    ids, a, b = bar_bounds(sym, kind, p, since)
    t, _, _, cb, cs = st.flow_view()
    if len(t) == 0 or len(ids) == 0:
        return {"ids": [], "buy": [], "sell": []}
    i0, i1 = np.searchsorted(t, a, "left"), np.searchsorted(t, b, "left")
    keep = a >= t[0]                                    # bars older than the tick history have no flow data
    buy, sell = (cb[i1] - cb[i0])[keep], (cs[i1] - cs[i0])[keep]
    ids = ids[keep]
    return {"ids": [int(x) if float(x).is_integer() else float(x) for x in ids], "buy": buy.tolist(), "sell": sell.tolist()}


def flow_profile(sym, t0, t1, rows=24, step=None):
    """Volume at price (ticks, split buy / sell) between two real times in seconds."""
    st = store_for(sym)
    t, b, sg, _, _ = st.flow_view()
    i0, i1 = np.searchsorted(t, int(t0 * 1000), "left"), np.searchsorted(t, int(t1 * 1000), "left")
    if i1 <= i0:
        return {"ticks": 0}
    pb, ps = b[i0:i1], sg[i0:i1]
    point = symbol_point(sym)
    lo, hi = float(pb.min()), float(pb.max())
    step = float(step) if step else nice_step((hi - lo) / max(1, int(rows)), point)
    k = np.floor(pb / step + 1e-9).astype(np.int64)
    base = int(k.min()); k -= base
    n = int(k.max()) + 1
    buy = np.bincount(k, weights=(ps > 0), minlength=n).astype(np.int64)
    sell = np.bincount(k, weights=(ps < 0), minlength=n).astype(np.int64)
    return {"ticks": int(i1 - i0), "base": base, "step": step, "buy": buy.tolist(), "sell": sell.tolist(),
            "from": float(t[i0]) / 1000, "to": float(t[i1 - 1]) / 1000, "covered": bool(t0 * 1000 >= t[0])}


def flow_footprint(sym, starts, ends, step):
    """Per bar: buy / sell ticks at each price row of size `step`."""
    st = store_for(sym)
    t, b, sg, cb, cs = st.flow_view()
    out = []
    if len(t) == 0:
        return out
    a = np.searchsorted(t, (np.asarray(starts) * 1000).astype(np.int64), "left")
    z = np.searchsorted(t, (np.asarray(ends) * 1000).astype(np.int64), "left")
    for s0, i0, i1 in zip(starts, a, z):
        if i1 <= i0 or s0 * 1000 < t[0]:
            out.append(None); continue
        k = np.floor(b[i0:i1] / step + 1e-9).astype(np.int64)
        base = int(k.min()); k -= base
        n = int(k.max()) + 1
        sgn = sg[i0:i1]
        out.append([base, np.bincount(k, weights=(sgn > 0), minlength=n).astype(int).tolist(),
                    np.bincount(k, weights=(sgn < 0), minlength=n).astype(int).tolist()])
    return out


_POINTS = {}


def symbol_point(sym):
    if sym not in _POINTS:
        with MT5_LOCK:
            info = mt5.symbol_info(sym)
        _POINTS[sym] = float(info.point) if info and info.point else 0.01
    return _POINTS[sym]


def get_bars(sym, kind, p, since, wick=False, wm=0.0):
    if kind == "time":
        sec = float(p)
        if sec >= 60 and sec % 60 == 0:
            return rate_bars(sym, int(sec), since), {}
        bd = builder_for(sym, "time", sec)
    else:
        bd = builder_for(sym, "renkow" if kind == "renko" and wick else kind, float(p) if kind in ("renko", "kagi") else int(p), wm)
    rows = bd.rows
    if since is not None:
        lo, hi = 0, len(rows)                          # rows are sorted by id: binary search
        while lo < hi:
            mid = (lo + hi) // 2
            if rows[mid][0] < since:
                lo = mid + 1
            else:
                hi = mid
        out = [list(r) for r in rows[lo:]]
    else:
        out = [list(r) for r in rows[-(MAX_RENKO_SENT if kind in ("renko", "kagi") else MAX_BARS_SENT):]]
    extra = {"cnt": bd.cnt} if kind == "tick" else {}
    return out, extra


# ---------------- chart library (kept next to this file so the page loads instantly and offline) ----------------
LIB_FILE = HERE / "lightweight-charts.js"
LIB_URL = "https://unpkg.com/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js"


def ensure_library():
    """Download the chart library once. If it can't be downloaded the page falls back to the internet copy."""
    try:
        if LIB_FILE.exists() and LIB_FILE.stat().st_size > 100_000:
            return
        import urllib.request
        print("Saving the chart library locally (one time)...")
        with urllib.request.urlopen(LIB_URL, timeout=30) as r:
            data = r.read()
        if len(data) > 100_000 and b"createChart" in data:
            LIB_FILE.write_bytes(data)
    except Exception as e:
        print("  could not save it (the page will load it from the internet):", e)


def library_bytes():
    try:
        return LIB_FILE.read_bytes() if LIB_FILE.exists() and LIB_FILE.stat().st_size > 100_000 else None
    except Exception:
        return None


def make_handler(default_sym):
    page = (HERE / "chart.html").read_bytes()

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, body, ctype="application/json", code=200):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def js(self, obj, code=200):
            self.send(json.dumps(obj).encode(), code=code)

        def do_GET(self):
            url = urlparse(self.path)
            if url.path == "/api/tg":
                return self.js(TGX.get("/api/tg"))
            q = {k: v[0] for k, v in parse_qs(url.query).items()}
            if url.path == "/api/viz":                                   # the page says every second whether it can be seen
                VIZ[q.get("w", "0")[:8]] = (time.time(), q.get("v") == "1")
                return self.js({"ok": True})
            if url.path == "/api/tradelog":
                t = TLOG
                return self.js({"enabled": bool(t and t.cfg.get("enabled", True)), "dir": str(TRADE_LOG_DIR), "visible": chart_visible(),
                                "recent": t.recent() if t else [], "format": t.cfg.get("format") if t else "png"})
            try:
                if url.path.startswith("/static/") and webstatic.serve(self, url.path):
                    return
                if url.path == "/lightweight-charts.js":
                    lib = library_bytes()
                    if lib is None:
                        return self.send_error(404)
                    self.send_response(200)
                    self.send_header("Content-Type", "application/javascript")
                    self.send_header("Cache-Control", "max-age=604800")
                    self.end_headers()
                    self.wfile.write(lib)
                    return
                if url.path == "/grid":
                    return self.send((HERE / "grid.html").read_bytes(), "text/html; charset=utf-8")
                if url.path in ("/", "/index.html"):
                    return self.send((HERE / "chart.html").read_bytes(), "text/html; charset=utf-8")   # read fresh: a new chart.html shows after a refresh
                if url.path == "/api/symbols":
                    return self.js({"default": default_sym, "symbols": symbol_list(), "srvOffset": broker_offset(default_sym)})
                sym = q.get("symbol") or default_sym
                if url.path == "/api/meta":
                    info = ensure_symbol(sym)
                    return self.js({"symbol": sym, "digits": info.digits, "point": info.point,
                                    "desc": getattr(info, "description", ""), "box": suggest_box(sym, info.point),
                                    "srvOffset": broker_offset(sym)})
                if url.path == "/api/delta":
                    ensure_symbol(sym)
                    kind = q.get("kind", "time")
                    since = q.get("since")
                    return self.js(flow_delta(sym, kind, float(q.get("p", "15")), float(since) if since else None))
                if url.path == "/api/profile":
                    ensure_symbol(sym)
                    return self.js(flow_profile(sym, float(q["t0"]), float(q["t1"]), int(q.get("rows", 24)),
                                                float(q["step"]) if q.get("step") else None))
                if url.path == "/api/footprint":
                    ensure_symbol(sym)
                    s_ = [float(x) for x in q.get("s", "").split(",") if x]
                    e_ = [float(x) for x in q.get("e", "").split(",") if x]
                    if len(s_) != len(e_) or len(s_) > 600:
                        return self.js({"error": "bad footprint request"}, 400)
                    step = float(q.get("step", "0")) or symbol_point(sym) * 100
                    return self.js({"step": step, "bars": flow_footprint(sym, s_, e_, step)})
                if url.path == "/api/bars":
                    ensure_symbol(sym)
                    kind = q.get("kind", "time")
                    if kind not in ("time", "tick", "renko", "kagi"):
                        return self.js({"error": "unknown chart kind"}, 400)
                    p = float(q.get("p", "15"))
                    if not p > 0:
                        return self.js({"error": "interval must be above zero"}, 400)
                    since = q.get("since")
                    rows, extra = get_bars(sym, kind, p, float(since) if since is not None else None, q.get("wick") == "1", float(q.get("wm", "0") or 0))
                    hrs = float(q.get("hours", "0") or 0)
                    if since is None and hrs > 0 and kind == "time" and p < 60 and rows:
                        cut = rows[-1][0] - hrs * 3600        # second charts: only the newest N hours
                        lo, hi = 0, len(rows)
                        while lo < hi:
                            mid = (lo + hi) // 2
                            if rows[mid][0] < cut:
                                lo = mid + 1
                            else:
                                hi = mid
                        rows = rows[lo:]
                    return self.js({"symbol": sym, "kind": kind, "p": p, "bars": rows, "status": status(sym), "wick": q.get("wick") == "1", **extra})
                if url.path == "/api/history":
                    return self.js(history(int(q.get("days", "90"))))
                if url.path == "/api/account":
                    ensure_symbol(sym)
                    return self.js(account(sym))
                if url.path == "/api/accounts":
                    return self.js(accounts_info())
                if url.path == "/api/lock":
                    return self.js({"cfg": LOCK, "log": LOCK_LOG[-12:]})
                self.send_error(404)
            except Exception as e:
                self.js({"error": str(e)}, 500)

        def do_POST(self):
            url = urlparse(self.path)
            if url.path.startswith("/api/tg"):                       # Telegram alerts (screenshots are bigger than order requests)
                try:
                    n = int(self.headers.get("Content-Length", "0"))
                    if n > tg_alerts.MAX_BODY:
                        return self.js({"error": "request too large"}, 400)
                    res = TGX.post(url.path, self.headers, self.rfile.read(n))
                    return self.js(*res) if res else self.send_error(404)
                except Exception as e:
                    return self.js({"error": str(e)}, 500)
            try:
                # Only this chart page may send orders: right host (no DNS tricks), same origin, JSON, secret token.
                host = self.headers.get("Host", "")
                origin = self.headers.get("Origin")
                ok_hosts = (f"127.0.0.1:{PORT}", f"localhost:{PORT}")
                if (host not in ok_hosts or (origin and origin not in tuple("http://" + h for h in ok_hosts))
                        or not self.headers.get("Content-Type", "").startswith("application/json")
                        or not secrets.compare_digest(self.headers.get("X-Chart-Token", ""), TOKEN)):
                    return self.js({"error": "refused: not from this chart page"}, 403)
                n = int(self.headers.get("Content-Length", "0"))
                if n > 10000:
                    return self.js({"error": "request too large"}, 400)
                body = json.loads(self.rfile.read(n) or b"{}")
                if url.path == "/api/order":
                    ensure_symbol(str(body.get("symbol", "")))
                    return self.js(place_limit(body) if body.get("type") in ("limit", "stop") else place_order(body))
                if url.path == "/api/acctswitch":
                    return self.js(account_switch(body.get("login"), body.get("server")))
                if url.path == "/api/acctadd":
                    return self.js(account_add(body.get("login"), body.get("server"), body.get("kind")))
                if url.path == "/api/acctremove":
                    return self.js(account_remove(body.get("login"), body.get("server")))
                if url.path == "/api/lockcfg":
                    err = lock_config(body)
                    return self.js({"error": err} if err else {"ok": True, "cfg": LOCK})
                if url.path == "/api/cancel":
                    return self.js(cancel_order(body.get("ticket")))
                if url.path == "/api/tradelog":
                    if TLOG:
                        if "enabled" in body:
                            TLOG.set_enabled(bool(body["enabled"]))
                        if body.get("format") in ("png", "jpg"):
                            TLOG.cfg["format"] = body["format"]; TLOG.set_enabled(TLOG.cfg.get("enabled", True))
                    return self.js({"ok": True, "enabled": bool(TLOG and TLOG.cfg.get("enabled", True))})
                if url.path == "/api/ordmodify":
                    return self.js(modify_order(body.get("ticket"), body.get("price"), body.get("sl"), body.get("tp")))
                if url.path == "/api/modify":
                    return self.js(modify_position(body.get("ticket"), body.get("sl"), body.get("tp")))
                if url.path == "/api/close":
                    t = body.get("tickets")
                    return self.js(close_positions([int(x) for x in t] if t is not None else None, body.get("symbol") or None, body.get("volume")))
                self.send_error(404)
            except Exception as e:
                self.js({"error": str(e)}, 500)

    return Handler


def open_in_chrome(url):
    """Open the chart in Google Chrome (falls back to the normal default browser if Chrome cannot be found)."""
    import shutil, subprocess
    paths = []
    if sys.platform.startswith("win"):
        for env in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
            base = os.environ.get(env)
            if base:
                paths.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
        try:
            import winreg
            for root in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                try:
                    with winreg.OpenKey(root, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe") as k:
                        paths.insert(0, winreg.QueryValue(k, None))
                except OSError:
                    pass
        except Exception:
            pass
    elif sys.platform == "darwin":
        paths.append("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    else:
        paths += [shutil.which(n) or "" for n in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser")]
    for p in paths:
        if p and os.path.exists(p):
            try:
                subprocess.Popen([p, url])
                return
            except Exception:
                pass
    webbrowser.open(url)


def main():
    connect()
    sym = default_symbol()
    if not sym:
        fail("No symbols found in MT5. Add some to Market Watch and try again.")
    print(f"Default symbol: {sym}")
    threading.Thread(target=live_loop, daemon=True).start()
    global TLOG
    TLOG = trade_log.TradeLog(mt5, MT5_LOCK, TRADE_LOG_DIR, chart_visible)
    threading.Thread(target=TLOG.loop, daemon=True).start()
    print(f"Trade journal: {TRADE_LOG_DIR}  ({'on' if TLOG.cfg.get('enabled', True) else 'off'})")
    lock_load()
    accts_remember()
    threading.Thread(target=lock_loop, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", PORT), make_handler(sym))
    url = f"http://127.0.0.1:{PORT}"
    print(f"\nChart running at {url}  (keep this window open, Ctrl+C to stop)")
    ensure_library()
    open_in_chrome(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
        mt5.shutdown()
        print("Stopped.")


if __name__ == "__main__":
    main()
