"""End-to-end browser test for Adventure World. Requires the API on :4000 and the
built frontend served on :5173 (see README). Run: python3 e2e/e2e.py [screenshot_dir]"""
import sys, os, re, datetime, json
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://127.0.0.1:5173')
SHOTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
ADMIN = (os.environ['E2E_ADMIN_EMAIL'], os.environ['E2E_ADMIN_PASSWORD'])  # the admin created when seeding the E2E database
os.makedirs(SHOTS, exist_ok=True)
results, console_errors = [], []

def check(name, ok, detail=''):
    results.append((name, bool(ok), detail)); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{detail}]' if detail and not ok else ''))

def has(page, text, timeout=5000):
    loc = page.get_by_text(text).first
    try: loc.wait_for(state='visible', timeout=timeout); return True
    except Exception: return False

def has_link(page, name, timeout=5000):
    try: page.get_by_role('link', name=name).first.wait_for(state='visible', timeout=timeout); return True
    except Exception: return False

def weekday(offset):
    d = datetime.date.today() + datetime.timedelta(days=offset)
    while d.weekday() >= 5: d += datetime.timedelta(days=1)
    return d.isoformat()

def watch(page):
    page.on('console', lambda m: console_errors.append(f'{page.url}: {m.text}') if m.type == 'error' and 'favicon' not in m.text and 'fonts.g' not in m.text and 'ERR_' not in m.text and not re.search(r'status of 40[0-9] ', m.text) else None)
    page.on('pageerror', lambda e: console_errors.append(f'{page.url}: PAGEERROR {e}'))

def make_booking(page, adult=2, child=1):
    page.goto(BASE + '/book')
    page.fill('#d', weekday(10)); page.get_by_role('button', name='Continue').click()
    for _ in range(adult): page.get_by_role('button', name='More Adult Ticket').click()
    for _ in range(child): page.get_by_role('button', name='More Child Ticket').click()
    page.get_by_role('button', name='Continue').click()
    page.fill('#name', 'Asha Rao'); page.fill('#email', 'asha@example.com'); page.fill('#phone', '9876543210')
    page.get_by_role('button', name='Continue').click()
    expect(page.get_by_role('heading', name='Review your booking')).to_be_visible()
    page.get_by_role('button', name='Continue to payment').click()
    page.wait_for_url(re.compile(r'/booking/AW-[A-Z0-9]+/pay'))
    return re.search(r'(AW-[A-Z0-9]+)', page.url).group(1)

