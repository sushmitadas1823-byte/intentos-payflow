/**
 * Regression test reproducing the async Router/Zustand race condition where
 * navigate immediately followed by set_filter failed when route commit and
 * component mount happened asynchronously after navigate() returned.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseIntentRuleBased, type Transaction } from '@intentos/shared';
import { executeWorkflowFromIntent } from '../client/src/engine/workflowExecutor';
import {
  notifyPageMounted,
  notifyRouteCommitted,
  pathToPage,
  registerRouterNavigate,
} from '../client/src/engine/navigationBridge';
import { DEFAULT_FILTERS, useAppStore } from '../client/src/store/useAppStore';
import { api } from '../client/src/api/client';

const SAMPLE_TXS: Transaction[] = [
  {
    id: 'TX-1002',
    customerId: 'CUST-102',
    customerName: 'Liam Chen',
    merchant: 'AeroLogistics Freight',
    amount: 4890.5,
    currency: 'USD',
    status: 'failed',
    failureReason: 'BANK_TIMEOUT',
    paymentMethod: 'ach',
    cardLast4: null,
    gatewayLatencyMs: 5420,
    riskScore: 22,
    createdAt: new Date().toISOString(),
    refundedAt: null,
    notes: 'Clearing bank timeout',
  },
];

describe('Regression: Async Router Navigation -> set_filter -> explain_failure race', () => {
  let unregister: (() => void) | null = null;

  beforeEach(() => {
    // Simulate real React Router async commit + React component mount timing
    unregister = registerRouterNavigate((path) => {
      const target = pathToPage(path);
      if (!target) return;
      setTimeout(() => notifyRouteCommitted(target), 20);
      setTimeout(() => notifyPageMounted(target), 35);
    });

    useAppStore.setState({
      currentPage: 'dashboard',
      mountedPage: 'dashboard',
      role: 'Admin',
      filters: { ...DEFAULT_FILTERS },
      transactions: [],
      transactionsLoaded: false,
      selectedIds: [],
      highlightedIds: [],
      failureAnalysis: null,
    });
    useAppStore.getState().resetWorkflow();

    vi.spyOn(api, 'getTransactions').mockResolvedValue({
      items: SAMPLE_TXS,
      total: SAMPLE_TXS.length,
    });
    vi.spyOn(api, 'explainFailure').mockResolvedValue({
      scopeLabel: 'Date range: today',
      totalAnalyzed: 1,
      failedCount: 1,
      failedAmount: 4890.5,
      topReason: 'BANK_TIMEOUT',
      breakdown: [
        {
          reason: 'BANK_TIMEOUT',
          count: 1,
          totalAmount: 4890.5,
          percentage: 100,
          topMerchant: 'AeroLogistics Freight',
          recommendation: 'Switch ACH rail.',
        },
      ],
      summary: 'Top root cause: BANK_TIMEOUT.',
      generatedAt: new Date().toISOString(),
    });
  });

  afterEach(() => {
    unregister?.();
    unregister = null;
    vi.restoreAllMocks();
  });

  it('completes Scenario 1 deterministically 5 times in a row with zero spurious retries', async () => {
    for (let run = 0; run < 5; run++) {
      // Reset to dashboard before each run
      useAppStore.setState({
        currentPage: 'dashboard',
        mountedPage: 'dashboard',
        filters: { ...DEFAULT_FILTERS },
        transactions: [],
        transactionsLoaded: false,
        highlightedIds: [],
        failureAnalysis: null,
      });

      const parsed = parseIntentRuleBased('Find why payments failed today', 'dashboard');
      const audit = await executeWorkflowFromIntent(parsed, {
        stepDelayMs: 0,
        persistAudit: false,
      });

      expect(audit.outcome).toBe('completed');
      expect(audit.steps).toHaveLength(3);
      expect(audit.steps.map((s) => s.action)).toEqual([
        'navigate',
        'set_filter',
        'explain_failure',
      ]);
      expect(audit.steps.every((s) => s.status === 'verified')).toBe(true);
      expect(audit.steps.every((s) => s.retried === false)).toBe(true);
      expect(useAppStore.getState().currentPage).toBe('transactions');
      expect(useAppStore.getState().mountedPage).toBe('transactions');
      expect(useAppStore.getState().filters.status).toBe('failed');
      expect(useAppStore.getState().filters.dateRange).toBe('today');
      expect(useAppStore.getState().failureAnalysis?.topReason).toBe('BANK_TIMEOUT');
      expect(useAppStore.getState().highlightedIds).toEqual(['TX-1002']);
    }
  });
});
