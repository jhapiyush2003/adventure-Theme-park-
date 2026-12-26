import { Router } from 'express';
import { z } from 'zod';
import { query, tx } from '../db.js';
import { asyncHandler, badRequest, notFound } from '../errors.js';
import { requireRole } from '../middleware/auth.js';
import { parse } from '../validate.js';

const router = Router();
router.use(requireRole('staff', 'maintenance'));

export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const TICKET_STATUSES = ['OPEN', 'IN_PROGRESS', 'BLOCKED', 'DONE'];

const SELECT = `SELECT t.id, t.title, t.description, t.priority, t.status, t.area, t.closes_ride,
    t.attraction_id, a.name AS attraction_name, t.created_at, t.updated_at, t.resolved_at,
    t.reported_by, rb.name AS reported_by_name, t.assigned_to, au.name AS assigned_to_name
  FROM maintenance_tickets t
  LEFT JOIN attractions a ON a.id = t.attraction_id
  LEFT JOIN users rb ON rb.id = t.reported_by
  LEFT JOIN users au ON au.id = t.assigned_to`;

const PRIORITY_ORDER = `CASE t.priority WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'MEDIUM' THEN 2 ELSE 3 END`;

/** Keep a ride's live status in step with its blocking tickets. */
async function syncRide(db, attractionId) {
  if (!attractionId) return;
  const { rows: [r] } = await db.query(
    `SELECT COUNT(*)::int AS n FROM maintenance_tickets WHERE attraction_id = $1 AND closes_ride AND status <> 'DONE'`, [attractionId]);
  if (r.n > 0) {
    await db.query(
      `UPDATE attractions SET operating_status = 'MAINTENANCE', status_note = 'Closed for maintenance', status_updated_at = now()
       WHERE id = $1 AND operating_status <> 'MAINTENANCE'`, [attractionId]);
  } else {
    await db.query(
      `UPDATE attractions SET operating_status = 'OPEN', status_note = NULL, status_updated_at = now()
       WHERE id = $1 AND operating_status = 'MAINTENANCE'`, [attractionId]);
  }
}

router.get('/tickets', asyncHandler(async (req, res) => {
  const where = []; const params = [];
  const add = (sql, v) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
  if (TICKET_STATUSES.includes(req.query.status)) add('t.status = ?', req.query.status);
  if (PRIORITIES.includes(req.query.priority)) add('t.priority = ?', req.query.priority);
  if (req.query.mine === 'true') add('t.assigned_to = ?', req.user.id);
  if (Number(req.query.attraction_id) > 0) add('t.attraction_id = ?', Number(req.query.attraction_id));
  const { rows } = await query(
    `${SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY (t.status = 'DONE'), ${PRIORITY_ORDER}, t.created_at DESC LIMIT 300`, params);
  res.json({ tickets: rows });
}));

router.get('/tickets/:id', asyncHandler(async (req, res) => {
  const id = Number(req.params.id) || 0;
  const { rows } = await query(`${SELECT} WHERE t.id = $1`, [id]);
  if (!rows[0]) throw notFound('Ticket not found.');
  const notes = await query(
    `SELECT n.id, n.body, n.created_at, u.name AS author FROM maintenance_notes n
     LEFT JOIN users u ON u.id = n.user_id WHERE n.ticket_id = $1 ORDER BY n.id`, [id]);
  res.json({ ticket: rows[0], notes: notes.rows });
}));

const createSchema = z.object({
  title: z.string().trim().min(3, 'Give the issue a short title.').max(120),
  description: z.string().trim().max(2000).default(''),
  priority: z.enum(PRIORITIES).default('MEDIUM'),
  attraction_id: z.number().int().positive().nullable().optional(),
  area: z.string().trim().max(80).nullable().optional(),
  closes_ride: z.boolean().default(false),
  assigned_to: z.number().int().positive().nullable().optional(),
}).strict();

router.post('/tickets', asyncHandler(async (req, res) => {
  const b = parse(createSchema, req.body);
  if (!b.attraction_id && !b.area) throw badRequest('VALIDATION', 'Choose a ride or enter an area.', { area: 'Choose a ride or enter an area.' });
  if (b.closes_ride && !b.attraction_id) throw badRequest('VALIDATION', 'Only a ride can be closed.', { closes_ride: 'Pick a ride to close it.' });
  const id = await tx(async (db) => {
    if (b.attraction_id) {
      const a = await db.query('SELECT 1 FROM attractions WHERE id = $1', [b.attraction_id]);
      if (!a.rowCount) throw notFound('Ride not found.');
    }
    const r = await db.query(
      `INSERT INTO maintenance_tickets (title, description, priority, attraction_id, area, closes_ride, reported_by, assigned_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [b.title, b.description, b.priority, b.attraction_id ?? null, b.attraction_id ? null : b.area, b.closes_ride, req.user.id, b.assigned_to ?? null]);
    await syncRide(db, b.attraction_id);
    return r.rows[0].id;
  });
  const { rows } = await query(`${SELECT} WHERE t.id = $1`, [id]);
  res.status(201).json({ ticket: rows[0] });
}));

const patchSchema = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(PRIORITIES).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  assigned_to: z.number().int().positive().nullable().optional(),
  closes_ride: z.boolean().optional(),
}).strict();

router.patch('/tickets/:id', asyncHandler(async (req, res) => {
  const b = parse(patchSchema, req.body);
  const id = Number(req.params.id) || 0;
  await tx(async (db) => {
    const { rows: [cur] } = await db.query('SELECT * FROM maintenance_tickets WHERE id = $1 FOR UPDATE', [id]);
    if (!cur) throw notFound('Ticket not found.');
    const next = { ...cur, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)) };
    if (next.closes_ride && !next.attraction_id) throw badRequest('VALIDATION', 'Only a ride can be closed.');
    const resolved = next.status === 'DONE' ? (cur.resolved_at || new Date()) : null;
    await db.query(
      `UPDATE maintenance_tickets SET title=$1, description=$2, priority=$3, status=$4, assigned_to=$5,
         closes_ride=$6, resolved_at=$7, updated_at=now() WHERE id=$8`,
      [next.title, next.description, next.priority, next.status, next.assigned_to, next.closes_ride, resolved, id]);
    await syncRide(db, cur.attraction_id);
  });
  const { rows } = await query(`${SELECT} WHERE t.id = $1`, [id]);
  res.json({ ticket: rows[0] });
}));

router.post('/tickets/:id/notes', asyncHandler(async (req, res) => {
  const b = parse(z.object({ body: z.string().trim().min(1, 'Write a note first.').max(1000) }).strict(), req.body);
  const id = Number(req.params.id) || 0;
  const t = await query('SELECT 1 FROM maintenance_tickets WHERE id = $1', [id]);
  if (!t.rowCount) throw notFound('Ticket not found.');
  const { rows } = await query(
    `INSERT INTO maintenance_notes (ticket_id, user_id, body) VALUES ($1,$2,$3) RETURNING id, body, created_at`,
    [id, req.user.id, b.body]);
  await query('UPDATE maintenance_tickets SET updated_at = now() WHERE id = $1', [id]);
  res.status(201).json({ note: { ...rows[0], author: req.user.name } });
}));

/** People a ticket can be assigned to. */
router.get('/team', asyncHandler(async (_req, res) => {
  const { rows } = await query(
    `SELECT id, name, role FROM users WHERE is_active AND role IN ('maintenance','staff','admin') ORDER BY role = 'maintenance' DESC, name`);
  res.json({ team: rows });
}));

export default router;