def fill_card(page, number='4111 1111 1111 1111'):
    page.fill('#cn', 'Asha Rao'); page.fill('#cc', number); page.fill('#ce', '1230'); page.fill('#cv', '123')

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}, service_workers='allow'); page = ctx.new_page(); watch(page)
    requests_seen = []
    page.on('request', lambda r: requests_seen.append((r.method, r.url, r.post_data or '')))

    # ---- public pages
    page.goto(BASE + '/'); expect(page.locator('h1')).to_contain_text('EXTRAORDINARY')
    check('home hero renders', True); page.wait_for_timeout(1200); page.screenshot(path=f'{SHOTS}/desktop-home.png')
    page.screenshot(path=f'{SHOTS}/desktop-home-full.png', full_page=True)
    page.goto(BASE + '/attractions'); expect(page.locator('.attr-card').first).to_be_visible()
    n_all = page.locator('.attr-card').count(); check('attractions list shows 11', n_all == 11, n_all)
    page.get_by_role('button', name='Water World').first.click(); page.wait_for_timeout(500)
    check('category filter', page.locator('.attr-card').count() == 3, page.locator('.attr-card').count())
    page.get_by_role('button', name='All', exact=True).click(); page.fill('#q', 'zip'); page.wait_for_timeout(900)
    check('search filter', page.locator('.attr-card').count() == 1)
    page.locator('.attr-card').first.click(); expect(page.locator('h1')).to_contain_text('Ridgeline'); page.screenshot(path=f'{SHOTS}/desktop-detail.png')
    check('detail shows height + accessibility', has(page, 'Accessibility') and has(page, 'Minimum 120 cm'))
    page.goto(BASE + '/attractions?thrill=5'); page.wait_for_timeout(500); check('thrill filter via URL', page.locator('.attr-card').count() == 2, page.locator('.attr-card').count())

    # ---- auth + guards
    page.goto(BASE + '/account/bookings'); page.wait_for_url('**/login'); check('protected route redirects to login', True)
    page.goto(BASE + '/admin'); page.wait_for_url('**/login'); check('admin route redirects anon to login', True)
    page.goto(BASE + '/register'); page.fill('#n', 'Asha Rao'); page.fill('#e', 'asha@example.com'); page.fill('#pw', 'short'); page.get_by_role('button', name='Create account').click()
    page.wait_for_timeout(500); check('weak password rejected', has(page, 'at least 8'))
    page.fill('#pw', 'password123'); page.get_by_role('button', name='Create account').click(); page.wait_for_url('**/account'); check('register logs in', True)

    # ---- booking + 4 payment modes
    ref1 = make_booking(page); check('booking created with reference', bool(ref1), ref1); page.screenshot(path=f'{SHOTS}/desktop-payment.png')
    check('four payment options shown', page.get_by_role('radio').count() == 4)
    page.get_by_role('radio', name=re.compile('^UPI')).click(); check('demo banner on UPI', has(page, 'DEMO MODE — NO REAL MONEY WILL BE CHARGED.'))
    page.get_by_role('button', name='Run demo payment').click(); page.wait_for_timeout(300); check('UPI validates id', has(page, 'Enter a demo UPI ID'))
    page.fill('#upi', 'asha@demobank'); page.get_by_role('button', name='Run demo payment').click(); expect(page.get_by_text('Processing demo payment')).to_be_visible(); check('UPI processing animation', True)
    page.wait_for_url(re.compile(rf'/booking/{ref1}$'), timeout=10000)
    check('UPI success: demo labels', has(page, 'DEMO RECEIPT — NOT A VALID PAYMENT RECEIPT.') and has(page, 'Demo payment: success'))
    check('UPI success is not shown as paid', page.get_by_text(re.compile(r'\bPAID\b')).count() == 0); page.screenshot(path=f'{SHOTS}/desktop-confirm-upi.png')

    ref2 = make_booking(page); page.get_by_role('radio', name=re.compile('^Credit Card')).click()
    page.fill('#cn', 'A'); page.fill('#cc', '1234'); page.fill('#ce', '0120'); page.fill('#cv', '1'); page.get_by_role('button', name='Run demo payment').click(); page.wait_for_timeout(300)
    check('credit card validation errors', all(page.get_by_text(t).count() > 0 for t in ['Enter a valid card number', 'expired', 'security code', 'name on the card']))
    fill_card(page); page.get_by_label('Simulate a failed payment').check(); n0 = len(requests_seen); page.get_by_role('button', name='Run demo payment').click()
    page.wait_for_url(re.compile(rf'/booking/{ref2}$'), timeout=10000)
    check('credit card failure: booking pending + retry offered', has(page, 'Demo payment: failed') and has_link(page,'Try payment again'))
    page.get_by_role('link', name='Try payment again').click(); page.get_by_role('radio', name=re.compile('^Pay at Park')).click()
    check('pay at park explains due at park', has(page, 'due at the park')); page.get_by_role('button', name='Reserve and pay at park').click()
    page.wait_for_url(re.compile(rf'/booking/{ref2}$')); check('retry via pay at park confirms', has(page, 'Payment due at the park') and has(page, 'Pay at park'))
    page.screenshot(path=f'{SHOTS}/desktop-confirm-payatpark.png')

    ref3 = make_booking(page, 1, 0); page.get_by_role('radio', name=re.compile('^Debit Card')).click(); fill_card(page, '5555 5555 5555 4444')
    page.get_by_role('button', name='Run demo payment').click(); page.wait_for_url(re.compile(rf'/booking/{ref3}$'), timeout=10000)
    check('debit card success demo', has(page, 'Demo payment: success'))
    ref4 = make_booking(page, 1, 0); page.get_by_role('radio', name=re.compile('^Debit Card')).click(); fill_card(page); page.get_by_label('Simulate a failed payment').check()
    page.get_by_role('button', name='Run demo payment').click(); page.wait_for_url(re.compile(rf'/booking/{ref4}$'), timeout=10000); check('debit card failure demo', has(page, 'Demo payment: failed'))
    ref5 = make_booking(page, 1, 0); page.get_by_role('radio', name=re.compile('^UPI')).click(); page.fill('#upi', 'xyz@bank'); page.get_by_label('Simulate a failed payment').check()
    page.get_by_role('button', name='Run demo payment').click(); page.wait_for_url(re.compile(rf'/booking/{ref5}$'), timeout=10000); check('UPI failure demo', has(page, 'Demo payment: failed'))
    ref6 = make_booking(page, 1, 0); page.get_by_role('radio', name=re.compile('^Credit Card')).click(); fill_card(page)
    page.get_by_role('button', name='Run demo payment').click(); page.wait_for_url(re.compile(rf'/booking/{ref6}$'), timeout=10000); check('credit card success demo', has(page, 'Demo payment: success'))

    # card data must never leave the browser
    leaked = [u for m, u, d in requests_seen if re.search(r'4111|5555|cvv|card_number|asha@demobank|upi_id', d + u, re.I)]
    check('no card/UPI data in any request', not leaked, leaked[:2])
    pay_bodies = [d for m, u, d in requests_seen if u.endswith('/payment') and m == 'POST']
    check('payment requests carry only mode + demo_outcome', pay_bodies and all(set(json.loads(d)) <= {'mode', 'demo_outcome'} for d in pay_bodies), pay_bodies[:2])
    ls = page.evaluate('JSON.stringify([localStorage, sessionStorage].map(s => Object.entries(s)))'); check('no card data in browser storage', not re.search(r'4111|5555|cvv', ls, re.I))

    # ---- my bookings + cancellation request
    page.goto(BASE + '/account/bookings'); expect(page.locator('a.card').first).to_be_visible(); check('booking history lists 6', page.locator('a.card').count() == 6, page.locator('a.card').count())
    page.goto(BASE + f'/booking/{ref1}'); page.get_by_role('button', name='Request cancellation').click(); page.fill('#rs', 'Plans changed'); page.get_by_role('button', name='Send request').click()
    page.wait_for_timeout(700); check('cancellation request recorded', has(page, 'Cancellation requested'))
    page.goto(BASE + '/account'); page.fill('#an', 'Asha R. Rao'); page.get_by_role('button', name='Save changes').click(); page.wait_for_timeout(500); check('profile update', has(page, 'Profile saved'))
    page.get_by_role('button', name='Sign out').first.click(); page.wait_for_timeout(300)
    page.goto(BASE + '/admin'); page.wait_for_url('**/login'); check('customer signed out', True)

    # ---- second customer cannot read first customer's booking
    page.goto(BASE + '/register'); page.fill('#n', 'Other Person'); page.fill('#e', 'other@example.com'); page.fill('#pw', 'password123'); page.get_by_role('button', name='Create account').click(); page.wait_for_url('**/account')
    page.goto(BASE + f'/booking/{ref1}'); page.wait_for_timeout(800); check("other customer can't open someone else's booking", has(page, 'Booking not found'))
    page.goto(BASE + '/admin'); page.wait_for_timeout(500); check('customer cannot reach admin UI', '/admin' not in page.url.replace(BASE, '') or page.url.endswith('/'))
    page.get_by_role('button', name='Sign out').count() and None

    # ---- admin
    ctx2 = b.new_context(viewport={'width': 1440, 'height': 900}); ap = ctx2.new_page(); watch(ap)
    ap.goto(BASE + '/login'); ap.fill('#e', ADMIN[0]); ap.fill('#pw', ADMIN[1]); ap.get_by_role('button', name='Sign in').click(); ap.wait_for_url('**/account')
    ap.goto(BASE + '/admin'); expect(ap.get_by_role('heading', name='Dashboard')).to_be_visible(); ap.wait_for_timeout(500)
    check('dashboard shows 6 total bookings', ap.locator('.stat', has_text='Total bookings').locator('b').inner_text() == '6')
    check('dashboard keeps simulated payments separate and labelled', has(ap, 'DEMO MODE — figures below are simulated') and has(ap, 'Real online payments collected'))
    check('real online payments shown as ₹0', ap.locator('.stat', has_text='Real online payments').locator('b').inner_text() == '₹0'); ap.screenshot(path=f'{SHOTS}/admin-dashboard.png', full_page=True)
    ap.goto(BASE + '/admin/bookings'); expect(ap.locator('tbody tr').first).to_be_visible(); check('admin bookings table', ap.locator('tbody tr').count() == 6, ap.locator('tbody tr').count())
    ap.select_option('select[aria-label="Payment mode"]', 'UPI'); ap.wait_for_timeout(600); check('admin filter by payment mode', ap.locator('tbody tr').count() == 2, ap.locator('tbody tr').count())
    ap.select_option('select[aria-label="Payment mode"]', ''); ap.fill('input[aria-label="Search"]', ref1); ap.wait_for_timeout(700)
    ap.get_by_role('button', name='Approve cancel').click(); ap.wait_for_timeout(700); check('admin approves cancellation', has(ap.locator('tbody tr').first, 'Cancelled'))
    ap.screenshot(path=f'{SHOTS}/admin-bookings.png')
    ap.goto(BASE + '/admin/attractions'); ap.get_by_role('button', name='Add attraction').click(); dlg = ap.get_by_role('dialog'); dlg.get_by_label('Name', exact=True).fill('E2E Test Slide')
    dlg.get_by_label('Short description', exact=True).fill('A short test blurb'); dlg.get_by_label('Description', exact=True).fill('A longer description for the test'); dlg.get_by_label('Age recommendation', exact=True).fill('All ages')
    dlg.get_by_label('Accessibility', exact=True).fill('Accessible'); dlg.get_by_label('Visitor guidelines', exact=True).fill('Be safe'); dlg.get_by_role('button', name='Save').click(); ap.wait_for_timeout(700)
    check('admin adds attraction', has(ap, 'E2E Test Slide'))
    ap.once('dialog', lambda d: d.accept()); ap.locator('tr', has_text='E2E Test Slide').get_by_role('button', name='Delete').click(); ap.wait_for_timeout(600); check('admin deletes attraction', ap.get_by_text('E2E Test Slide').count() == 0)
    ap.goto(BASE + '/admin/tickets'); expect(ap.locator('tbody tr').first).to_be_visible(); check('admin ticket list', ap.locator('tbody tr').count() == 7)
    ap.goto(BASE + '/admin/customers'); expect(ap.locator('tbody tr').first).to_be_visible(); check('admin customers list', ap.locator('tbody tr').count() == 2, ap.locator('tbody tr').count())

    # ---- mobile app experience
    mctx = b.new_context(**p.devices['iPhone 13']); m = mctx.new_page(); watch(m)
    m.goto(BASE + '/'); expect(m.locator('.m-tabbar')).to_be_visible(); m.wait_for_timeout(800); m.screenshot(path=f'{SHOTS}/mobile-home.png')
    labels = m.locator('.m-tab span').all_inner_texts(); check('mobile 5-tab bar', labels == ['Home', 'Explore', 'Attractions', 'My Bookings', 'Profile'], labels)
    check('mobile has no desktop header', m.locator('.site-header').count() == 0)
    for tab, shot in [('Explore', 'mobile-explore'), ('Attractions', 'mobile-attractions'), ('Profile', 'mobile-profile')]:
        m.locator('.m-tab', has_text=tab).click(); m.wait_for_timeout(700); m.screenshot(path=f'{SHOTS}/{shot}.png'); check(f'mobile {tab} tab', m.locator('.m-tab.active', has_text=tab).count() == 1)
    pos = m.evaluate("getComputedStyle(document.querySelector('.m-tabbar')).position"); check('tab bar fixed', pos == 'fixed')
    m.goto(BASE + '/login'); m.fill('#e', 'asha@example.com'); m.fill('#pw', 'password123'); m.get_by_role('button', name='Sign in').click(); m.wait_for_url('**/account')
    m.goto(BASE + '/book'); m.fill('#d', weekday(12)); m.get_by_role('button', name='Continue').click(); m.get_by_role('button', name='More Adult Ticket').click(); m.screenshot(path=f'{SHOTS}/mobile-book.png')
    check('mobile sticky CTA bar', m.locator('.m-cta').is_visible()); m.get_by_role('button', name='Continue').click(); m.fill('#phone', '9876543210'); m.screenshot(path=f'{SHOTS}/mobile-details.png'); m.get_by_role('button', name='Continue').click(); m.get_by_role('button', name='Continue to payment').click()
    m.wait_for_url(re.compile(r'/pay$')); m.get_by_role('radio', name=re.compile('^UPI')).click(); m.screenshot(path=f'{SHOTS}/mobile-payment.png')
    m.fill('#upi', 'asha@demobank'); m.get_by_role('button', name='Run demo payment').click(); m.wait_for_url(re.compile(r'/booking/AW-[A-Z0-9]+$'), timeout=10000); m.wait_for_timeout(400); m.screenshot(path=f'{SHOTS}/mobile-confirm.png')
    check('mobile booking completes (demo)', has(m, 'DEMO RECEIPT'))
    m.goto(BASE + '/attractions'); m.wait_for_timeout(300); m.locator('.m-row').first.click(); m.wait_for_timeout(500); m.screenshot(path=f'{SHOTS}/mobile-detail.png'); check('mobile detail has back button', m.get_by_role('button', name='Go back').count() == 1)

    # ---- PWA
    man = page.request.get(BASE + '/manifest.webmanifest').json(); check('manifest valid', man['display'] == 'standalone' and len(man['icons']) >= 3 and man['theme_color'])
    for ic in man['icons']: check(f"icon loads {ic['src']}", page.request.get(BASE + ic['src']).ok)
    page.goto(BASE + '/'); page.wait_for_timeout(800); reg = page.evaluate("navigator.serviceWorker.getRegistration().then(r => !!(r && (r.active || r.installing || r.waiting)))"); check('service worker registered', reg)
    page.evaluate("navigator.serviceWorker.ready.then(()=>true)"); page.wait_for_timeout(800)
    ctx.set_offline(True); page.goto(BASE + '/attractions'); page.wait_for_timeout(600); check('offline fallback page shown', has(page, 'You are offline')); ctx.set_offline(False)
    check('apple touch icon + meta', page.request.get(BASE + '/icons/apple-touch-icon.png').ok and 'apple-mobile-web-app-capable' in page.request.get(BASE + '/').text())

    # ---- responsive sweep
    bad = []
    for w in [320, 360, 375, 390, 412, 430, 768, 1024, 1280, 1440, 1920]:
        rp = b.new_context(viewport={'width': w, 'height': 900}).new_page(); watch(rp)
        for path in ['/', '/attractions', '/attractions/orbit-x', '/book', '/login', '/visit', '/explore']:
            rp.goto(BASE + path); rp.wait_for_timeout(350)
            over = rp.evaluate('document.documentElement.scrollWidth - window.innerWidth')
            if over > 1: bad.append((w, path, over))
        rp.close()
    check('no horizontal overflow at 11 widths x 7 pages', not bad, bad[:6])

    check('no browser console errors', not console_errors, console_errors[:5])
    b.close()

fails = [r for r in results if not r[1]]
print(f'\n{len(results) - len(fails)}/{len(results)} checks passed'); sys.exit(1 if fails else 0)
