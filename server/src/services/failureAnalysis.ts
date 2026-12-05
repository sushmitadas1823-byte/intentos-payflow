/**
 * Deterministic SQL query builder, CSV serializer, and root-cause failure
 * analytics engine backed by SQLite transaction records.
 */
import type Database from 'better-sqlite3';
import {
  formatCurrency,
  transactionsToCsv,
  type DateRangePreset,
  type FailureAnalysis,
  type FailureBreakdownItem,
  type FailureReason,
  type PaymentMethod,
  type Transaction,
  type TransactionStatus,
} from '@intentos/shared';

export { transactionsToCsv };

export interface TransactionRow {
  id: string;
  customer_id: string;
  customer_name: string;
  merchant: string;
  amount: number;
  currency: string;
  status: TransactionStatus;
  failure_reason: FailureReason | null;
  payment_method: PaymentMethod;
  card_last4: string | null;
  gateway_latency_ms: number;
  risk_score: number;
  created_at: string;
  refunded_at: string | null;
  notes: string | null;
}

export function mapTransactionRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    merchant: row.merchant,
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    failureReason: row.failure_reason,
    paymentMethod: row.payment_method,
    cardLast4: row.card_last4,
    gatewayLatencyMs: row.gateway_latency_ms,
    riskScore: row.risk_score,
    createdAt: row.created_at,
    refundedAt: row.refunded_at,
    notes: row.notes,
  };
}

export function getDateBounds(dateRange: DateRangePreset, referenceDate = new Date()): { startIso?: string; endIso?: string } {
  const now = referenceDate;
  if (dateRange === 'all') return {};

  if (dateRange === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return { startIso: start.toISOString(), endIso: now.toISOString() };
  }

  if (dateRange === '7d') {
    return { startIso: new Date(now.getTime() - 7 * 86400000).toISOString(), endIso: now.toISOString() };
  }

  if (dateRange === '30d') {
    return { startIso: new Date(now.getTime() - 30 * 86400000).toISOString(), endIso: now.toISOString() };
  }

  if (dateRange === '90d') {
    return { startIso: new Date(now.getTime() - 90 * 86400000).toISOString(), endIso: now.toISOString() };
  }

  if (dateRange === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }

  return {};
}

export interface TransactionQueryFilters {
  status?: TransactionStatus | 'all';
  dateRange?: DateRangePreset;
  reason?: FailureReason | 'all';
  minAmount?: number | null;
  method?: PaymentMethod | 'all';
  search?: string;
  limit?: number;
}

export function queryTransactions(db: Database.Database, filters: TransactionQueryFilters): Transaction[] {
  const clauses: string[] = [];
  const params: Record<string, unknown> = {};

  if (filters.status && filters.status !== 'all') {
    clauses.push('status = @status');
    params.status = filters.status;
  }

  if (filters.reason && filters.reason !== 'all') {
    clauses.push('failure_reason = @reason');
    params.reason = filters.reason;
  }

  if (filters.method && filters.method !== 'all') {
    clauses.push('payment_method = @method');
    params.method = filters.method;
  }

  if (typeof filters.minAmount === 'number' && !Number.isNaN(filters.minAmount)) {
    clauses.push('amount >= @minAmount');
    params.minAmount = filters.minAmount;
  }

  if (filters.dateRange && filters.dateRange !== 'all') {
    const { startIso, endIso } = getDateBounds(filters.dateRange);
    if (startIso) {
      clauses.push('created_at >= @startIso');
      params.startIso = startIso;
    }
    if (endIso) {
      clauses.push('created_at <= @endIso');
      params.endIso = endIso;
    }
  }

  if (filters.search && filters.search.trim().length > 0) {
    clauses.push(
      '(LOWER(id) LIKE @search OR LOWER(customer_name) LIKE @search OR LOWER(merchant) LIKE @search OR LOWER(COALESCE(failure_reason, \'\')) LIKE @search)'
    );
    params.search = `%${filters.search.trim().toLowerCase()}%`;
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters.limit ?? 200, 1), 1000);
  params.limit = limit;

  const rows = db
    .prepare(`SELECT * FROM transactions ${where} ORDER BY created_at DESC LIMIT @limit`)
    .all(params) as TransactionRow[];

  return rows.map(mapTransactionRow);
}

const REASON_RECOMMENDATIONS: Record<FailureReason, string> = {
  BANK_TIMEOUT: 'Switch ACH/Wire clearing traffic to secondary settlement rail and alert upstream bank partner.',
  GATEWAY_ERROR: 'Fail over primary processor endpoint to standby region and inspect 5xx webhook logs.',
  INSUFFICIENT_FUNDS: 'Trigger smart retry schedule (+24h) and notify customer to fund backup method.',
  CARD_EXPIRED: 'Send automated card-updater link and enable network tokenization.',
  FRAUD_SUSPECTED: 'Review high-risk velocity rules and request 3DS step-up challenge for flagged ASNs.',
};

