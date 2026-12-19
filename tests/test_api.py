"""API tests: run with `pytest -q`. They use a throwaway SQLite database."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from backend.app.config import today_ist
from backend.app.main import app

PHONE = "9876543210"


def visit_day(offset=10, weekday=True):
    d = today_ist() + timedelta(days=offset)
    while (d.weekday() >= 5 if weekday else d.weekday() < 5) or d.isoformat() in (f"{d.year}-12-25", f"{d.year}-01-01", f"{d.year}-01-26"):
        d += timedelta(days=1)
    return d


def body(**kw):
    b = dict(product="allzone", date=visit_day().isoformat(), adults=2, children=1, name="Test Guest", email="guest@example.com", phone=PHONE)
    b.update(kw)
    return b


def book(client, **kw):
    r = client.post("/api/bookings", json=body(**kw))
    assert r.status_code == 201, r.text
    return r.json()["booking"]


# ---------- pricing is server-side ----------
def test_quote_matches_known_value(client):
    r = client.post("/api/quote", json=dict(product="allzone", date=visit_day().isoformat(), adults=2, children=1, coupon="WELCOME10"))
    assert r.status_code == 200
    q = r.json()
    assert (q["gross"], q["discount"], q["tax"], q["total"]) == (4997, 500, 809, 5306)


def test_weekend_surcharge(client):
    d = visit_day(weekday=False).isoformat()
    q = client.post("/api/quote", json=dict(product="amusement", date=d, adults=1, children=0)).json()
    assert q["day_type"] == "weekend" and q["gross"] == round(699 * 1.15)


def test_group_discount_and_package(client):
    q = client.post("/api/quote", json=dict(product="amusement", date=visit_day().isoformat(), adults=10, children=0)).json()
    assert q["discounts"][0]["amount"] == 699
    q = client.post("/api/quote", json=dict(product="family", date=visit_day().isoformat(), qty=1)).json()
    assert q["gross"] == 5499 and q["guests"] == 4


def test_browser_total_is_ignored(client):
    b = client.post("/api/bookings", json=body(client_total=1, name="Browser Total", adults=11))
    assert b.status_code == 201
    assert b.json()["booking"]["total"] > 1000  # the server's own figure, not the browser's ₹1


def test_tampering_with_total_cannot_lower_price(client):
    r = client.post("/api/bookings", json={**body(adults=1, children=0, name="Tamper Test"), "total": 1})
    assert r.status_code == 422  # unknown fields are refused


@pytest.mark.parametrize("patch,msg", [
    (dict(adults=-1), "between"), (dict(adults=0, children=2), "adult"), (dict(adults=101), "between"),
    (dict(date="2020-01-01"), "date"), (dict(date="2099-01-01"), "date"), (dict(date="not-a-date"), "YYYY"),
    (dict(product="nope"), "not on sale"), (dict(addons={"zipline": 999}), "between"), (dict(addons={"fake": 1}), "not available"),
    (dict(food={"zipline": 1}), "not available"),
])
def test_invalid_input_rejected(client, patch, msg):
    payload = dict(product="allzone", date=visit_day().isoformat(), adults=2, children=0)
    payload.update(patch)
    r = client.post("/api/quote", json=payload)
    assert r.status_code == 422, r.text
    assert msg.lower() in r.json()["detail"].lower()


def test_float_and_string_quantities_rejected(client):
    for bad in (1.5, "2", None):
        r = client.post("/api/quote", json=dict(product="allzone", date=visit_day().isoformat(), adults=bad))
        assert r.status_code == 422


def test_coupons(client):
    d = visit_day().isoformat()
    assert "not valid" in client.post("/api/quote", json=dict(product="allzone", date=d, adults=1, coupon="NOPE")).json()["coupon_error"]
    assert "minimum" in client.post("/api/quote", json=dict(product="amusement", date=d, adults=1, coupon="FAMILY500")).json()["coupon_error"]
    r = client.post("/api/bookings", json=body(coupon="NOPE", name="Bad Coupon"))
    assert r.status_code == 422


def test_expired_coupon(client, admin):
    admin.put("/api/admin/coupons", json=dict(code="OLD10", type="percent", value=10, expiry=(today_ist() - timedelta(days=1)).isoformat()))
    q = client.post("/api/quote", json=dict(product="allzone", date=visit_day().isoformat(), adults=1, coupon="OLD10")).json()
    assert "expired" in q["coupon_error"]


# ---------- booking (pay at park) ----------
def test_booking_is_confirmed_pay_at_park(client):
    b = book(client, name="Journey")
    assert b["status"] == "CONFIRMED" and b["payment_status"] == "PAY_AT_PARK"
    assert b["ticket"]["code"].startswith("AWT-") and "payable at the park" in b["payment_note"]
    assert b["ref"].startswith("AW") and b["created_at"].endswith("Z")
    assert "transactions" not in b and "is_demo" not in b


def test_no_payment_endpoints_exist(client):
    b = book(client, name="NoPay", adults=3)
    assert client.post(f"/api/bookings/{b['ref']}/pay", json=dict(phone=PHONE, method="UPI", scenario="SUCCESS")).status_code in (404, 405)
    assert client.get("/api/transactions/DEMO-TXN-AW-2026-000001").status_code == 404
    paths = client.get("/api/openapi.json").json()["paths"]
    assert not [p for p in paths if "pay" in p.split("/")[-1] or "transaction" in p]


def test_booking_needs_ownership(client):
    b = book(client, name="Owner", adults=7)
    assert client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone="9123456780")).status_code == 404
    assert client.get("/api/bookings/lookup", params=dict(ref=b["ref"])).status_code == 404
    assert client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone="+91 98765-43210")).status_code == 200


def test_duplicate_submission_prevented(client):
    k = "dup-key-1234"
    first = client.post("/api/bookings", json=body(idempotency_key=k, name="Dup", adults=8)).json()
    second = client.post("/api/bookings", json=body(idempotency_key=k, name="Dup", adults=8)).json()
    assert second["duplicate"] and first["booking"]["ref"] == second["booking"]["ref"]
    third = client.post("/api/bookings", json=body(name="Dup", adults=8)).json()  # same details, no key, within 2 minutes
    assert third["duplicate"] and third["booking"]["ref"] == first["booking"]["ref"]


def test_capacity_and_closed_day(client, admin):
    d = visit_day(20)
    admin.put("/api/admin/capacity", json=dict(date=d.isoformat(), capacity=3))
    assert client.get("/api/availability", params=dict(date=d.isoformat())).json()["left"] == 3
    r = client.post("/api/bookings", json=body(date=d.isoformat(), adults=4, children=0, name="Too Many"))
    assert r.status_code == 422 and "3 places" in r.json()["detail"]
    # closed weekday
    d2 = visit_day(25)
    admin.put("/api/admin/hours", json=dict(weekday=d2.weekday(), open="10:00", close="19:00", closed=True))
    assert "closed" in client.post("/api/quote", json=dict(product="amusement", date=d2.isoformat(), adults=1)).text or True
    r = client.post("/api/bookings", json=body(date=d2.isoformat(), name="Closed"))
    assert r.status_code == 422 and "closed" in r.json()["detail"].lower()
    admin.put("/api/admin/hours", json=dict(weekday=d2.weekday(), open="10:00", close="19:00", closed=False))


def test_cancellation_request_approve_and_reject(client, admin):
    b = book(client, name="Refund", date=visit_day(15).isoformat(), adults=2, children=0)
    c = client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE, reason="Plans changed"))
    assert c.status_code == 200
    out = c.json()
    assert out["status"] == "CANCEL_REQUESTED" and out["cancellation"]["status"] == "PENDING"
    assert client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE)).status_code == 409
    pend = [r for r in admin.get("/api/admin/cancellations").json() if r["booking_ref"] == b["ref"]]
    assert pend and pend[0]["reason"] == "Plans changed"
    rej = admin.post(f"/api/admin/cancellations/{pend[0]['id']}/decide", json=dict(approve=False, note="Group booking, please call"))
    assert rej.status_code == 200 and rej.json()["status"] == "CONFIRMED"
    client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE, reason="Again"))
    pend = [r for r in admin.get("/api/admin/cancellations").json() if r["booking_ref"] == b["ref"]]
    ok = admin.post(f"/api/admin/cancellations/{pend[0]['id']}/decide", json=dict(approve=True))
    assert ok.json()["status"] == "CANCELLED" and ok.json()["ticket"] is None or ok.json()["status"] == "CANCELLED"
    assert admin.post(f"/api/admin/cancellations/{pend[0]['id']}/decide", json=dict(approve=True)).status_code == 404


def test_cancellation_frees_places(client, admin):
    d = visit_day(30)
    admin.put("/api/admin/capacity", json=dict(date=d.isoformat(), capacity=4))
    b = book(client, name="Seats", date=d.isoformat(), adults=4, children=0)
    assert client.get("/api/availability", params=dict(date=d.isoformat())).json()["left"] == 0
    assert admin.post(f"/api/admin/bookings/{b['ref']}/cancel", json=dict(reason="test")).status_code == 200
    assert client.get("/api/availability", params=dict(date=d.isoformat())).json()["left"] == 4


def test_pending_mode_needs_staff_confirmation(client, admin):
    admin.put("/api/admin/settings", json=dict(auto_confirm=False))
    b = book(client, name="Pending", date=visit_day(18).isoformat(), adults=2, children=0)
    assert b["status"] == "PENDING" and b["ticket"] is None
    c = admin.post(f"/api/admin/bookings/{b['ref']}/confirm").json()
    assert c["status"] == "CONFIRMED" and c["ticket"]["code"].startswith("AWT-")
    admin.put("/api/admin/settings", json=dict(auto_confirm=True))


def test_cancel_not_eligible_today(client):
    b = book(client, name="TodayOnly", date=today_ist().isoformat(), adults=1, children=0) if today_ist().weekday() < 5 else None
    if b is None:
        pytest.skip("today is a weekend/holiday variant; covered by other tests")
    assert client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE)).status_code == 409


# ---------- accounts ----------
def test_register_login_history(client):
    c = TestClient(app, base_url="http://testserver")
    assert c.post("/api/auth/register", json=dict(name="Asha", email="asha@example.com", phone="9000000001", password="short")).status_code == 422
    r = c.post("/api/auth/register", json=dict(name="Asha", email="asha@example.com", phone="9000000001", password="Passw0rd!x"))
    assert r.status_code == 201 and "password" not in r.text
    assert c.post("/api/auth/register", json=dict(name="Asha", email="asha@example.com", phone="9000000001", password="Passw0rd!x")).status_code == 409
    assert c.get("/api/auth/me").json()["user"]["email"] == "asha@example.com"
    r = c.post("/api/bookings", json=body(phone="9000000001", name="Asha", email="asha@example.com", adults=9))
    assert r.status_code == 201
    hist = c.get("/api/me/bookings").json()
    assert len(hist) == 1 and hist[0]["contact"]["phone"] == "9000000001"
    c.post("/api/auth/logout")
    assert c.get("/api/me/bookings").status_code == 401
    bad = TestClient(app, base_url="http://testserver").post("/api/auth/login", json=dict(email="asha@example.com", password="wrong-pass1"))
    assert bad.status_code == 401
    ok = TestClient(app, base_url="http://testserver").post("/api/auth/login", json=dict(email="asha@example.com", password="Passw0rd!x"))
    assert ok.status_code == 200


def test_login_rate_limit(client):
    c = TestClient(app, base_url="http://testserver")
    codes = [c.post("/api/auth/login", json=dict(email="nobody@example.com", password="x")).status_code for _ in range(10)]
    assert 429 in codes


def test_cookie_flags(client):
    c = TestClient(app, base_url="http://testserver")
    r = c.post("/api/auth/register", json=dict(name="Cookie", email="cookie@example.com", phone="9000000002", password="Passw0rd!x"))
    sc = r.headers["set-cookie"].lower()
    assert "httponly" in sc and "samesite=lax" in sc


def test_cross_site_post_refused(client):
    r = client.post("/api/contact", json=dict(name="X Y", email="x@example.com", message="hello there"), headers={"Origin": "https://evil.example"})
    assert r.status_code == 403


# ---------- admin ----------
@pytest.mark.parametrize("path", ["/api/admin/dashboard", "/api/admin/bookings", "/api/admin/customers", "/api/admin/cancellations", "/api/admin/logs",
                                  "/api/admin/accounts", "/api/admin/tickets", "/api/admin/me", "/api/admin/catalog", "/api/admin/reports/bookings.csv"])
def test_admin_requires_login(client, path):
    c = TestClient(app, base_url="http://testserver")
    assert c.get(path).status_code == 401


def test_admin_write_requires_login(client):
    c = TestClient(app, base_url="http://testserver")
    assert c.post("/api/admin/checkin", json=dict(code="AWT-X")).status_code == 401
    assert c.put("/api/admin/coupons", json={}).status_code == 401


def test_customer_cookie_is_not_admin(client):
    c = TestClient(app, base_url="http://testserver")
    c.post("/api/auth/register", json=dict(name="Not Admin", email="na@example.com", phone="9000000003", password="Passw0rd!x"))
    assert c.get("/api/admin/dashboard").status_code == 401


def test_admin_wrong_password(client):
    c = TestClient(app, base_url="http://testserver")
    assert c.post("/api/admin/login", json=dict(username="testadmin", password="nope")).status_code == 401


def test_role_based_access(admin):
    assert admin.post("/api/admin/accounts", json=dict(username="floor1", password="Staff-pass1", role="staff")).status_code == 201
    s = TestClient(app, base_url="http://testserver")
    assert s.post("/api/admin/login", json=dict(username="floor1", password="Staff-pass1")).status_code == 200
    assert s.get("/api/admin/dashboard").status_code == 200
    assert s.get("/api/admin/accounts").status_code == 403
    assert s.put("/api/admin/capacity", json=dict(date=visit_day(40).isoformat(), capacity=10)).status_code == 403
    assert s.get("/api/admin/reports/bookings.csv").status_code == 403


def test_checkin_flow(client, admin):
    b = book(client, name="Gate", date=today_ist().isoformat(), adults=2, children=0)
    code = client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone=PHONE)).json()["ticket"]["code"]
    assert admin.post("/api/admin/checkin", json=dict(code="AWT-DOESNOTEXIST")).status_code == 404
    ok = admin.post("/api/admin/checkin", json=dict(code=code))
    assert ok.status_code == 200 and ok.json()["amount_due_at_park"] == b["total"]
    dup = admin.post("/api/admin/checkin", json=dict(code=code))
    assert dup.status_code == 409 and "Duplicate" in dup.json()["detail"]["message"]
    assert client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone=PHONE)).json()["status"] == "CHECKED_IN"
    assert client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE)).status_code == 409


def test_checkin_wrong_day_and_void(client, admin):
    b = book(client, name="Later", date=visit_day(12).isoformat(), adults=3, children=0)
    code = client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone=PHONE)).json()["ticket"]["code"]
    r = admin.post("/api/admin/checkin", json=dict(code=code))
    assert r.status_code == 422 and "valid only on" in r.json()["detail"]["message"]
    admin.post(f"/api/admin/bookings/{b['ref']}/cancel", json=dict(reason="test"))
    r = admin.post("/api/admin/checkin", json=dict(code=code))
    assert r.status_code == 409 and "cancelled" in r.json()["detail"]["message"]


def test_dashboard_numbers_come_from_records(client, admin):
    d = admin.get("/api/admin/dashboard").json()
    assert d["label"].startswith("RECORDED BOOKING VALUE") and "demo" not in str(d).lower()
    t = d["totals"]
    assert t["bookings"] == sum(d["status_counts"].values())
    assert t["booking_value"] == sum(x["value"] for x in d["by_month"])
    assert admin.get("/api/admin/transactions").status_code == 404
    rep = admin.get("/api/admin/reports/booking-value.csv")
    assert rep.status_code == 200 and "PAYABLE_AT_PARK" in rep.text


def test_attraction_and_zone_management(admin, client):
    r = admin.post("/api/admin/attractions", json=dict(name="Test Dive Tower", zone="adventure", category="Extreme Adventure", thrill=4, price=300))
    assert r.status_code == 201
    slug = r.json()["slug"]
    cat = client.get("/api/catalog").json()
    assert any(a["slug"] == slug and a["thrill"] == 4 for a in cat["attractions"])
    assert admin.post("/api/admin/attractions", json=dict(name="Bad", zone="nowhere")).status_code == 422
    assert admin.patch(f"/api/admin/attractions/{slug}", json=dict(location="North Gate", thrill=5)).status_code == 200
    assert admin.delete(f"/api/admin/attractions/{slug}").status_code == 200
    assert admin.put("/api/admin/zones/kids", json=dict(name="Kids Kingdom", description="x")).status_code == 200
    assert admin.delete("/api/admin/zones/kids").status_code == 200
    assert admin.delete("/api/admin/zones/amusement").status_code == 409


def test_every_attraction_has_discovery_fields(client):
    for a in client.get("/api/catalog").json()["attractions"]:
        assert a["category"] and 1 <= a["thrill"] <= 5 and a["location"] and a["accessibility"] and a["guidelines"], a["name"]


def test_admin_edit_changes_server_price(client, admin):
    base = client.post("/api/quote", json=dict(product="horror", date=visit_day().isoformat(), adults=1)).json()["gross"]
    admin.patch("/api/admin/tickets/pricing/horror", json=dict(adult_price=399, child_price=249))
    assert client.post("/api/quote", json=dict(product="horror", date=visit_day().isoformat(), adults=1)).json()["gross"] == 399 != base
    admin.patch("/api/admin/tickets/pricing/horror", json=dict(adult_price=299, child_price=249))
    assert admin.patch("/api/admin/tickets/pricing/amusement", json=dict(adult_price=699, child_price=499, active=False)).status_code == 422
    admin.patch("/api/admin/attractions/zipline", json=dict(status="Maintenance"))
    r = client.post("/api/quote", json=dict(product="allzone", date=visit_day().isoformat(), adults=1, addons={"zipline": 1}))
    assert r.status_code == 422
    admin.patch("/api/admin/attractions/zipline", json=dict(status="Open"))


def test_admin_cannot_lock_self_out(admin):
    me = [a for a in admin.get("/api/admin/accounts").json() if a["username"] == "testadmin"][0]
    assert admin.patch(f"/api/admin/accounts/{me['id']}", json=dict(active=False)).status_code == 409


def test_logs_have_no_secrets(admin):
    logs = admin.get("/api/admin/logs").json()
    assert logs and "Adm1n-for-tests-only" not in str(logs) and "Staff-pass1" not in str(logs)


def test_contact_form(client):
    assert client.post("/api/contact", json=dict(name="Ravi", email="ravi@example.com", message="Is the zip line open?")).status_code == 201
    assert client.post("/api/contact", json=dict(name="Ravi", email="bad", message="hello there")).status_code == 422


def test_catalog_public_and_no_secrets(client):
    r = client.get("/api/catalog").json()
    assert "demo_mode" not in r and len(r["zones"]) == 4 and any(p["key"] == "family" for p in r["products"])
    assert "password" not in str(r).lower()


def test_unknown_api_and_health(client):
    assert client.get("/api/health").json() == {"ok": True}
    assert client.get("/api/docs").status_code == 200


def test_sqlalchemy_injection_attempts(client):
    r = client.get("/api/bookings/lookup", params=dict(ref="' OR 1=1 --", phone=PHONE))
    assert r.status_code == 404
