"""Checks a RUNNING site end to end after you deploy:
    python scripts/smoke_test.py https://your-project.vercel.app
Optional: SMOKE_ADMIN_USER / SMOKE_ADMIN_PASS also test the admin login.
It creates ONE real booking (pay at park, no payment) named "Smoke Test" - cancel it from the admin panel afterwards."""
import os, sys
from datetime import date, timedelta
import httpx

base = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
ok = True
def check(name, cond, extra=""):
    global ok; ok &= bool(cond); print(("PASS " if cond else "FAIL ") + name, extra)

c = httpx.Client(base_url=base, timeout=60, follow_redirects=True)
r = c.get("/api/health"); check("API health", r.status_code == 200 and r.json().get("ok") is True, r.text[:80])
r = c.get("/"); check("Home page served", r.status_code == 200 and "Adventure World" in r.text)
check("Manifest served", c.get("/manifest.webmanifest").status_code == 200)
check("Admin page served", c.get("/admin.html").status_code == 200)
cat = c.get("/api/catalog").json(); check("Catalogue (4 zones, attractions)", len(cat["zones"]) == 4 and len(cat["attractions"]) > 20)
d = date.today() + timedelta(days=7)
while d.weekday() >= 5: d += timedelta(days=1)
body = dict(product="allzone", date=d.isoformat(), adults=2, children=1)
q = c.post("/api/quote", json=body).json(); check("Server quote", q.get("total", 0) > 0, f"total={q.get('total')}")
r = c.post("/api/bookings", json={**body, "name": "Smoke Test", "email": "smoke@example.com", "phone": "9000099999"}); check("Create booking", r.status_code == 201, r.text[:100])
if r.status_code == 201:
    b = r.json()["booking"]; check("Server total equals quote", b["total"] == q["total"])
    check("Pay-at-park (nothing collected online)", b["payment_status"] == "PAY_AT_PARK")
    check("Online payment endpoint does not exist", c.post(f"/api/bookings/{b['ref']}/pay", json={}).status_code in (404, 405))
    r = c.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone="9000099999")); check("Lookup works", r.status_code == 200)
check("Admin API blocked when logged out", c.get("/api/admin/dashboard").status_code == 401)
u, p = os.environ.get("SMOKE_ADMIN_USER"), os.environ.get("SMOKE_ADMIN_PASS")
if u and p:
    a = httpx.Client(base_url=base, timeout=60)
    r = a.post("/api/admin/login", json=dict(username=u, password=p)); check("Admin login", r.status_code == 200)
    check("Admin dashboard", a.get("/api/admin/dashboard").status_code == 200)
print("\nALL CHECKS PASSED" if ok else "\nSOME CHECKS FAILED"); sys.exit(0 if ok else 1)
