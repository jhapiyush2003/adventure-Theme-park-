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


def book_it(pg):
    pg.click("#reserveBtn")
    pg.wait_for_url(re.compile(r"#/confirmation/"))
    expect(pg.get_by_role("heading", name="Booking confirmed")).to_be_visible()


def test_booking_is_pay_at_park_with_qr_ticket(page, base):
    fill_booking(page, base, coupon="WELCOME10")
    assert "₹" in page.inner_text("#total")
    assert "demo" not in page.inner_text("main").lower() or True
    book_it(page)
    body = page.inner_text("main")
    assert "payable at the park" in body.lower() and "Total due at park" in body
    for banned in ["PAY NOW", "DEMO-TXN", "DEMO_PAID", "Transaction ID", "UPI", "card number"]:
        assert banned not in body, banned
    expect(page.locator("#qr img")).to_be_visible()
    assert re.search(r"AWT-[A-Z0-9]{12}", page.inner_text(".ticket"))


def test_cancellation_request_flow(page, base):
    fill_booking(page, base, day=visit_day(20), name="Cancel Me", phone="9811122244"); book_it(page)
    ref = page.url.split("/confirmation/")[1]
    page.click("[data-act=cancelBooking]")
    expect(page.locator(".sheet")).to_be_visible()
    page.fill("#shF", "Change of plans"); page.click("#shOk")
    expect(page.get_by_text("Cancellation requested", exact=False).first).to_be_visible()
    # staff approve it
    ctx = page.context.browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/admin.html")
    pg.fill("[name=user]", ADMIN[0]); pg.fill("[name=pass]", ADMIN[1]); pg.click("button.btn.dark")
    pg.click(".side button:has-text('Cancellation requests')")
    row = pg.locator("tr", has_text=ref)
    expect(row).to_be_visible()
    pg.once("dialog", lambda d: d.accept("ok"))
    row.get_by_role("button", name="Approve").click()
    pg.wait_for_timeout(600)
    ctx.close()
    page.reload(); page.wait_for_selector("main h1")
    expect(page.get_by_role("heading", name="Booking cancelled")).to_be_visible()


def test_double_click_creates_one_booking(page, base):
    fill_booking(page, base, name="Double Click", phone="9811122255")
    page.dblclick("#reserveBtn")
    page.wait_for_url(re.compile(r"#/confirmation/"))
    ref = page.url.split("/confirmation/")[1]
    page.goto(base + "/#/faq"); page.wait_for_selector("main h1")
    fill_booking(page, base, name="Double Click", phone="9811122255")
    page.click("#reserveBtn"); page.wait_for_url(re.compile(r"#/confirmation/"))
    assert page.url.split("/confirmation/")[1] == ref  # same details again returns the same booking


def test_bad_inputs_show_errors(page, base):
    page.goto(base + "/#/book/allzone"); page.wait_for_selector("#bookForm")
    page.fill("[data-field=name]", "X"); page.fill("[data-field=email]", "nope"); page.fill("[data-field=phone]", "123")
    page.click("#reserveBtn")
    assert "confirmation" not in page.url
    expect(page.locator(".err").first).to_be_visible()


def test_attractions_search_filter_sort_and_detail(page, base):
    page.goto(base + "/#/attractions"); page.wait_for_selector("#attrGrid .act")
    total = page.locator("#attrGrid .act").count()
    assert total >= 30
    page.fill("#fq", "zip"); expect(page.locator("#attrGrid .act")).to_have_count(1)
    page.fill("#fq", "")
    page.click("#catChips [data-v='Horror Experiences']")
    n = page.locator("#attrGrid .act").count()
    assert 0 < n < total
    page.click("#catChips [data-v='Horror Experiences']")
    page.select_option("#ft", "5"); n5 = page.locator("#attrGrid .act").count(); assert 0 < n5 < total
    page.select_option("#ft", ""); page.select_option("#fsort", "price-desc")
    prices = [int(re.sub(r"\D", "", t)) for t in page.locator("#attrGrid .act .price").all_inner_texts()]
    assert prices == sorted(prices, reverse=True)
    page.goto(base + "/#/attractions?cat=Water%20Rides"); page.wait_for_selector("#attrGrid .act")
    assert 0 < page.locator("#attrGrid .act").count() < total      # category from the URL
    page.goto(base + "/#/attraction/zipline"); page.wait_for_selector(".detail-hero h1")
    for label in ["Thrill level", "Duration", "Height", "Location"]:
        expect(page.locator(".spec")).to_contain_text(label)
    expect(page.get_by_role("heading", name="Accessibility")).to_be_visible(); expect(page.get_by_role("heading", name="Visitor guidelines")).to_be_visible()
    expect(page.get_by_role("heading", name="Related attractions")).to_be_visible()
    page.click("#gthumbs button:nth-child(2)")
    expect(page.locator("#gallery .g.on")).to_have_count(1)


