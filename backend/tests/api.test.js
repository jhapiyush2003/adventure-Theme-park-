import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.BCRYPT_COST = '4';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'AdminPassword-12345';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;

const { createApp } = await import('../src/app.js');
const { pool } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { seed } = await import('../src/seed.js');

const app = createApp();
const api = () => request(app);

let adminToken; let alice; let bob; let types;

const futureDate = (offsetDays, wantWeekend) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  for (let i = 0; i < 8; i++) {
    const wk = [0, 6].includes(d.getUTCDay());
    if (wantWeekend === undefined || wk === wantWeekend) break;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
};
const WEEKDAY = futureDate(10, false);
const WEEKEND = futureDate(10, true);

async function register(email, name = 'Test User') {
  const r = await api().post('/api/auth/register').send({ name, email, password: 'password123', phone: '9876543210' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { token: r.body.token, id: r.body.user.id };
}
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const cust = { name: 'Asha Rao', email: 'asha@example.com', phone: '9876543210' };
const ticket = (code) => types.find((t) => t.code === code).id;

async function makeBooking(token, items, date = WEEKDAY) {
  return api().post('/api/bookings').set(auth(token)).send({ visit_date: date, items, customer: cust });
}

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ log: () => {} });
  await seed({ log: () => {} });
  const login = await api().post('/api/auth/login').send({ email: 'admin@test.local', password: 'AdminPassword-12345' });
  adminToken = login.body.token;
  alice = await register('alice@test.local', 'Alice');
  bob = await register('bob@test.local', 'Bob');
  types = (await api().get('/api/ticket-types')).body.ticket_types;
});
after(() => pool.end());

/* -------------------------------- auth -------------------------------- */

test('register rejects weak password and duplicate email', async () => {
  const weak = await api().post('/api/auth/register').send({ name: 'X Y', email: 'weak@test.local', password: 'short' });
  assert.equal(weak.status, 400);
  const dup = await api().post('/api/auth/register').send({ name: 'Dup', email: 'ALICE@test.local', password: 'password123' });
  assert.equal(dup.status, 409);
});

test('password is stored hashed, never returned', async () => {
  const { rows } = await pool.query("SELECT password_hash FROM users WHERE email='alice@test.local'");
  assert.match(rows[0].password_hash, /^\$2[aby]\$/);
  const me = await api().get('/api/auth/me').set(auth(alice.token));
  assert.equal(me.status, 200);
  assert.equal(me.body.user.password_hash, undefined);
});

test('login: wrong password and unknown email give the same error', async () => {
  const a = await api().post('/api/auth/login').send({ email: 'alice@test.local', password: 'wrongpassword' });
  const b = await api().post('/api/auth/login').send({ email: 'nobody@test.local', password: 'wrongpassword' });
  assert.equal(a.status, 401);
  assert.deepEqual(a.body, b.body);
});

test('protected routes reject missing or bad tokens', async () => {
  assert.equal((await api().get('/api/bookings')).status, 401);
  assert.equal((await api().get('/api/bookings').set(auth('garbage'))).status, 401);
});

test('changing password invalidates old tokens', async () => {
  const u = await register('pw@test.local');
  const c = await api().post('/api/auth/change-password').set(auth(u.token))
    .send({ current_password: 'password123', new_password: 'newpassword456' });
  assert.equal(c.status, 200);
  assert.equal((await api().get('/api/auth/me').set(auth(u.token))).status, 401);
  assert.equal((await api().get('/api/auth/me').set(auth(c.body.token))).status, 200);
});

test('registration cannot set role (strict schema)', async () => {
  const r = await api().post('/api/auth/register').send({ name: 'Evil', email: 'evil@test.local', password: 'password123', role: 'admin' });
  assert.equal(r.status, 400);
});

/* ------------------------------- catalogue ------------------------------ */

