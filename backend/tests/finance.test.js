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
const { profitAndLoss, csvCell } = await import('../src/routes/finance.js');

// All figures below are made-up test values in a throwaway database.
const F = '/api/admin/finance';
let admin; let customer; const app = createApp();
const as = (t) => ({ Authorization: `Bearer ${t}` });
const get = (p, t = admin) => request(app).get(F + p).set(as(t));
const post = (p, b) => request(app).post(F + p).set(as(admin)).send(b);
const patch = (p) => request(app).patch(F + p).set(as(admin));
const entry = (direction, category, amount_inr, transaction_date = '2026-03-10', extra = {}) =>
  ({ direction, category, amount_inr, transaction_date, ...extra });
const summary = async (qs = '') => (await get(`/summary${qs}`)).body;

before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ log: () => {} });
  await seed({ log: () => {} });
  admin = (await request(app).post('/api/auth/login').send({ email: 'admin@test.local', password: 'AdminPassword-12345' })).body.token;
  customer = (await request(app).post('/api/auth/register').send({ name: 'Cust Omer', email: 'c@test.local', password: 'password123' })).body.token;
});
after(() => pool.end());

test('every finance route is admin only', async () => {
  const routes = [['get', '/summary'], ['get', '/transactions'], ['get', '/export.csv'], ['get', '/maintenance'], ['get', '/incidents'], ['get', '/audit-log'],
    ['post', '/transactions'], ['post', '/maintenance'], ['post', '/incidents'], ['patch', '/transactions/1/void'], ['patch', '/maintenance/1/complete']];
  for (const [m, p] of routes) {
    assert.equal((await request(app)[m](F + p)).status, 401, `anonymous ${m} ${p}`);
    assert.equal((await request(app)[m](F + p).set(as(customer))).status, 403, `customer ${m} ${p}`);
  }
});

test('empty data gives zero totals and no margin', async () => {
  const s = await summary();
  assert.equal(s.totals.net_revenue_inr, 0);
  assert.equal(s.totals.net_profit_inr, 0);
  assert.equal(s.totals.profit_margin_percent, null);
  assert.deepEqual(s.monthly, []);
});

test('P&L formulas, including losses', () => {
  const p = profitAndLoss({ gross_revenue: 1000, discounts: 100, refunds: 50, cogs: 200, operating_expenses: 300, interest: 40, income_tax: 60, tax_collected: 180 });
  assert.deepEqual([p.net_revenue_inr, p.gross_profit_inr, p.operating_profit_inr, p.net_profit_inr, p.profit_margin_percent], [850, 650, 350, 250, 29.41]);
  assert.equal(profitAndLoss({ gross_revenue: 100, operating_expenses: 300 }).net_profit_inr, -200);
  assert.equal(profitAndLoss({ refunds: 50 }).profit_margin_percent, null);
});

test('summary applies the formulas and date ranges to real rows', async () => {
  const rows = [
    entry('INCOME', 'TICKETS', 100000), entry('INCOME', 'TAX_COLLECTED', 18000),
    entry('EXPENSE', 'DISCOUNT', 5000), entry('EXPENSE', 'REFUND', 3000), entry('EXPENSE', 'OTHER_EXPENSE', 2000, '2026-03-10', { source_type: 'REFUND' }),
    entry('EXPENSE', 'COST_OF_GOODS', 20000), entry('EXPENSE', 'PAYROLL', 30000), entry('EXPENSE', 'INTEREST', 1000),
    entry('EXPENSE', 'INCOME_TAX', 4000), entry('EXPENSE', 'TAX_REMITTED', 18000),
    entry('INCOME', 'PARKING', 777, '2026-04-01'),
  ];
  for (const r of rows) assert.equal((await post('/transactions', r)).status, 201);
  const { totals: t, monthly } = await summary('?from=2026-03-01&to=2026-03-31');
  assert.equal(t.net_revenue_inr, 90000);
  assert.equal(t.gross_profit_inr, 70000);
  assert.equal(t.operating_profit_inr, 40000);
  assert.equal(t.net_profit_inr, 35000);
  assert.equal(t.profit_margin_percent, 38.89);
  assert.equal(t.tax_collected_inr, 18000);
  assert.equal(monthly.length, 1);
  assert.equal(monthly[0].net_profit_inr, 35000);
  assert.equal((await summary('?from=2026-04-01&to=2026-04-01')).totals.net_revenue_inr, 777); // inclusive, single day
  assert.equal((await summary('?from=2027-01-01')).totals.net_revenue_inr, 0);
});

test('dates come back as plain calendar dates', async () => {
  const list = (await get('/transactions?from=2026-04-01&to=2026-04-01')).body;
  assert.equal(list.total, 1);
  assert.equal(list.transactions[0].transaction_date, '2026-04-01');
});

