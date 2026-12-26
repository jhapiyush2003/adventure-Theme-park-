import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query, tx } from '../db.js';
import { asyncHandler, badRequest, conflict, notFound } from '../errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { dateField, parse, todayInPark } from '../validate.js';

const router = Router();
router.use(requireAdmin);
router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const incomeCategories = ['TICKETS', 'FOOD_AND_BEVERAGE', 'MERCHANDISE', 'EVENTS', 'PARKING', 'OTHER_INCOME', 'TAX_COLLECTED'];
const expenseCategories = ['COST_OF_GOODS', 'PAYROLL', 'ELECTRICITY', 'WATER', 'SECURITY', 'HOUSEKEEPING', 'OPERATIONS',
  'MAINTENANCE', 'MARKETING', 'ADMINISTRATION', 'INSURANCE', 'OTHER_EXPENSE', 'DISCOUNT', 'REFUND', 'INTEREST', 'INCOME_TAX', 'TAX_REMITTED'];

/** One place that decides where a ledger row lands in the P&L. */
const BUCKET = `CASE
  WHEN direction='INCOME' AND category='TAX_COLLECTED' THEN 'tax_collected'
  WHEN direction='INCOME' THEN 'gross_revenue'
  WHEN category='TAX_REMITTED' THEN 'tax_remitted'
  WHEN category='DISCOUNT' THEN 'discounts'
  WHEN category='REFUND' OR source_type='REFUND' THEN 'refunds'
  WHEN category='COST_OF_GOODS' THEN 'cogs'
  WHEN category='INTEREST' THEN 'interest'
  WHEN category='INCOME_TAX' THEN 'income_tax'
  ELSE 'operating_expenses' END`;

/** Whole rupees in, statement out. Pure, so it can be tested directly. */
export function profitAndLoss(b = {}) {
  const n = (k) => Number(b[k] || 0);
  const net_revenue_inr = n('gross_revenue') - n('discounts') - n('refunds');
  const gross_profit_inr = net_revenue_inr - n('cogs');
  const operating_profit_inr = gross_profit_inr - n('operating_expenses');
  const net_profit_inr = operating_profit_inr - n('interest') - n('income_tax');
  return {
    gross_revenue_inr: n('gross_revenue'), discounts_inr: n('discounts'), refunds_inr: n('refunds'), net_revenue_inr,
    cogs_inr: n('cogs'), gross_profit_inr, operating_expenses_inr: n('operating_expenses'), operating_profit_inr,
    interest_inr: n('interest'), income_tax_inr: n('income_tax'), net_profit_inr,
    total_costs_inr: n('cogs') + n('operating_expenses') + n('interest') + n('income_tax'),
    tax_collected_inr: n('tax_collected'), tax_remitted_inr: n('tax_remitted'),
    profit_margin_percent: net_revenue_inr > 0 ? Number((net_profit_inr / net_revenue_inr * 100).toFixed(2)) : null,
  };
}

/** Missing or empty means unbounded; anything else must be a real calendar date. */
function dateRange(req) {
  const read = (key, fallback) => {
    const v = req.query[key];
    if (v === undefined || v === '') return fallback;
    if (!dateField.safeParse(v).success) throw badRequest('VALIDATION', `Enter a real "${key}" date (YYYY-MM-DD).`);
    return v;
  };
  const from = read('from', '2000-01-01');
  const to = read('to', '2999-12-31');
  if (from > to) throw badRequest('VALIDATION', 'The start date must be on or before the end date.');
  return { from, to };
}

function directionFilter(req) {
  const d = req.query.direction;
  if (d === undefined || d === '') return null;
  if (d !== 'INCOME' && d !== 'EXPENSE') throw badRequest('VALIDATION', 'Unknown direction.');
  return d;
}

function idParam(req) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw badRequest('VALIDATION', 'Invalid record ID.');
  return id;
}

// DATE columns are formatted in SQL so no server timezone can shift them.
const TXN_COLS = `id, direction, category, amount_inr, to_char(transaction_date,'YYYY-MM-DD') AS transaction_date,
  status, source_type, description, vendor, reference, created_by, created_at, updated_at`;
const MAINT_COLS = `id, attraction_id, title, maintenance_type, amount_inr, downtime_hours,
  to_char(service_date,'YYYY-MM-DD') AS service_date, vendor, status, notes, finance_transaction_id, created_by, created_at`;
