import { Router } from 'express';
import { z } from 'zod';
import {
  checkRolePermission,
  DateRangePresetSchema,
  FailureReasonSchema,
  formatCurrency,
  PaymentMethodSchema,
  RoleSchema,
  TransactionStatusSchema,
} from '@intentos/shared';
import { getDb } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  buildFailureAnalysis,
  mapTransactionRow,
  queryTransactions,
  type TransactionRow,
} from '../services/failureAnalysis.js';

export const transactionsRouter = Router();

const ListQuerySchema = z.object({
  status: z.union([TransactionStatusSchema, z.literal('all')]).optional(),
  dateRange: DateRangePresetSchema.optional(),
  reason: z.union([FailureReasonSchema, z.literal('all')]).optional(),
  method: z.union([PaymentMethodSchema, z.literal('all')]).optional(),
  minAmount: z.coerce.number().nonnegative().optional(),
  search: z.string().max(120).optional(),
  limit: z.coerce.number().int().positive().max(1000).optional(),
});

transactionsRouter.get('/', (req, res, next) => {
  try {
    const parsed = ListQuerySchema.parse(req.query);
    const db = getDb();
    const items = queryTransactions(db, parsed);
    res.json({ items, total: items.length });
  } catch (err) {
    next(err);
  }
});

transactionsRouter.get('/metrics', (_req, res, next) => {
  try {
    const db = getDb();
    const totals = db
      .prepare(`
        SELECT
          COUNT(*) as totalCount,
          SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as successCount,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failedCount,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pendingCount,
          SUM(CASE WHEN status = 'refunded' THEN 1 ELSE 0 END) as refundedCount,
          ROUND(SUM(amount), 2) as totalVolume,
          ROUND(SUM(CASE WHEN status = 'failed' THEN amount ELSE 0 END), 2) as failedVolume,
          ROUND(AVG(gateway_latency_ms), 0) as avgLatencyMs
        FROM transactions
      `)
      .get() as Record<string, number>;

    const dailySeries = db
      .prepare(`
        SELECT
          substr(created_at, 1, 10) as day,
          COUNT(*) as total,
          SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as success,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
          ROUND(SUM(amount), 2) as volume
        FROM transactions
        GROUP BY substr(created_at, 1, 10)
        ORDER BY day DESC
        LIMIT 14
      `)
      .all() as Array<{ day: string; total: number; success: number; failed: number; volume: number }>;

    const reasonBreakdown = db
      .prepare(`
        SELECT
          failure_reason as reason,
          COUNT(*) as count,
          ROUND(SUM(amount), 2) as amount
        FROM transactions
        WHERE status = 'failed' AND failure_reason IS NOT NULL
        GROUP BY failure_reason
        ORDER BY count DESC
      `)
      .all() as Array<{ reason: string; count: number; amount: number }>;

    res.json({
      totals,
      dailySeries: dailySeries.reverse(),
      reasonBreakdown,
    });
  } catch (err) {
    next(err);
  }
});

transactionsRouter.get('/batch', (req, res, next) => {
  try {
    const idsParam = typeof req.query.ids === 'string' ? req.query.ids : '';
    const ids = idsParam
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^TX-\d+$/.test(s))
      .slice(0, 10);

    if (ids.length === 0) {
      res.json({ items: [] });
      return;
    }

    const db = getDb();
    const placeholders = ids.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT * FROM transactions WHERE UPPER(id) IN (${placeholders})`)
      .all(...ids) as TransactionRow[];

    res.json({ items: rows.map(mapTransactionRow) });
  } catch (err) {
    next(err);
  }
});

transactionsRouter.post('/explain-failure', (req, res, next) => {
  try {
    const BodySchema = z.object({
      transactionId: z.string().trim().regex(/^TX-\d+$/i).optional(),
      filter: ListQuerySchema.optional(),
    });
    const parsed = BodySchema.parse(req.body ?? {});
    const db = getDb();
    const analysis = buildFailureAnalysis(db, {
      transactionId: parsed.transactionId,
      filters: parsed.filter,
    });
    res.json(analysis);
  } catch (err) {
    next(err);
  }
});

transactionsRouter.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM transactions WHERE UPPER(id) = UPPER(?)')
      .get(req.params.id) as TransactionRow | undefined;

    if (!row) {
      throw new AppError(`Transaction ${req.params.id} not found`, 404, 'NOT_FOUND');
    }

    res.json(mapTransactionRow(row));
  } catch (err) {
    next(err);
  }
});

transactionsRouter.post('/:id/refund', (req, res, next) => {
  try {
    const roleHeader = req.header('x-payflow-role') || 'Viewer';
    const role = RoleSchema.parse(roleHeader);
    const perm = checkRolePermission(role, 'refund_transaction');

    if (!perm.allowed) {
      throw new AppError(perm.reason, 403, 'FORBIDDEN');
    }

    const BodySchema = z.object({
      reason: z.string().trim().max(200).optional(),
    });
    const body = BodySchema.parse(req.body ?? {});

    const db = getDb();
    const row = db
      .prepare('SELECT * FROM transactions WHERE UPPER(id) = UPPER(?)')
      .get(req.params.id) as TransactionRow | undefined;

    if (!row) {
      throw new AppError(`Transaction ${req.params.id} not found`, 404, 'NOT_FOUND');
    }

    if (row.status === 'refunded') {
      throw new AppError(`Transaction ${row.id} is already refunded`, 409, 'ALREADY_REFUNDED');
    }

    if (row.status !== 'success') {
      throw new AppError(
        `Only successful transactions can be refunded (current status: ${row.status})`,
        409,
        'INVALID_STATUS_FOR_REFUND'
      );
    }

    const refundedAt = new Date().toISOString();
    const refundNote = body.reason ? `Refunded by ${role}: ${body.reason}` : `Refunded by ${role}`;
    db.prepare(
      `UPDATE transactions SET status = 'refunded', refunded_at = ?, notes = ? WHERE id = ?`
    ).run(refundedAt, refundNote, row.id);

    const updated = db
      .prepare('SELECT * FROM transactions WHERE id = ?')
      .get(row.id) as TransactionRow;

    res.json({
      transaction: mapTransactionRow(updated),
      message: `Transaction ${updated.id} (${formatCurrency(updated.amount, true)}) refunded successfully.`,
    });
  } catch (err) {
    next(err);
  }
});
