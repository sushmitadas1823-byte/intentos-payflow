import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseIntentRuleBased, type Transaction } from '@intentos/shared';
import { executeWorkflowFromIntent } from '../client/src/engine/workflowExecutor';
import { DEFAULT_FILTERS, useAppStore } from '../client/src/store/useAppStore';
import { api } from '../client/src/api/client';

const TX_FIXTURES: Transaction[] = [
  {
    id: 'TX-1001',
    customerId: 'CUST-101',
    customerName: 'Aria Patel',
    merchant: 'CloudScale Billing',
    amount: 2450,
    currency: 'USD',
    status: 'success',
    failureReason: null,
    paymentMethod: 'card',
    cardLast4: '4242',
    gatewayLatencyMs: 192,
    riskScore: 14,
    createdAt: new Date().toISOString(),
    refundedAt: null,
    notes: null,
  },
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
    notes: 'Clearing timeout',
  },
  {
    id: 'TX-1003',
    customerId: 'CUST-103',
    customerName: 'Maya Rodriguez',
    merchant: 'NovaCart Checkout',
    amount: 1625,
    currency: 'USD',
    status: 'failed',
    failureReason: 'FRAUD_SUSPECTED',
    paymentMethod: 'card',
    cardLast4: '8819',
    gatewayLatencyMs: 310,
    riskScore: 91,
    createdAt: new Date().toISOString(),
    refundedAt: null,
    notes: 'Velocity rule',
  },
];