const INCIDENT_COLS = `id, incident_type, title, description, to_char(incident_date,'YYYY-MM-DD') AS incident_date,
  estimated_loss_inr, actual_loss_inr, department, status, corrective_action, created_by, created_at`;
const prefix = (cols, alias) => cols.replace(/(^|,\s*)(to_char\()?([a-z_]+)/g, (_m, sep, fn = '', col) => `${sep}${fn}${alias}.${col}`);

const audit = (db, actor, action, type, id, details) => db.query(
  'INSERT INTO finance_audit_log(actor_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5)',
  [actor, action, type, id, JSON.stringify(details)]);

const clientKey = z.string().min(8).max(64).optional();

/** Returns true if this save already happened (same key); 409 if the key was reused for something else. */
async function alreadySaved(db, table, key, same) {
  if (!key) return null;
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`fin-key:${key}`]);
  const cols = { finance_transactions: TXN_COLS, maintenance_cost_records: MAINT_COLS, operational_incidents: INCIDENT_COLS }[table];
  const { rows: [row] } = await db.query(`SELECT ${cols} FROM ${table} WHERE client_key=$1`, [key]);
  if (!row) return null;
  if (!same(row)) throw conflict('ALREADY_SAVED', 'An earlier version of this entry was already saved. Check the list, then reload the page before adding another.');
  return row;
}

/* ------------------------------- summary ------------------------------- */

router.get('/summary', asyncHandler(async (req, res) => {
  const { from, to } = dateRange(req);
  const where = `FROM finance_transactions WHERE status='POSTED' AND transaction_date BETWEEN $1 AND $2`;
  const { rows: buckets } = await query(
    `SELECT ${BUCKET} AS bucket, SUM(amount_inr)::bigint AS amount_inr, COUNT(*)::int AS n ${where} GROUP BY 1`, [from, to]);
  const { rows: [extra] } = await query(`SELECT
    COALESCE(SUM(amount_inr) FILTER (WHERE direction='EXPENSE' AND category='MAINTENANCE' AND source_type<>'REFUND'),0)::bigint AS maintenance_inr,
    COUNT(*) FILTER (WHERE direction='INCOME')::int AS income_count,
    COUNT(*) FILTER (WHERE direction='EXPENSE')::int AS expense_count,
    COUNT(*) FILTER (WHERE direction='INCOME' AND source_type='REFUND')::int AS income_marked_refund_count
    ${where}`, [from, to]);
  const { rows: [inc] } = await query(`SELECT COALESCE(SUM(estimated_loss_inr),0)::bigint AS estimated_loss_inr,
    COALESCE(SUM(actual_loss_inr),0)::bigint AS actual_loss_inr,
    COUNT(*) FILTER (WHERE status <> 'RESOLVED')::int AS open_incidents
    FROM operational_incidents WHERE incident_date BETWEEN $1 AND $2`, [from, to]);
  const { rows: categories } = await query(
    `SELECT direction, category, SUM(amount_inr)::bigint AS amount_inr ${where}
     AND category NOT IN ('TAX_COLLECTED','TAX_REMITTED') GROUP BY direction, category ORDER BY amount_inr DESC, category`, [from, to]);
  const { rows: months } = await query(
    `SELECT to_char(transaction_date,'YYYY-MM') AS month, ${BUCKET} AS bucket, SUM(amount_inr)::bigint AS amount_inr
     ${where} GROUP BY 1,2 ORDER BY 1`, [from, to]);

  const toMap = (rows) => Object.fromEntries(rows.map((r) => [r.bucket, r.amount_inr]));
  const monthly = [...new Set(months.map((m) => m.month))].map((month) => {
    const p = profitAndLoss(toMap(months.filter((m) => m.month === month)));
    return { month, net_revenue_inr: p.net_revenue_inr, total_costs_inr: p.total_costs_inr, net_profit_inr: p.net_profit_inr };
  });
  res.json({
    period: { from, to },
    totals: { ...profitAndLoss(toMap(buckets)), ...extra, maintenance_inr: Number(extra.maintenance_inr) },
    incidents: { estimated_loss_inr: Number(inc.estimated_loss_inr), actual_loss_inr: Number(inc.actual_loss_inr), open_incidents: inc.open_incidents },
    category_breakdown: categories.map((c) => ({ ...c, amount_inr: Number(c.amount_inr) })),
    monthly,
  });
}));

/* -------------------------------- ledger ------------------------------- */

