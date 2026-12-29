import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { asyncHandler, badRequest, conflict, notFound } from '../errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { parse } from '../validate.js';

const router = Router();
const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeReference = () => `FD-${Array.from({ length: 6 }, () => REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)]).join('')}`;

// Status moves forward only; a placed order may also be cancelled before it is prepared.
const NEXT = { PLACED: ['PREPARING', 'CANCELLED'], PREPARING: ['READY', 'CANCELLED'], READY: ['COLLECTED'], COLLECTED: [], CANCELLED: [] };

/* ---------- public menu ---------- */
router.get('/menu', asyncHandler(async (_req, res) => {
  const [outlets, categories, items] = await Promise.all([
    query('SELECT slug, name, description, image FROM food_outlets WHERE is_active ORDER BY sort_order, name'),
    query('SELECT slug, name FROM food_categories ORDER BY sort_order, name'),
    query(`SELECT m.id, m.slug, m.name, m.description, m.price_inr, m.is_veg, m.is_available, m.image,
                  o.slug AS outlet_slug, c.slug AS category_slug
           FROM menu_items m JOIN food_outlets o ON o.id = m.outlet_id AND o.is_active
           JOIN food_categories c ON c.id = m.category_id ORDER BY m.sort_order, m.name`),
  ]);
  res.json({ outlets: outlets.rows, categories: categories.rows, items: items.rows, payment: 'Pay at the counter when you collect your order.' });
}));

/* ---------- serialisation ---------- */
const ORDER_SELECT = `SELECT fo.id, fo.user_id, fo.reference, fo.status, fo.pickup_name, fo.note, fo.total_inr, fo.created_at, fo.updated_at,
  o.slug AS outlet_slug, o.name AS outlet_name, u.name AS customer_name
  FROM food_orders fo JOIN food_outlets o ON o.id = fo.outlet_id JOIN users u ON u.id = fo.user_id`;

async function withItems(rows, db = { query }) {
  if (!rows.length) return [];
  const { rows: items } = await db.query(
    'SELECT order_id, name, unit_price_inr, quantity FROM food_order_items WHERE order_id = ANY($1) ORDER BY id', [rows.map((r) => r.id)]);
  return rows.map(({ id, user_id, ...r }) => ({ ...r, items: items.filter((i) => i.order_id === id).map(({ order_id, ...i }) => i) }));
}

/* ---------- customer orders ---------- */
const orderSchema = z.object({
  outlet_slug: z.string().min(1).max(60),
  items: z.array(z.object({ item_id: z.number().int().positive(), quantity: z.number().int().min(1).max(20) })).min(1, 'Add at least one item.').max(30),
  pickup_name: z.string().trim().min(2, 'Enter a name for pickup.').max(60),
  note: z.string().trim().max(200).optional().default(''),
  client_key: z.string().trim().min(8).max(64).optional(),
}).strict();

router.post('/orders', requireAuth, asyncHandler(async (req, res) => {
  const body = parse(orderSchema, req.body);
  // Merge duplicate lines so one item cannot be listed twice.
  const qty = new Map();
  for (const { item_id, quantity } of body.items) qty.set(item_id, (qty.get(item_id) || 0) + quantity);
  if ([...qty.values()].some((q) => q > 20)) throw badRequest('VALIDATION', 'At most 20 of one item per order.');

  const order = await tx(async (db) => {
    if (body.client_key) {
      const { rows } = await db.query(`${ORDER_SELECT} WHERE fo.user_id = $1 AND fo.client_key = $2`, [req.user.id, body.client_key]);
      if (rows[0]) return (await withItems(rows, db))[0]; // idempotent retry
    }
    const { rows: [outlet] } = await db.query('SELECT id FROM food_outlets WHERE slug = $1 AND is_active', [body.outlet_slug]);
    if (!outlet) throw notFound('That restaurant is not available.');
    const { rows: menu } = await db.query(
      'SELECT id, name, price_inr, is_available, outlet_id FROM menu_items WHERE id = ANY($1)', [[...qty.keys()]]);
    if (menu.length !== qty.size) throw badRequest('VALIDATION', 'Some items are no longer on the menu.');
    if (menu.some((m) => m.outlet_id !== outlet.id)) throw badRequest('VALIDATION', 'One order can only contain items from one restaurant.');
    const gone = menu.filter((m) => !m.is_available);
    if (gone.length) throw conflict('UNAVAILABLE', `Sold out right now: ${gone.map((g) => g.name).join(', ')}.`);

    const total = menu.reduce((sum, m) => sum + m.price_inr * qty.get(m.id), 0); // price always comes from the database
    let created;
    for (let i = 0; i < 5 && !created; i++) {
      const { rows } = await db.query(
        `INSERT INTO food_orders (reference, user_id, outlet_id, pickup_name, note, total_inr, client_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (reference) DO NOTHING RETURNING id, reference`,
        [makeReference(), req.user.id, outlet.id, body.pickup_name, body.note, total, body.client_key ?? null]);
      created = rows[0];
    }
    if (!created) throw new Error('Could not allocate a unique order reference.');
    for (const m of menu) {
      await db.query('INSERT INTO food_order_items (order_id, menu_item_id, name, unit_price_inr, quantity) VALUES ($1,$2,$3,$4,$5)',
        [created.id, m.id, m.name, m.price_inr, qty.get(m.id)]);
    }
    const { rows } = await db.query(`${ORDER_SELECT} WHERE fo.id = $1`, [created.id]);
    return (await withItems(rows, db))[0];
  });
  res.status(201).json({ order });
}));