describe('End-to-End Intent Workflows', () => {
  beforeEach(() => {
    useAppStore.setState({
      currentPage: 'dashboard',
      role: 'Admin',
      filters: { ...DEFAULT_FILTERS },
      transactions: [],
      selectedIds: [],
      highlightedIds: [],
      compareItems: [],
      compareOpen: false,
      failureAnalysis: null,
      activeTransaction: null,
    });
    useAppStore.getState().resetWorkflow();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Scenario 1 + 6: Find why payments failed today with transient timeout retry & recovery', async () => {
    let txCalls = 0;
    vi.spyOn(api, 'getTransactions').mockImplementation(async (filters) => {
      txCalls++;
      if (txCalls === 2) {
        // Fail once during set_filter to verify automatic retry & recovery
        throw new Error('Simulated 504 timeout');
      }
      const failedOnly = filters?.status === 'failed';
      const items = failedOnly ? TX_FIXTURES.filter((t) => t.status === 'failed') : TX_FIXTURES;
      return { items, total: items.length };
    });

    vi.spyOn(api, 'explainFailure').mockResolvedValue({
      scopeLabel: 'Date range: today',
      totalAnalyzed: 3,
      failedCount: 2,
      failedAmount: 6515.5,
      topReason: 'BANK_TIMEOUT',
      breakdown: [
        {
          reason: 'BANK_TIMEOUT',
          count: 1,
          totalAmount: 4890.5,
          percentage: 50,
          topMerchant: 'AeroLogistics Freight',
          recommendation: 'Fail over ACH clearing rail.',
        },
      ],
      summary: 'Top root cause: BANK_TIMEOUT.',
      generatedAt: new Date().toISOString(),
    });

    const parsed = parseIntentRuleBased('Find why payments failed today', 'dashboard');
    const audit = await executeWorkflowFromIntent(parsed, { stepDelayMs: 0, persistAudit: false });

    expect(audit.outcome).toBe('completed');
    expect(audit.steps.every((s) => s.verificationPassed)).toBe(true);
    expect(audit.steps[1].retried).toBe(true);
    expect(useAppStore.getState().currentPage).toBe('transactions');
    expect(useAppStore.getState().filters.status).toBe('failed');
    expect(useAppStore.getState().failureAnalysis?.topReason).toBe('BANK_TIMEOUT');
    expect(useAppStore.getState().highlightedIds).toEqual(['TX-1002']);
  });

  it('Scenario 4: Blocks Viewer from refunding TX-1001 with plain-language explanation', async () => {
    useAppStore.getState().setRole('Viewer');
    const parsed = parseIntentRuleBased('Refund transaction TX-1001', 'transactions');
    const audit = await executeWorkflowFromIntent(parsed, { stepDelayMs: 0, persistAudit: false });

    expect(audit.outcome).toBe('blocked');
    expect(audit.steps[0].status).toBe('blocked');
    expect(audit.steps[0].permissionGranted).toBe(false);
    expect(audit.steps[0].permissionReason).toContain('Admin');
  });

  it('Scenario 3: Compares TX-1001, TX-1002, TX-1003 in compare drawer', async () => {
    vi.spyOn(api, 'getTransactionsBatch').mockResolvedValue({ items: TX_FIXTURES });
    const parsed = parseIntentRuleBased('Compare transactions TX-1001, TX-1002 and TX-1003');
    const audit = await executeWorkflowFromIntent(parsed, { stepDelayMs: 0, persistAudit: false });

    expect(audit.outcome).toBe('completed');
    expect(useAppStore.getState().compareOpen).toBe(true);
    expect(useAppStore.getState().compareItems).toHaveLength(3);
  });

  it('Failure Rollback: Restores previous page & filters when persistent API error occurs', async () => {
    vi.spyOn(api, 'getTransactions').mockRejectedValue(new Error('Persistent 503 outage'));

    useAppStore.getState().setPage('customers');
    const parsed = parseIntentRuleBased('Show failed transactions', 'customers');
    const audit = await executeWorkflowFromIntent(parsed, { stepDelayMs: 0, persistAudit: false });

    expect(audit.outcome).toBe('failed_rolled_back');
    // Snapshot restoration puts the user back on 'customers' instead of stranded on 'transactions'
    expect(useAppStore.getState().currentPage).toBe('customers');
  });

  it('Refund Cancel: Stops immediately without retrying when operator cancels confirmation modal', async () => {
    vi.spyOn(api, 'getTransactionById').mockResolvedValue(TX_FIXTURES[0]);
    const refundSpy = vi.spyOn(api, 'refundTransaction');

    const parsed = parseIntentRuleBased('Refund transaction TX-1001', 'transactions');
    const execPromise = executeWorkflowFromIntent(parsed, { stepDelayMs: 0, persistAudit: false });

    // Wait a microtask for pendingConfirmation to appear, then cancel once
    await new Promise((r) => setTimeout(r, 15));
    const pending = useAppStore.getState().workflow.pendingConfirmation;
    expect(pending).not.toBeNull();
    useAppStore.getState().setWorkflowState({ pendingConfirmation: null });
    pending!.resolve(false);

    const audit = await execPromise;
    expect(audit.outcome).toBe('cancelled');
    expect(audit.steps[0].retried).toBe(false);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it('Scenario 2: Summary reports main generate_report outcome instead of final navigate step', async () => {
    vi.spyOn(api, 'getTransactions').mockResolvedValue({
      items: [TX_FIXTURES[1]],
      total: 1,
    });
    const mockReport = {
      id: 'RPT-9999',
      title: 'Failed Payments (last_month)',
      type: 'failed_payments' as const,
      dateRange: 'last_month' as const,
      filtersJson: '{}',
      rowCount: 35,
      totalAmount: 122423.6,
      csvContent: 'id,amount\nTX-1002,4890.50',
      createdByRole: 'Admin' as const,
      createdAt: new Date().toISOString(),
    };
    vi.spyOn(api, 'createReport').mockResolvedValue(mockReport);
    vi.spyOn(api, 'getReports').mockImplementation(async () => {
      useAppStore.setState({ reports: [mockReport] });
      return { items: [mockReport] };
    });

    const parsed = parseIntentRuleBased("Prepare a report of last month's failed payments", 'dashboard');
    const audit = await executeWorkflowFromIntent(parsed, { stepDelayMs: 0, persistAudit: false });

    expect(audit.outcome).toBe('completed');
    expect(audit.steps.at(-1)?.action).toBe('navigate');
    expect(audit.summary).toBe(
      'Generated report RPT-9999: 35 failed payments, ₹1,22,424 total (CSV downloaded).'
    );
  });
});