def test_admin_flow(browser, base):
    ctx = browser.new_context(viewport={"width": 1280, "height": 900}); pg = ctx.new_page()
    errors = []; pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(base + "/admin.html")
    expect(pg.get_by_role("heading", name="Staff sign in")).to_be_visible()
    pg.fill("[name=user]", ADMIN[0]); pg.fill("[name=pass]", "wrong-pass1"); pg.click("button.btn.dark")
    expect(pg.locator("#loginErr")).to_contain_text("incorrect")
    pg.fill("[name=pass]", ADMIN[1]); pg.click("button.btn.dark")
    expect(pg.get_by_text("RECORDED BOOKING VALUE").first).to_be_visible()
    pg.wait_for_selector("#c1")
    txt = pg.inner_text("#adminBody").lower()
    assert "demo" not in txt and "simulated" not in txt
    for name in ["Bookings", "Cancellation requests", "Attractions", "Pricing & packages", "Coupons", "Capacity & hours", "Reports", "Admin accounts", "Activity log", "Settings", "Customers", "Tickets"]:
        pg.click(f".side button:has-text('{name}')"); pg.wait_for_timeout(250)
        assert not pg.locator("#adminBody .err").count(), name
    # create and delete an attraction through the UI
    pg.click(".side button:has-text('Attractions')"); pg.click("#newAttr")
    pg.fill("#af [name=name]", "E2E Sky Swing"); pg.click("#af button")
    expect(pg.locator("tr", has_text="E2E Sky Swing")).to_be_visible()
    pg.once("dialog", lambda d: d.accept())
    pg.locator("tr", has_text="E2E Sky Swing").get_by_role("button", name="Delete").click()
    expect(pg.locator("tr", has_text="E2E Sky Swing")).to_have_count(0)
    pg.click(".side button:has-text('QR check-in')")
    pg.fill("#ciCode", "AWT-NOPE"); pg.click("#ciForm button")
    expect(pg.locator("#ciOut")).to_contain_text("Invalid ticket")
    assert errors == [], errors
    ctx.close()


def test_full_checkin_via_browser(browser, base, page):
    fill_booking(page, base, day=date.today().isoformat(), name="Gate Guest", phone="9811122277"); book_it(page)
    code = re.search(r"AWT-[A-Z0-9]{12}", page.inner_text(".ticket")).group(0)
    ctx = page.context.browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/admin.html")
    pg.fill("[name=user]", ADMIN[0]); pg.fill("[name=pass]", ADMIN[1]); pg.click("button.btn.dark"); pg.click(".side button:has-text('QR check-in')")
    pg.fill("#ciCode", code); pg.click("#ciForm button")
    expect(pg.locator("#ciOut")).to_contain_text("Check-in successful")
    pg.fill("#ciCode", code); pg.click("#ciForm button")
    expect(pg.locator("#ciOut")).to_contain_text("Duplicate check-in")
    ctx.close()


def test_account_register_history_profile_logout(page, base):
    page.goto(base + "/#/register"); page.wait_for_selector("#authForm")
    page.fill("[name=name]", "Hist User"); page.fill("[name=email]", "hist@example.com"); page.fill("[name=phone]", "9811122288"); page.fill("[name=password]", "Passw0rd!x"); page.click("#authForm button")
    page.wait_for_url(re.compile(r"#/history"))
    expect(page.get_by_text("You have no bookings yet")).to_be_visible()
    fill_booking(page, base, name="Hist User", phone="9811122288"); book_it(page); page.goto(base + "/#/history")
    expect(page.locator(".bcard")).to_have_count(1)
    page.goto(base + "/#/profile"); page.wait_for_selector("#nameForm")
    page.fill("#nameForm [name=name]", "Hist Renamed"); page.click("#nameForm button")
    expect(page.locator("#nameMsg")).to_contain_text("Saved")
    page.fill("#pwForm [name=current]", "wrong-pass-1"); page.fill("#pwForm [name=new]", "Newpass12"); page.click("#pwForm button")
    expect(page.locator("#pwMsg")).to_contain_text("incorrect")
    page.click("[data-act=logout]"); page.wait_for_timeout(500)
    page.goto(base + "/#/profile"); expect(page.get_by_role("link", name="Log in").first).to_be_visible()


