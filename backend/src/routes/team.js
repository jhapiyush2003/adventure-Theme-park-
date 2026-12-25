/** Admin-only management of staff and maintenance accounts. */
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, conflict, notFound } from '../errors.js';
import { requireAdmin } from '../middleware/auth.js';
import { emailField, nameField, parse } from '../validate.js';

const router = Router();
router.use(requireAdmin);
const ROLE = z.enum(['staff', 'maintenance']);
const COLS = 'id, name, email, role, is_active, created_at';

router.get('/', asyncHandler(async (_req, res) => {
  const { rows } = await query(`SELECT ${COLS} FROM users WHERE role <> 'customer' ORDER BY role, name`);
  res.json({ members: rows });
}));

router.post('/', asyncHandler(async (req, res) => {
  const m = parse(z.object({
    name: nameField, email: emailField, role: ROLE,
    password: z.string().min(12, 'Use at least 12 characters.').max(72),
  }).strict(), req.body);
  try {
    const { rows } = await query(
      `INSERT INTO users (email, name, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING ${COLS}`,
      [m.email, m.name, await bcrypt.hash(m.password, config.bcryptCost), m.role]);
    res.status(201).json({ member: rows[0] });
  } catch (err) {
    if (err.code === '23505') throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
    throw err;
  }
}));

router.patch('/:id', asyncHandler(async (req, res) => {
  const id = parse(z.coerce.number().int().positive().max(2147483647), req.params.id);
  const m = parse(z.object({ role: ROLE.optional(), is_active: z.boolean().optional() }).strict(), req.body);
  // Administrators are managed by the seed script only; token_version ends old sessions at once.
  const { rows } = await query(
    `UPDATE users SET role = COALESCE($1, role), is_active = COALESCE($2, is_active), token_version = token_version + 1
     WHERE id = $3 AND role IN ('staff','maintenance') RETURNING ${COLS}`,
    [m.role ?? null, m.is_active ?? null, id]);
  if (!rows[0]) throw notFound('Team member not found.');
  res.json({ member: rows[0] });
}));

export default router;
