import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/connection.js';

export const customersRouter = Router();

interface CustomerAggRow {
  id: string;
  name: string;
  email: string;
  company: string;
  tier: 'enterprise' | 'growth' | 'starter';
  country: string;
  created_at: string;
  totalVolume: number;
  transactionCount: number;
  failedCount: number;
}

customersRouter.get('/', (req, res, next) => {
  try {
    const QuerySchema = z.object({
      search: z.string().max(100).optional(),
      tier: z.enum(['all', 'enterprise', 'growth', 'starter']).optional(),
    });
    const parsed = QuerySchema.parse(req.query);
    const db = getDb();

    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (parsed.tier && parsed.tier !== 'all') {
      clauses.push('c.tier = @tier');
      params.tier = parsed.tier;
    }

    if (parsed.search && parsed.search.trim().length > 0) {
      clauses.push('(LOWER(c.name) LIKE @search OR LOWER(c.company) LIKE @search OR LOWER(c.email) LIKE @search)');
      params.search = `%${parsed.search.trim().toLowerCase()}%`;
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';

    const rows = db
      .prepare(`
        SELECT
          c.id,
          c.name,
          c.email,
          c.company,
          c.tier,
          c.country,
          c.created_at,
          ROUND(COALESCE(SUM(t.amount), 0), 2) as totalVolume,
          COUNT(t.id) as transactionCount,
          SUM(CASE WHEN t.status = 'failed' THEN 1 ELSE 0 END) as failedCount
        FROM customers c
        LEFT JOIN transactions t ON t.customer_id = c.id
        ${where}
        GROUP BY c.id
        ORDER BY totalVolume DESC
      `)
      .all(params) as CustomerAggRow[];

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        company: r.company,
        tier: r.tier,
        country: r.country,
        totalVolume: r.totalVolume,
        transactionCount: r.transactionCount,
        failedCount: r.failedCount,
        createdAt: r.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});
