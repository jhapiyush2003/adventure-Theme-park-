import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, conflict, unauthorized } from '../errors.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { emailField, nameField, parse, passwordField, phoneField } from '../validate.js';

const router = Router();

// Used to keep login timing similar whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);

const publicUser = (u) => ({
  id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, created_at: u.created_at,
});

router.post('/register', asyncHandler(async (req, res) => {
  const body = parse(z.object({
    name: nameField, email: emailField, phone: phoneField.optional().or(z.literal('').transform(() => undefined)),
    password: passwordField,
  }).strict(), req.body);

  const hash = await bcrypt.hash(body.password, config.bcryptCost);
  try {
    const { rows } = await query(
      `INSERT INTO users (email, name, phone, password_hash) VALUES ($1,$2,$3,$4)
       RETURNING id, email, name, phone, role, token_version, created_at`,
      [body.email, body.name, body.phone ?? null, hash],
    );
    res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  } catch (err) {
    if (err.code === '23505') throw conflict('EMAIL_TAKEN', 'An account with this email already exists.');
    throw err;
  }
}));

router.post('/login', asyncHandler(async (req, res) => {
  const body = parse(z.object({ email: emailField, password: z.string().min(1).max(72) }).strict(), req.body);
  const { rows } = await query('SELECT * FROM users WHERE email = $1', [body.email]);
  const user = rows[0];
  const ok = await bcrypt.compare(body.password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok || !user.is_active) throw unauthorized('Invalid email or password.');
  res.json({ token: signToken(user), user: publicUser(user) });
}));

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/me', requireAuth, asyncHandler(async (req, res) => {
  const body = parse(z.object({
    name: nameField.optional(),
    phone: phoneField.or(z.literal('')).optional(),
  }).strict(), req.body);
  const { rows } = await query(
    `UPDATE users SET name = COALESCE($1, name), phone = CASE WHEN $2::text IS NULL THEN phone WHEN $2 = '' THEN NULL ELSE $2 END
     WHERE id = $3 RETURNING id, email, name, phone, role, created_at`,
    [body.name ?? null, body.phone ?? null, req.user.id],
  );
  res.json({ user: publicUser(rows[0]) });
}));

router.post('/change-password', requireAuth, asyncHandler(async (req, res) => {
  const body = parse(z.object({ current_password: z.string().min(1).max(72), new_password: passwordField }).strict(), req.body);
  const { rows } = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
  if (!(await bcrypt.compare(body.current_password, rows[0].password_hash))) {
    throw unauthorized('Your current password is incorrect.');
  }
  const hash = await bcrypt.hash(body.new_password, config.bcryptCost);
  // Bumping token_version signs out every other session.
  const upd = await query(
    `UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2
     RETURNING id, email, name, phone, role, token_version, created_at`,
    [hash, req.user.id],
  );
  res.json({ token: signToken(upd.rows[0]), user: publicUser(upd.rows[0]) });
}));

export default router;
