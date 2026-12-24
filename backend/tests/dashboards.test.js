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
const { config } = await import('../src/config.js');

const api = () => request(createApp());
const auth = (t) => ({ Authorization: `Bearer ${t}` });
let admin; let staff; let tech; let visitor; let ride;

async function mk(email, name) {
  const r = await api().post('/api/auth/register').send({ name, email, password: 'password123' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { token: r.body.token, id: r.body.user.id };
}
async function promote(user, role) {
  const r = await api().patch(`/api/admin/users/${user.id}`).set(auth(admin)).send({ role });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // role change signs the user out (token_version bump); sign back in
  const email = r.body.user.email;
  const l = await api().post('/api/auth/login').send({ email, password: 'password123' });
  user.token = l.body.token;
}

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ log: () => {} });
  await seed({ log: () => {} });
  admin = (await api().post('/api/auth/login').send({ email: 'admin@test.local', password: 'AdminPassword-12345' })).body.token;
  staff = await mk('staff@test.local', 'Sam Staff');
  tech = await mk('tech@test.local', 'Tara Tech');
  visitor = await mk('visitor@test.local', 'Vik Visitor');
  await promote(staff, 'staff');
  await promote(tech, 'maintenance');
  ride = (await api().get('/api/attractions')).body.attractions[0];
});
after(() => pool.end());

test('role guards: visitors are blocked, staff/maintenance see only their areas', async () => {
  assert.equal((await api().get('/api/staff/overview')).status, 401);
  assert.equal((await api().get('/api/staff/overview').set(auth(visitor.token))).status, 403);
  assert.equal((await api().get('/api/maintenance/tickets').set(auth(visitor.token))).status, 403);
  assert.equal((await api().get('/api/staff/overview').set(auth(staff.token))).status, 200);
  assert.equal((await api().get('/api/staff/overview').set(auth(tech.token))).status, 403); // technician: no guest data
  assert.equal((await api().get('/api/maintenance/tickets').set(auth(tech.token))).status, 200);
  assert.equal((await api().get('/api/admin/users').set(auth(staff.token))).status, 403);
  assert.equal((await api().get('/api/staff/overview').set(auth(admin))).status, 200);
});

test('admin manages roles but not their own', async () => {
  const me = (await api().get('/api/auth/me').set(auth(admin))).body.user;
  const self = await api().patch(`/api/admin/users/${me.id}`).set(auth(admin)).send({ role: 'customer' });
  assert.equal(self.status, 409);
  const bad = await api().patch(`/api/admin/users/${visitor.id}`).set(auth(admin)).send({ role: 'superuser' });
  assert.equal(bad.status, 400);
  const list = await api().get('/api/admin/users?role=staff').set(auth(admin));
  assert.deepEqual(list.body.users.map((u) => u.email), ['staff@test.local']);
});

test('maintenance ticket that closes a ride holds it in MAINTENANCE until done', async () => {
  const t = await api().post('/api/maintenance/tickets').set(auth(staff.token))
    .send({ title: 'Brake sensor fault', priority: 'CRITICAL', attraction_id: ride.id, closes_ride: true });
  assert.equal(t.status, 201, JSON.stringify(t.body));
  const id = t.body.ticket.id;
  let pub = (await api().get(`/api/attractions/${ride.slug}`)).body;
  assert.equal((pub.attraction || pub).operating_status, 'MAINTENANCE');

  // staff cannot reopen it by hand while the ticket blocks it
  const reopen = await api().patch(`/api/staff/rides/${ride.id}/status`).set(auth(staff.token)).send({ status: 'OPEN' });
  assert.equal(reopen.status, 409);

  const a = await api().patch(`/api/maintenance/tickets/${id}`).set(auth(tech.token)).send({ status: 'IN_PROGRESS', assigned_to: tech.id });
  assert.equal(a.body.ticket.assigned_to_name, 'Tara Tech');
  const note = await api().post(`/api/maintenance/tickets/${id}/notes`).set(auth(tech.token)).send({ body: 'Replaced sensor, testing.' });
  assert.equal(note.status, 201);
  const done = await api().patch(`/api/maintenance/tickets/${id}`).set(auth(tech.token)).send({ status: 'DONE' });
  assert.ok(done.body.ticket.resolved_at);
  pub = (await api().get(`/api/attractions/${ride.slug}`)).body;
  assert.equal((pub.attraction || pub).operating_status, 'OPEN');
  const detail = await api().get(`/api/maintenance/tickets/${id}`).set(auth(staff.token));
  assert.equal(detail.body.notes.length, 1);
});

