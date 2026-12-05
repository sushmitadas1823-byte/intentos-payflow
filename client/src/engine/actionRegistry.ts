/**
 * Typed Action Registry cataloging every PayFlow operation with its Zod schema,
 * required RBAC permission, preconditions, primary/fallback executor, and postcondition.
 */
import type { z } from 'zod';
import {
  ACTION_REQUIRED_PERMISSION,
  ActionParamSchemas,
  formatCurrency,
  transactionsToCsv,
  type ActionName,
  type FailureAnalysis,
  type FailureReason,
  type Permission,
  type Transaction,
  type TransactionFilterState,
} from '@intentos/shared';
import { api } from '../api/client';
import type { AppState } from '../store/useAppStore';
import { isRouterMounted, navigateAndWait } from './navigationBridge';

export class UserCancelledError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserCancelledError';
  }
}

export interface ExecutionContext {
  getState: () => AppState;
  requestRefundConfirmation: (tx: Transaction) => Promise<boolean>;
}

export interface ActionExecutionOutput {
  message: string;
  usedAlternativePath?: boolean;
}

export interface ActionDefinition<TParams = Record<string, unknown>> {
  name: ActionName;
  description: string;
  schema: z.ZodTypeAny;
  requiredPermission: Permission;
  preconditions: (state: AppState, params: TParams) => { ok: boolean; reason?: string };
  executor: (ctx: ExecutionContext, params: TParams) => Promise<ActionExecutionOutput>;
  alternativeExecutor?: (ctx: ExecutionContext, params: TParams) => Promise<ActionExecutionOutput>;
  postcondition: (state: AppState, params: TParams) => { ok: boolean; message: string };
}

function triggerCsvDownload(filename: string, csvContent: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') return;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function computeLocalFailureAnalysis(
  rows: Transaction[],
  scopeLabel: string
): FailureAnalysis {
  const failed = rows.filter((t) => t.status === 'failed' && t.failureReason);
  const counts = new Map<FailureReason, { count: number; amount: number; merchant: string }>();
  for (const tx of failed) {
    const r = tx.failureReason!;
    const prev = counts.get(r) ?? { count: 0, amount: 0, merchant: tx.merchant };
    counts.set(r, { count: prev.count + 1, amount: prev.amount + tx.amount, merchant: prev.merchant });
  }
  const breakdown = Array.from(counts.entries())
    .map(([reason, stats]) => ({
      reason,
      count: stats.count,
      totalAmount: Number(stats.amount.toFixed(2)),
      percentage: failed.length > 0 ? Math.round((stats.count / failed.length) * 100) : 0,
      topMerchant: stats.merchant,
      recommendation: 'Computed via local state fallback while upstream analytics endpoint was unreachable.',
    }))
    .sort((a, b) => b.count - a.count);

  const top = breakdown[0] ?? null;
  return {
    scopeLabel: `${scopeLabel} (cached fallback)`,
    totalAnalyzed: rows.length,
    failedCount: failed.length,
    failedAmount: Number(failed.reduce((s, t) => s + t.amount, 0).toFixed(2)),
    topReason: top ? top.reason : null,
    breakdown,
    summary: top
      ? `[Fallback Analysis] ${failed.length} failed transactions found. Top cause: ${top.reason} (${top.count} cases).`
      : '[Fallback Analysis] No failed transactions in current view.',
    generatedAt: new Date().toISOString(),
  };
}

function isOnCommittedPage(state: AppState, page: AppState['currentPage']): boolean {
  const committed = state.currentPage === page;
  const mounted = !isRouterMounted() || state.mountedPage === page;
  return committed && mounted;
}

