"""Browser tests (Playwright + Chromium) against a real local server.
Run: pytest tests/e2e -q      (needs: pip install playwright && playwright install chromium)"""
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from datetime import date, timedelta

import pytest
import httpx
from playwright.sync_api import sync_playwright, expect
expect.set_options(timeout=15000)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ADMIN = ("e2eadmin", "E2e-admin-pass1")


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


@pytest.fixture(scope="module")
def base():
    port, tmp = free_port(), tempfile.mkdtemp()
    env = dict(os.environ, DATABASE_URL=f"sqlite:///{tmp}/e2e.db", SECRET_KEY="e2e-secret", ADMIN_USERNAME=ADMIN[0], ADMIN_PASSWORD=ADMIN[1], APP_ENV="development")
    env.pop("VERCEL", None)
    proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "backend.app.main:app", "--port", str(port)], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    url = f"http://127.0.0.1:{port}"
    for _ in range(60):
        try:
            if httpx.get(url + "/api/health").status_code == 200:
                break
        except Exception:
            time.sleep(0.25)
    yield url
    proc.terminate()


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch()
        yield b
        b.close()


@pytest.fixture()
def page(browser, base):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900})
    ctx.route(re.compile(r"https://images\.unsplash\.com/.*"), lambda r: r.abort())  # photos are optional; the page must cope
    pg = ctx.new_page()
    pg.errors = []
    pg.on("pageerror", lambda e: pg.errors.append(str(e)))
    yield pg
    assert pg.errors == [], pg.errors
    ctx.close()


def visit_day(offset=9):
    d = date.today() + timedelta(days=offset)
    while d.weekday() >= 5:
        d += timedelta(days=1)
    return d.isoformat()


def fill_booking(pg, base, day=None, name="E2E Guest", phone="9811122233", adults=2, coupon=None):
    pg.goto(base + "/#/book/allzone")
    pg.wait_for_selector("#bookForm")
    pg.fill("[data-field=date]", day or visit_day())
    pg.fill("[data-field=adults]", str(adults)); pg.dispatch_event("[data-field=adults]", "input")
    pg.fill("[data-field=name]", name); pg.fill("[data-field=email]", "e2e@example.com"); pg.fill("[data-field=phone]", phone)
    if coupon:
        pg.fill("#coupon", coupon); pg.click("[data-act=applyCoupon]")
    expect(pg.locator("#total")).to_be_visible()


def go_pay(pg):
    pg.click("#reserveBtn")
    pg.wait_for_url(re.compile(r"#/checkout/"))
    pg.click("[data-act=toPay]")
    expect(pg.get_by_text("DEMO MODE — NO REAL MONEY WILL BE CHARGED.").first).to_be_visible()


def test_full_journey_success(page, base):
    fill_booking(page, base, coupon="WELCOME10")
    assert "₹" in page.inner_text("#total")
    go_pay(page)
    expect(page.get_by_role("button", name="PAY NOW — DEMO PAYMENT")).to_be_visible()
    page.check("input[value=CREDIT_CARD_DEMO]")
    page.click("#payNow")
    expect(page.locator(".processing")).to_be_visible()
    page.wait_for_url(re.compile(r"#/result/"))
    expect(page.get_by_role("heading", name="Demo Payment Successful")).to_be_visible()
    assert re.search(r"DEMO-TXN-AW-\d{4}-\d{6}", page.inner_text("main"))
    page.click("text=View ticket")
    page.wait_for_url(re.compile(r"#/confirmation/"))
    expect(page.locator("#qr canvas, #qr img").first).to_be_visible()
    assert "AWT-" in page.inner_text(".ticket") and "DEMO BOOKING" in page.inner_text(".ticket")
    with page.expect_download() as d:
        page.click("text=Download PDF")
    assert d.value.suggested_filename.endswith(".pdf")


def test_failed_then_retry_then_cancelled(page, base):
    fill_booking(page, base, name="Retry Guest", phone="9811122244")
    go_pay(page)
    page.check("input[value=FAILED]"); page.click("#payNow")
    page.wait_for_url(re.compile(r"#/result/"))
    expect(page.get_by_role("heading", name="Demo Payment Failed")).to_be_visible()
    page.click("text=Retry payment")
    page.check("input[value=CANCELLED]"); page.click("#payNow")
    page.wait_for_url(re.compile(r"#/result/"))
    expect(page.get_by_role("heading", name="Payment Cancelled")).to_be_visible()
    page.click("text=Back to checkout")
    expect(page.get_by_text("Review and pay")).to_be_visible()
    page.click("[data-act=toPay]")
    page.click("#payNow")  # default outcome: success
    page.wait_for_url(re.compile(r"#/result/"))
    expect(page.get_by_role("heading", name="Demo Payment Successful")).to_be_visible()


def test_double_click_creates_one_booking(page, base):
    fill_booking(page, base, name="Double Click", phone="9811122255")
    page.dblclick("#reserveBtn")
    page.wait_for_url(re.compile(r"#/checkout/"))
    ref = page.url.split("/checkout/")[1]
    page.goto(base + "/#/faq"); page.wait_for_selector("main h1")
    fill_booking(page, base, name="Double Click", phone="9811122255")
    page.click("#reserveBtn"); page.wait_for_url(re.compile(r"#/checkout/"))
    assert page.url.split("/checkout/")[1] == ref  # same details again returns the same booking


