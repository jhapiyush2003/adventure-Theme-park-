import { Router } from 'express';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import { todayInPark } from '../validate.js';

const router = Router();
router.use(requireAuth);

/** Everything the visitor dashboard needs in one call. */
router.get('/dashboard', asyncHandler(async (req, res) => {
  const today = todayInPark(config.parkTimezone);
  const { rows } = await query(
    `SELECT b.reference, to_char(b.visit_date,'YYYY-MM-DD') AS visit_date, b.status, b.payment_status,
            b.payment_mode, b.total_inr, b.checked_in_at,
            COALESCE((SELECT SUM(bi.quantity * tt.admits) FROM booking_items bi
              JOIN ticket_types tt ON tt.id = bi.ticket_type_id WHERE bi.booking_id = b.id), 0)::int AS guests
     FROM bookings b WHERE b.user_id = $1 ORDER BY b.visit_date DESC, b.created_at DESC LIMIT 200`, [req.user.id]);

  const live = rows.filter((b) => ['CONFIRMED', 'PENDING', 'CANCELLATION_REQUESTED'].includes(b.status));
  const upcoming = live.filter((b) => b.visit_date >= today).sort((a, b) => a.visit_date.localeCompare(b.visit_date));
  const past = rows.filter((b) => b.status === 'CONFIRMED' && b.visit_date < today);
  const daysUntil = (d) => Math.round((new Date(`${d}T00:00:00Z`) - new Date(`${today}T00:00:00Z`)) / 86400000);
  const next = upcoming.find((b) => b.status === 'CONFIRMED') || upcoming[0] || null;

  const { rows: rides } = await query(
    `SELECT a.slug, a.name, c.name AS category_name, a.operating_status, a.status_note, a.thrill_level, a.min_height_cm
     FROM attractions a JOIN categories c ON c.id = a.category_id WHERE a.is_active
     ORDER BY (a.operating_status = 'OPEN') DESC, c.sort_order, a.name`);

  res.json({
    today,
    next_visit: next && { ...next, days_until: daysUntil(next.visit_date) },
    upcoming: upcoming.slice(0, 5),
    needs_payment: rows.filter((b) => b.status === 'PENDING').length,
    stats: {
      total_bookings: rows.length,
      completed_visits: past.length + rows.filter((b) => b.checked_in_at).filter((b) => b.visit_date >= today).length,
      pending_cancellations: rows.filter((b) => b.status === 'CANCELLATION_REQUESTED').length,
    },
    rides,
    ride_summary: {
      open: rides.filter((r) => r.operating_status === 'OPEN').length,
      total: rides.length,
    },
  });
}));

export default router;