test('bad input is rejected with 400, never 500', async () => {
  for (const qs of ['?from=2026-02-30', '?from=abc', '?from=2026-05-01&to=2026-04-01', '?direction=SIDEWAYS']) {
    assert.equal((await get(`/transactions${qs}`)).status, 400, qs);
  }
  for (const bad of [{ amount_inr: -1 }, { amount_inr: 0 }, { amount_inr: 1.5 }, { amount_inr: '10' }, { transaction_date: '2026-02-30' },
    { category: 'PAYROLL' }, { source_type: 'REFUND' }]) {
    assert.equal((await post('/transactions', { ...entry('INCOME', 'TICKETS', 10), ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await post('/incidents', { incident_type: 'OTHER', title: 'abc', incident_date: '2026-13-01' })).status, 400);
});

test('duplicates: same key saves once, same reference is refused until voided', async () => {
  const keyed = entry('INCOME', 'EVENTS', 500, '2026-05-01', { client_key: 'key-0000001' });
  const results = await Promise.all([post('/transactions', keyed), post('/transactions', keyed)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  assert.equal(results[0].body.transaction.id, results[1].body.transaction.id);
  assert.equal((await post('/transactions', { ...keyed, amount_inr: 900 })).status, 409);

  const ref = entry('EXPENSE', 'WATER', 250, '2026-05-02', { reference: 'INV-9', vendor: 'Acme' });
  const first = await post('/transactions', ref);
  assert.equal(first.status, 201);
  assert.equal((await post('/transactions', { ...ref, reference: 'inv-9', vendor: 'ACME' })).status, 409);
  assert.equal((await post('/transactions', { ...ref, vendor: 'Other' })).status, 201);
  assert.equal((await patch(`/transactions/${first.body.transaction.id}/void`)).status, 200);
  assert.equal((await patch(`/transactions/${first.body.transaction.id}/void`)).status, 404);
  assert.equal((await post('/transactions', ref)).status, 201);
});

test('maintenance posts one expense, only when completed', async () => {
  const qs = '?from=2026-06-01&to=2026-06-30';
  const m = { title: 'Lift chain', maintenance_type: 'REPAIR', amount_inr: 900, service_date: '2026-06-05', status: 'SCHEDULED' };
  const r = await post('/maintenance', m);
  assert.equal(r.status, 201);
  assert.equal(r.body.record.service_date, '2026-06-05');
  assert.equal((await summary(qs)).totals.maintenance_inr, 0);
  assert.equal((await patch(`/maintenance/${r.body.record.id}/complete`)).status, 200);
  assert.equal((await patch(`/maintenance/${r.body.record.id}/complete`)).status, 409);
  const { totals } = await summary(qs);
  assert.equal(totals.maintenance_inr, 900);
  assert.equal(totals.operating_expenses_inr, 900);
  assert.equal((await get('/maintenance')).body.records[0].ledger_status, 'POSTED');
});

test('incidents stay out of profit and are audited', async () => {
  const r = await post('/incidents', { incident_type: 'THEFT', title: 'Till short', incident_date: '2026-07-01', actual_loss_inr: 400, estimated_loss_inr: 600 });
  assert.equal(r.status, 201);
  assert.equal(r.body.incident.incident_date, '2026-07-01');
  const s = await summary('?from=2026-07-01&to=2026-07-31');
  assert.equal(s.incidents.actual_loss_inr, 400);
  assert.equal(s.totals.net_profit_inr, 0);
  const log = (await get('/audit-log')).body.entries;
  assert.equal(log[0].entity_type, 'OPERATIONAL_INCIDENT');
  assert.ok(log.some((e) => e.action === 'VOID'));
  assert.ok(log.some((e) => e.action === 'COMPLETE'));
});

test('CSV export: complete, filtered and formula safe', async () => {
  await pool.query(`INSERT INTO finance_transactions(direction,category,amount_inr,transaction_date)
    SELECT 'INCOME','TICKETS',1,'2026-08-01' FROM generate_series(1,300)`);
  const list = (await get('/transactions?from=2026-08-01&to=2026-08-01')).body;
  assert.equal(list.transactions.length, 250);
  assert.equal(list.total, 300);
  await post('/transactions', entry('INCOME', 'TICKETS', 5, '2026-08-02', { description: '=HYPERLINK("x"), "q"' }));
  const all = await get('/export.csv?from=2026-08-01&to=2026-08-01');
  assert.equal(all.status, 200);
  assert.match(all.headers['content-type'], /text\/csv/);
  assert.equal(all.text.trim().split('\r\n').length, 301);
  const one = await get('/export.csv?from=2026-08-02&to=2026-08-02');
  assert.ok(one.text.includes(`"'=HYPERLINK(""x""), ""q"""`));
  assert.ok(one.text.includes('"2026-08-02"'));
  assert.equal(csvCell('-1'), `"'-1"`);
  const empty = await get('/export.csv?from=2030-01-01');
  assert.equal(empty.text.trim().split('\r\n').length, 1);
});

test('migrating again is a no-op and keeps records', async () => {
  const count = async () => (await pool.query('SELECT COUNT(*)::int AS n FROM finance_transactions')).rows[0].n;
  const n = await count();
  await migrate({ log: () => {} });
  assert.equal(await count(), n);
});
