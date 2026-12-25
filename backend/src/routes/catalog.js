import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, badRequest, notFound } from '../errors.js';
import { config } from '../config.js';
import { dateField, isWeekend, todayInPark } from '../validate.js';
import { unitsBooked } from '../capacity.js';

const router = Router();

const ATTRACTION_COLS = `a.id, a.slug, a.name, a.short_description, a.description, a.thrill_level, a.duration_minutes,
  a.min_height_cm, a.age_recommendation, a.accessibility, a.guidelines, a.image, a.featured,
  ride_status(a.id, a.operating_status) AS ride_status,
  c.slug AS category_slug, c.name AS category_name`;

router.get('/categories', asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.slug, c.name, c.description,
            (SELECT COUNT(*)::int FROM attractions a WHERE a.category_id = c.id AND a.is_active) AS attraction_count
     FROM categories c ORDER BY c.sort_order, c.name`);
  res.json({ categories: rows });
}));

router.get('/attractions', asyncHandler(async (req, res) => {
  const { search, category, thrill, max_height, featured, sort } = req.query;
  const where = ['a.is_active'];
  const params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replaceAll('?', `$${params.length}`)); };

  if (typeof search === 'string' && search.trim()) {
    const like = `%${search.trim().slice(0, 60).replace(/[%_\\]/g, '\\$&')}%`;
    add('(a.name ILIKE ? OR a.short_description ILIKE ? OR c.name ILIKE ?)', like);
  }
  if (typeof category === 'string' && category) add('c.slug = ?', category);
  if (thrill !== undefined) {
    const t = Number(thrill);
    if (!Number.isInteger(t) || t < 1 || t > 5) throw badRequest('VALIDATION', 'thrill must be 1-5.');
    add('a.thrill_level = ?', t);
  }
  if (max_height !== undefined) {
    // Show rides a visitor of this height (cm) may board.
    const h = Number(max_height);
    if (!Number.isFinite(h) || h <= 0 || h > 250) throw badRequest('VALIDATION', 'max_height must be a height in cm.');
    add('(a.min_height_cm IS NULL OR a.min_height_cm <= ?)', h);
  }
  if (featured === 'true') where.push('a.featured');

  const order = { thrill_desc: 'a.thrill_level DESC, a.name', thrill_asc: 'a.thrill_level ASC, a.name', name: 'a.name' }[sort]
    || 'a.featured DESC, c.sort_order, a.name';

  // Fixed SQL fragments are interpolated; all user input is parameterised.
  const { rows } = await query(
    `SELECT ${ATTRACTION_COLS} FROM attractions a JOIN categories c ON c.id = a.category_id
     WHERE ${where.join(' AND ')} ORDER BY ${order}`, params);
  res.json({ attractions: rows });
}));

router.get('/attractions/:slug', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT ${ATTRACTION_COLS} FROM attractions a JOIN categories c ON c.id = a.category_id
     WHERE a.slug = $1 AND a.is_active`, [req.params.slug]);
  if (!rows[0]) throw notFound('Attraction not found.');
  const related = await query(
    `SELECT ${ATTRACTION_COLS} FROM attractions a JOIN categories c ON c.id = a.category_id
     WHERE a.is_active AND c.slug = $1 AND a.id <> $2
     ORDER BY ABS(a.thrill_level - $3), a.name LIMIT 3`,
    [rows[0].category_slug, rows[0].id, rows[0].thrill_level]);
  res.json({ attraction: rows[0], related: related.rows });
}));

router.get('/ticket-types', asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT id, code, name, description, kind, price_inr, applies_to, admits, min_quantity, daily_limit
     FROM ticket_types WHERE is_active ORDER BY sort_order, id`);
  let date = null;
  if (req.query.date) {
    const parsed = dateField.safeParse(req.query.date);
    if (!parsed.success) throw badRequest('VALIDATION', 'date must be YYYY-MM-DD.');
    date = parsed.data;
  }
  const booked = date ? await unitsBooked({ query }, date) : new Map();
  const weekend = date ? isWeekend(date) : null;
  const types = rows.map((t) => {
    const matches = date === null || t.applies_to === 'any' || (t.applies_to === 'weekend') === weekend;
    const remaining = t.daily_limit === null ? null : Math.max(0, t.daily_limit - (booked.get(t.id) || 0));
    return { ...t, bookable_on_date: matches, remaining: date ? remaining : undefined };
  });
  res.json({ ticket_types: types, today: todayInPark(config.parkTimezone), is_weekend: weekend });
}));

export default router;