test('attractions list, filter, search and detail', async () => {
  const all = await api().get('/api/attractions');
  assert.equal(all.body.attractions.length, 11);
  const water = await api().get('/api/attractions?category=water-world');
  assert.ok(water.body.attractions.length >= 3 && water.body.attractions.every((a) => a.category_slug === 'water-world'));
  const extreme = await api().get('/api/attractions?thrill=5');
  assert.ok(extreme.body.attractions.every((a) => a.thrill_level === 5));
  const small = await api().get('/api/attractions?max_height=110');
  assert.ok(small.body.attractions.every((a) => a.min_height_cm === null || a.min_height_cm <= 110));
  const found = await api().get('/api/attractions?search=zipline');
  assert.equal(found.body.attractions.length, 1);
  const detail = await api().get('/api/attractions/orbit-x');
  assert.equal(detail.status, 200);
  assert.ok(detail.body.related.length > 0);
  assert.equal((await api().get('/api/attractions/nope')).status, 404);
  assert.equal((await api().get('/api/attractions?thrill=9')).status, 400);
});

test('search is injection-safe', async () => {
  const r = await api().get("/api/attractions?search=" + encodeURIComponent("'; DROP TABLE attractions;--"));
  assert.equal(r.status, 200);
  assert.equal(r.body.attractions.length, 0);
  assert.equal((await api().get('/api/attractions')).body.attractions.length, 11);
});

/* ------------------------------- bookings ------------------------------- */

test('booking total is computed server-side from DB prices', async () => {
  const r = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 2 }, { ticket_type_id: ticket('CHILD'), quantity: 1 }]);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal(r.body.booking.total_inr, 1499 * 2 + 999);
  assert.match(r.body.booking.reference, /^AW-[A-Z2-9]{8}$/);
  assert.equal(r.body.booking.status, 'PENDING');
  assert.equal(r.body.booking.payment_status, 'PENDING');
});

test('client cannot send price or total', async () => {
  const r = await api().post('/api/bookings').set(auth(alice.token)).send({
    visit_date: WEEKDAY, total_inr: 1, items: [{ ticket_type_id: ticket('ADULT'), quantity: 1, unit_price_inr: 1 }], customer: cust });
  assert.equal(r.status, 400);
});

test('booking validation rules', async () => {
  const past = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }], '2020-01-01');
  assert.equal(past.body.error.code, 'DATE_IN_PAST');
  const childOnly = await makeBooking(alice.token, [{ ticket_type_id: ticket('CHILD'), quantity: 2 }]);
  assert.equal(childOnly.body.error.code, 'CHILD_NEEDS_ADULT');
  const smallGroup = await makeBooking(alice.token, [{ ticket_type_id: ticket('GROUP'), quantity: 3 }]);
  assert.equal(smallGroup.body.error.code, 'MIN_QUANTITY');
  const group = await makeBooking(alice.token, [{ ticket_type_id: ticket('GROUP'), quantity: 10 }]);
  assert.equal(group.status, 201);
  assert.equal(group.body.booking.total_inr, 11990);
  const zero = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 0 }]);
  assert.equal(zero.status, 400);
  const neg = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: -2 }]);
  assert.equal(neg.status, 400);
  const bad = await makeBooking(alice.token, [{ ticket_type_id: 99999, quantity: 1 }]);
  assert.equal(bad.status, 400);
  const dup = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }, { ticket_type_id: ticket('ADULT'), quantity: 1 }]);
  assert.equal(dup.body.error.code, 'DUPLICATE_ITEMS');
  const badDate = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }], '2030-02-31');
  assert.equal(badDate.status, 400);
});

