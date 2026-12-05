import type {
  AuditRun,
  Customer,
  FailureAnalysis,
  IntentParseResponse,
  PageRoute,
  ReportRecord,
  Role,
  Transaction,
  TransactionFilterState,
} from '@intentos/shared';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '';

export interface DevSimulationFlags {
  forceApiTimeoutOnce: boolean;
  forcePersistentFailure: boolean;
  forceRuleBasedParser: boolean;
}

const simFlags: DevSimulationFlags = {
  forceApiTimeoutOnce: false,
  forcePersistentFailure: false,
  forceRuleBasedParser: false,
};

let currentRoleHeader: Role = 'Admin';

export function setApiRoleHeader(role: Role): void {
  currentRoleHeader = role;
}

export function setDevSimulationFlags(partial: Partial<DevSimulationFlags>): void {
  Object.assign(simFlags, partial);
}

export function getDevSimulationFlags(): DevSimulationFlags {
  return { ...simFlags };
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { skipSimFailure?: boolean } = {}
): Promise<T> {
  const { skipSimFailure, ...fetchOpts } = options;

  if (!skipSimFailure) {
    if (simFlags.forcePersistentFailure) {
      await new Promise((r) => setTimeout(r, 250));
      throw new ApiError('Simulated persistent upstream API outage (503)', 503, 'SIMULATED_OUTAGE');
    }
    if (simFlags.forceApiTimeoutOnce) {
      // Consume the one-shot timeout so the Executor's automatic retry can recover cleanly
      simFlags.forceApiTimeoutOnce = false;
      await new Promise((r) => setTimeout(r, 350));
      throw new ApiError('Simulated API Gateway Timeout (504)', 504, 'SIMULATED_TIMEOUT');
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...fetchOpts,
    headers: {
      'Content-Type': 'application/json',
      'x-payflow-role': currentRoleHeader,
      ...(fetchOpts.headers || {}),
    },
  });

  if (!res.ok) {
    let payload: { error?: string; code?: string } = {};
    try {
      payload = await res.json();
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(
      payload.error || `Request failed with status ${res.status}`,
      res.status,
      payload.code || 'HTTP_ERROR'
    );
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{
      ok: boolean;
      llmConfigured: boolean;
      counts: { transactions: number; customers: number };
    }>('/api/health', { skipSimFailure: true }),

  getTransactions: (filters: Partial<TransactionFilterState> & { limit?: number } = {}) => {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'all') params.set('status', filters.status);
    if (filters.dateRange && filters.dateRange !== 'all') params.set('dateRange', filters.dateRange);
    if (filters.reason && filters.reason !== 'all') params.set('reason', filters.reason);
    if (filters.method && filters.method !== 'all') params.set('method', filters.method);
    if (typeof filters.minAmount === 'number') params.set('minAmount', String(filters.minAmount));
    if (filters.searchQuery) params.set('search', filters.searchQuery);
    if (filters.limit) params.set('limit', String(filters.limit));
    const qs = params.toString();
    return request<{ items: Transaction[]; total: number }>(
      `/api/transactions${qs ? `?${qs}` : ''}`
    );
  },

  getTransactionMetrics: () =>
    request<{
      totals: {
        totalCount: number;
        successCount: number;
        failedCount: number;
        pendingCount: number;
        refundedCount: number;
        totalVolume: number;
        failedVolume: number;
        avgLatencyMs: number;
      };
      dailySeries: Array<{
        day: string;
        total: number;
        success: number;
        failed: number;
        volume: number;
      }>;
      reasonBreakdown: Array<{ reason: string; count: number; amount: number }>;
    }>('/api/transactions/metrics'),

  getTransactionById: (id: string) =>
    request<Transaction>(`/api/transactions/${encodeURIComponent(id)}`),

  getTransactionsBatch: (ids: string[]) =>
    request<{ items: Transaction[] }>(
      `/api/transactions/batch?ids=${encodeURIComponent(ids.join(','))}`
    ),

  explainFailure: (body: { transactionId?: string; filter?: Partial<TransactionFilterState> }) =>
    request<FailureAnalysis>('/api/transactions/explain-failure', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  refundTransaction: (id: string, reason?: string) =>
    request<{ transaction: Transaction; message: string }>(
      `/api/transactions/${encodeURIComponent(id)}/refund`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  getCustomers: (params: { search?: string; tier?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.tier && params.tier !== 'all') qs.set('tier', params.tier);
    const s = qs.toString();
    return request<{ items: Customer[] }>(`/api/customers${s ? `?${s}` : ''}`);
  },

  getReports: () => request<{ items: ReportRecord[] }>('/api/reports'),

  createReport: (body: {
    type: ReportRecord['type'];
    dateRange: ReportRecord['dateRange'];
    filters?: Partial<TransactionFilterState>;
    title?: string;
  }) =>
    request<ReportRecord>('/api/reports', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getReportCsvUrl: (id: string) => `${API_BASE}/api/reports/${encodeURIComponent(id)}/csv`,

  getAuditRuns: (params: { search?: string; outcome?: string; role?: string; dateRange?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.outcome && params.outcome !== 'all') qs.set('outcome', params.outcome);
    if (params.role && params.role !== 'all') qs.set('role', params.role);
    if (params.dateRange && params.dateRange !== 'all') qs.set('dateRange', params.dateRange);
    const s = qs.toString();
    return request<{ items: AuditRun[] }>(`/api/audit${s ? `?${s}` : ''}`, {
      skipSimFailure: true,
    });
  },

  createAuditRun: (run: AuditRun) =>
    request<AuditRun>('/api/audit', {
      method: 'POST',
      body: JSON.stringify(run),
      skipSimFailure: true,
    }),

  parseIntent: (body: { text: string; currentPage?: PageRoute; forceFallback?: boolean }) =>
    request<IntentParseResponse>('/api/intent/parse', {
      method: 'POST',
      skipSimFailure: true,
      body: JSON.stringify({
        ...body,
        forceFallback: body.forceFallback ?? simFlags.forceRuleBasedParser,
      }),
    }),
};
