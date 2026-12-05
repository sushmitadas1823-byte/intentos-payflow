import { Router } from 'express';
import { getDb } from '../db/connection.js';

export const healthRouter = Router();

healthRouter.get('/', (_req, res) => {
  const db = getDb();
  const txCount = (db.prepare('SELECT COUNT(*) as count FROM transactions').get() as { count: number }).count;
  const custCount = (db.prepare('SELECT COUNT(*) as count FROM customers').get() as { count: number }).count;
  res.json({
    ok: true,
    service: 'payflow-intentos-api',
    llmConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
    geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.8-flash',
    counts: {
      transactions: txCount,
      customers: custCount,
    },
    timestamp: new Date().toISOString(),
  });
});
