/** Staff gate desk, ride status and the maintenance board. */
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query, tx } from '../db.js';
import { asyncHandler, badRequest, conflict, notFound } from '../errors.js';
import { requireRole } from '../middleware/auth.js';
import { dateField, parse, todayInPark } from '../validate.js';
import { normalise, serializeBooking } from './bookings.js';

const router = Router();
const anyCrew = requireRole('staff', 'maintenance', 'admin');
const gate = requireRole('staff', 'admin');
const engineers = requireRole('maintenance', 'admin');
const idParam = (req) => parse(z.coerce.number().int().positive().max(2147483647), req.params.id);

const SELECT_BOOKING = `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str FROM bookings b`;
async function withItems(rows) {
  const ids = rows.map((r) => r.id);
  const items = ids.length
    ? (await query('SELECT booking_id, ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = ANY($1) ORDER BY id', [ids])).rows
    : [];
  return rows.map((r) => serializeBooking(normalise(r), items.filter((i) => i.booking_id === r.id)));
}

/* ------------------------------- gate desk ------------------------------- */

router.get('/arrivals', gate, asyncHandler(async (req, res) => {
  const today = todayInPark(config.parkTimezone);
  const date = req.query.date ? parse(dateField, req.query.date) : today;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 60) : '';
  const params = [date];
  let where = `b.status = 'CONFIRMED' AND b.visit_date = $1`;
  if (search) {
    // A search looks across all dates and statuses, so staff can explain a wrong-day ticket.
    params[0] = `%${search.replace(/[%_\\]/g, '\\$&')}%`;
    where = '(b.reference ILIKE $1 OR b.customer_name ILIKE $1 OR b.customer_phone ILIKE $1)';
  }
  const { rows } = await query(`${SELECT_BOOKING} WHERE ${where} ORDER BY b.checked_in_at IS NOT NULL, b.customer_name LIMIT 200`, params);
  const { rows: [summary] } = await query(
    `SELECT COUNT(*)::int AS expected, COUNT(checked_in_at)::int AS checked_in,
            COALESCE(SUM(gate_collected_inr),0)::int AS collected_at_gate_inr
     FROM bookings WHERE status = 'CONFIRMED' AND visit_date = $1`, [date]);
  res.json({ date, today, summary, bookings: await withItems(rows) });
}));

router.post('/bookings/:reference/check-in', gate, asyncHandler(async (req, res) => {
  const body = parse(z.object({ payment_collected: z.boolean().optional() }).strict(), req.body ?? {});
  await tx(async (db) => {
    const { rows: [b] } = await db.query(`${SELECT_BOOKING} WHERE reference = $1 FOR UPDATE`, [req.params.reference]);
    if (!b) throw notFound('Booking not found.');
    if (b.checked_in_at) throw conflict('ALREADY_CHECKED_IN', 'This booking has already been checked in.');
    if (b.status !== 'CONFIRMED') throw conflict('NOT_CONFIRMED', `This booking is ${b.status.toLowerCase().replaceAll('_', ' ')}.`);
    if (b.visit_date_str !== todayInPark(config.parkTimezone)) {
      throw conflict('WRONG_DATE', `This booking is for ${b.visit_date_str}, not today.`);
    }
    const due = b.payment_status === 'PAY_AT_PARK';
    if (due && !body.payment_collected) {
      throw badRequest('PAYMENT_DUE', `Collect INR ${b.total_inr} before checking in.`);
    }
    await db.query(
      `UPDATE bookings SET checked_in_at = now(), checked_in_by = $1, gate_collected_inr = $2, updated_at = now() WHERE id = $3`,
      [req.user.id, due ? b.total_inr : null, b.id]);
  });
  const { rows } = await query(`${SELECT_BOOKING} WHERE reference = $1`, [req.params.reference]);
  res.json({ booking: (await withItems(rows))[0] });
}));

/* ------------------------------ ride status ------------------------------ */

