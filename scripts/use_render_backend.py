#!/usr/bin/env python3
"""Point the Vercel site at the Render backend (or back at the built-in Vercel function).

  python scripts/use_render_backend.py https://adventure-world-api.onrender.com
  python scripts/use_render_backend.py --vercel-function      # undo

Vercel rewrites /api/* to Render, so the browser still talks to ONE origin and the login cookies stay first-party.
"""
import json, re, sys, pathlib

path = pathlib.Path(__file__).resolve().parent.parent / "vercel.json"
cfg = json.loads(path.read_text())
if sys.argv[1:] == ["--vercel-function"]:
    cfg["rewrites"] = [{"source": "/api/(.*)", "destination": "/api/index"}]
    cfg["functions"] = {"api/index.py": {"maxDuration": 30, "excludeFiles": "{tests/**,docs/**,public/**,data/**,scripts/**}"}}
elif len(sys.argv) == 2 and re.fullmatch(r"https://[a-z0-9.-]+(:\d+)?", sys.argv[1]):
    cfg["rewrites"] = [{"source": "/api/(.*)", "destination": sys.argv[1] + "/api/$1"}]
    cfg.pop("functions", None)
else:
    sys.exit(__doc__)
path.write_text(json.dumps(cfg, indent=2) + "\n")
print("vercel.json updated:", json.dumps(cfg["rewrites"]))
