"""Serves the chart page's own files for both servers.

The program is kept as many small files in static/ (01-core.js ... 30-replay.js) so it is easy to work on, but the browser
gets them as ONE file, /static/app.js: the parts joined in name order, compressed, with an ETag. That is the same program as
the old single page, in one request. The style sheet is /static/chart.css.
Files are read from disk when they change, so an updated part shows after a refresh. The browser keeps its copy and asks
"changed?" each time: an unchanged file costs a tiny 304 answer, and Chrome can reuse its compiled code of it."""
import gzip
import re
import threading
from pathlib import Path

DIR = Path(__file__).resolve().parent / "static"
OK = re.compile(r"^/static/([A-Za-z0-9._-]+\.(?:js|css))$")
TYPES = {"js": "application/javascript; charset=utf-8", "css": "text/css; charset=utf-8"}
_LOCK = threading.Lock()
_CACHE = {}          # name -> (signature, etag, raw bytes, gzipped bytes)


def _build(name):
    """(etag, raw, gz) for `name`; rebuilt only when a source file changed."""
    if name == "app.js":
        files = sorted(DIR.glob("[0-9][0-9]-*.js"))
        if not files:
            return None
    else:
        files = [DIR / name]
    sig = tuple((f.name, f.stat().st_mtime_ns, f.stat().st_size) for f in files)
    with _LOCK:
        c = _CACHE.get(name)
        if c and c[0] == sig:
            return c[1:]
        raw = b"".join(f.read_bytes() for f in files)
        etag = '"%x-%x"' % (hash(sig) & 0xFFFFFFFFFFFF, len(raw))
        gz = gzip.compress(raw, 6)
        _CACHE[name] = (sig, etag, raw, gz)
        return etag, raw, gz


def serve(h, path):
    """Answer GET `path` on handler `h` if it is one of our static files. Returns True when it did."""
    m = OK.match(path)
    if not m:
        return False
    name = m.group(1)
    try:
        built = _build(name)
    except OSError:
        built = None
    if not built:
        h.send_error(404)
        return True
    etag, raw, gz = built
    if h.headers.get("If-None-Match") == etag:
        h.send_response(304)
        h.send_header("ETag", etag)
        h.send_header("Cache-Control", "no-cache")
        h.end_headers()
        return True
    body, enc = (gz, "gzip") if "gzip" in (h.headers.get("Accept-Encoding") or "") else (raw, None)
    h.send_response(200)
    h.send_header("Content-Type", TYPES[name.rsplit(".", 1)[1]])
    h.send_header("Content-Length", str(len(body)))
    h.send_header("ETag", etag)
    h.send_header("Cache-Control", "no-cache")
    h.send_header("Vary", "Accept-Encoding")
    if enc:
        h.send_header("Content-Encoding", enc)
    h.end_headers()
    h.wfile.write(body)
    return True
