/**
 * Express API server entrypoint for PayFlow IntentOS.
 * Configures strict origin CORS, security headers, input sanitization,
 * rate limiting, domain routes, static SPA serving in production, and SQLite auto-seed.
 */
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));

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
    cors((req, cb) => {
      const origin = req.header('Origin');
      if (!origin) {
        cb(null, { origin: true, credentials: false });
        return;
      }
      const normalized = origin.replace(/\/$/, '');
      const host = req.header('Host');
      const isSameHost = Boolean(
        host && (normalized === `https://${host}` || normalized === `http://${host}`)
      );
      if (isSameHost || allowedOrigins.includes(normalized)) {
        cb(null, { origin: true, credentials: false });
        return;
      }
      cb(null, { origin: false, credentials: false });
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

  // Unknown API routes return structured JSON 404 instead of falling through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found', code: 'NOT_FOUND' });
  });

  // Serve built React SPA when running in production (or when client/dist exists)
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  const indexHtmlPath = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(clientDistDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) {
        next();
        return;
      }
      res.sendFile(indexHtmlPath);
    });
  }

  app.use(errorHandler);
  return app;
}

const isMain =
  (process.argv[1] && process.argv[1].endsWith('index.ts')) ||
  process.argv[1]?.endsWith('index.js');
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
