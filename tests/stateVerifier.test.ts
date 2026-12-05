import { beforeEach, describe, expect, it } from 'vitest';
import { verifyActionPostcondition } from '../client/src/engine/stateVerifier';
import { DEFAULT_FILTERS, useAppStore } from '../client/src/store/useAppStore';
import type { Transaction } from '@intentos/shared';

const SAMPLE_TX: Transaction = {
  id: 'TX-1001',
  customerId: 'CUST-101',
  customerName: 'Aria Patel',
  merchant: 'CloudScale Billing',
  amount: 2450,
  currency: 'USD',
  status: 'failed',
  failureReason: 'BANK_TIMEOUT',
  paymentMethod: 'ach',
  cardLast4: null,
  gatewayLatencyMs: 4200,
  riskScore: 20,
  createdAt: new Date().toISOString(),
  refundedAt: null,
  notes: null,
};

describe('stateVerifier', () => {
  beforeEach(() => {
    useAppStore.setState({
      currentPage: 'dashboard',
      filters: { ...DEFAULT_FILTERS },
      transactions: [],
      compareItems: [],
      compareOpen: false,
      failureAnalysis: null,
      activeTransaction: null,
    });
  });

  it('verifies navigate postcondition against store.currentPage', () => {
    expect(verifyActionPostcondition('navigate', useAppStore.getState(), { page: 'transactions' }).ok).toBe(false);
    useAppStore.getState().setPage('transactions');
    expect(verifyActionPostcondition('navigate', useAppStore.getState(), { page: 'transactions' }).ok).toBe(true);
  });

  it('verifies set_filter postcondition checks both filter state and loaded rows', () => {
    useAppStore.setState({
      filters: { ...DEFAULT_FILTERS, status: 'failed', dateRange: 'today' },
      transactions: [SAMPLE_TX],
    });
    expect(
      verifyActionPostcondition('set_filter', useAppStore.getState(), { status: 'failed', dateRange: 'today' }).ok
    ).toBe(true);

    // Row violates status filter -> postcondition fails
    useAppStore.setState({
      transactions: [{ ...SAMPLE_TX, status: 'success', failureReason: null }],
    });
    expect(
      verifyActionPostcondition('set_filter', useAppStore.getState(), { status: 'failed', dateRange: 'today' }).ok
    ).toBe(false);
  });

  it('verifies compare_items postcondition requires compareOpen and items populated', () => {
    expect(
      verifyActionPostcondition('compare_items', useAppStore.getState(), { ids: ['TX-1001', 'TX-1002'] }).ok
    ).toBe(false);

    useAppStore.getState().setCompareItems([SAMPLE_TX, { ...SAMPLE_TX, id: 'TX-1002' }], true);
    expect(
      verifyActionPostcondition('compare_items', useAppStore.getState(), { ids: ['TX-1001', 'TX-1002'] }).ok
    ).toBe(true);
  });
});
