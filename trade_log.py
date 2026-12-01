"""Trade journal: every pending order, entry and exit (stop loss, take profit or manual) is written to a folder with
screenshots of your whole screen at that moment.

    trade_logs/
      2026-12-01/                                   one folder per day
        summary.csv, summary.txt                    every closed trade of the day and the day's total
        14-32-05_XAUUSDm_WIN_+12.34_#123456/        one folder per trade: time of entry, symbol, result, profit / loss, ticket
          01_pending_14-31-40.png                   screenshots: pending order placed, entry, exit (SL / TP / manual)
          02_entry_14-32-05.png
          03_exit_TP_14-41-10.png
          trade.json                                all the details (prices, lots, SL / TP, commission, swap, every event)

A screenshot is only taken while your chart page is open AND visible (not minimised, not on a hidden browser tab). The page
tells the server every second whether it is visible. If it is not, the event is still logged, without a picture.
The screenshot is a copy of the whole screen (all monitors) made by Pillow if it is installed (pip install pillow), otherwise
by Windows itself (no extra package needed).
"""
import csv
import json
import os
import re
import threading
import time
import zlib
import struct
from datetime import datetime
from pathlib import Path

import numpy as np

# MT5 deal reasons
REASON_NAMES = {4: "SL", 5: "TP", 6: "STOP-OUT"}
HIDDEN_NOTE = "no screenshot: the chart was not open / visible at that moment"


def safe(s):
    return re.sub(r'[\\/:*?"<>|\s]+', "_", str(s)).strip("_") or "x"


def money(v):
    return f"{v:+.2f}"


# ---------------- screen capture ----------------
def _png_bytes(rgb):
    """rgb: uint8 array (h, w, 3) -> PNG file bytes (no extra package needed)."""
    h, w, _ = rgb.shape
    raw = np.zeros((h, w * 3 + 1), np.uint8)
    raw[:, 1:] = rgb.reshape(h, w * 3)

    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw.tobytes(), 3)) + chunk(b"IEND", b""))


def _gdi_grab():
    """Whole virtual screen (all monitors) through Windows itself. Returns an (h, w, 3) uint8 array."""
    import ctypes
    from ctypes import wintypes
    user32, gdi32 = ctypes.windll.user32, ctypes.windll.gdi32
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)               # real pixels on scaled (125 % / 150 %) displays
    except Exception:
        try:
            user32.SetProcessDPIAware()
        except Exception:
            pass
    x, y, w, h = (user32.GetSystemMetrics(i) for i in (76, 77, 78, 79))
    vp = ctypes.c_void_p
    user32.GetDC.restype, user32.GetDC.argtypes = vp, [vp]
    user32.ReleaseDC.argtypes = [vp, vp]
    gdi32.CreateCompatibleDC.restype, gdi32.CreateCompatibleDC.argtypes = vp, [vp]
    gdi32.CreateCompatibleBitmap.restype, gdi32.CreateCompatibleBitmap.argtypes = vp, [vp, ctypes.c_int, ctypes.c_int]
    gdi32.SelectObject.restype, gdi32.SelectObject.argtypes = vp, [vp, vp]
    gdi32.BitBlt.restype = ctypes.c_int
    gdi32.BitBlt.argtypes = [vp, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, vp, ctypes.c_int, ctypes.c_int, wintypes.DWORD]
    gdi32.GetDIBits.restype = ctypes.c_int
    gdi32.DeleteObject.argtypes = [vp]
    gdi32.DeleteDC.argtypes = [vp]

    class BIH(ctypes.Structure):
        _fields_ = [("biSize", wintypes.DWORD), ("biWidth", ctypes.c_long), ("biHeight", ctypes.c_long), ("biPlanes", wintypes.WORD),
                    ("biBitCount", wintypes.WORD), ("biCompression", wintypes.DWORD), ("biSizeImage", wintypes.DWORD),
                    ("biXPelsPerMeter", ctypes.c_long), ("biYPelsPerMeter", ctypes.c_long), ("biClrUsed", wintypes.DWORD),
                    ("biClrImportant", wintypes.DWORD)]
    hdc = user32.GetDC(None)
    mdc = gdi32.CreateCompatibleDC(hdc)
    bmp = gdi32.CreateCompatibleBitmap(hdc, w, h)
    old = gdi32.SelectObject(mdc, bmp)
    try:
        if not gdi32.BitBlt(mdc, 0, 0, w, h, hdc, x, y, 0x00CC0020 | 0x40000000):        # SRCCOPY | CAPTUREBLT
            raise OSError("BitBlt failed")
        bi = BIH(ctypes.sizeof(BIH), w, -h, 1, 32, 0, 0, 0, 0, 0, 0)                    # negative height = top-down rows
        buf = (ctypes.c_ubyte * (w * h * 4))()
        if not gdi32.GetDIBits(mdc, bmp, 0, h, buf, ctypes.byref(bi), 0):
            raise OSError("GetDIBits failed")
    finally:
        gdi32.SelectObject(mdc, old)
        gdi32.DeleteObject(bmp)
        gdi32.DeleteDC(mdc)
        user32.ReleaseDC(None, hdc)
    return np.frombuffer(buf, np.uint8).reshape(h, w, 4)[:, :, [2, 1, 0]]