export function buildFailureAnalysis(
  db: Database.Database,
  options: { transactionId?: string; filters?: TransactionQueryFilters }
): FailureAnalysis {
  if (options.transactionId) {
    const row = db
      .prepare('SELECT * FROM transactions WHERE UPPER(id) = UPPER(?)')
      .get(options.transactionId) as TransactionRow | undefined;

    if (!row) {
      return {
        scopeLabel: options.transactionId,
        totalAnalyzed: 0,
        failedCount: 0,
        failedAmount: 0,
        topReason: null,
        breakdown: [],
        summary: `Transaction ${options.transactionId} was not found.`,
        generatedAt: new Date().toISOString(),
      };
    }

    const tx = mapTransactionRow(row);
    if (tx.status !== 'failed' || !tx.failureReason) {
      return {
        scopeLabel: tx.id,
        totalAnalyzed: 1,
        failedCount: 0,
        failedAmount: 0,
        topReason: null,
        breakdown: [],
        summary: `${tx.id} (${tx.merchant}, ${formatCurrency(tx.amount, true)}) has status "${tx.status}" with no payment failure.`,
        generatedAt: new Date().toISOString(),
      };
    }

    return {
      scopeLabel: tx.id,
      totalAnalyzed: 1,
      failedCount: 1,
      failedAmount: tx.amount,
      topReason: tx.failureReason,
      breakdown: [
        {
          reason: tx.failureReason,
          count: 1,
          totalAmount: tx.amount,
          percentage: 100,
          topMerchant: tx.merchant,
          recommendation: REASON_RECOMMENDATIONS[tx.failureReason],
        },
      ],
      summary: `${tx.id} failed due to ${tx.failureReason} on ${tx.paymentMethod.toUpperCase()} (${formatCurrency(tx.amount, true)}, latency ${tx.gatewayLatencyMs}ms, risk score ${tx.riskScore}). ${tx.notes ?? ''}`.trim(),
      generatedAt: new Date().toISOString(),
    };
  }

  const allInScope = queryTransactions(db, {
    ...options.filters,
    status: 'all',
    limit: 1000,
  });

  const failedRows = allInScope.filter((t) => t.status === 'failed' && t.failureReason);
  const grouped = new Map<
    FailureReason,
    { count: number; totalAmount: number; merchants: Map<string, number> }
  >();

  for (const tx of failedRows) {
    const reason = tx.failureReason!;
    const current = grouped.get(reason) ?? {
      count: 0,
      totalAmount: 0,
      merchants: new Map<string, number>(),
    };
    current.count += 1;
    current.totalAmount += tx.amount;
    current.merchants.set(tx.merchant, (current.merchants.get(tx.merchant) ?? 0) + 1);
    grouped.set(reason, current);
  }

  const totalFailed = failedRows.length;
  const failedAmount = Number(
    failedRows.reduce((sum, tx) => sum + tx.amount, 0).toFixed(2)
  );

  const breakdown: FailureBreakdownItem[] = Array.from(grouped.entries())
    .map(([reason, stats]) => {
      let topMerchant = 'N/A';
      let maxCount = -1;
      for (const [m, c] of stats.merchants.entries()) {
        if (c > maxCount) {
          maxCount = c;
          topMerchant = m;
        }
      }
      return {
        reason,
        count: stats.count,
        totalAmount: Number(stats.totalAmount.toFixed(2)),
        percentage: totalFailed > 0 ? Math.round((stats.count / totalFailed) * 100) : 0,
        topMerchant,
        recommendation: REASON_RECOMMENDATIONS[reason],
      };
    })
    .sort((a, b) => b.count - a.count);

  const top = breakdown[0] ?? null;
  const dateLabel = options.filters?.dateRange ?? 'all';
  const scopeLabel = `Date range: ${dateLabel}`;

  const summary = top
    ? `Analyzed ${allInScope.length} transactions (${totalFailed} failed, ${formatCurrency(failedAmount)} impacted). Top root cause: ${top.reason} (${top.count} failures, ${top.percentage}% of failures, primarily affecting ${top.topMerchant}).`
    : `No failed transactions found for ${scopeLabel}.`;

  return {
    scopeLabel,
    totalAnalyzed: allInScope.length,
    failedCount: totalFailed,
    failedAmount,
    topReason: top ? top.reason : null,
    breakdown,
    summary,
    generatedAt: new Date().toISOString(),
  };
}
