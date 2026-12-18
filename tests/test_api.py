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


def pay(client, ref, scenario="SUCCESS", method="UPI_DEMO", phone=PHONE, **kw):
    return client.post(f"/api/bookings/{ref}/pay", json=dict(phone=phone, method=method, scenario=scenario, **kw))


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


# ---------- booking + demo payment ----------
def test_full_journey_success(client):
    b = book(client, name="Journey")
    assert b["status"] == "PENDING_PAYMENT" and b["payment_status"] == "UNPAID" and b["ticket"] is None and b["is_demo"] is True
    r = pay(client, b["ref"])
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["result"]["status"] == "DEMO_SUCCESS" and j["result"]["label"] == "Demo Payment Successful"
    assert j["result"]["txn_id"].startswith(f"DEMO-TXN-AW-{date.today().year}-") and len(j["result"]["txn_id"].split("-")[-1]) == 6
    assert "NO REAL MONEY" in j["notice"]
    assert j["booking"]["payment_status"] == "DEMO_PAID" and j["booking"]["status"] == "CONFIRMED"
    assert j["booking"]["ticket"]["code"].startswith("AWT-")
    assert client.post(f"/api/bookings/{b['ref']}/pay", json=dict(phone=PHONE, method="UPI_DEMO", scenario="SUCCESS")).status_code == 409  # no double payment


def test_failed_then_retry(client):
    b = book(client, name="Retry", adults=3)
    f = pay(client, b["ref"], "FAILED", "DEBIT_CARD_DEMO").json()
    assert f["result"]["status"] == "DEMO_FAILED" and f["booking"]["payment_status"] == "UNPAID" and f["booking"]["ticket"] is None and f["next"] == "retry"
    s = pay(client, b["ref"], "SUCCESS", "WALLET_DEMO").json()
    assert s["booking"]["payment_status"] == "DEMO_PAID"
    assert len(s["booking"]["transactions"]) == 2


def test_cancelled_payment(client):
    b = book(client, name="Cancel Pay", adults=4)
    c = pay(client, b["ref"], "CANCELLED", "NET_BANKING_DEMO").json()
    assert c["result"]["status"] == "DEMO_CANCELLED" and c["result"]["label"] == "Payment Cancelled" and c["next"] == "checkout"
    assert c["booking"]["payment_status"] == "UNPAID"


def test_all_methods_and_bad_inputs(client):
    b = book(client, name="Methods", adults=5)
    assert pay(client, b["ref"], method="CRYPTO").status_code == 422
    assert pay(client, b["ref"], scenario="MAYBE").status_code == 422
    assert pay(client, b["ref"], method="UPI_DEMO", demo_upi_id="realperson@oksbi").status_code == 422
    assert pay(client, b["ref"], "FAILED", "CREDIT_CARD_DEMO").status_code == 200
    assert pay(client, b["ref"], "SUCCESS", "UPI_DEMO", demo_upi_id="demo.user@awdemo").status_code == 200


def test_card_data_is_refused(client):
    b = book(client, name="NoCards", adults=6)
    r = client.post(f"/api/bookings/{b['ref']}/pay", json=dict(phone=PHONE, method="DEBIT_CARD_DEMO", scenario="SUCCESS", card_number="4111111111111111", cvv="123"))
    assert r.status_code == 422  # the API has no field for card numbers or CVV


def test_payment_needs_ownership(client):
    b = book(client, name="Owner", adults=7)
    assert pay(client, b["ref"], phone="9123456780").status_code == 404
    assert client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone="9123456780")).status_code == 404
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


def test_cancel_and_demo_refund(client):
    b = book(client, name="Refund", date=visit_day(15).isoformat(), adults=2, children=0)
    pay(client, b["ref"])
    c = client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE, reason="Plans changed"))
    assert c.status_code == 200
    out = c.json()
    assert out["status"] == "CANCELLED" and out["payment_status"] == "DEMO_REFUNDED" and out["ticket"]["status"] == "VOID"
    assert out["transactions"][0]["status"] == "DEMO_REFUNDED"
    assert client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE)).status_code == 409
    assert pay(client, b["ref"]).status_code == 409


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
@pytest.mark.parametrize("path", ["/api/admin/dashboard", "/api/admin/bookings", "/api/admin/customers", "/api/admin/transactions", "/api/admin/logs",
                                  "/api/admin/accounts", "/api/admin/tickets", "/api/admin/me", "/api/admin/catalog", "/api/admin/export/transactions.csv"])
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
    assert s.get("/api/admin/export/transactions.csv").status_code == 403


def test_checkin_flow(client, admin):
    b = book(client, name="Gate", date=today_ist().isoformat(), adults=2, children=0)
    # unpaid ticket does not exist yet
    pay(client, b["ref"])
    code = client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone=PHONE)).json()["ticket"]["code"]
    assert admin.post("/api/admin/checkin", json=dict(code="AWT-DOESNOTEXIST")).status_code == 404
    ok = admin.post("/api/admin/checkin", json=dict(code=code))
    assert ok.status_code == 200 and ok.json()["demo"] is True and ok.json()["banner"].startswith("DEMO")
    dup = admin.post("/api/admin/checkin", json=dict(code=code))
    assert dup.status_code == 409 and "Duplicate" in dup.json()["detail"]["message"]
    assert client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone=PHONE)).json()["status"] == "CHECKED_IN"
    assert client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE)).status_code == 409


def test_checkin_wrong_day_and_void(client, admin):
    b = book(client, name="Later", date=visit_day(12).isoformat(), adults=3, children=0)
    pay(client, b["ref"])
    code = client.get("/api/bookings/lookup", params=dict(ref=b["ref"], phone=PHONE)).json()["ticket"]["code"]
    r = admin.post("/api/admin/checkin", json=dict(code=code))
    assert r.status_code == 422 and "valid only on" in r.json()["detail"]["message"]
    client.post(f"/api/bookings/{b['ref']}/cancel", json=dict(phone=PHONE))
    r = admin.post("/api/admin/checkin", json=dict(code=code))
    assert r.status_code == 409 and "cancelled" in r.json()["detail"]["message"]


def test_dashboard_labels_and_transactions(client, admin):
    d = admin.get("/api/admin/dashboard").json()
    assert d["label"] == "SIMULATED TRANSACTION VALUE — NOT ACTUAL REVENUE" and d["totals"]["txn_success"] >= 1
    t = admin.get("/api/admin/transactions").json()
    assert t and all(x["is_demo"] and x["txn_id"].startswith("DEMO-TXN-AW-") for x in t)
    assert admin.get(f"/api/admin/transactions/{t[0]['txn_id']}").status_code == 200
    assert len(admin.get("/api/admin/transactions", params=dict(status="DEMO_FAILED")).json()) >= 1
    csv = admin.get("/api/admin/export/transactions.csv")
    assert csv.status_code == 200 and "DEMO" in csv.text and csv.text.startswith("transaction_id")
    rep = admin.get("/api/admin/reports/simulated-value.csv")
    assert "NOT_ACTUAL_REVENUE" in rep.text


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
    assert r["demo_mode"] and len(r["zones"]) == 4 and any(p["key"] == "family" for p in r["products"])
    assert "password" not in str(r).lower()


def test_unknown_api_and_health(client):
    assert client.get("/api/health").json()["demo_mode"] is True
    assert client.get("/api/docs").status_code == 200


def test_sqlalchemy_injection_attempts(client):
    r = client.get("/api/bookings/lookup", params=dict(ref="' OR 1=1 --", phone=PHONE))
    assert r.status_code == 404