test('weekday/weekend tickets only on the right days', async () => {
  const wkEndOnWeekday = await makeBooking(alice.token, [{ ticket_type_id: ticket('WEEKEND'), quantity: 1 }], WEEKDAY);
  assert.equal(wkEndOnWeekday.body.error.code, 'WRONG_DAY');
  const wkDayOnWeekend = await makeBooking(alice.token, [{ ticket_type_id: ticket('WEEKDAY'), quantity: 1 }], WEEKEND);
  assert.equal(wkDayOnWeekend.body.error.code, 'WRONG_DAY');
  assert.equal((await makeBooking(alice.token, [{ ticket_type_id: ticket('WEEKEND'), quantity: 1 }], WEEKEND)).status, 201);
  assert.equal((await makeBooking(alice.token, [{ ticket_type_id: ticket('WEEKDAY'), quantity: 1 }], WEEKDAY)).status, 201);
  const info = await api().get(`/api/ticket-types?date=${WEEKEND}`);
  assert.equal(info.body.is_weekend, true);
  assert.equal(info.body.ticket_types.find((t) => t.code === 'WEEKDAY').bookable_on_date, false);
});

test('customers cannot see or pay for each other\'s bookings', async () => {
  const mine = await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }]);
  const ref = mine.body.booking.reference;
  assert.equal((await api().get(`/api/bookings/${ref}`).set(auth(alice.token))).status, 200);
  assert.equal((await api().get(`/api/bookings/${ref}`).set(auth(bob.token))).status, 404);
  assert.equal((await api().post(`/api/bookings/${ref}/payment`).set(auth(bob.token)).send({ mode: 'PAY_AT_PARK' })).status, 404);
  assert.equal((await api().post(`/api/bookings/${ref}/cancel-request`).set(auth(bob.token)).send({})).status, 404);
  const list = await api().get('/api/bookings').set(auth(bob.token));
  assert.ok(list.body.bookings.every((b) => b.reference !== ref));
});

/* ------------------------------- payments ------------------------------- */

test('Pay at Park: confirmed, PAY_AT_PARK, due at park', async () => {
  const b = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
  const r = await api().post(`/api/bookings/${b.reference}/payment`).set(auth(alice.token)).send({ mode: 'PAY_AT_PARK' });
  assert.equal(r.status, 200);
  assert.equal(r.body.booking.status, 'CONFIRMED');
  assert.equal(r.body.booking.payment_status, 'PAY_AT_PARK');
  assert.equal(r.body.booking.payment.is_real_payment, false);
  assert.match(r.body.booking.payment.detail, /due at the park|pay INR 1499 at the park/i);
});

for (const mode of ['UPI', 'CREDIT_CARD', 'DEBIT_CARD']) {
  test(`${mode}: demo success is SIMULATED_SUCCESS with demo labels, never PAID`, async () => {
    const b = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
    const r = await api().post(`/api/bookings/${b.reference}/payment`).set(auth(alice.token)).send({ mode, demo_outcome: 'SUCCESS' });
    assert.equal(r.status, 200);
    const bk = r.body.booking;
    assert.equal(bk.status, 'CONFIRMED');
    assert.equal(bk.payment_status, 'SIMULATED_SUCCESS');
    assert.equal(bk.payment.is_real_payment, false);
    assert.match(bk.payment.detail, /DEMO MODE — NO REAL MONEY WILL BE CHARGED\./);
    assert.equal(bk.payment.receipt.label, 'DEMO RECEIPT — NOT A VALID PAYMENT RECEIPT.');
    assert.equal(JSON.stringify(bk).includes('"PAID"'), false);
    assert.equal(bk.payment.receipt.transaction_id, undefined);
  });

  test(`${mode}: demo failure leaves booking PENDING and retryable`, async () => {
    const b = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
    const f = await api().post(`/api/bookings/${b.reference}/payment`).set(auth(alice.token)).send({ mode, demo_outcome: 'FAILURE' });
    assert.equal(f.body.booking.payment_status, 'SIMULATED_FAILED');
    assert.equal(f.body.booking.status, 'PENDING');
    const retry = await api().post(`/api/bookings/${b.reference}/payment`).set(auth(alice.token)).send({ mode: 'PAY_AT_PARK' });
    assert.equal(retry.body.booking.status, 'CONFIRMED');
    assert.equal(retry.body.booking.payment_status, 'PAY_AT_PARK');
  });
}

