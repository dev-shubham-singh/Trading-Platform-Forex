"""Quick safety check for the split page: every static part parses, the joined program parses, and chart.html loads app.js + chart.css."""
import re, subprocess, sys
from pathlib import Path
H = Path(__file__).resolve().parent
html = (H / "chart.html").read_text(encoding="utf-8")
files = sorted(p.name for p in (H / "static").glob("[0-9][0-9]-*.js"))
bad = 0
if '<script src="/static/app.js"></script>' not in html or '<link rel="stylesheet" href="/static/chart.css">' not in html:
    bad += 1; print("chart.html must load /static/app.js and /static/chart.css")
bundle = H / "static" / ".bundle_check.js"
bundle.write_text("".join((H / "static" / f).read_text(encoding="utf-8") for f in files), encoding="utf-8")
r = subprocess.run(["node", "--check", str(bundle)], capture_output=True, text=True); bundle.unlink()
if r.returncode: bad += 1; print("SYNTAX of the joined program", r.stderr.strip().splitlines()[:3])
for f in files:
    r = subprocess.run(["node", "--check", str(H / "static" / f)], capture_output=True, text=True)
    if r.returncode: bad += 1; print("SYNTAX", f, r.stderr.strip().splitlines()[:3])
print("OK: %d files" % len(files) if not bad else "PROBLEMS: %d" % bad); sys.exit(1 if bad else 0)