router.get('/orders', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await query(`${ORDER_SELECT} WHERE fo.user_id = $1 ORDER BY fo.created_at DESC LIMIT 100`, [req.user.id]);
  res.json({ orders: await withItems(rows) });
}));

router.get('/orders/:reference', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await query(`${ORDER_SELECT} WHERE fo.reference = $1`, [req.params.reference]);
  if (!rows[0]) throw notFound('Order not found.');
  const isStaff = ['admin', 'staff'].includes(req.user.role);
  if (!isStaff && rows[0].user_id !== req.user.id) throw notFound('Order not found.'); // never reveal other people's orders
  res.json({ order: (await withItems(rows))[0] });
}));

router.post('/orders/:reference/cancel', requireAuth, asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE food_orders SET status = 'CANCELLED', updated_at = now()
     WHERE reference = $1 AND user_id = $2 AND status = 'PLACED' RETURNING reference`, [req.params.reference, req.user.id]);
  if (!rows[0]) {
    const { rows: own } = await query('SELECT status FROM food_orders WHERE reference = $1 AND user_id = $2', [req.params.reference, req.user.id]);
    if (!own[0]) throw notFound('Order not found.');
    throw conflict('NOT_CANCELLABLE', 'This order is already being prepared and can no longer be cancelled online. Please speak to the restaurant.');
  }
  const { rows: full } = await query(`${ORDER_SELECT} WHERE fo.reference = $1`, [req.params.reference]);
  res.json({ order: (await withItems(full))[0] });
}));

/* ---------- staff / admin ---------- */
router.get('/staff/orders', requireRole('staff'), asyncHandler(async (req, res) => {
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  if (status && !(status in NEXT)) throw badRequest('VALIDATION', 'Unknown status.');
  const { rows } = await query(
    `${ORDER_SELECT} WHERE ($1::text IS NULL OR fo.status = $1) AND ($1::text IS NOT NULL OR fo.status IN ('PLACED','PREPARING','READY'))
     ORDER BY fo.created_at ASC LIMIT 200`, [status]);
  res.json({ orders: await withItems(rows) });
}));

router.patch('/staff/orders/:reference', requireRole('staff'), asyncHandler(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(['PREPARING', 'READY', 'COLLECTED', 'CANCELLED']) }).strict(), req.body);
  const out = await tx(async (db) => {
    const { rows: [o] } = await db.query('SELECT id, status FROM food_orders WHERE reference = $1 FOR UPDATE', [req.params.reference]);
    if (!o) throw notFound('Order not found.');
    if (!NEXT[o.status].includes(status)) throw conflict('BAD_TRANSITION', `An order that is ${o.status.toLowerCase()} cannot be marked ${status.toLowerCase()}.`);
    await db.query('UPDATE food_orders SET status = $1, updated_at = now() WHERE id = $2', [status, o.id]);
    const { rows } = await db.query(`${ORDER_SELECT} WHERE fo.id = $1`, [o.id]);
    return (await withItems(rows, db))[0];
  });
  res.json({ order: out });
}));

router.patch('/admin/items/:id', requireRole('admin'), asyncHandler(async (req, res) => {
  const body = parse(z.object({ is_available: z.boolean().optional(), price_inr: z.number().int().min(0).max(100000).optional() }).strict()
    .refine((b) => Object.keys(b).length > 0, 'Nothing to change.'), req.body);
  const { rows } = await query(
    `UPDATE menu_items SET is_available = COALESCE($2, is_available), price_inr = COALESCE($3, price_inr)
     WHERE id = $1 RETURNING id, name, price_inr, is_available`, [Number(req.params.id) || 0, body.is_available ?? null, body.price_inr ?? null]);
  if (!rows[0]) throw notFound('Menu item not found.');
  res.json({ item: rows[0] });
}));

export default router;
