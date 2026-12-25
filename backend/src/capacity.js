import { conflict } from './errors.js';

/**
 * Units of each ticket type already held for a visit date.
 * Held = confirmed bookings, cancellation requests (still confirmed until an admin
 * decides), and PENDING bookings younger than 30 minutes (so abandoned checkouts
 * do not block inventory forever).
 * `db` is anything with .query(): the pool or a transaction client.
 */
export async function unitsBooked(db, visitDate, excludeBookingId = null) {
  const { rows } = await db.query(
    `SELECT bi.ticket_type_id, SUM(bi.quantity)::int AS units
     FROM booking_items bi JOIN bookings b ON b.id = bi.booking_id
     WHERE b.visit_date = $1
       AND ($2::int IS NULL OR b.id <> $2)
       AND (b.status IN ('CONFIRMED','CANCELLATION_REQUESTED')
            OR (b.status = 'PENDING' AND b.created_at > now() - interval '30 minutes'))
     GROUP BY bi.ticket_type_id`,
    [visitDate, excludeBookingId],
  );
  return new Map(rows.map((r) => [r.ticket_type_id, r.units]));
}

/** Serialise capacity changes for one visit date (released at commit). */
export const lockDate = (db, visitDate) => db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`visit:${visitDate}`]);

/**
 * A PENDING booking stops holding inventory after 30 minutes, so check again
 * before confirming it. Call inside a transaction that holds lockDate().
 */
export async function assertStillAvailable(db, bookingId, visitDate) {
  const { rows } = await db.query(
    `SELECT bi.ticket_type_id, bi.quantity, bi.name, t.daily_limit
     FROM booking_items bi JOIN ticket_types t ON t.id = bi.ticket_type_id WHERE bi.booking_id = $1`, [bookingId]);
  const booked = await unitsBooked(db, visitDate, bookingId);
  for (const r of rows) {
    if (r.daily_limit !== null && (booked.get(r.ticket_type_id) || 0) + r.quantity > r.daily_limit) {
      throw conflict('SOLD_OUT', `${r.name} has sold out for ${visitDate}.`);
    }
  }
}