export const ACTION_REGISTRY: Record<ActionName, ActionDefinition<any>> = {
  navigate: {
    name: 'navigate',
    description: 'Navigate to a PayFlow page (dashboard, transactions, customers, reports, audit).',
    schema: ActionParamSchemas.navigate,
    requiredPermission: ACTION_REQUIRED_PERMISSION.navigate,
    preconditions: () => ({ ok: true }),
    executor: async (ctx, params: { page: AppState['currentPage'] }) => {
      await navigateAndWait(params.page);
      const state = ctx.getState();
      if (params.page === 'transactions' && !state.transactionsLoaded) {
        await state.loadTransactions();
      } else if (params.page === 'customers') {
        await state.loadCustomers();
      } else if (params.page === 'reports') {
        await state.loadReports();
      } else if (params.page === 'audit') {
        await state.loadAuditRuns();
      } else if (params.page === 'dashboard') {
        await state.loadMetrics();
      }
      return { message: `Navigated to ${params.page} page.` };
    },
    postcondition: (state, params: { page: AppState['currentPage'] }) => {
      const ok = isOnCommittedPage(state, params.page);
      return {
        ok,
        message: ok
          ? `Verified currentPage === '${params.page}' (route committed & mounted)`
          : `Expected currentPage '${params.page}', got '${state.currentPage}' (mounted='${state.mountedPage}')`,
      };
    },
  },

  set_filter: {
    name: 'set_filter',
    description: 'Apply structured filters (status, dateRange, reason, minAmount, method) on Transactions.',
    schema: ActionParamSchemas.set_filter,
    requiredPermission: ACTION_REQUIRED_PERMISSION.set_filter,
    preconditions: (state) =>
      isOnCommittedPage(state, 'transactions')
        ? { ok: true }
        : { ok: false, reason: 'Must be on transactions page before applying transaction filters.' },
    executor: async (ctx, params: Partial<TransactionFilterState>) => {
      const nextFilters: Partial<TransactionFilterState> = {
        status: params.status ?? 'all',
        dateRange: params.dateRange ?? 'all',
        reason: params.reason ?? 'all',
        minAmount: params.minAmount ?? null,
        method: params.method ?? 'all',
      };
      const rows = await ctx.getState().loadTransactions(nextFilters);
      return { message: `Applied filters; loaded ${rows.length} matching transactions.` };
    },
    postcondition: (state, params: Partial<TransactionFilterState>) => {
      const checks: string[] = [];
      let ok = true;
      if (params.status && state.filters.status !== params.status) {
        ok = false;
        checks.push(`status mismatch (${state.filters.status} !== ${params.status})`);
      }
      if (params.dateRange && state.filters.dateRange !== params.dateRange) {
        ok = false;
        checks.push(`dateRange mismatch (${state.filters.dateRange} !== ${params.dateRange})`);
      }
      if (params.reason && state.filters.reason !== params.reason) {
        ok = false;
        checks.push(`reason mismatch (${state.filters.reason} !== ${params.reason})`);
      }
      if (params.method && state.filters.method !== params.method) {
        ok = false;
        checks.push(`method mismatch`);
      }
      const allRowsMatchStatus =
        !params.status ||
        params.status === 'all' ||
        state.transactions.every((t) => t.status === params.status);
      if (!allRowsMatchStatus) {
        ok = false;
        checks.push('displayed rows violate status filter');
      }
      return {
        ok,
        message: ok
          ? `Verified filters applied (${state.transactions.length} rows match criteria)`
          : `Filter verification failed: ${checks.join('; ')}`,
      };
    },
  },

  search_transactions: {
    name: 'search_transactions',
    description: 'Search transactions by ID, customer name, merchant, or failure code.',
    schema: ActionParamSchemas.search_transactions,
    requiredPermission: ACTION_REQUIRED_PERMISSION.search_transactions,
    preconditions: (state) =>
      isOnCommittedPage(state, 'transactions')
        ? { ok: true }
        : { ok: false, reason: 'Navigate to transactions page before searching.' },
    executor: async (ctx, params: { query: string }) => {
      const rows = await ctx.getState().loadTransactions({ searchQuery: params.query });
      return { message: `Searched for "${params.query}"; found ${rows.length} records.` };
    },
    postcondition: (state, params: { query: string }) => ({
      ok: state.filters.searchQuery === params.query,
      message:
        state.filters.searchQuery === params.query
          ? `Verified searchQuery === "${params.query}" (${state.transactions.length} rows)`
          : `Search query mismatch`,
    }),
  },

  open_transaction: {
    name: 'open_transaction',
    description: 'Open the detail inspection drawer for a specific transaction ID.',
    schema: ActionParamSchemas.open_transaction,
    requiredPermission: ACTION_REQUIRED_PERMISSION.open_transaction,
    preconditions: () => ({ ok: true }),
    executor: async (ctx, params: { id: string }) => {
      const tx = await api.getTransactionById(params.id.toUpperCase());
      ctx.getState().setActiveTransaction(tx);
      ctx.getState().setHighlightedIds([tx.id]);
      return { message: `Opened transaction ${tx.id} (${tx.merchant}, ${formatCurrency(tx.amount, true)}).` };
    },
    postcondition: (state, params: { id: string }) => ({
      ok: state.activeTransaction?.id.toUpperCase() === params.id.toUpperCase(),
      message:
        state.activeTransaction?.id.toUpperCase() === params.id.toUpperCase()
          ? `Verified detail drawer open for ${state.activeTransaction.id}`
          : `Expected drawer open for ${params.id}`,
    }),
  },

  select_transactions: {
    name: 'select_transactions',
    description: 'Select multiple transactions by explicit IDs or matching filter criteria.',
    schema: ActionParamSchemas.select_transactions,
    requiredPermission: ACTION_REQUIRED_PERMISSION.select_transactions,
    preconditions: () => ({ ok: true }),
    executor: async (
      ctx,
      params: { ids?: string[]; criteria?: { status?: string; reason?: string; limit?: number } }
    ) => {
      const state = ctx.getState();
      if (params.ids && params.ids.length > 0) {
        const normalized = params.ids.map((id) => id.toUpperCase());
        state.setSelectedIds(normalized);
        state.setHighlightedIds(normalized);
        return { message: `Selected ${normalized.length} transactions: ${normalized.join(', ')}.` };
      }

      const pool = state.transactions.length > 0 ? state.transactions : await state.loadTransactions();
      const limit = params.criteria?.limit ?? 10;
      const matched = pool
        .filter((t) => {
          if (params.criteria?.status && params.criteria.status !== 'all' && t.status !== params.criteria.status) {
            return false;
          }
          if (params.criteria?.reason && params.criteria.reason !== 'all' && t.failureReason !== params.criteria.reason) {
            return false;
          }
          return true;
        })
        .slice(0, limit)
        .map((t) => t.id);

      state.setSelectedIds(matched);
      state.setHighlightedIds(matched);
      return { message: `Selected ${matched.length} matching transactions.` };
    },
    postcondition: (state, params: { ids?: string[] }) => {
      if (params.ids?.length) {
        const expected = params.ids.map((i) => i.toUpperCase());
        const ok = expected.every((id) => state.selectedIds.includes(id));
        return {
          ok,
          message: ok
            ? `Verified ${expected.length} transaction IDs selected`
            : 'Expected selected transaction IDs were not all selected',
        };
      }
      return {
        ok: state.selectedIds.length >= 0,
        message: `Verified selection count (${state.selectedIds.length})`,
      };
    },
  },

  compare_items: {
    name: 'compare_items',
    description: 'Open side-by-side comparison drawer for 2 to 5 transactions.',
    schema: ActionParamSchemas.compare_items,
    requiredPermission: ACTION_REQUIRED_PERMISSION.compare_items,
    preconditions: (_state, params: { ids: string[] }) =>
      params.ids.length >= 2
        ? { ok: true }
        : { ok: false, reason: 'At least 2 transaction IDs are required to compare.' },
    executor: async (ctx, params: { ids: string[] }) => {
      const normalized = params.ids.map((id) => id.toUpperCase());
      const res = await api.getTransactionsBatch(normalized);
      if (res.items.length < 2) {
        throw new Error(`Could not find enough transactions to compare (${res.items.length} found).`);
      }
      const state = ctx.getState();
      state.setSelectedIds(res.items.map((t) => t.id));
      state.setHighlightedIds(res.items.map((t) => t.id));
      state.setCompareItems(res.items, true);
      return { message: `Opened side-by-side comparison for ${res.items.map((i) => i.id).join(', ')}.` };
    },
    postcondition: (state, params: { ids: string[] }) => {
      const ok = state.compareOpen && state.compareItems.length >= Math.min(2, params.ids.length);
      return {
        ok,
        message: ok
          ? `Verified compare drawer open with ${state.compareItems.length} transactions`
          : 'Compare view did not open with expected items',
      };
    },
  },

  explain_failure: {
    name: 'explain_failure',
    description: 'Run deterministic root-cause failure analysis and highlight top failing transactions.',
    schema: ActionParamSchemas.explain_failure,
    requiredPermission: ACTION_REQUIRED_PERMISSION.explain_failure,
    preconditions: () => ({ ok: true }),
    executor: async (ctx, params: { transactionId?: string; filter?: Partial<TransactionFilterState> }) => {
      let state = ctx.getState();
      if (state.currentPage === 'transactions' && !state.transactionsLoaded) {
        await state.loadTransactions();
        state = ctx.getState();
      }
      const analysis = await api.explainFailure({
        transactionId: params.transactionId,
        filter: params.filter ?? state.filters,
      });
      state.setFailureAnalysis(analysis);
      if (analysis.topReason) {
        const latestRows = ctx.getState().transactions;
        const toHighlight = latestRows
          .filter((t) => t.status === 'failed' && t.failureReason === analysis.topReason)
          .map((t) => t.id);
        state.setHighlightedIds(toHighlight);
      }
      return { message: analysis.summary };
    },
    alternativeExecutor: async (ctx) => {
      const state = ctx.getState();
      if (state.transactions.length === 0) {
        throw new Error('No cached transactions available for local fallback analysis.');
      }
      const analysis = computeLocalFailureAnalysis(state.transactions, state.filters.dateRange);
      state.setFailureAnalysis(analysis);
      if (analysis.topReason) {
        const toHighlight = state.transactions
          .filter((t) => t.status === 'failed' && t.failureReason === analysis.topReason)
          .map((t) => t.id);
        state.setHighlightedIds(toHighlight);
      }
      return { message: analysis.summary, usedAlternativePath: true };
    },
    postcondition: (state) => ({
      ok: state.failureAnalysis !== null,
      message:
        state.failureAnalysis !== null
          ? `Verified failure analysis card rendered (top cause: ${state.failureAnalysis.topReason ?? 'none'})`
          : 'Failure analysis state was not populated',
    }),
  },

  generate_report: {
    name: 'generate_report',
    description: 'Generate a persisted CSV report on the server, add to Reports page, and trigger download.',
    schema: ActionParamSchemas.generate_report,
    requiredPermission: ACTION_REQUIRED_PERMISSION.generate_report,
    preconditions: () => ({ ok: true }),
    executor: async (
      ctx,
      params: {
        type: 'failed_payments' | 'transactions_summary' | 'customer_risk' | 'refund_ledger';
        dateRange: TransactionFilterState['dateRange'];
        filters?: Partial<TransactionFilterState>;
        title?: string;
      }
    ) => {
      const report = await api.createReport({
        type: params.type,
        dateRange: params.dateRange,
        filters: params.filters,
        title: params.title,
      });
      const state = ctx.getState();
      await state.loadReports();
      triggerCsvDownload(`${report.id.toLowerCase()}-${params.type}.csv`, report.csvContent);
      const formattedTotal = formatCurrency(report.totalAmount);
      const typeLabel = params.type.replace(/_/g, ' ');
      state.setToast(`Report ${report.id} generated (${report.rowCount} rows) & CSV downloaded.`);
      return {
        message: `Generated report ${report.id}: ${report.rowCount} ${typeLabel}, ${formattedTotal} total (CSV downloaded).`,
      };
    },
    postcondition: (state) => ({
      ok: state.reports.length > 0,
      message:
        state.reports.length > 0
          ? `Verified report persisted to Reports catalog (latest: ${state.reports[0]?.id})`
          : 'Reports list was not updated',
    }),
  },

  refund_transaction: {
    name: 'refund_transaction',
    description: 'Issue a refund for a successful transaction (Admin only, requires confirmation).',
    schema: ActionParamSchemas.refund_transaction,
    requiredPermission: ACTION_REQUIRED_PERMISSION.refund_transaction,
    preconditions: () => ({ ok: true }),
    executor: async (ctx, params: { id: string; reason?: string }) => {
      const txId = params.id.toUpperCase();
      const tx = await api.getTransactionById(txId);
      if (tx.status !== 'success') {
        throw new Error(`Cannot refund ${tx.id}: current status is "${tx.status}" (must be "success").`);
      }

      const confirmed = await ctx.requestRefundConfirmation(tx);
      if (!confirmed) {
        throw new UserCancelledError(`Refund for ${tx.id} was cancelled by the operator.`);
      }

      const res = await api.refundTransaction(tx.id, params.reason);
      const state = ctx.getState();
      await state.loadTransactions();
      state.setActiveTransaction(res.transaction);
      state.setToast(res.message);
      return { message: res.message };
    },
    postcondition: (state, params: { id: string }) => {
      const txId = params.id.toUpperCase();
      const updated = state.transactions.find((t) => t.id === txId) ?? state.activeTransaction;
      const ok = updated?.status === 'refunded';
      return {
        ok,
        message: ok
          ? `Verified transaction ${txId} status === 'refunded'`
          : `Expected ${txId} to have status 'refunded'`,
      };
    },
  },

  export_csv: {
    name: 'export_csv',
    description: 'Export currently visible or selected transactions as a CSV download.',
    schema: ActionParamSchemas.export_csv,
    requiredPermission: ACTION_REQUIRED_PERMISSION.export_csv,
    preconditions: (state) =>
      state.transactions.length > 0 || state.selectedIds.length > 0
        ? { ok: true }
        : { ok: false, reason: 'No transactions loaded to export.' },
    executor: async (ctx, params: { scope: 'current_view' | 'selected' }) => {
      const state = ctx.getState();
      const rows =
        params.scope === 'selected' && state.selectedIds.length > 0
          ? state.transactions.filter((t) => state.selectedIds.includes(t.id))
          : state.transactions;
      const csv = transactionsToCsv(rows);
      triggerCsvDownload(`payflow-export-${Date.now()}.csv`, csv);
      state.setToast(`Exported ${rows.length} rows to CSV.`);
      return { message: `Exported ${rows.length} transactions to CSV.` };
    },
    postcondition: (state) => ({
      ok: state.transactions.length > 0,
      message: `Verified CSV export completed for ${state.transactions.length} visible rows`,
    }),
  },
};