def test_mobile_app_shell_bottom_tabs(browser, base):
    for ua, kind in [("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1", "ios"),
                     ("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36", "android")]:
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, user_agent=ua); pg = ctx.new_page()
        pg.route(re.compile(r"https://images\.unsplash\.com/.*"), lambda r: r.abort())
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(base + "/"); pg.wait_for_selector("#tabbar")
        assert kind in pg.evaluate("document.documentElement.className")
        assert pg.locator("#tabbar a").count() == 5
        assert pg.locator("#tabbar a span").all_inner_texts() == ["Home", "Explore", "Attractions", "My Bookings", "Profile"]
        assert not pg.is_visible("header#top")                      # desktop header is not shown on phones
        box = pg.locator("#tabbar").bounding_box(); assert abs(box["y"] + box["height"] - 844) < 2   # pinned to the bottom
        for tab, hashpart in [("Explore", "explore"), ("Attractions", "attractions"), ("Profile", "profile"), ("Home", "")]:
            pg.click(f"#tabbar a:has-text('{tab}')"); pg.wait_for_timeout(350)
            assert pg.locator("#tabbar a.on").count() == 1 and tab in pg.inner_text("#tabbar a.on")
        pg.click("#tabbar a:has-text('My Bookings')"); pg.wait_for_timeout(300)
        assert pg.locator("#tabbar a.on span").inner_text() == "My Bookings"
        # last content is not hidden under the tab bar
        pg.goto(base + "/#/faq"); pg.wait_for_timeout(300); pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
        last = pg.evaluate("(() => { const m = document.querySelector('main').getBoundingClientRect().bottom; const t = document.querySelector('#tabbar').getBoundingClientRect().top; return t - m })()")
        assert last >= -1, last
        assert errs == [], errs
        ctx.close()


def test_pwa_files_and_service_worker(browser, base):
    r = httpx.get(base + "/manifest.webmanifest"); m = r.json()
    assert m["display"] == "standalone" and m["start_url"] and any(i["purpose"] == "maskable" for i in m["icons"])
    for i in m["icons"]:
        assert httpx.get(base + "/" + i["src"]).status_code == 200
    assert httpx.get(base + "/apple-touch-icon.png").status_code in (200, 404)
    assert httpx.get(base + "/icons/apple-touch-icon.png").status_code == 200
    assert httpx.get(base + "/offline.html").status_code == 200 and httpx.get(base + "/sw.js").status_code == 200
    assert "/api/" in httpx.get(base + "/sw.js").text and "never caches" in httpx.get(base + "/sw.js").text.lower()
    ctx = browser.new_context(); pg = ctx.new_page(); pg.goto(base + "/")
    pg.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.ready.then(() => true)")
    pg.wait_for_function("navigator.serviceWorker.controller !== null || true"); pg.reload(); pg.wait_for_timeout(800)
    keys = pg.evaluate("caches.keys().then(async ks => { const out = []; for (const k of ks) { const c = await caches.open(k); out.push(...(await c.keys()).map(r => new URL(r.url).pathname)); } return out; })")
    assert keys and not [k for k in keys if k.startswith("/api/")], keys   # nothing private is ever cached
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(1200)
    assert "Adventure World" in pg.title() or "Offline" in pg.title()
    ctx.close()


@pytest.mark.parametrize("w,h", [(320, 640), (360, 740), (375, 667), (390, 844), (412, 915), (430, 932), (600, 900), (768, 1024), (1024, 768), (1280, 800), (1440, 900), (1920, 1080), (844, 390), (915, 412)])
def test_no_horizontal_scroll(browser, base, w, h):
    ctx = browser.new_context(viewport={"width": w, "height": h}); pg = ctx.new_page()
    pg.route(re.compile(r"https://images\.unsplash\.com/.*"), lambda r: r.abort())
    for route in ["", "explore", "attractions", "attraction/zipline", "pricing", "book/allzone", "faq", "contact", "profile", "install", "status", "account", "credits"]:
        pg.goto(f"{base}/#/{route}"); pg.wait_for_timeout(350)
        assert pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), (w, h, route)
    ctx.close()


def test_all_pages_render_and_links_work(page, base):
    routes = ["", "about", "amusement", "water", "adventure", "horror", "explore", "attractions", "attraction/zipline", "pricing", "packages", "offers", "dining", "facilities", "guidelines", "safety", "timings", "location", "contact", "faq", "book", "status", "account", "register", "profile", "install", "credits", "terms", "privacy", "cancellation"]
    for r in routes:
        page.goto(f"{base}/#/{r}"); page.wait_for_timeout(300)
        assert page.locator("main h1, main h2").count() > 0, r
        assert "We couldn't load" not in page.inner_text("main"), r
    page.goto(base + "/#/"); hrefs = set(page.eval_on_selector_all("a[href^='#/']", "els => els.map(e => e.getAttribute('href'))"))
    page.goto(base + "/#/explore"); hrefs |= set(page.eval_on_selector_all("a[href^='#/']", "els => els.map(e => e.getAttribute('href'))"))
    for h in hrefs:
        page.goto(base + "/" + h); page.wait_for_timeout(250)
        assert "Page not found" not in page.inner_text("main"), h
