import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, conflict, notFound } from '../errors.js';
import { requireRole } from '../middleware/auth.js';
import { parse, todayInPark } from '../validate.js';

const router = Router();
export const RIDE_STATUSES = ['OPEN', 'DELAYED', 'CLOSED', 'MAINTENANCE'];

/* Ride statuses may be changed by staff and maintenance; everything else here is staff only. */
const staffOnly = requireRole('staff');
const rideEditors = requireRole('staff', 'maintenance');

const GUESTS_SQL = `COALESCE((SELECT SUM(bi.quantity * tt.admits) FROM booking_items bi
  JOIN ticket_types tt ON tt.id = bi.ticket_type_id WHERE bi.booking_id = b.id), 0)::int`;

const bookingRow = (r) => ({
  reference: r.reference,
  visit_date: r.visit_date_str,
  customer_name: r.customer_name,
  customer_phone: r.customer_phone,
  guests: r.guests,
  status: r.status,
  payment_status: r.payment_status,
  payment_mode: r.payment_mode,
  total_inr: r.total_inr,
  checked_in_at: r.checked_in_at,
});

/** Today's numbers for the front-of-house dashboard. */
router.get('/overview', staffOnly, asyncHandler(async (_req, res) => {
  const today = todayInPark(config.parkTimezone);
  const { rows: [t] } = await query(
    `SELECT COUNT(*) FILTER (WHERE status IN ('CONFIRMED','CANCELLATION_REQUESTED'))::int AS bookings,
            COALESCE(SUM(${GUESTS_SQL}) FILTER (WHERE status IN ('CONFIRMED','CANCELLATION_REQUESTED')), 0)::int AS expected_guests,
            COUNT(*) FILTER (WHERE checked_in_at IS NOT NULL)::int AS checked_in_bookings,
            COALESCE(SUM(${GUESTS_SQL}) FILTER (WHERE checked_in_at IS NOT NULL), 0)::int AS checked_in_guests,
            COUNT(*) FILTER (WHERE status = 'PENDING')::int AS pending
     FROM bookings b WHERE visit_date = $1`, [today]);
  const { rows: rides } = await query(
    `SELECT operating_status, COUNT(*)::int AS n FROM attractions WHERE is_active GROUP BY operating_status`);
  const { rows: [m] } = await query(
    `SELECT COUNT(*) FILTER (WHERE status <> 'DONE')::int AS open,
            COUNT(*) FILTER (WHERE status <> 'DONE' AND priority IN ('HIGH','CRITICAL'))::int AS urgent
     FROM maintenance_tickets`);
  const byStatus = Object.fromEntries(RIDE_STATUSES.map((s) => [s, rides.find((r) => r.operating_status === s)?.n || 0]));
  res.json({ date: today, today: t, rides: byStatus, maintenance: m });
}));

/** Everyone booked for a date (default today), searchable. */
router.get('/arrivals', staffOnly, asyncHandler(async (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : todayInPark(config.parkTimezone);
  const params = [date];
  let extra = '';
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    params.push(`%${req.query.search.trim().slice(0, 60).replace(/[%_\\]/g, '\\$&')}%`);
    extra = ' AND (b.reference ILIKE $2 OR b.customer_name ILIKE $2 OR b.customer_phone ILIKE $2)';
  }
  const { rows } = await query(
    `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str, ${GUESTS_SQL} AS guests
     FROM bookings b WHERE b.visit_date = $1 AND b.status <> 'CANCELLED'${extra}
     ORDER BY b.checked_in_at NULLS FIRST, b.customer_name LIMIT 300`, params);
  res.json({ date, arrivals: rows.map(bookingRow) });
}));

router.post('/bookings/:reference/check-in', staffOnly, asyncHandler(async (req, res) => {
  const today = todayInPark(config.parkTimezone);
  const { rows } = await query(
    `SELECT b.*, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date_str, ${GUESTS_SQL} AS guests
     FROM bookings b WHERE reference = $1`, [String(req.params.reference).toUpperCase()]);
  const b = rows[0];
  if (!b) throw notFound('No booking with that reference.');
  if (b.status !== 'CONFIRMED') throw conflict('NOT_CONFIRMED', `This booking is ${b.status.replace('_', ' ').toLowerCase()}, so it cannot be checked in.`);
  if (b.visit_date_str !== today) throw conflict('WRONG_DATE', `This booking is for ${b.visit_date_str}, not today (${today}).`);
  if (b.checked_in_at) throw conflict('ALREADY_CHECKED_IN', 'This booking has already been checked in.');
  const u = await query(
    `UPDATE bookings SET checked_in_at = now(), checked_in_by = $1, updated_at = now()
     WHERE id = $2 AND checked_in_at IS NULL RETURNING checked_in_at`, [req.user.id, b.id]);
  if (!u.rowCount) throw conflict('ALREADY_CHECKED_IN', 'This booking has already been checked in.');
  res.json({ booking: bookingRow({ ...b, checked_in_at: u.rows[0].checked_in_at }) });
}));

/** Live ride board (staff + maintenance). */
router.get('/rides', rideEditors, asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `SELECT a.id, a.slug, a.name, c.name AS category_name, a.operating_status, a.status_note, a.status_updated_at,
            (SELECT COUNT(*)::int FROM maintenance_tickets t WHERE t.attraction_id = a.id AND t.status <> 'DONE') AS open_tickets
     FROM attractions a JOIN categories c ON c.id = a.category_id WHERE a.is_active
     ORDER BY c.sort_order, a.name`);
  res.json({ rides: rows });
}));

router.patch('/rides/:id/status', rideEditors, asyncHandler(async (req, res) => {
  const body = parse(z.object({
    status: z.enum(RIDE_STATUSES),
    note: z.string().trim().max(200).nullable().optional(),
  }).strict(), req.body);
  const id = Number(req.params.id) || 0;
  if (body.status === 'OPEN') {
    const { rows: [blk] } = await query(
      `SELECT COUNT(*)::int AS n FROM maintenance_tickets WHERE attraction_id = $1 AND closes_ride AND status <> 'DONE'`, [id]);
    if (blk.n) throw conflict('OPEN_TICKETS', 'This ride is held closed by an open maintenance ticket. Finish the ticket first.');
  }
  const { rows } = await query(
    `UPDATE attractions SET operating_status = $1, status_note = $2, status_updated_at = now()
     WHERE id = $3 AND is_active RETURNING id, slug, name, operating_status, status_note, status_updated_at`,
    [body.status, body.status === 'OPEN' ? null : (body.note ?? null), id]);
  if (!rows[0]) throw notFound('Ride not found.');
  res.json({ ride: rows[0] });
}));

export default router;