test('payment endpoint refuses card/UPI data and bad input', async () => {
  const b = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
  const url = `/api/bookings/${b.reference}/payment`;
  const withCard = await api().post(url).set(auth(alice.token))
    .send({ mode: 'CREDIT_CARD', demo_outcome: 'SUCCESS', card_number: '4111111111111111', cvv: '123' });
  assert.equal(withCard.status, 400);
  const withUpi = await api().post(url).set(auth(alice.token)).send({ mode: 'UPI', demo_outcome: 'SUCCESS', upi_id: 'a@b' });
  assert.equal(withUpi.status, 400);
  assert.equal((await api().post(url).set(auth(alice.token)).send({ mode: 'BITCOIN', demo_outcome: 'SUCCESS' })).status, 400);
  assert.equal((await api().post(url).set(auth(alice.token)).send({ mode: 'UPI' })).status, 400);
  assert.equal((await api().post(url).set(auth(alice.token)).send({ mode: 'PAY_AT_PARK', demo_outcome: 'SUCCESS' })).status, 400);
  assert.equal((await api().post(url).set(auth(alice.token)).send({ mode: 'PAID' })).status, 400);
});

test('a finished booking cannot be re-paid or flipped', async () => {
  const b = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
  const url = `/api/bookings/${b.reference}/payment`;
  await api().post(url).set(auth(alice.token)).send({ mode: 'UPI', demo_outcome: 'SUCCESS' });
  const again = await api().post(url).set(auth(alice.token)).send({ mode: 'PAY_AT_PARK' });
  assert.equal(again.status, 409);
  const after = await api().get(`/api/bookings/${b.reference}`).set(auth(alice.token));
  assert.equal(after.body.booking.payment_status, 'SIMULATED_SUCCESS');
});

test('database cannot hold a PAID status or card columns', async () => {
  await assert.rejects(pool.query("UPDATE bookings SET payment_status='PAID' WHERE id=(SELECT min(id) FROM bookings)"));
  const { rows } = await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND column_name ~* 'card|cvv|upi|pan'");
  assert.deepEqual(rows, []);
});

/* ----------------------------- cancellations ---------------------------- */

test('cancellation: pending cancels at once; confirmed becomes a request admin resolves', async () => {
  const p = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
  const c1 = await api().post(`/api/bookings/${p.reference}/cancel-request`).set(auth(alice.token)).send({ reason: 'plans changed' });
  assert.equal(c1.body.booking.status, 'CANCELLED');

  const q = (await makeBooking(alice.token, [{ ticket_type_id: ticket('ADULT'), quantity: 1 }])).body.booking;
  await api().post(`/api/bookings/${q.reference}/payment`).set(auth(alice.token)).send({ mode: 'PAY_AT_PARK' });
  const c2 = await api().post(`/api/bookings/${q.reference}/cancel-request`).set(auth(alice.token)).send({ reason: 'ill' });
  assert.equal(c2.body.booking.status, 'CANCELLATION_REQUESTED');
  assert.equal((await api().post(`/api/bookings/${q.reference}/cancel-request`).set(auth(alice.token)).send({})).status, 409);

  const approve = await api().patch(`/api/admin/bookings/${q.reference}/status`).set(auth(adminToken)).send({ status: 'CANCELLED' });
  assert.equal(approve.body.booking.status, 'CANCELLED');
  const redo = await api().patch(`/api/admin/bookings/${q.reference}/status`).set(auth(adminToken)).send({ status: 'CONFIRMED' });
  assert.equal(redo.status, 409);
});

/* -------------------------------- capacity ------------------------------ */