function ledgerFilter(req) {
  const { from, to } = dateRange(req);
  const direction = directionFilter(req);
  const params = [from, to];
  let where = 'WHERE t.transaction_date BETWEEN $1 AND $2';
  if (direction) { params.push(direction); where += ` AND t.direction=$${params.length}`; }
  return { from, to, params, where };
}
const ledgerSelect = (where, limit = '') => `SELECT ${prefix(TXN_COLS, 't')}, u.name AS created_by_name
  FROM finance_transactions t LEFT JOIN users u ON u.id=t.created_by ${where}
  ORDER BY t.transaction_date DESC, t.id DESC ${limit}`;

router.get('/transactions', asyncHandler(async (req, res) => {
  const { params, where } = ledgerFilter(req);
  const { rows: [{ total }] } = await query(`SELECT COUNT(*)::int AS total FROM finance_transactions t ${where}`, params);
  const { rows } = await query(ledgerSelect(where, 'LIMIT 250'), params);
  res.json({ transactions: rows, total });
}));

const CSV_FIELDS = ['id', 'transaction_date', 'direction', 'category', 'amount_inr', 'source_type', 'description', 'vendor', 'reference', 'status', 'created_by_name'];
export function csvCell(v) {
  let s = String(v ?? '');
  // Stop spreadsheet apps from running user text as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}

router.get('/export.csv', asyncHandler(async (req, res) => {
  const { from, to, params, where } = ledgerFilter(req);
  const { rows } = await query(ledgerSelect(where), params); // every matching row, not just the on-screen 250
  const lines = [CSV_FIELDS.join(','), ...rows.map((r) => CSV_FIELDS.map((k) => csvCell(r[k])).join(','))];
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="adventure-world-finance-${from}-to-${to}.csv"`);
  res.send(`\uFEFF${lines.join('\r\n')}\r\n`);
}));

const amount = (min) => z.number().int('Use whole rupees.').min(min).max(1000000000);
const transactionSchema = z.object({
  direction: z.enum(['INCOME', 'EXPENSE']), category: z.string().trim().min(2).max(60),
  amount_inr: amount(1), transaction_date: dateField,
  source_type: z.enum(['MANUAL', 'TICKET', 'FOOD', 'MERCHANDISE', 'EVENT', 'PARKING', 'REFUND', 'OTHER']).default('MANUAL'),
  description: z.string().trim().max(500).default(''), vendor: z.string().trim().max(160).nullable().optional(),
  reference: z.string().trim().max(100).nullable().optional(), client_key: clientKey,
}).strict();

router.post('/transactions', asyncHandler(async (req, res) => {
  const t = parse(transactionSchema, req.body);
  const allowed = t.direction === 'INCOME' ? incomeCategories : expenseCategories;
  if (!allowed.includes(t.category)) throw badRequest('VALIDATION', 'Choose a valid category for this transaction.');
  if (t.direction === 'INCOME' && t.source_type === 'REFUND') {
    throw badRequest('VALIDATION', 'Record a refund as an expense with the category "Refund", not as income.');
  }
  const result = await tx(async (db) => {
    const prior = await alreadySaved(db, 'finance_transactions', t.client_key, (r) => r.direction === t.direction
      && r.category === t.category && Number(r.amount_inr) === t.amount_inr && r.transaction_date === t.transaction_date
      && (r.reference || '') === (t.reference || ''));
    if (prior) return { row: prior, created: false };
    if (t.reference) {
      // Same invoice/reference for the same party cannot be posted twice. Void the old entry to re-enter it.
      const key = [t.direction, t.reference.toLowerCase(), (t.vendor || '').toLowerCase()];
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`fin-ref:${key.join('|')}`]);
      const dup = await db.query(`SELECT id FROM finance_transactions WHERE status='POSTED' AND direction=$1
        AND lower(reference)=$2 AND lower(COALESCE(vendor,''))=$3 LIMIT 1`, key);
      if (dup.rows[0]) throw conflict('DUPLICATE_TRANSACTION', `Reference "${t.reference}" is already posted as entry #${dup.rows[0].id}.`);
    }
    const { rows: [row] } = await db.query(`INSERT INTO finance_transactions
      (direction,category,amount_inr,transaction_date,source_type,description,vendor,reference,created_by,client_key)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${TXN_COLS}`,
    [t.direction, t.category, t.amount_inr, t.transaction_date, t.source_type, t.description, t.vendor || null, t.reference || null, req.user.id, t.client_key || null]);
    await audit(db, req.user.id, 'CREATE', 'FINANCE_TRANSACTION', row.id, { direction: t.direction, category: t.category, amount_inr: t.amount_inr });
    return { row, created: true };
  });
  res.status(result.created ? 201 : 200).json({ transaction: result.row });
}));

