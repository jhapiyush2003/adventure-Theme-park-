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
