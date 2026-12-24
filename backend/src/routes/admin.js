import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, badRequest, conflict, notFound } from '../errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { normalise, serializeBooking } from './bookings.js';
import { parse, slugify, todayInPark } from '../validate.js';

const router = Router();
router.use(requireAdmin);

const BOOKING_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLATION_REQUESTED', 'CANCELLED'];
const PAYMENT_STATUSES = ['PENDING', 'SIMULATED_SUCCESS', 'SIMULATED_FAILED', 'PAY_AT_PARK'];
const TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['CANCELLED'],
  CANCELLATION_REQUESTED: ['CANCELLED', 'CONFIRMED'], // approve / reject the request
  CANCELLED: [],
};

/* ------------------------------ dashboard ------------------------------ */

router.get('/stats', asyncHandler(async (_req, res) => {
  const today = todayInPark(config.parkTimezone);
  const { rows: [b] } = await query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status='CONFIRMED')::int AS confirmed,
            COUNT(*) FILTER (WHERE status='PENDING')::int AS pending,
            COUNT(*) FILTER (WHERE status='CANCELLED')::int AS cancelled,
            COUNT(*) FILTER (WHERE status='CANCELLATION_REQUESTED')::int AS cancellation_requests,
            COUNT(*) FILTER (WHERE status IN ('CONFIRMED','CANCELLATION_REQUESTED') AND visit_date >= $1)::int AS upcoming_visits
     FROM bookings`, [today]);
  // Payment figures are grouped by status and kept apart: nothing here is real money.
  const { rows: pay } = await query(
    `SELECT payment_status, COUNT(*)::int AS bookings, COALESCE(SUM(total_inr),0)::int AS amount_inr
     FROM bookings WHERE status <> 'CANCELLED' GROUP BY payment_status`);
  const get = (s) => pay.find((p) => p.payment_status === s) || { bookings: 0, amount_inr: 0 };
  const { rows: [c] } = await query(`SELECT COUNT(*)::int AS customers FROM users WHERE role='customer'`);
  const { rows: [a] } = await query(`SELECT COUNT(*)::int AS attractions FROM attractions WHERE is_active`);
  res.json({
    bookings: b,
    customers: c.customers,
    attractions: a.attractions,
    payments: {
      // Real money collected online is always zero: this demo has no payment gateway.
      real_online_payments_collected_inr: 0,
      recorded_pay_at_park: { ...get('PAY_AT_PARK'), note: 'Reserved, due at the park. Not collected online.' },
      pending: get('PENDING'),
      simulated: {
        label: 'DEMO MODE — figures below are simulated and are not revenue.',
        success: get('SIMULATED_SUCCESS'),
        failed: get('SIMULATED_FAILED'),
      },
    },
  });
}));

/* ------------------------------- bookings ------------------------------- */

router.get('/bookings', asyncHandler(async (req, res) => {
  const { search, status, payment_status, payment_mode, from, to } = req.query;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(req.query.page_size, 10) || 20));
  const where = [];
  const params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replaceAll('?', `$${params.length}`)); };

  if (typeof search === 'string' && search.trim()) {
    const like = `%${search.trim().slice(0, 60).replace(/[%_\\]/g, '\\$&')}%`;
    add('(b.reference ILIKE ? OR b.customer_name ILIKE ? OR b.customer_email ILIKE ?)', like);
  }
  if (status) {
    if (!BOOKING_STATUSES.includes(status)) throw badRequest('VALIDATION', 'Unknown status.');
    add('b.status = ?', status);
  }
  if (payment_status) {
    if (!PAYMENT_STATUSES.includes(payment_status)) throw badRequest('VALIDATION', 'Unknown payment status.');
    add('b.payment_status = ?', payment_status);
  }
  if (payment_mode) {
    if (!['UPI', 'CREDIT_CARD', 'DEBIT_CARD', 'PAY_AT_PARK'].includes(payment_mode)) throw badRequest('VALIDATION', 'Unknown payment mode.');
    add('b.payment_mode = ?', payment_mode);
  }
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) add('b.visit_date >= ?', from);
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) add('b.visit_date <= ?', to);
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const { rows: [{ count }] } = await query(`SELECT COUNT(*)::int AS count FROM bookings b ${w}`, params);
  const { rows } = await query(
    `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str FROM bookings b ${w}
     ORDER BY b.created_at DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
  const ids = rows.map((r) => r.id);
  const items = ids.length
    ? (await query('SELECT booking_id, ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = ANY($1) ORDER BY id', [ids])).rows
    : [];
  res.json({
    total: count, page, page_size: pageSize,
    bookings: rows.map((r) => serializeBooking(normalise(r), items.filter((i) => i.booking_id === r.id))),
  });
}));

