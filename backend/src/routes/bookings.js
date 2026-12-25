import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { query, tx } from '../db.js';
import { asyncHandler, badRequest, conflict, notFound } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { assertStillAvailable, lockDate, unitsBooked } from '../capacity.js';
import { describePayment, modeLabel, PAYMENT_MODES, resolvePayment, SIMULATED_MODES } from '../payments.js';
import { dateField, emailField, isWeekend, nameField, parse, phoneField, todayInPark } from '../validate.js';

const router = Router();
router.use(requireAuth);

const MAX_TICKETS_PER_BOOKING = 50;
const MAX_DAYS_AHEAD = 180;
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L

function makeReference() {
  let s = '';
  for (let i = 0; i < 8; i++) s += REF_ALPHABET[crypto.randomInt(REF_ALPHABET.length)];
  return `AW-${s}`;
}

export function serializeBooking(b, items) {
  return {
    id: b.id,
    reference: b.reference,
    visit_date: typeof b.visit_date === 'string' ? b.visit_date : b.visit_date.toISOString().slice(0, 10),
    customer: { name: b.customer_name, email: b.customer_email, phone: b.customer_phone },
    items: items.map((i) => ({ ...i, line_total_inr: i.unit_price_inr * i.quantity })),
    total_inr: b.total_inr,
    status: b.status,
    payment_mode: b.payment_mode,
    payment_mode_label: modeLabel(b.payment_mode),
    payment_status: b.payment_status,
    payment: describePayment(b),
    cancel_reason: b.cancel_reason,
    created_at: b.created_at,
    checked_in_at: b.checked_in_at,
    gate_collected_inr: b.gate_collected_inr,
  };
}

// pg returns DATE as a JS Date at local midnight; format it without timezone drift.
const BOOKING_SELECT_DATE = `SELECT *, to_char(visit_date, 'YYYY-MM-DD') AS visit_date_str FROM bookings`;
export function normalise(row) { return { ...row, visit_date: row.visit_date_str }; }

async function fetchOwn(db, reference, userId) {
  const { rows } = await db.query(`${BOOKING_SELECT_DATE} WHERE reference = $1 AND user_id = $2`, [reference, userId]);
  if (!rows[0]) return null;
  const items = await db.query(
    'SELECT ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = $1 ORDER BY id', [rows[0].id]);
  return serializeBooking(normalise(rows[0]), items.rows);
}

router.post('/', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    visit_date: dateField,
    items: z.array(z.object({
      ticket_type_id: z.number().int().positive(),
      quantity: z.number().int().min(1).max(MAX_TICKETS_PER_BOOKING),
    }).strict()).min(1, 'Choose at least one ticket.').max(10),
    customer: z.object({ name: nameField, email: emailField, phone: phoneField }).strict(),
  }).strict(), req.body);

  const today = todayInPark(config.parkTimezone);
  if (body.visit_date < today) throw badRequest('DATE_IN_PAST', 'Choose a visit date that is today or later.');
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + MAX_DAYS_AHEAD);
  if (new Date(`${body.visit_date}T00:00:00Z`) > limit) {
    throw badRequest('DATE_TOO_FAR', `Bookings open up to ${MAX_DAYS_AHEAD} days ahead.`);
  }
  const ids = body.items.map((i) => i.ticket_type_id);
  if (new Set(ids).size !== ids.length) throw badRequest('DUPLICATE_ITEMS', 'Each ticket type may appear only once.');

  const booking = await tx(async (db) => {
    // Serialise bookings for the same visit date so capacity checks cannot race.
    await lockDate(db, body.visit_date);

    const { rows: types } = await db.query(
      'SELECT * FROM ticket_types WHERE id = ANY($1::int[]) AND is_active', [ids]);
    const byId = new Map(types.map((t) => [t.id, t]));
    const weekend = isWeekend(body.visit_date);
    const booked = await unitsBooked(db, body.visit_date);

    let total = 0;
    let qtyTotal = 0;
    let hasChild = false;
    let hasNonChild = false;
    const lines = [];
    for (const item of body.items) {
      const t = byId.get(item.ticket_type_id);
      if (!t) throw badRequest('UNKNOWN_TICKET', 'One of the selected tickets is not available.');
      if (t.applies_to !== 'any' && (t.applies_to === 'weekend') !== weekend) {
        throw badRequest('WRONG_DAY', `${t.name} is only valid on ${t.applies_to === 'weekend' ? 'weekends' : 'weekdays'}.`);
      }
      if (item.quantity < t.min_quantity) {
        throw badRequest('MIN_QUANTITY', `${t.name} requires at least ${t.min_quantity} tickets.`);
      }
      if (t.daily_limit !== null && (booked.get(t.id) || 0) + item.quantity > t.daily_limit) {
        throw conflict('SOLD_OUT', `Not enough ${t.name} availability on ${body.visit_date}.`);
      }
      if (t.kind === 'child') hasChild = true; else hasNonChild = true;
      qtyTotal += item.quantity;
      total += t.price_inr * item.quantity;
      lines.push({ t, quantity: item.quantity });
    }
    if (qtyTotal > MAX_TICKETS_PER_BOOKING) {
      throw badRequest('TOO_MANY', `A single booking can include at most ${MAX_TICKETS_PER_BOOKING} tickets.`);
    }
    if (hasChild && !hasNonChild) {
      throw badRequest('CHILD_NEEDS_ADULT', 'Child tickets must be booked with at least one adult, family or group ticket.');
    }

    let created;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      try {
        await db.query('SAVEPOINT ref');
        const r = await db.query(
          `INSERT INTO bookings (reference, user_id, visit_date, customer_name, customer_email, customer_phone, total_inr)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, reference`,
          [makeReference(), req.user.id, body.visit_date, body.customer.name, body.customer.email, body.customer.phone, total]);
        created = r.rows[0];
      } catch (err) {
        await db.query('ROLLBACK TO SAVEPOINT ref');
        if (err.code !== '23505') throw err;
      }
    }
    if (!created) throw new Error('Could not allocate a unique booking reference.');

    for (const { t, quantity } of lines) {
      await db.query(
        'INSERT INTO booking_items (booking_id, ticket_type_id, name, unit_price_inr, quantity) VALUES ($1,$2,$3,$4,$5)',
        [created.id, t.id, t.name, t.price_inr, quantity]);
    }
    return fetchOwn(db, created.reference, req.user.id);
  });

  res.status(201).json({ booking });
}));

