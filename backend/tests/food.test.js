import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'AdminPassword-12345';
process.env.RATE_LIMIT_DISABLED = 'true';
process.env.BCRYPT_COST = '4';

const { createApp } = await import('../src/app.js');
const { pool, query } = await import('../src/db.js');
const { migrate } = await import('../src/migrate.js');
const { seed } = await import('../src/seed.js');
const app = createApp();
const api = () => request(app);
const auth = (t) => ({ Authorization: `Bearer ${t}` });

let alice, bob, admin, menu;
async function register(email) {
  const r = await api().post('/api/auth/register').send({ name: 'Food Tester', email, password: 'password123', phone: '9876543210' });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body.token;
}
before(async () => {
  await migrate(); await seed();
  alice = await register(`alice-${Date.now()}@food.test`);
  bob = await register(`bob-${Date.now()}@food.test`);
  admin = (await api().post('/api/auth/login').send({ email: 'admin@test.local', password: 'AdminPassword-12345' })).body.token;
  menu = (await api().get('/api/food/menu')).body;
});
after(async () => { await pool.end(); });

const itemOf = (outlet, n = 0) => menu.items.filter((i) => i.outlet_slug === outlet && i.is_available)[n];

test('menu is public and lists outlets, categories and items', () => {
  assert.ok(menu.outlets.length >= 3 && menu.categories.length >= 8 && menu.items.length >= 15);
  assert.ok(menu.items.every((i) => Number.isInteger(i.price_inr)));
});

test('ordering needs sign-in', async () => {
  const r = await api().post('/api/food/orders').send({});
  assert.equal(r.status, 401);
});

test('server computes the total from database prices and ignores client prices', async () => {
  const a = itemOf('harbour-grill', 0), b = itemOf('harbour-grill', 1);
  const r = await api().post('/api/food/orders').set(auth(alice)).send({
    outlet_slug: 'harbour-grill', pickup_name: 'Alice', items: [{ item_id: a.id, quantity: 2 }, { item_id: b.id, quantity: 1 }], price_inr: 1,
  });
  assert.equal(r.status, 400); // unknown field rejected (strict)
  const ok = await api().post('/api/food/orders').set(auth(alice)).send({
    outlet_slug: 'harbour-grill', pickup_name: 'Alice', items: [{ item_id: a.id, quantity: 2 }, { item_id: b.id, quantity: 1 }],
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.order.total_inr, a.price_inr * 2 + b.price_inr);
  assert.equal(ok.body.order.status, 'PLACED');
  assert.match(ok.body.order.reference, /^FD-[A-Z0-9]{6}$/);
  assert.equal(ok.body.order.user_id, undefined);
});

test('rejects mixed restaurants, quantity limits and unknown items', async () => {
  const a = itemOf('harbour-grill'), c = itemOf('canopy-kitchen');
  const mixed = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'harbour-grill', pickup_name: 'Al', items: [{ item_id: a.id, quantity: 1 }, { item_id: c.id, quantity: 1 }] });
  assert.equal(mixed.status, 400);
  const big = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'harbour-grill', pickup_name: 'Al', items: [{ item_id: a.id, quantity: 21 }] });
  assert.equal(big.status, 400);
  const ghost = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'harbour-grill', pickup_name: 'Al', items: [{ item_id: 999999, quantity: 1 }] });
  assert.equal(ghost.status, 400);
  const empty = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'harbour-grill', pickup_name: 'Al', items: [] });
  assert.equal(empty.status, 400);
});

test('same client_key never creates a duplicate order', async () => {
  const a = itemOf('canopy-kitchen');
  const body = { outlet_slug: 'canopy-kitchen', pickup_name: 'Alice', client_key: `key-${Date.now()}-abc`, items: [{ item_id: a.id, quantity: 1 }] };
  const r1 = await api().post('/api/food/orders').set(auth(alice)).send(body);
  const r2 = await api().post('/api/food/orders').set(auth(alice)).send(body);
  assert.equal(r1.status, 201); assert.equal(r2.status, 201);
  assert.equal(r1.body.order.reference, r2.body.order.reference);
});

test('sold-out items cannot be ordered; admin can toggle availability', async () => {
  const a = itemOf('sugar-rush');
  const off = await api().patch(`/api/food/admin/items/${a.id}`).set(auth(alice)).send({ is_available: false });
  assert.equal(off.status, 403);
  const adm = await api().patch(`/api/food/admin/items/${a.id}`).set(auth(admin)).send({ is_available: false });
  assert.equal(adm.status, 200);
  const r = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'sugar-rush', pickup_name: 'Al', items: [{ item_id: a.id, quantity: 1 }] });
  assert.equal(r.status, 409);
  await api().patch(`/api/food/admin/items/${a.id}`).set(auth(admin)).send({ is_available: true });
});

test("customers only see their own orders; others get 404", async () => {
  const mine = (await api().get('/api/food/orders').set(auth(alice))).body.orders;
  assert.ok(mine.length >= 2);
  const ref = mine[0].reference;
  assert.equal((await api().get(`/api/food/orders/${ref}`).set(auth(bob))).status, 404);
  assert.equal((await api().get(`/api/food/orders/${ref}`).set(auth(alice))).status, 200);
  assert.equal((await api().get('/api/food/orders').set(auth(bob))).body.orders.length, 0);
  assert.equal((await api().post(`/api/food/orders/${ref}/cancel`).set(auth(bob))).status, 404);
});

test('staff workflow: only valid forward transitions; customers cannot use staff routes', async () => {
  const a = itemOf('harbour-grill');
  const { body: { order } } = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'harbour-grill', pickup_name: 'Al', items: [{ item_id: a.id, quantity: 1 }] });
  assert.equal((await api().get('/api/food/staff/orders').set(auth(alice))).status, 403);
  assert.equal((await api().patch(`/api/food/staff/orders/${order.reference}`).set(auth(alice)).send({ status: 'READY' })).status, 403);
  const skip = await api().patch(`/api/food/staff/orders/${order.reference}`).set(auth(admin)).send({ status: 'COLLECTED' });
  assert.equal(skip.status, 409);
  for (const s of ['PREPARING', 'READY', 'COLLECTED']) {
    const r = await api().patch(`/api/food/staff/orders/${order.reference}`).set(auth(admin)).send({ status: s });
    assert.equal(r.status, 200); assert.equal(r.body.order.status, s);
  }
  const back = await api().patch(`/api/food/staff/orders/${order.reference}`).set(auth(admin)).send({ status: 'CANCELLED' });
  assert.equal(back.status, 409);
});

test('customer can cancel only while PLACED', async () => {
  const a = itemOf('canopy-kitchen', 1);
  const { body: { order } } = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'canopy-kitchen', pickup_name: 'Al', items: [{ item_id: a.id, quantity: 1 }] });
  await api().patch(`/api/food/staff/orders/${order.reference}`).set(auth(admin)).send({ status: 'PREPARING' });
  assert.equal((await api().post(`/api/food/orders/${order.reference}/cancel`).set(auth(alice))).status, 409);
  const b = itemOf('canopy-kitchen', 2);
  const { body: { order: o2 } } = await api().post('/api/food/orders').set(auth(alice)).send({ outlet_slug: 'canopy-kitchen', pickup_name: 'Al', items: [{ item_id: b.id, quantity: 1 }] });
  const c = await api().post(`/api/food/orders/${o2.reference}/cancel`).set(auth(alice));
  assert.equal(c.status, 200); assert.equal(c.body.order.status, 'CANCELLED');
  void query;
});
