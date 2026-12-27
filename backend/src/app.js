import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { errorHandler } from './errors.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import bookingRoutes from './routes/bookings.js';
import adminRoutes from './routes/admin.js';
import financeRoutes from './routes/finance.js';
import staffRoutes from './routes/staff.js';
import maintenanceRoutes from './routes/maintenance.js';
import meRoutes from './routes/me.js';
import foodRoutes from './routes/food.js';
import { DEMO_BANNER, DEMO_RECEIPT_LABEL } from './payments.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render terminates TLS in front of the app.

  app.use(helmet({
    // This is a JSON API: lock the CSP down completely.
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // frontend on another origin reads the JSON
  }));

  app.use(cors({
    origin(origin, cb) {
      // Non-browser clients send no Origin; browsers must be on the allow-list.
      if (!origin || config.corsOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  }));

  app.use(express.json({ limit: '20kb' }));

  const limiter = (windowMs, limit) => rateLimit({
    windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    skip: () => config.rateLimitDisabled,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' } },
  });

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', demo_payments_only: true }));
  app.get('/api/demo-notice', (_req, res) => res.json({ banner: DEMO_BANNER, receipt_label: DEMO_RECEIPT_LABEL }));

  app.use('/api', limiter(15 * 60 * 1000, 600));
  app.use('/api/auth/login', limiter(15 * 60 * 1000, 20));
  app.use('/api/auth/register', limiter(60 * 60 * 1000, 20));
  app.use('/api/bookings', limiter(15 * 60 * 1000, 120));
  app.use('/api/food/orders', limiter(15 * 60 * 1000, 120));

  app.use('/api/auth', authRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/admin/finance', financeRoutes);
  app.use('/api/staff', staffRoutes);
  app.use('/api/maintenance', maintenanceRoutes);
  app.use('/api/me', meRoutes);
  app.use('/api/food', foodRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown API route.' } }));
  app.use(errorHandler);
  return app;
}