router.patch('/transactions/:id/void', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const result = await tx(async (db) => {
    const { rows: [row] } = await db.query(
      `UPDATE finance_transactions SET status='VOID',updated_at=now() WHERE id=$1 AND status='POSTED' RETURNING ${TXN_COLS}`, [id]);
    if (!row) return null;
    await audit(db, req.user.id, 'VOID', 'FINANCE_TRANSACTION', id, { amount_inr: Number(row.amount_inr), direction: row.direction, category: row.category });
    return row;
  });
  if (!result) throw notFound('Posted transaction not found.');
  res.json({ transaction: result });
}));

/* ----------------------------- maintenance ----------------------------- */

const maintenanceSchema = z.object({
  attraction_id: z.number().int().positive().nullable().optional(), title: z.string().trim().min(3).max(160),
  maintenance_type: z.enum(['PREVENTIVE', 'REPAIR', 'INSPECTION', 'SAFETY', 'REPLACEMENT', 'OTHER']), amount_inr: amount(0),
  downtime_hours: z.number().min(0).max(100000).default(0), service_date: dateField, vendor: z.string().trim().max(160).nullable().optional(),
  status: z.enum(['SCHEDULED', 'IN_PROGRESS', 'COMPLETED']).default('COMPLETED'), notes: z.string().trim().max(1000).default(''),
  client_key: clientKey,
}).strict();

const postMaintenanceExpense = async (db, actor, { amount_inr, date, title, vendor }) => {
  const { rows: [f] } = await db.query(`INSERT INTO finance_transactions(direction,category,amount_inr,transaction_date,source_type,description,vendor,created_by)
    VALUES ('EXPENSE','MAINTENANCE',$1,$2,'MANUAL',$3,$4,$5) RETURNING id`, [amount_inr, date, title, vendor || null, actor]);
  await audit(db, actor, 'CREATE', 'FINANCE_TRANSACTION', f.id, { direction: 'EXPENSE', category: 'MAINTENANCE', amount_inr, from: 'maintenance' });
  return f.id;
};

router.get('/maintenance', asyncHandler(async (_req, res) => {
  const { rows } = await query(`SELECT ${prefix(MAINT_COLS, 'm')}, a.name AS attraction_name, f.status AS ledger_status
    FROM maintenance_cost_records m LEFT JOIN attractions a ON a.id=m.attraction_id
    LEFT JOIN finance_transactions f ON f.id=m.finance_transaction_id ORDER BY m.service_date DESC, m.id DESC LIMIT 200`);
  res.json({ records: rows });
}));

router.post('/maintenance', asyncHandler(async (req, res) => {
  const m = parse(maintenanceSchema, req.body);
  if (m.attraction_id) {
    const a = await query('SELECT id FROM attractions WHERE id=$1', [m.attraction_id]);
    if (!a.rows[0]) throw badRequest('VALIDATION', 'Unknown attraction.');
  }
  const result = await tx(async (db) => {
    const prior = await alreadySaved(db, 'maintenance_cost_records', m.client_key,
      (r) => r.title === m.title && Number(r.amount_inr) === m.amount_inr && r.service_date === m.service_date);
    if (prior) return { row: prior, created: false };
    const financeId = m.amount_inr > 0 && m.status === 'COMPLETED'
      ? await postMaintenanceExpense(db, req.user.id, { ...m, date: m.service_date }) : null;
    const { rows: [row] } = await db.query(`INSERT INTO maintenance_cost_records
      (attraction_id,title,maintenance_type,amount_inr,downtime_hours,service_date,vendor,status,notes,finance_transaction_id,created_by,client_key)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING ${MAINT_COLS}`,
    [m.attraction_id || null, m.title, m.maintenance_type, m.amount_inr, m.downtime_hours, m.service_date, m.vendor || null, m.status, m.notes, financeId, req.user.id, m.client_key || null]);
    await audit(db, req.user.id, 'CREATE', 'MAINTENANCE_RECORD', row.id, { amount_inr: m.amount_inr, attraction_id: m.attraction_id || null });
    return { row, created: true };
  });
  res.status(result.created ? 201 : 200).json({ record: result.row });
}));