router.get('/rides', anyCrew, asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.name, c.name AS category_name, ride_status(a.id, a.operating_status) AS ride_status
     FROM attractions a JOIN categories c ON c.id = a.category_id WHERE a.is_active ORDER BY c.sort_order, a.name`);
  res.json({ rides: rows });
}));

router.patch('/rides/:id', anyCrew, asyncHandler(async (req, res) => {
  const id = idParam(req);
  const { status } = parse(z.object({ status: z.enum(['OPEN', 'CLOSED']) }).strict(), req.body);
  const { rows: [ride] } = await query(
    `UPDATE attractions SET operating_status = $1 WHERE id = $2
     RETURNING id, name, ride_status(id, operating_status) AS ride_status`, [status, id]);
  if (!ride) throw notFound('Ride not found.');
  res.json({ ride });
}));

/* --------------------------- maintenance board --------------------------- */

const SELECT_TICKET = `SELECT m.*, a.name AS attraction_name, r.name AS reported_by_name, s.name AS assigned_to_name
  FROM maintenance_tickets m
  LEFT JOIN attractions a ON a.id = m.attraction_id
  JOIN users r ON r.id = m.reported_by
  LEFT JOIN users s ON s.id = m.assigned_to`;
const PRIORITY = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);

router.get('/tickets', anyCrew, asyncHandler(async (_req, res) => {
  // All unfinished work, plus jobs resolved in the last 14 days.
  const { rows } = await query(
    `${SELECT_TICKET} WHERE m.status <> 'RESOLVED' OR m.updated_at > now() - interval '14 days'
     ORDER BY array_position(ARRAY['CRITICAL','HIGH','MEDIUM','LOW'], m.priority), m.created_at`);
  const { rows: crew } = await query(
    `SELECT id, name, role FROM users WHERE role IN ('maintenance','admin') AND is_active ORDER BY name`);
  res.json({ tickets: rows, assignees: crew });
}));

router.post('/tickets', anyCrew, asyncHandler(async (req, res) => {
  const t = parse(z.object({
    attraction_id: z.number().int().positive().max(2147483647).nullable().optional(),
    title: z.string().trim().min(3, 'Describe the problem in a few words.').max(120),
    details: z.string().trim().max(2000).default(''),
    priority: PRIORITY.default('MEDIUM'),
    closes_ride: z.boolean().default(false),
  }).strict(), req.body);
  if (t.closes_ride && !t.attraction_id) throw badRequest('VALIDATION', 'Choose which ride to close.');
  if (t.attraction_id && !(await query('SELECT 1 FROM attractions WHERE id = $1', [t.attraction_id])).rows[0]) {
    throw badRequest('VALIDATION', 'Unknown ride.');
  }
  const { rows: [created] } = await query(
    `INSERT INTO maintenance_tickets (attraction_id, title, details, priority, closes_ride, reported_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [t.attraction_id ?? null, t.title, t.details, t.priority, t.closes_ride, req.user.id]);
  res.status(201).json({ ticket: (await query(`${SELECT_TICKET} WHERE m.id = $1`, [created.id])).rows[0] });
}));

router.patch('/tickets/:id', engineers, asyncHandler(async (req, res) => {
  const id = idParam(req);
  const t = parse(z.object({
    status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED']).optional(),
    priority: PRIORITY.optional(),
    assigned_to: z.number().int().positive().max(2147483647).nullable().optional(),
    resolution: z.string().trim().max(1000).optional(),
  }).strict(), req.body);
  if (t.assigned_to) {
    const ok = await query(`SELECT 1 FROM users WHERE id = $1 AND role IN ('maintenance','admin') AND is_active`, [t.assigned_to]);
    if (!ok.rows[0]) throw badRequest('VALIDATION', 'Assign to an active maintenance team member.');
  }
  const { rows } = await query(
    `UPDATE maintenance_tickets SET status = COALESCE($1, status), priority = COALESCE($2, priority),
       assigned_to = CASE WHEN $3 THEN $4::int ELSE assigned_to END,
       resolution = COALESCE($5, resolution), updated_at = now()
     WHERE id = $6 RETURNING id`,
    [t.status ?? null, t.priority ?? null, t.assigned_to !== undefined, t.assigned_to ?? null, t.resolution ?? null, id]);
  if (!rows[0]) throw notFound('Job not found.');
  res.json({ ticket: (await query(`${SELECT_TICKET} WHERE m.id = $1`, [id])).rows[0] });
}));

export default router;