router.get('/bookings/:reference', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str FROM bookings b WHERE reference = $1`, [req.params.reference]);
  if (!rows[0]) throw notFound('Booking not found.');
  const items = await query('SELECT ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = $1 ORDER BY id', [rows[0].id]);
  res.json({ booking: serializeBooking(normalise(rows[0]), items.rows), user_id: rows[0].user_id });
}));

router.patch('/bookings/:reference/status', asyncHandler(async (req, res) => {
  const body = parse(z.object({ status: z.enum(BOOKING_STATUSES), note: z.string().trim().max(500).optional() }).strict(), req.body);
  const { rows } = await query('SELECT id, status FROM bookings WHERE reference = $1', [req.params.reference]);
  if (!rows[0]) throw notFound('Booking not found.');
  if (!TRANSITIONS[rows[0].status].includes(body.status)) {
    throw conflict('BAD_TRANSITION', `A ${rows[0].status} booking cannot be changed to ${body.status}.`);
  }
  await query(
    `UPDATE bookings SET status = $1, updated_at = now(),
       cancel_reason = COALESCE($2, cancel_reason)
     WHERE id = $3`, [body.status, body.note ?? null, rows[0].id]);
  const full = await query(
    `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str FROM bookings b WHERE id = $1`, [rows[0].id]);
  const items = await query('SELECT ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = $1 ORDER BY id', [rows[0].id]);
  res.json({ booking: serializeBooking(normalise(full.rows[0]), items.rows) });
}));

/* ------------------------------ attractions ----------------------------- */

const attractionSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category_id: z.number().int().positive(),
  short_description: z.string().trim().min(5).max(200),
  description: z.string().trim().min(10).max(4000),
  thrill_level: z.number().int().min(1).max(5),
  duration_minutes: z.number().int().min(1).max(600),
  min_height_cm: z.number().int().min(50).max(220).nullable().optional(),
  age_recommendation: z.string().trim().min(1).max(120),
  accessibility: z.string().trim().min(1).max(600),
  guidelines: z.string().trim().min(1).max(1200),
  image: z.string().trim().regex(/^[a-z0-9-]{1,60}$/, 'Use a lowercase image key such as water-world-1.').default('hero'),
  featured: z.boolean().default(false),
  is_active: z.boolean().default(true),
}).strict();

router.get('/attractions', asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `SELECT a.*, c.name AS category_name, c.slug AS category_slug
     FROM attractions a JOIN categories c ON c.id = a.category_id ORDER BY c.sort_order, a.name`);
  res.json({ attractions: rows });
}));

async function uniqueSlug(name, ignoreId = null) {
  const base = slugify(name) || 'attraction';
  for (let i = 0; i < 50; i++) {
    const slug = i === 0 ? base : `${base}-${i + 1}`;
    const { rows } = await query('SELECT id FROM attractions WHERE slug = $1 AND ($2::int IS NULL OR id <> $2)', [slug, ignoreId]);
    if (!rows[0]) return slug;
  }
  throw conflict('SLUG', 'Could not generate a unique URL for this name.');
}

router.post('/attractions', asyncHandler(async (req, res) => {
  const a = parse(attractionSchema, req.body);
  const slug = await uniqueSlug(a.name);
  try {
    const { rows } = await query(
      `INSERT INTO attractions (slug,name,category_id,short_description,description,thrill_level,duration_minutes,
         min_height_cm,age_recommendation,accessibility,guidelines,image,featured,is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [slug, a.name, a.category_id, a.short_description, a.description, a.thrill_level, a.duration_minutes,
        a.min_height_cm ?? null, a.age_recommendation, a.accessibility, a.guidelines, a.image, a.featured, a.is_active]);
    res.status(201).json({ attraction: rows[0] });
  } catch (err) {
    if (err.code === '23503') throw badRequest('VALIDATION', 'Unknown category.', { category_id: 'Unknown category.' });
    throw err;
  }
}));