def test_bad_inputs_show_errors(page, base):
    page.goto(base + "/#/book/allzone"); page.wait_for_selector("#bookForm")
    page.click("#reserveBtn")
    expect(page.locator("#bookError")).to_contain_text("visit date")
    page.fill("[data-field=date]", visit_day()); page.fill("[data-field=name]", "X Y"); page.fill("[data-field=email]", "x@example.com"); page.fill("[data-field=phone]", "12345")
    page.click("#reserveBtn")
    expect(page.locator("#bookError")).to_contain_text("10-digit")
    page.fill("[data-field=phone]", "9811122266"); page.fill("#coupon", "NOPE"); page.click("[data-act=applyCoupon]")
    expect(page.get_by_text("not valid")).to_be_visible()
    page.click("#reserveBtn")
    expect(page.locator("#bookError")).to_contain_text("not valid")


def test_admin_flow(browser, base):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(base + "/admin.html")
    expect(pg.get_by_role("heading", name="Staff sign in")).to_be_visible()
    pg.fill("[name=user]", ADMIN[0]); pg.fill("[name=pass]", "wrong-pass1"); pg.click("button.btn.dark")
    expect(pg.locator("#loginErr")).to_contain_text("incorrect")
    pg.fill("[name=pass]", ADMIN[1]); pg.click("button.btn.dark")
    expect(pg.get_by_text("SIMULATED TRANSACTION VALUE — NOT ACTUAL REVENUE").first).to_be_visible()
    pg.wait_for_selector("#c1")
    for name in ["Bookings", "Demo transactions", "Attractions", "Pricing & packages", "Coupons", "Capacity & hours", "Reports", "Admin accounts", "Activity log", "Settings", "Customers", "Tickets"]:
        pg.click(f".side button:has-text('{name}')"); pg.wait_for_timeout(250)
        assert not pg.locator("#adminBody .err").count(), name
    pg.click(".side button:has-text('QR check-in')")
    pg.fill("#ciCode", "AWT-NOPE"); pg.click("#ciForm button")
    expect(pg.locator("#ciOut")).to_contain_text("Invalid ticket")
    assert errors == [], errors
    ctx.close()


def test_full_checkin_via_browser(browser, base, page):
    day = date.today().isoformat() if date.today().weekday() < 5 else None
    if day is None:
        pytest.skip("weekend: same-day booking is rate-adjusted but still valid; skipped to keep the test simple")
    fill_booking(page, base, day=day, name="Gate Guest", phone="9811122277"); go_pay(page); page.click("#payNow")
    page.wait_for_url(re.compile(r"#/result/")); page.click("text=View ticket"); page.wait_for_url(re.compile(r"#/confirmation/"))
    code = re.search(r"AWT-[A-Z0-9]{12}", page.inner_text(".ticket")).group(0)
    ctx = page.context.browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/admin.html")
    pg.fill("[name=user]", ADMIN[0]); pg.fill("[name=pass]", ADMIN[1]); pg.click("button.btn.dark"); pg.click(".side button:has-text('QR check-in')")
    pg.fill("#ciCode", code); pg.click("#ciForm button")
    expect(pg.locator("#ciOut")).to_contain_text("Check-in successful")
    pg.fill("#ciCode", code); pg.click("#ciForm button")
    expect(pg.locator("#ciOut")).to_contain_text("Duplicate check-in")
    ctx.close()


def test_account_history(page, base):
    page.goto(base + "/#/register"); page.wait_for_selector("#authForm")
    page.fill("[name=name]", "Hist User"); page.fill("[name=email]", "hist@example.com"); page.fill("[name=phone]", "9811122288"); page.fill("[name=password]", "Passw0rd!x"); page.click("#authForm button")
    page.wait_for_url(re.compile(r"#/history"))
    expect(page.get_by_text("You have no bookings yet")).to_be_visible()
    fill_booking(page, base, name="Hist User", phone="9811122288"); go_pay(page); page.click("#payNow")
    page.wait_for_url(re.compile(r"#/result/")); page.goto(base + "/#/history")
    expect(page.locator("table tbody tr")).to_have_count(1)


@pytest.mark.parametrize("w", [320, 390, 768, 1024])
def test_no_horizontal_scroll(browser, base, w):
    ctx = browser.new_context(viewport={"width": w, "height": 800}); pg = ctx.new_page()
    pg.route(re.compile(r"https://images\.unsplash\.com/.*"), lambda r: r.abort())
    for route in ["", "attractions", "pricing", "packages", "offers", "dining", "faq", "contact", "book/allzone", "water", "horror", "timings", "about", "privacy"]:
        pg.goto(f"{base}/#/{route}"); pg.wait_for_timeout(500)
        assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), (w, route)
    ctx.close()


def test_all_pages_render_and_links_work(page, base):
    routes = ["", "about", "amusement", "water", "adventure", "horror", "attractions", "attraction/zipline", "pricing", "packages", "offers", "dining", "facilities", "guidelines", "safety", "timings", "location", "contact", "faq", "book", "status", "account", "register", "privacy", "terms", "cancellation"]
    for r in routes:
        page.goto(f"{base}/#/{r}"); page.wait_for_timeout(350)
        assert page.locator("main h1, main h2").count() > 0, r
        assert "We couldn't load" not in page.inner_text("main"), r
    # internal links point at real routes
    page.goto(base + "/#/"); hrefs = set(page.eval_on_selector_all("a[href^='#/']", "els => els.map(e => e.getAttribute('href'))"))
    for h in hrefs:
        page.goto(base + "/" + h); page.wait_for_timeout(250)
        assert "Page not found" not in page.inner_text("main"), h