router.get('/', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `${BOOKING_SELECT_DATE} WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200`, [req.user.id]);
  const ids = rows.map((r) => r.id);
  const items = ids.length
    ? (await query('SELECT booking_id, ticket_type_id, name, unit_price_inr, quantity FROM booking_items WHERE booking_id = ANY($1) ORDER BY id', [ids])).rows
    : [];
  res.json({
    bookings: rows.map((r) => serializeBooking(normalise(r), items.filter((i) => i.booking_id === r.id))),
  });
}));

router.get('/:reference', asyncHandler(async (req, res) => {
  // Someone else's booking looks identical to a missing one.
  const booking = await fetchOwn({ query }, req.params.reference, req.user.id);
  if (!booking) throw notFound('Booking not found.');
  res.json({ booking });
}));

router.post('/:reference/payment', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    mode: z.enum(PAYMENT_MODES),
    // The visitor picks the outcome on the demo screen. Required for simulated modes only.
    demo_outcome: z.enum(['SUCCESS', 'FAILURE']).optional(),
  }).strict(), req.body);
  if (SIMULATED_MODES.includes(body.mode) && !body.demo_outcome) {
    throw badRequest('VALIDATION', 'demo_outcome is required for simulated payment modes.', { demo_outcome: 'Required.' });
  }
  if (body.mode === 'PAY_AT_PARK' && body.demo_outcome) {
    throw badRequest('VALIDATION', 'demo_outcome does not apply to Pay at Park.', { demo_outcome: 'Not allowed.' });
  }

  const current = await fetchOwn({ query }, req.params.reference, req.user.id);
  if (!current) throw notFound('Booking not found.');
  if (current.visit_date < todayInPark(config.parkTimezone)) {
    throw conflict('VISIT_DATE_PASSED', 'The visit date for this booking has passed.');
  }

  const result = resolvePayment(body.mode, body.demo_outcome);
  // Guarded UPDATE: only an unpaid, still-pending booking can be paid, so a double
  // click or a replayed request cannot change a finished booking.
  await tx(async (db) => {
    await lockDate(db, current.visit_date);
    if (result.booking_status === 'CONFIRMED') await assertStillAvailable(db, current.id, current.visit_date);
    const upd = await db.query(
      `UPDATE bookings SET payment_mode = $1, payment_status = $2, status = $3, updated_at = now()
       WHERE id = $4 AND status = 'PENDING' AND payment_status IN ('PENDING','SIMULATED_FAILED')
       RETURNING id`,
      [body.mode, result.payment_status, result.booking_status, current.id]);
    if (!upd.rows[0]) throw conflict('NOT_PAYABLE', 'This booking can no longer be paid or changed.');
  });

  res.json({ booking: await fetchOwn({ query }, req.params.reference, req.user.id) });
}));

router.post('/:reference/cancel-request', asyncHandler(async (req, res) => {
  const body = parse(z.object({ reason: z.string().trim().max(500).optional() }).strict(), req.body ?? {});
  const current = await fetchOwn({ query }, req.params.reference, req.user.id);
  if (!current) throw notFound('Booking not found.');
  if (current.visit_date < todayInPark(config.parkTimezone)) {
    throw conflict('VISIT_DATE_PASSED', 'Past bookings cannot be cancelled.');
  }
  if (current.checked_in_at) throw conflict('ALREADY_CHECKED_IN', 'This booking has already been used at the gate.');

  if (current.status === 'PENDING') {
    // Nothing is confirmed yet, so cancel straight away.
    await query(`UPDATE bookings SET status='CANCELLED', cancel_reason=$1, updated_at=now()
                 WHERE reference=$2 AND user_id=$3 AND status='PENDING'`,
      [body.reason ?? null, req.params.reference, req.user.id]);
  } else if (current.status === 'CONFIRMED') {
    await query(`UPDATE bookings SET status='CANCELLATION_REQUESTED', status_before_cancel_request='CONFIRMED',
                 cancel_reason=$1, updated_at=now()
                 WHERE reference=$2 AND user_id=$3 AND status='CONFIRMED'`,
      [body.reason ?? null, req.params.reference, req.user.id]);
  } else {
    throw conflict('NOT_CANCELLABLE', 'This booking cannot be cancelled in its current state.');
  }
  res.json({ booking: await fetchOwn({ query }, req.params.reference, req.user.id) });
}));

export default router;