/** Scheduled or in-progress work becomes an expense only once it is completed. */
router.patch('/maintenance/:id/complete', asyncHandler(async (req, res) => {
  const id = idParam(req);
  const record = await tx(async (db) => {
    const { rows: [m] } = await db.query(`SELECT ${MAINT_COLS} FROM maintenance_cost_records WHERE id=$1 FOR UPDATE`, [id]);
    if (!m) throw notFound('Maintenance record not found.');
    if (m.status === 'COMPLETED') throw conflict('ALREADY_COMPLETED', 'This work is already completed.');
    const today = todayInPark(config.parkTimezone);
    const date = m.service_date > today ? today : m.service_date;
    const cost = Number(m.amount_inr);
    const financeId = cost > 0 ? await postMaintenanceExpense(db, req.user.id, { ...m, amount_inr: cost, date }) : null;
    const { rows: [row] } = await db.query(`UPDATE maintenance_cost_records SET status='COMPLETED', service_date=$2, finance_transaction_id=$3
      WHERE id=$1 RETURNING ${MAINT_COLS}`, [id, date, financeId]);
    await audit(db, req.user.id, 'COMPLETE', 'MAINTENANCE_RECORD', id, { amount_inr: cost });
    return row;
  });
  res.json({ record });
}));

/* ------------------------------ incidents ------------------------------ */

const incidentSchema = z.object({
  incident_type: z.enum(['FOOD_WASTAGE', 'INVENTORY_DAMAGE', 'EQUIPMENT_DAMAGE', 'RIDE_DOWNTIME', 'THEFT', 'CUSTOMER_REFUND', 'SAFETY', 'OTHER']),
  title: z.string().trim().min(3).max(160), description: z.string().trim().max(1200).default(''), incident_date: dateField,
  estimated_loss_inr: amount(0).default(0), actual_loss_inr: amount(0).default(0),
  department: z.string().trim().min(2).max(80).default('Operations'), status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED']).default('OPEN'),
  corrective_action: z.string().trim().max(1000).default(''), client_key: clientKey,
}).strict();

router.get('/incidents', asyncHandler(async (_req, res) => {
  const { rows } = await query(`SELECT ${prefix(INCIDENT_COLS, 'i')}, u.name AS created_by_name
    FROM operational_incidents i LEFT JOIN users u ON u.id=i.created_by ORDER BY i.incident_date DESC, i.id DESC LIMIT 200`);
  res.json({ incidents: rows });
}));

router.post('/incidents', asyncHandler(async (req, res) => {
  const i = parse(incidentSchema, req.body);
  const result = await tx(async (db) => {
    const prior = await alreadySaved(db, 'operational_incidents', i.client_key,
      (r) => r.title === i.title && r.incident_date === i.incident_date && Number(r.actual_loss_inr) === i.actual_loss_inr);
    if (prior) return { row: prior, created: false };
    const { rows: [row] } = await db.query(`INSERT INTO operational_incidents
      (incident_type,title,description,incident_date,estimated_loss_inr,actual_loss_inr,department,status,corrective_action,created_by,client_key)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${INCIDENT_COLS}`,
    [i.incident_type, i.title, i.description, i.incident_date, i.estimated_loss_inr, i.actual_loss_inr, i.department, i.status, i.corrective_action, req.user.id, i.client_key || null]);
    await audit(db, req.user.id, 'CREATE', 'OPERATIONAL_INCIDENT', row.id, { estimated_loss_inr: i.estimated_loss_inr, actual_loss_inr: i.actual_loss_inr });
    return { row, created: true };
  });
  res.status(result.created ? 201 : 200).json({ incident: result.row });
}));

/* ------------------------------ audit log ------------------------------ */

router.get('/audit-log', asyncHandler(async (req, res) => {
  const { from, to } = dateRange(req);
  const { rows } = await query(`SELECT l.id, l.action, l.entity_type, l.entity_id, l.details, l.created_at, u.name AS actor_name
    FROM finance_audit_log l LEFT JOIN users u ON u.id=l.actor_id
    WHERE (l.created_at AT TIME ZONE $3)::date BETWEEN $1 AND $2 ORDER BY l.id DESC LIMIT 500`, [from, to, config.parkTimezone]);
  res.json({ entries: rows });
}));

export default router;
