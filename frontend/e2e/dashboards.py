"""Browser check of the visitor, staff, maintenance and team screens. Same setup as e2e.py,
on a freshly seeded database. Run: python3 e2e/dashboards.py [screenshot_dir]"""
import os, re, sys, datetime
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://127.0.0.1:5173')
SHOTS = sys.argv[1] if len(sys.argv) > 1 else '/tmp/shots'
ADMIN = (os.environ['E2E_ADMIN_EMAIL'], os.environ['E2E_ADMIN_PASSWORD'])
os.makedirs(SHOTS, exist_ok=True)
today = datetime.datetime.now(ZoneInfo('Asia/Kolkata')).date().isoformat()
errors, n = [], 0

def ok(name):
    global n; n += 1; print('PASS', name)

def login(page, email, password, url):
    page.goto(BASE + '/login'); page.fill('#e', email); page.fill('#pw', password)
    page.get_by_role('button', name='Sign in').click(); page.wait_for_url('**' + url)

def logout(page):
    page.evaluate('localStorage.clear(); sessionStorage.clear()')

def overflow(page):
    return page.evaluate('document.documentElement.scrollWidth - window.innerWidth')

with sync_playwright() as p:
    b = p.chromium.launch()
    page = b.new_context(viewport={'width': 1440, 'height': 900}).new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('dialog', lambda d: d.accept('Sensor replaced') if d.type == 'prompt' else d.accept())

    # admin creates the crew
    login(page, *ADMIN, '/account'); page.goto(BASE + '/admin/team')
    for name, email, role in [('Ravi Gate', 'ravi@e2e.local', 'staff'), ('Meena Tech', 'meena@e2e.local', 'maintenance')]:
        page.fill('#tn', name); page.fill('#te', email); page.fill('#tp', 'CrewPassword-123'); page.select_option('#tr', role)
        page.get_by_role('button', name='Create account').click(); expect(page.get_by_role('cell', name=email)).to_be_visible()
    ok('admin adds staff and maintenance'); page.screenshot(path=f'{SHOTS}/admin-team.png')
    logout(page)

    # visitor books for today
    page.goto(BASE + '/register'); page.fill('#n', 'Asha Rao'); page.fill('#e', 'asha@e2e.local'); page.fill('#pw', 'password123')
    page.get_by_role('button', name='Create account').click(); page.wait_for_url('**/account')
    page.goto(BASE + '/book'); page.fill('#d', today); page.get_by_role('button', name='Continue').click()
    page.get_by_role('button', name='More Adult Ticket').click(); page.get_by_role('button', name='Continue').click()
    page.fill('#phone', '9876543210'); page.get_by_role('button', name='Continue').click()
    page.get_by_role('button', name='Continue to payment').click(); page.wait_for_url(re.compile(r'/pay$'))
    ref = re.search(r'AW-[A-Z0-9]+', page.url).group(0)
    page.get_by_role('radio', name=re.compile('^Pay at Park')).click(); page.get_by_role('button', name='Reserve and pay at park').click()
    page.wait_for_url(re.compile(rf'/booking/{ref}$'))
    page.goto(BASE + '/dashboard'); expect(page.get_by_text(ref)).to_be_visible(); expect(page.get_by_text('11/11')).to_be_visible()
    ok('visitor dashboard shows next visit and rides'); page.screenshot(path=f'{SHOTS}/visitor.png', full_page=True)
    page.goto(BASE + '/staff'); page.wait_for_url(BASE + '/'); ok('visitor cannot open staff desk')
    logout(page)

    # staff: check in and report
    login(page, 'ravi@e2e.local', 'CrewPassword-123', '/staff')
    page.get_by_role('button', name='Collect and check in').click(); expect(page.get_by_text('Checked in', exact=True).last).to_be_visible()
    expect(page.locator('.stat').nth(3)).to_contain_text('₹1,'); ok('staff collects payment and checks in')
    page.screenshot(path=f'{SHOTS}/staff.png', full_page=True)
    page.goto(BASE + '/maintenance')
    page.select_option('#mr', label='Orbit X'); page.fill('#mt', 'Brake sensor warning'); page.select_option('#mp', 'CRITICAL')
    page.get_by_label('Close this ride').check(); page.get_by_role('button', name='Add to board').click()
    expect(page.locator('.job')).to_contain_text('Brake sensor warning'); expect(page.get_by_role('button', name='Resolve')).to_have_count(0)
    ok('staff reports a fault but cannot resolve it')
    page.goto(BASE + '/attractions/orbit-x'); expect(page.locator('.facts')).to_contain_text('Maintenance'); ok('visitors see the ride under maintenance')
    logout(page)

    # engineer: work the card
    login(page, 'meena@e2e.local', 'CrewPassword-123', '/maintenance')
    page.get_by_label('Assign Brake sensor warning').select_option(label='Meena Tech'); page.get_by_role('button', name='Start').click()
    expect(page.get_by_role('region', name='In progress').locator('.job')).to_have_count(1); page.screenshot(path=f'{SHOTS}/maintenance.png', full_page=True)
    page.get_by_role('button', name='Resolve').click(); expect(page.get_by_role('region', name=re.compile('Done')).locator('.job')).to_contain_text('Sensor replaced')
    page.goto(BASE + '/attractions/orbit-x'); expect(page.locator('.facts')).to_contain_text('Open'); ok('maintenance resolves and the ride reopens')
    logout(page)

    login(page, *ADMIN, '/account'); page.goto(BASE + '/admin'); expect(page.locator('.stat').first).to_be_visible()
    page.screenshot(path=f'{SHOTS}/admin.png')
    page.goto(BASE + '/admin/attractions'); page.get_by_role('button', name='Edit').first.click(); page.get_by_role('button', name='Save').click()
    expect(page.get_by_role('dialog')).to_have_count(0); ok('admin can still edit an attraction')

    # phone width
    page.set_viewport_size({'width': 375, 'height': 812})
    for url in ['/dashboard', '/staff', '/maintenance', '/admin/team']:
        page.goto(BASE + url); page.wait_for_timeout(700)
        assert overflow(page) <= 0, f'{url} scrolls sideways by {overflow(page)}px'
        page.screenshot(path=f'{SHOTS}/phone{url.replace("/", "-")}.png')
    ok('dashboards fit a phone screen')
    b.close()
assert not errors, errors
print(f'{n}/{n} checks passed')
