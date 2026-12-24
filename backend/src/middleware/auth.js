import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, forbidden, unauthorized } from '../errors.js';

export function signToken(user) {
  return jwt.sign({ sub: user.id, tv: user.token_version }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

/**
 * Bearer-token auth. The user row is re-read on every request so that role
 * changes, deactivation and password changes (token_version) take effect at once.
 *
 * Tokens travel in the Authorization header (not cookies) because the frontend
 * (Vercel) and API (Render) are on different sites; that also means classic CSRF
 * does not apply, as browsers never attach the header automatically.
 */
export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.');
  }
  const { rows } = await query(
    'SELECT id, email, name, phone, role, is_active, token_version, created_at FROM users WHERE id = $1',
    [payload.sub],
  );
  const user = rows[0];
  if (!user || !user.is_active || user.token_version !== payload.tv) {
    throw unauthorized('Your session is no longer valid. Please sign in again.');
  }
  req.user = user;
  next();
});

/** Allow only the listed roles (admin is always allowed). */
export const requireRole = (...roles) => [
  requireAuth,
  (req, _res, next) => (req.user.role === 'admin' || roles.includes(req.user.role)
    ? next()
    : next(forbidden('You do not have access to this area.'))),
];

export const requireAdmin = [
  requireAuth,
  (req, _res, next) => (req.user.role === 'admin' ? next() : next(forbidden('Administrator access required.'))),
];