router.put('/attractions/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound();
  const a = parse(attractionSchema, req.body);
  const existing = await query('SELECT name, slug FROM attractions WHERE id = $1', [id]);
  if (!existing.rows[0]) throw notFound('Attraction not found.');
  const slug = existing.rows[0].name === a.name ? existing.rows[0].slug : await uniqueSlug(a.name, id);
  try {
    const { rows } = await query(
      `UPDATE attractions SET slug=$1,name=$2,category_id=$3,short_description=$4,description=$5,thrill_level=$6,
         duration_minutes=$7,min_height_cm=$8,age_recommendation=$9,accessibility=$10,guidelines=$11,image=$12,
         featured=$13,is_active=$14 WHERE id=$15 RETURNING *`,
      [slug, a.name, a.category_id, a.short_description, a.description, a.thrill_level, a.duration_minutes,
        a.min_height_cm ?? null, a.age_recommendation, a.accessibility, a.guidelines, a.image, a.featured, a.is_active, id]);
    res.json({ attraction: rows[0] });
  } catch (err) {
    if (err.code === '23503') throw badRequest('VALIDATION', 'Unknown category.', { category_id: 'Unknown category.' });
    throw err;
  }
}));

router.delete('/attractions/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) throw notFound();
  const r = await query('DELETE FROM attractions WHERE id = $1', [id]);
  if (!r.rowCount) throw notFound('Attraction not found.');
  res.status(204).end();
}));

/* ------------------------------- categories ----------------------------- */

const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(400).default(''),
  sort_order: z.number().int().min(0).max(1000).default(0),
}).strict();

router.post('/categories', asyncHandler(async (req, res) => {
  const c = parse(categorySchema, req.body);
  const slug = slugify(c.name);
  if (!slug) throw badRequest('VALIDATION', 'Name must contain letters or numbers.');
  const { rows } = await query(
    'INSERT INTO categories (slug,name,description,sort_order) VALUES ($1,$2,$3,$4) RETURNING *',
    [slug, c.name, c.description, c.sort_order]);
  res.status(201).json({ category: rows[0] });
}));

router.put('/categories/:id', asyncHandler(async (req, res) => {
  const c = parse(categorySchema, req.body);
  const { rows } = await query(
    'UPDATE categories SET name=$1, description=$2, sort_order=$3 WHERE id=$4 RETURNING *',
    [c.name, c.description, c.sort_order, Number(req.params.id) || 0]);
  if (!rows[0]) throw notFound('Category not found.');
  res.json({ category: rows[0] });
}));

router.delete('/categories/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const used = await query('SELECT 1 FROM attractions WHERE category_id = $1 LIMIT 1', [id]);
  if (used.rows[0]) throw conflict('IN_USE', 'Move or delete this category\'s attractions first.');
  const r = await query('DELETE FROM categories WHERE id = $1', [id]);
  if (!r.rowCount) throw notFound('Category not found.');
  res.status(204).end();
}));

/* ------------------------------ ticket types ---------------------------- */

const ticketSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,40}$/, 'Use letters, numbers and underscores.'),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).default(''),
  kind: z.enum(['adult', 'child', 'family', 'group', 'weekend', 'weekday', 'special']),
  price_inr: z.number().int().min(0).max(1000000),
  applies_to: z.enum(['any', 'weekday', 'weekend']).default('any'),
  admits: z.number().int().min(1).max(100).default(1),
  min_quantity: z.number().int().min(1).max(100).default(1),
  daily_limit: z.number().int().min(0).max(100000).nullable().optional(),
  is_active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(1000).default(0),
}).strict();

router.get('/ticket-types', asyncHandler(async (_req, res) => {
  const { rows } = await query('SELECT * FROM ticket_types ORDER BY sort_order, id');
  res.json({ ticket_types: rows });
}));