test('ticket validation', async () => {
  const noTarget = await api().post('/api/maintenance/tickets').set(auth(staff.token)).send({ title: 'Something broke' });
  assert.equal(noTarget.status, 400);
  const badPri = await api().post('/api/maintenance/tickets').set(auth(staff.token)).send({ title: 'Bad', area: 'Gate', priority: 'NOW' });
  assert.equal(badPri.status, 400);
  const ok = await api().post('/api/maintenance/tickets').set(auth(staff.token)).send({ title: 'Broken bench', area: 'Food court' });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.ticket.priority, 'MEDIUM');
});

test('staff can set ride status; visitors see it', async () => {
  const r = await api().patch(`/api/staff/rides/${ride.id}/status`).set(auth(staff.token)).send({ status: 'DELAYED', note: 'Weather hold' });
  assert.equal(r.status, 200);
  const dash = await api().get('/api/me/dashboard').set(auth(visitor.token));
  assert.equal(dash.body.rides.find((x) => x.slug === ride.slug).operating_status, 'DELAYED');
  const bad = await api().patch(`/api/staff/rides/${ride.id}/status`).set(auth(visitor.token)).send({ status: 'OPEN' });
  assert.equal(bad.status, 403);
});

test('gate check-in: only today, only confirmed, only once', async () => {
  const today = todayInPark(config.parkTimezone);
  const tt = (await api().get('/api/ticket-types')).body.ticket_types.find((t) => t.code === 'ADULT');
  const cust = { name: 'Vik Visitor', email: 'visitor@test.local', phone: '9876543210' };
  const { rows: [{ d }] } = await pool.query("SELECT to_char(CURRENT_DATE + 3,'YYYY-MM-DD') AS d");
  const future = (await api().post('/api/bookings').set(auth(visitor.token)).send({ visit_date: d, items: [{ ticket_type_id: tt.id, quantity: 2 }], customer: cust })).body.booking;
  // bookings for today cannot be created through the API, so create one directly
  const b = (await api().post('/api/bookings').set(auth(visitor.token)).send({ visit_date: d, items: [{ ticket_type_id: tt.id, quantity: 3 }], customer: cust })).body.booking;
  await pool.query("UPDATE bookings SET visit_date = $1, status = 'CONFIRMED' WHERE reference = $2", [today, b.reference]);

  const wrongDate = await api().post(`/api/staff/bookings/${future.reference}/check-in`).set(auth(staff.token));
  assert.equal(wrongDate.status, 409);
  const pending = await api().post(`/api/staff/bookings/${future.reference}/check-in`).set(auth(staff.token));
  assert.equal(pending.status, 409);

  const list = await api().get('/api/staff/arrivals').set(auth(staff.token));
  assert.equal(list.body.arrivals.length, 1);
  assert.equal(list.body.arrivals[0].guests, 3);

  const ok = await api().post(`/api/staff/bookings/${b.reference.toLowerCase()}/check-in`).set(auth(staff.token));
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(ok.body.booking.checked_in_at);
  assert.equal((await api().post(`/api/staff/bookings/${b.reference}/check-in`).set(auth(staff.token))).status, 409);
  assert.equal((await api().post('/api/staff/bookings/AW-NOPE/check-in').set(auth(staff.token))).status, 404);

  const ov = (await api().get('/api/staff/overview').set(auth(staff.token))).body;
  assert.equal(ov.today.checked_in_guests, 3);
  assert.equal(ov.today.expected_guests, 3);
});

test('visitor dashboard summarises own bookings only', async () => {
  const dash = (await api().get('/api/me/dashboard').set(auth(visitor.token))).body;
  assert.ok(dash.next_visit);
  assert.ok(dash.stats.total_bookings >= 2);
  const other = (await api().get('/api/me/dashboard').set(auth(staff.token))).body;
  assert.equal(other.stats.total_bookings, 0);
  assert.equal((await api().get('/api/me/dashboard')).status, 401);
});