test('daily limits stop overselling, even under concurrency', async () => {
  const special = types.find((t) => t.code === 'SPECIAL_NIGHT');
  const adm = await api().put(`/api/admin/ticket-types/${special.id}`).set(auth(adminToken)).send({
    code: 'SPECIAL_NIGHT', name: special.name, description: special.description, kind: 'special', price_inr: special.price_inr,
    applies_to: 'any', admits: 1, min_quantity: 1, daily_limit: 5, is_active: true, sort_order: 7 });
  assert.equal(adm.status, 200);
  const date = futureDate(40, false);
  const results = await Promise.all(Array.from({ length: 4 }, () =>
    makeBooking(alice.token, [{ ticket_type_id: special.id, quantity: 2 }], date)));
  const ok = results.filter((r) => r.status === 201).length;
  const soldOut = results.filter((r) => r.status === 409).length;
  assert.equal(ok, 2, 'only two bookings of 2 fit in a limit of 5');
  assert.equal(soldOut, 2);
});

/* --------------------------------- admin -------------------------------- */

test('admin routes need an admin; customers are forbidden, anonymous unauthorised', async () => {
  for (const path of ['/api/admin/stats', '/api/admin/bookings', '/api/admin/customers', '/api/admin/attractions', '/api/admin/ticket-types']) {
    assert.equal((await api().get(path)).status, 401, path);
    assert.equal((await api().get(path).set(auth(alice.token))).status, 403, path);
    assert.equal((await api().get(path).set(auth(adminToken))).status, 200, path);
  }
  assert.equal((await api().delete('/api/admin/attractions/1').set(auth(alice.token))).status, 403);
  assert.equal((await api().post('/api/admin/attractions').set(auth(alice.token)).send({})).status, 403);
  assert.equal((await api().patch('/api/admin/bookings/AW-X/status').set(auth(alice.token)).send({ status: 'CONFIRMED' })).status, 403);
});

test('admin stats come from the database and keep simulated money separate', async () => {
  const s = (await api().get('/api/admin/stats').set(auth(adminToken))).body;
  const { rows: [t] } = await pool.query('SELECT COUNT(*)::int n FROM bookings');
  assert.equal(s.bookings.total, t.n);
  assert.equal(s.payments.real_online_payments_collected_inr, 0);
  assert.match(s.payments.simulated.label, /DEMO MODE/);
  const { rows: [sim] } = await pool.query("SELECT COUNT(*)::int n, COALESCE(SUM(total_inr),0)::int amt FROM bookings WHERE payment_status='SIMULATED_SUCCESS' AND status<>'CANCELLED'");
  assert.equal(s.payments.simulated.success.bookings, sim.n);
  assert.equal(s.payments.simulated.success.amount_inr, sim.amt);
});

test('admin booking search and filters', async () => {
  const bySearch = await api().get('/api/admin/bookings?search=asha@example.com').set(auth(adminToken));
  assert.ok(bySearch.body.total > 0);
  const byMode = await api().get('/api/admin/bookings?payment_mode=UPI&payment_status=SIMULATED_SUCCESS').set(auth(adminToken));
  assert.ok(byMode.body.bookings.every((b) => b.payment_mode === 'UPI' && b.payment_status === 'SIMULATED_SUCCESS'));
  assert.equal((await api().get('/api/admin/bookings?status=BOGUS').set(auth(adminToken))).status, 400);
});