router.post('/ticket-types', asyncHandler(async (req, res) => {
  const t = parse(ticketSchema, req.body);
  const { rows } = await query(
    `INSERT INTO ticket_types (code,name,description,kind,price_inr,applies_to,admits,min_quantity,daily_limit,is_active,sort_order)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [t.code, t.name, t.description, t.kind, t.price_inr, t.applies_to, t.admits, t.min_quantity, t.daily_limit ?? null, t.is_active, t.sort_order]);
  res.status(201).json({ ticket_type: rows[0] });
}));

router.put('/ticket-types/:id', asyncHandler(async (req, res) => {
  const t = parse(ticketSchema, req.body);
  const { rows } = await query(
    `UPDATE ticket_types SET code=$1,name=$2,description=$3,kind=$4,price_inr=$5,applies_to=$6,admits=$7,
       min_quantity=$8,daily_limit=$9,is_active=$10,sort_order=$11 WHERE id=$12 RETURNING *`,
    [t.code, t.name, t.description, t.kind, t.price_inr, t.applies_to, t.admits, t.min_quantity, t.daily_limit ?? null, t.is_active, t.sort_order, Number(req.params.id) || 0]);
  if (!rows[0]) throw notFound('Ticket type not found.');
  res.json({ ticket_type: rows[0] });
}));

router.delete('/ticket-types/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const used = await query('SELECT 1 FROM booking_items WHERE ticket_type_id = $1 LIMIT 1', [id]);
  if (used.rows[0]) throw conflict('IN_USE', 'This ticket type has bookings. Deactivate it instead of deleting it.');
  const r = await query('DELETE FROM ticket_types WHERE id = $1', [id]);
  if (!r.rowCount) throw notFound('Ticket type not found.');
  res.status(204).end();
}));

/* ------------------------------- customers ------------------------------ */

router.get('/customers', asyncHandler(async (req, res) => {
  const params = [];
  let w = `WHERE u.role = 'customer'`;
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    params.push(`%${req.query.search.trim().slice(0, 60).replace(/[%_\\]/g, '\\$&')}%`);
    w += ` AND (u.name ILIKE $1 OR u.email ILIKE $1)`;
  }
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.phone, u.is_active, u.created_at,
            COUNT(b.id)::int AS booking_count
     FROM users u LEFT JOIN bookings b ON b.user_id = u.id ${w}
     GROUP BY u.id ORDER BY u.created_at DESC LIMIT 200`, params);
  res.json({ customers: rows });
}));

router.get('/customers/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const { rows } = await query(
    `SELECT id, name, email, phone, is_active, created_at FROM users WHERE id = $1 AND role = 'customer'`, [id]);
  if (!rows[0]) throw notFound('Customer not found.');
  const b = await query(
    `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str FROM bookings b WHERE user_id = $1 ORDER BY created_at DESC`, [id]);
  const ids = b.rows.map((r) => r.id);
  const items = ids.length
    ? (await query('SELECT booking_id, ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = ANY($1)', [ids])).rows
    : [];
  res.json({
    customer: rows[0],
    bookings: b.rows.map((r) => serializeBooking(normalise(r), items.filter((i) => i.booking_id === r.id))),
  });
}));

router.patch('/customers/:id', asyncHandler(async (req, res) => {
  const body = parse(z.object({ is_active: z.boolean() }).strict(), req.body);
  const id = Number(req.params.id) || 0;
  // Bumping token_version also signs the customer out immediately when deactivating.
  const { rows } = await query(
    `UPDATE users SET is_active = $1, token_version = token_version + 1
     WHERE id = $2 AND role = 'customer'
     RETURNING id, name, email, phone, is_active, created_at`, [body.is_active, id]);
  if (!rows[0]) throw notFound('Customer not found.');
  res.json({ customer: rows[0] });
}));

/* --------------------------- staff & role management --------------------------- */

const ROLES = ['customer', 'staff', 'maintenance', 'admin'];

router.get('/users', asyncHandler(async (req, res) => {
  const params = []; const where = [];
  if (ROLES.includes(req.query.role)) { params.push(req.query.role); where.push(`role = $${params.length}`); }
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    params.push(`%${req.query.search.trim().slice(0, 60).replace(/[%_\\]/g, '\\$&')}%`);
    where.push(`(name ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  const { rows } = await query(
    `SELECT id, name, email, phone, role, is_active, created_at FROM users
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY (role = 'customer'), role, created_at DESC LIMIT 200`, params);
  res.json({ users: rows });
}));

router.patch('/users/:id', asyncHandler(async (req, res) => {
  const body = parse(z.object({ role: z.enum(ROLES).optional(), is_active: z.boolean().optional() }).strict(), req.body);
  const id = Number(req.params.id) || 0;
  if (id === req.user.id) throw conflict('SELF_CHANGE', 'You cannot change your own role or access.');
  const { rows } = await query(
    `UPDATE users SET role = COALESCE($1, role), is_active = COALESCE($2, is_active), token_version = token_version + 1
     WHERE id = $3 RETURNING id, name, email, phone, role, is_active, created_at`,
    [body.role ?? null, body.is_active ?? null, id]);
  if (!rows[0]) throw notFound('User not found.');
  res.json({ user: rows[0] });
}));

export default router;
