import { Router } from 'express';
import { z } from 'zod';
import { CreateAuditRunRequestSchema, DateRangePresetSchema, RoleSchema, type AuditRun } from '@intentos/shared';
import { getDb } from '../db/connection.js';
import { getDateBounds } from '../services/failureAnalysis.js';

export const auditRouter = Router();

interface AuditRow {
  id: string;
  timestamp: string;
  user_name: string;
  role: AuditRun['role'];
  original_text: string;
  intent: string;
  source: AuditRun['source'];
  confidence: number;
  plan_json: string;
  steps_json: string;
  outcome: AuditRun['outcome'];
  duration_ms: number;
  summary: string;
}

function mapAuditRow(row: AuditRow): AuditRun {
  return {
    id: row.id,
    timestamp: row.timestamp,
    user: row.user_name,
    role: row.role,
    originalText: row.original_text,
    intent: row.intent,
    source: row.source,
    confidence: row.confidence,
    plan: JSON.parse(row.plan_json),
    steps: JSON.parse(row.steps_json),
    outcome: row.outcome,
    durationMs: row.duration_ms,
    summary: row.summary,
  };
}

auditRouter.get('/', (req, res, next) => {
  try {
    const QuerySchema = z.object({
      search: z.string().max(120).optional(),
      outcome: z
        .enum([
          'all',
          'completed',
          'blocked',
          'failed_rolled_back',
          'clarification_required',
          'cancelled',
        ])
        .optional(),
      role: z.union([RoleSchema, z.literal('all')]).optional(),
      dateRange: DateRangePresetSchema.optional(),
    });
    const parsed = QuerySchema.parse(req.query);
    const db = getDb();

    const clauses: string[] = [];
    const params: Record<string, unknown> = {};

    if (parsed.outcome && parsed.outcome !== 'all') {
      clauses.push('outcome = @outcome');
      params.outcome = parsed.outcome;
    }
    if (parsed.role && parsed.role !== 'all') {
      clauses.push('role = @role');
      params.role = parsed.role;
    }
    if (parsed.dateRange && parsed.dateRange !== 'all') {
      const { startIso, endIso } = getDateBounds(parsed.dateRange);
      if (startIso) {
        clauses.push('timestamp >= @startIso');
        params.startIso = startIso;
      }
      if (endIso) {
        clauses.push('timestamp <= @endIso');
        params.endIso = endIso;
      }
    }
    if (parsed.search && parsed.search.trim().length > 0) {
      clauses.push('(LOWER(original_text) LIKE @search OR LOWER(intent) LIKE @search OR LOWER(summary) LIKE @search)');
      params.search = `%${parsed.search.trim().toLowerCase()}%`;
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM audit_runs ${where} ORDER BY timestamp DESC LIMIT 100`)
      .all(params) as AuditRow[];

    res.json({ items: rows.map(mapAuditRow) });
  } catch (err) {
    next(err);
  }
});

auditRouter.post('/', (req, res, next) => {
  try {
    const parsed = CreateAuditRunRequestSchema.parse(req.body);
    const db = getDb();

    db.prepare(`
      INSERT OR REPLACE INTO audit_runs (
        id, timestamp, user_name, role, original_text, intent,
        source, confidence, plan_json, steps_json, outcome, duration_ms, summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsed.id,
      parsed.timestamp,
      parsed.user,
      parsed.role,
      parsed.originalText,
      parsed.intent,
      parsed.source,
      parsed.confidence,
      JSON.stringify(parsed.plan),
      JSON.stringify(parsed.steps),
      parsed.outcome,
      Math.round(parsed.durationMs),
      parsed.summary
    );

    const saved = db
      .prepare('SELECT * FROM audit_runs WHERE id = ?')
      .get(parsed.id) as AuditRow;

    res.status(201).json(mapAuditRow(saved));
  } catch (err) {
    next(err);
  }
});
