/**
 * Express API server entrypoint for PayFlow IntentOS.
 * Configures strict origin CORS, security headers, input sanitization,
 * rate limiting, domain routes, and automatic SQLite seed on boot.
 */
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { getDb } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { apiRateLimiter } from './middleware/rateLimit.js';
import { sanitizeInputs } from './middleware/sanitize.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { transactionsRouter } from './routes/transactions.js';
import { customersRouter } from './routes/customers.js';
import { reportsRouter } from './routes/reports.js';
import { auditRouter } from './routes/audit.js';
import { intentRouter } from './routes/intent.js';

export function createApp() {
  const app = express();

  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) {
          cb(null, true);
          return;
        }
        const normalized = origin.replace(/\/$/, '');
        if (allowedOrigins.includes(normalized)) {
          cb(null, true);
          return;
        }
        cb(null, false);
      },
      credentials: false,
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(sanitizeInputs);
  app.use('/api', apiRateLimiter);

  app.use('/api/health', healthRouter);
  app.use('/api/transactions', transactionsRouter);
  app.use('/api/customers', customersRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/audit', auditRouter);
  app.use('/api/intent', intentRouter);

  app.use(errorHandler);
  return app;
}

const isMain = process.argv[1] && process.argv[1].endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isMain) {
  const db = getDb();
  const seeded = seedDatabase(db, false);
  const port = Number(process.env.PORT) || 4000;
  const app = createApp();
  app.listen(port, () => {
    console.info(
      `[PayFlow API] Listening on http://localhost:${port} (${seeded.customers} customers, ${seeded.transactions} transactions ready)`
    );
  });
}