test('admin attraction CRUD and category rules', async () => {
  const cats = (await api().get('/api/categories')).body.categories;
  const body = {
    name: 'Test Coaster', category_id: cats[0].id, short_description: 'A short test blurb.',
    description: 'A longer description for the test coaster.', thrill_level: 3, duration_minutes: 4,
    min_height_cm: 110, age_recommendation: 'All', accessibility: 'Accessible', guidelines: 'Be safe', image: 'extreme-1', featured: false,
  };
  const created = await api().post('/api/admin/attractions').set(auth(adminToken)).send(body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.attraction.id;
  assert.equal(created.body.attraction.slug, 'test-coaster');
  assert.equal((await api().get('/api/attractions/test-coaster')).status, 200);
  const upd = await api().put(`/api/admin/attractions/${id}`).set(auth(adminToken)).send({ ...body, name: 'Test Coaster 2', is_active: false });
  assert.equal(upd.status, 200);
  assert.equal((await api().get('/api/attractions/test-coaster-2')).status, 404, 'inactive is hidden publicly');
  assert.equal((await api().post('/api/admin/attractions').set(auth(adminToken)).send({ ...body, thrill_level: 9 })).status, 400);
  assert.equal((await api().delete(`/api/admin/attractions/${id}`).set(auth(adminToken))).status, 204);
  const inUse = await api().delete(`/api/admin/categories/${cats[0].id}`).set(auth(adminToken));
  assert.equal(inUse.status, 409);
  const newCat = await api().post('/api/admin/categories').set(auth(adminToken)).send({ name: 'Night Shows' });
  assert.equal(newCat.status, 201);
  assert.equal((await api().delete(`/api/admin/categories/${newCat.body.category.id}`).set(auth(adminToken))).status, 204);
});

test('ticket types: edit prices; delete blocked once booked', async () => {
  const adult = types.find((t) => t.code === 'ADULT');
  assert.equal((await api().delete(`/api/admin/ticket-types/${adult.id}`).set(auth(adminToken))).status, 409);
  const created = await api().post('/api/admin/ticket-types').set(auth(adminToken))
    .send({ code: 'TMP', name: 'Temp Pass', kind: 'special', price_inr: 500 });
  assert.equal(created.status, 201);
  assert.equal((await api().delete(`/api/admin/ticket-types/${created.body.ticket_type.id}`).set(auth(adminToken))).status, 204);
});

test('price changes do not alter existing bookings (price snapshot)', async () => {
  const adult = types.find((t) => t.code === 'ADULT');
  const b = (await makeBooking(alice.token, [{ ticket_type_id: adult.id, quantity: 1 }])).body.booking;
  await api().put(`/api/admin/ticket-types/${adult.id}`).set(auth(adminToken)).send({
    code: 'ADULT', name: adult.name, description: adult.description, kind: 'adult', price_inr: 1600, applies_to: 'any', admits: 1, min_quantity: 1, daily_limit: null, is_active: true, sort_order: 1 });
  const got = await api().get(`/api/bookings/${b.reference}`).set(auth(alice.token));
  assert.equal(got.body.booking.total_inr, 1499);
  const fresh = await makeBooking(alice.token, [{ ticket_type_id: adult.id, quantity: 1 }]);
  assert.equal(fresh.body.booking.total_inr, 1600);
});

test('deactivated customers are signed out immediately', async () => {
  const u = await register('gone@test.local');
  assert.equal((await api().patch(`/api/admin/customers/${u.id}`).set(auth(adminToken)).send({ is_active: false })).status, 200);
  assert.equal((await api().get('/api/auth/me').set(auth(u.token))).status, 401);
  assert.equal((await api().post('/api/auth/login').send({ email: 'gone@test.local', password: 'password123' })).status, 401);
});

test('security headers, CORS allow-list, malformed JSON', async () => {
  const h = await api().get('/api/health');
  assert.equal(h.headers['x-powered-by'], undefined);
  assert.equal(h.headers['x-content-type-options'], 'nosniff');
  const bad = await api().get('/api/health').set('Origin', 'https://evil.example');
  assert.equal(bad.headers['access-control-allow-origin'], undefined);
  const good = await api().get('/api/health').set('Origin', 'http://localhost:5173');
  assert.equal(good.headers['access-control-allow-origin'], 'http://localhost:5173');
  const junk = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{not json');
  assert.equal(junk.status, 400);
  assert.equal((await api().get('/api/nope')).status, 404);
});
