import 'dotenv/config';
import crypto from 'node:crypto';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

let jwtSecret = env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  if (isProd) {
    throw new Error('JWT_SECRET must be set to a random string of at least 32 characters in production.');
  }
  jwtSecret = crypto.randomBytes(48).toString('hex');
  if (env.NODE_ENV !== 'test') {
    console.warn('[config] JWT_SECRET missing/short: using a temporary secret. Logins reset on restart.');
  }
}

export const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  port: Number(env.PORT) || 4000,
  databaseUrl: env.DATABASE_URL,
  // Render external connections need SSL; internal ones do not.
  databaseSsl: env.DATABASE_SSL === 'true',
  jwtSecret,
  jwtExpiresIn: env.JWT_EXPIRES_IN || '7d',
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean), // tolerate a trailing slash
  bcryptCost: Number(env.BCRYPT_COST) || 12,
  parkTimezone: env.PARK_TIMEZONE || 'Asia/Kolkata',
  rateLimitDisabled: env.RATE_LIMIT_DISABLED === 'true' && !isProd,
  adminEmail: env.ADMIN_EMAIL,
  adminPassword: env.ADMIN_PASSWORD,
};