def grab_screen(path, fmt="png", all_screens=True):
    """Save a copy of the screen to `path` (extension is chosen from fmt). Returns the final path."""
    path = Path(path)
    if os.environ.get("TRADE_LOG_TEST"):                          # used by the automatic tests only (no screen in the cloud)
        p = path.with_suffix(".png"); p.write_bytes(_png_bytes((np.random.rand(40, 60, 3) * 255).astype("uint8"))); return p
    try:
        from PIL import ImageGrab
        try:
            im = ImageGrab.grab(all_screens=all_screens)
        except TypeError:
            im = ImageGrab.grab()
        if fmt == "jpg":
            p = path.with_suffix(".jpg"); im.convert("RGB").save(p, quality=92)
        else:
            p = path.with_suffix(".png"); im.save(p)
        return p
    except Exception:
        pass                                                      # Pillow missing or failing: use Windows itself
    arr = _gdi_grab()
    p = path.with_suffix(".png")
    p.write_bytes(_png_bytes(arr))
    return p


# ---------------- the journal ----------------
class TradeLog:
    def __init__(self, mt5, mt5_lock, root, visible_fn, grab=grab_screen, log=print):
        self.mt5, self.lock, self.root, self.visible, self.grab, self.log = mt5, mt5_lock, Path(root), visible_fn, grab, log
        self.cfgfile = self.root / "trade_log.json"
        self.cfg = {"enabled": True, "format": "png", "all_screens": True, "delay": 0.8}
        try:
            self.cfg.update(json.loads(self.cfgfile.read_text(encoding="utf-8")))
        except Exception:
            pass
        self.pos, self.ord, self.dirs, self.meta = {}, {}, {}, {}
        self.gone_pos, self.gone_ord = {}, {}              # ticket -> polls it has been missing
        self.first, self.errors = True, 0
        self.mu = threading.RLock()

    # --- settings
    def set_enabled(self, on):
        self.cfg["enabled"] = bool(on)
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            self.cfgfile.write_text(json.dumps(self.cfg, indent=1), encoding="utf-8")
        except Exception as e:
            self.log("trade log: could not save the setting:", e)

    # --- folders
    def day_dir(self, ts):
        d = self.root / datetime.fromtimestamp(ts).strftime("%Y-%m-%d")
        d.mkdir(parents=True, exist_ok=True)
        return d

    def find_dir(self, ticket):
        d = self.dirs.get(ticket)
        if d and d.exists():
            return d
        tag = f"#{ticket}"
        if self.root.exists():
            for day in sorted(self.root.iterdir(), reverse=True)[:5]:
                if day.is_dir():
                    for t in day.iterdir():
                        if t.is_dir() and t.name.endswith("_" + tag):
                            self.dirs[ticket] = t
                            return t
        return None

    def make_dir(self, ticket, symbol, ts, state):
        d = self.find_dir(ticket)
        if d:
            return d
        name = f"{datetime.fromtimestamp(ts).strftime('%H-%M-%S')}_{safe(symbol)}_{state}_#{ticket}"
        d = self.day_dir(ts) / name
        d.mkdir(parents=True, exist_ok=True)
        self.dirs[ticket] = d
        return d

    def rename(self, ticket, new_state, amount=None):
        d = self.find_dir(ticket)
        if not d:
            return None
        m = re.match(r"^(\d\d-\d\d-\d\d)_(.+?)_(?:OPEN|PENDING|WIN|LOSS|BREAKEVEN|CANCELLED)(?:_[+-]?\d+(?:\.\d+)?)?_#\d+$", d.name)
        if not m:
            return d
        name = f"{m.group(1)}_{m.group(2)}_{new_state}" + (f"_{money(amount)}" if amount is not None else "") + f"_#{ticket}"
        nd = d.with_name(name)
        if nd != d:
            try:
                d.rename(nd)
                self.dirs[ticket] = nd
                return nd
            except OSError as e:
                self.log("trade log: could not rename the folder (it is open somewhere?):", e)
        return d

    # --- trade.json
    def load(self, ticket, d):
        m = self.meta.get(ticket)
        if m is None:
            try:
                m = json.loads((d / "trade.json").read_text(encoding="utf-8"))
            except Exception:
                m = {"ticket": ticket, "events": []}
            self.meta[ticket] = m
        return m

    def save(self, ticket):
        d, m = self.find_dir(ticket), self.meta.get(ticket)
        if d and m is not None:
            try:
                (d / "trade.json").write_text(json.dumps(m, indent=1), encoding="utf-8")
            except Exception as e:
                self.log("trade log: could not write trade.json:", e)

    # --- events
    def event(self, ticket, symbol, ts, state, kind, note="", shot=True, **extra):
        """Write an event into the trade's journal and (if the chart is visible) take a screenshot after a short delay."""
        with self.mu:
            d = self.make_dir(ticket, symbol, ts, state)
            m = self.load(ticket, d)
            m.update({"symbol": symbol})
            ev = {"time": datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M:%S"), "type": kind, "note": note, "screenshot": None}
            ev.update(extra)
            m["events"].append(ev)
            self.save(ticket)
        if shot:
            if self.visible():
                n = sum(1 for e in m["events"] if e.get("screenshot")) + 1
                stamp = datetime.fromtimestamp(ts).strftime("%H-%M-%S")
                threading.Thread(target=self._shoot, args=(ticket, ev, f"{n:02d}_{safe(kind)}_{stamp}"), daemon=True).start()
            else:
                ev["note"] = (ev["note"] + "  " if ev["note"] else "") + HIDDEN_NOTE
                with self.mu:
                    self.save(ticket)
        return ev

    def _shoot(self, ticket, ev, name):
        time.sleep(float(self.cfg.get("delay", 0.8)))        # let the chart draw the fill / the closed line first
        if not self.visible():
            with self.mu:
                ev["note"] = (ev["note"] + "  " if ev["note"] else "") + HIDDEN_NOTE
                self.save(ticket)
            return
        try:
            with self.mu:                                   # the folder may have been renamed (pending -> open) since the event
                d = self.find_dir(ticket) or self.make_dir(ticket, "x", time.time(), "OPEN")
                base = d / name
            p = self.grab(base, self.cfg.get("format", "png"), self.cfg.get("all_screens", True))
            with self.mu:
                ev["screenshot"] = Path(p).name
                self.save(ticket)
        except Exception as e:
            with self.mu:
                ev["note"] = (ev["note"] + "  " if ev["note"] else "") + f"screenshot failed: {e}"
                self.save(ticket)
            self.log("trade log: screenshot failed:", e)

    # --- watching MT5
    def poll(self):
        if not self.cfg.get("enabled", True):
            self.first = True                              # when it is switched on again, start from what is open then
            return
        mt5 = self.mt5
        with self.lock:
            pos = {p.ticket: p for p in (mt5.positions_get() or ())}
            orders = {o.ticket: o for o in (mt5.orders_get() or ())}
        now = time.time()
        if self.first:
            self.pos = {t: self._pinfo(p) for t, p in pos.items()}
            self.ord = {t: self._oinfo(o) for t, o in orders.items()}
            self.first = False
            return
        # new pending orders
        for t, o in orders.items():
            if t not in self.ord:
                i = self._oinfo(o); self.ord[t] = i
                self.event(t, i["symbol"], now, "PENDING", "pending_placed",
                           f"{i['side']} {i['kind']} {i['volume']} lot @ {i['price']}  SL {i['sl']}  TP {i['tp']}", price=i["price"], sl=i["sl"], tp=i["tp"])
                self._head(t, i, "pending")
            else:
                old = self.ord[t]; i = self._oinfo(o)
                if (old["price"], old["sl"], old["tp"]) != (i["price"], i["sl"], i["tp"]):
                    self.ord[t] = i
                    self.event(t, i["symbol"], now, "PENDING", "pending_modified", f"price {old['price']} -> {i['price']}  SL {old['sl']} -> {i['sl']}  TP {old['tp']} -> {i['tp']}", shot=False)
        # new positions / changes
        for t, p in pos.items():
            i = self._pinfo(p)
            if t not in self.pos:
                self.pos[t] = i
                self.gone_ord.pop(t, None)
                self.event(t, i["symbol"], now, "OPEN", "entry", f"{i['side']} {i['volume']} lot @ {i['price']}  SL {i['sl']}  TP {i['tp']}", price=i["price"], sl=i["sl"], tp=i["tp"])
                self.rename(t, "OPEN")
                self._head(t, i, "open")
            else:
                old = self.pos[t]
                if i["volume"] < old["volume"] - 1e-9:
                    self.event(t, i["symbol"], now, "OPEN", "partial_close", f"closed {round(old['volume'] - i['volume'], 4)} lot, {i['volume']} left")
                if (old["sl"], old["tp"]) != (i["sl"], i["tp"]):
                    self.event(t, i["symbol"], now, "OPEN", "sl_tp_changed", f"SL {old['sl']} -> {i['sl']}  TP {old['tp']} -> {i['tp']}", shot=False, sl=i["sl"], tp=i["tp"])
                self.pos[t] = i
        # pending orders that went away: filled (a position with that ticket exists) or cancelled / expired
        for t in [t for t in self.ord if t not in orders]:
            if t in pos or t in self.pos:
                self.ord.pop(t, None); continue
            self.gone_ord[t] = self.gone_ord.get(t, 0) + 1
            if self.gone_ord[t] >= 4:                      # a fill shows up as a position within a poll or two
                i = self.ord.pop(t); self.gone_ord.pop(t, None)
                self.event(t, i["symbol"], now, "PENDING", "pending_removed", "cancelled / expired / deleted", shot=False)
                self.rename(t, "CANCELLED")
        # closed positions
        for t in [t for t in self.pos if t not in pos]:
            self.gone_pos[t] = self.gone_pos.get(t, 0) + 1
            info = self._closing(t)
            if info is None and self.gone_pos[t] < 6:
                continue                                    # the closing deal is not in the history yet
            old = self.pos.pop(t); self.gone_pos.pop(t, None)
            self._closed(t, old, info, now)

    def _pinfo(self, p):
        return {"symbol": p.symbol, "side": "buy" if p.type == 0 else "sell", "volume": float(p.volume), "price": p.price_open,
                "sl": p.sl, "tp": p.tp, "time": int(getattr(p, "time", time.time()))}

    def _oinfo(self, o):
        kinds = {2: "limit", 3: "limit", 4: "stop", 5: "stop", 6: "stop-limit", 7: "stop-limit"}
        return {"symbol": o.symbol, "side": "buy" if o.type in (0, 2, 4, 6) else "sell", "kind": kinds.get(o.type, "pending"),
                "volume": float(getattr(o, "volume_current", getattr(o, "volume_initial", 0))), "price": o.price_open, "sl": o.sl, "tp": o.tp}

    def _head(self, t, i, state):
        with self.mu:
            m = self.meta.get(t)
            if m is not None:
                m.update({"side": i["side"], "volume": i["volume"], "state": state})
                if state == "open":
                    m.update({"entry_price": i["price"], "entry_time": datetime.fromtimestamp(i["time"]).strftime("%Y-%m-%d %H:%M:%S")})
                    m["sl"], m["tp"] = i["sl"], i["tp"]
                else:
                    m.update({"pending_price": i["price"], "kind": i["kind"], "sl": i["sl"], "tp": i["tp"]})
                self.save(t)

    def _closing(self, ticket):
        mt5 = self.mt5
        with self.lock:
            ds = list(mt5.history_deals_get(position=ticket) or ())
        outs = [d for d in ds if d.entry != 0]
        if not outs:
            return None
        net = sum(d.profit + d.commission + getattr(d, "swap", 0) + getattr(d, "fee", 0) for d in ds)
        last = max(outs, key=lambda d: (d.time, d.ticket))
        reason = getattr(last, "reason", None)
        name = REASON_NAMES.get(reason)
        if not name:
            c = (getattr(last, "comment", "") or "").lower()
            name = "SL" if c.startswith("[sl") or c.startswith("sl ") else "TP" if c.startswith("[tp") or c.startswith("tp ") else "MANUAL"
        return {"net": round(net, 2), "profit": round(sum(d.profit for d in ds), 2), "commission": round(sum(d.commission + getattr(d, "fee", 0) for d in ds), 2),
                "swap": round(sum(getattr(d, "swap", 0) for d in ds), 2), "price": last.price, "time": int(last.time), "reason": name,
                "volume": round(sum(d.volume for d in outs), 4)}

    def _closed(self, t, old, info, now):
        info = info or {"net": 0.0, "profit": 0.0, "commission": 0.0, "swap": 0.0, "price": None, "time": int(now), "reason": "MANUAL", "volume": old["volume"]}
        net = info["net"]
        outcome = "WIN" if net > 0.004 else "LOSS" if net < -0.004 else "BREAKEVEN"
        ev = self.event(t, old["symbol"], now, "OPEN", f"exit_{info['reason']}",
                        f"closed by {info['reason']} @ {info['price']}   net {money(net)}", price=info["price"], net=net)
        with self.mu:
            m = self.load(t, self.make_dir(t, old["symbol"], now, "OPEN"))
            m.update({"state": "closed", "outcome": outcome, "net": net, "profit": info["profit"], "commission": info["commission"], "swap": info["swap"],
                      "exit_price": info["price"], "exit_reason": info["reason"],
                      "exit_time": datetime.fromtimestamp(info["time"]).strftime("%Y-%m-%d %H:%M:%S"),
                      "side": old["side"], "volume": info["volume"], "entry_price": old["price"], "sl": old["sl"], "tp": old["tp"]})
            self.save(t)
        # the picture is taken a moment from now: rename the folder once it is written
        threading.Thread(target=self._finish, args=(t, outcome, net, old, info), daemon=True).start()

    def _finish(self, t, outcome, net, old, info):
        time.sleep(float(self.cfg.get("delay", 0.8)) + 4.0)    # screenshot thread finishes first
        with self.mu:
            self.rename(t, outcome, net)
            self.save(t)
            self._summary(self.find_dir(t))

    def _summary(self, tdir):
        if not tdir:
            return
        day = tdir.parent
        rows, total = [], 0.0
        for t in sorted(day.iterdir()):
            f = t / "trade.json"
            if t.is_dir() and f.exists():
                try:
                    m = json.loads(f.read_text(encoding="utf-8"))
                except Exception:
                    continue
                if m.get("state") == "closed":
                    total += m.get("net", 0.0)
                    rows.append([m.get("entry_time", ""), m.get("exit_time", ""), m.get("symbol", ""), m.get("side", ""), m.get("volume", ""), m.get("entry_price", ""),
                                 m.get("exit_price", ""), m.get("exit_reason", ""), m.get("outcome", ""), m.get("profit", ""), m.get("commission", ""), m.get("swap", ""),
                                 m.get("net", ""), t.name])
        try:
            with open(day / "summary.csv", "w", newline="", encoding="utf-8") as fh:
                w = csv.writer(fh)
                w.writerow(["entry time", "exit time", "symbol", "side", "lots", "entry", "exit", "exit by", "result", "profit", "commission", "swap", "net", "folder"])
                w.writerows(rows)
            wins = sum(1 for r in rows if r[8] == "WIN")
            (day / "summary.txt").write_text(f"{day.name}: {len(rows)} closed trades, {wins} wins, {sum(1 for r in rows if r[8] == 'LOSS')} losses, net {money(total)}\n", encoding="utf-8")
        except Exception as e:
            self.log("trade log: could not write the summary:", e)

    # --- for the page
    def recent(self, limit=15):
        out = []
        if self.root.exists():
            for day in sorted((d for d in self.root.iterdir() if d.is_dir()), reverse=True)[:3]:
                for t in sorted((x for x in day.iterdir() if x.is_dir()), reverse=True):
                    n = len([f for f in t.iterdir() if f.suffix in (".png", ".jpg")])
                    out.append({"day": day.name, "name": t.name, "shots": n})
                    if len(out) >= limit:
                        return out
        return out

    def loop(self):
        while True:
            try:
                self.poll()
                self.errors = 0
            except Exception as e:
                self.errors += 1
                if self.errors in (1, 20):
                    self.log("trade log:", e)
            time.sleep(1.0)
