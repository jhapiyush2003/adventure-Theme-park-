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
const { todayInPark } = await import('../src/validate.js');

const app = createApp();
const api = () => request(app);
const as = (t) => ({ Authorization: `Bearer ${t}` });
const today = todayInPark('Asia/Kolkata');
const future = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10);
let admin; let alice; let staff; let fixer; let adult; let ride;

const login = async (email, password) => (await api().post('/api/auth/login').send({ email, password })).body.token;
const book = async (date) => (await api().post('/api/bookings').set(as(alice)).send({
  visit_date: date, items: [{ ticket_type_id: adult, quantity: 1 }],
  customer: { name: 'Alice Rao', email: 'alice@test.local', phone: '9876543210' },
})).body.booking.reference;
const pay = (ref) => api().post(`/api/bookings/${ref}/payment`).set(as(alice)).send({ mode: 'PAY_AT_PARK' });
const checkIn = (ref, token, body = {}) => api().post(`/api/ops/bookings/${ref}/check-in`).set(as(token)).send(body);

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ log: () => {} });
  await seed({ log: () => {} });
  admin = await login('admin@test.local', 'AdminPassword-12345');
  alice = (await api().post('/api/auth/register').send({ name: 'Alice', email: 'alice@test.local', password: 'password123' })).body.token;
  for (const role of ['staff', 'maintenance']) {
    const r = await api().post('/api/admin/team').set(as(admin))
      .send({ name: `${role} one`, email: `${role}@test.local`, role, password: 'CrewPassword-123' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  }
  staff = await login('staff@test.local', 'CrewPassword-123');
  fixer = await login('maintenance@test.local', 'CrewPassword-123');
  adult = (await api().get('/api/ticket-types')).body.ticket_types.find((t) => t.code === 'ADULT').id;
  ride = (await api().get('/api/attractions')).body.attractions[0];
});
after(() => pool.end());

test('each role reaches only its own areas', async () => {
  const get = async (url, token) => (await api().get(url).set(as(token))).status;
  for (const url of ['/api/ops/arrivals', '/api/ops/rides', '/api/ops/tickets', '/api/admin/team']) {
    assert.equal(await get(url, alice), 403, url);
  }
  assert.equal(await get('/api/ops/arrivals', staff), 200);
  assert.equal(await get('/api/ops/arrivals', fixer), 403);
  assert.equal(await get('/api/ops/tickets', fixer), 200);
  assert.equal(await get('/api/admin/team', staff), 403);
  assert.equal(await get('/api/admin/stats', staff), 403);
});

test('gate check-in collects payment once, only on the visit day', async () => {
  const ref = await book(today);
  assert.equal((await checkIn(ref, staff)).status, 409); // not confirmed yet
  await pay(ref);
  assert.equal((await checkIn(ref, staff)).body.error.code, 'PAYMENT_DUE');
  const ok = await checkIn(ref, staff, { payment_collected: true });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.booking.gate_collected_inr, ok.body.booking.total_inr);
  assert.equal((await checkIn(ref, staff, { payment_collected: true })).status, 409);
  assert.equal((await api().post(`/api/bookings/${ref}/cancel-request`).set(as(alice)).send({})).status, 409);
  assert.equal((await api().patch(`/api/admin/bookings/${ref}/status`).set(as(admin)).send({ status: 'CANCELLED' })).status, 409);
  const later = await book(future);
  await pay(later);
  assert.equal((await checkIn(later, staff, { payment_collected: true })).body.error.code, 'WRONG_DATE');
});

test('a maintenance job closes the ride until it is resolved', async () => {
  const made = await api().post('/api/ops/tickets').set(as(staff))
    .send({ attraction_id: ride.id, title: 'Restraint sensor fault', priority: 'CRITICAL', closes_ride: true });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const status = async () => (await api().get(`/api/attractions/${ride.slug}`)).body.attraction.ride_status;
  assert.equal(await status(), 'MAINTENANCE');
  await api().patch(`/api/ops/rides/${ride.id}`).set(as(staff)).send({ status: 'OPEN' });
  assert.equal(await status(), 'MAINTENANCE', 'staff cannot override an open safety job');
  const url = `/api/ops/tickets/${made.body.ticket.id}`;
  assert.equal((await api().patch(url).set(as(staff)).send({ status: 'RESOLVED' })).status, 403);
  assert.equal((await api().patch(url).set(as(fixer)).send({ status: 'RESOLVED', resolution: 'Sensor replaced' })).status, 200);
  assert.equal(await status(), 'OPEN');
});

test('disabling a team member ends their session', async () => {
  const me = (await api().get('/api/auth/me').set(as(fixer))).body.user;
  await api().patch(`/api/admin/team/${me.id}`).set(as(admin)).send({ is_active: false });
  assert.equal((await api().get('/api/ops/tickets').set(as(fixer))).status, 401);
});

test('regression: an expired pending booking cannot oversell a limited ticket', async () => {
  await pool.query('DELETE FROM bookings');
  await pool.query('UPDATE ticket_types SET daily_limit = 1 WHERE id = $1', [adult]);
  const old = await book(future);
  await pool.query("UPDATE bookings SET created_at = now() - interval '1 hour'");
  const fresh = await book(future);
  assert.equal((await pay(fresh)).status, 200);
  assert.equal((await pay(old)).body.error.code, 'SOLD_OUT');
  const forced = await api().patch(`/api/admin/bookings/${old}/status`).set(as(admin)).send({ status: 'CONFIRMED' });
  assert.equal(forced.status, 409);
});

test('regression: bad numbers and dates return 400, not 500', async () => {
  for (const url of ['/api/admin/customers/99999999999', '/api/admin/bookings?from=2026-13-45']) {
    assert.equal((await api().get(url).set(as(admin))).status, 400, url);
  }
});
