import { Router } from 'express';
import {
  checkRolePermission,
  GenerateReportParamsSchema,
  RoleSchema,
  type ReportRecord,
} from '@intentos/shared';
import { getDb } from '../db/connection.js';
import { AppError } from '../middleware/errorHandler.js';
import { queryTransactions, transactionsToCsv } from '../services/failureAnalysis.js';

export const reportsRouter = Router();

interface ReportRow {
  id: string;
  title: string;
  type: ReportRecord['type'];
  date_range: ReportRecord['dateRange'];
  filters_json: string;
  row_count: number;
  total_amount: number;
  csv_content: string;
  created_by_role: ReportRecord['createdByRole'];
  created_at: string;
}

function mapReport(row: ReportRow): ReportRecord {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    dateRange: row.date_range,
    filtersJson: row.filters_json,
    rowCount: row.row_count,
    totalAmount: row.total_amount,
    csvContent: row.csv_content,
    createdByRole: row.created_by_role,
    createdAt: row.created_at,
  };
}

reportsRouter.get('/', (_req, res, next) => {
  try {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM reports ORDER BY created_at DESC LIMIT 50')
      .all() as ReportRow[];
    res.json({ items: rows.map(mapReport) });
  } catch (err) {
    next(err);
  }
});

reportsRouter.post('/', (req, res, next) => {
  try {
    const roleHeader = req.header('x-payflow-role') || 'Analyst';
    const role = RoleSchema.parse(roleHeader);
    const perm = checkRolePermission(role, 'generate_report');
    if (!perm.allowed) {
      throw new AppError(perm.reason, 403, 'FORBIDDEN');
    }

    const parsed = GenerateReportParamsSchema.parse(req.body ?? {});
    const db = getDb();

    const defaultStatus =
      parsed.type === 'failed_payments'
        ? 'failed'
        : parsed.type === 'refund_ledger'
        ? 'refunded'
        : parsed.filters?.status ?? 'all';

    const rows = queryTransactions(db, {
      status: parsed.filters?.status ?? defaultStatus,
      dateRange: parsed.dateRange,
      reason: parsed.filters?.reason,
      method: parsed.filters?.method,
      minAmount: parsed.filters?.minAmount,
      limit: 1000,
    });

    const csvContent = transactionsToCsv(rows);
    const totalAmount = Number(rows.reduce((sum, r) => sum + r.amount, 0).toFixed(2));
    const reportId = `RPT-${Date.now().toString().slice(-6)}`;
    const title =
      parsed.title ||
      `${parsed.type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} (${parsed.dateRange})`;
    const createdAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO reports (
        id, title, type, date_range, filters_json,
        row_count, total_amount, csv_content, created_by_role, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      reportId,
      title,
      parsed.type,
      parsed.dateRange,
      JSON.stringify({ status: defaultStatus, ...parsed.filters }),
      rows.length,
      totalAmount,
      csvContent,
      role,
      createdAt
    );

    const created = db
      .prepare('SELECT * FROM reports WHERE id = ?')
      .get(reportId) as ReportRow;

    res.status(201).json(mapReport(created));
  } catch (err) {
    next(err);
  }
});

reportsRouter.get('/:id/csv', (req, res, next) => {
  try {
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM reports WHERE id = ?')
      .get(req.params.id) as ReportRow | undefined;

    if (!row) {
      throw new AppError(`Report ${req.params.id} not found`, 404, 'NOT_FOUND');
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${row.id.toLowerCase()}.csv"`);
    res.send(row.csv_content);
  } catch (err) {
    next(err);
  }
});
