import { describe, expect, it } from 'vitest';
import { parseIntentRuleBased, stripWrappingQuotes } from '@intentos/shared';

describe('parseIntentRuleBased', () => {
  it('parses Scenario 1: Find why payments failed today', () => {
    const res = parseIntentRuleBased('Find why payments failed today', 'dashboard');
    expect(res.needsClarification).toBe(false);
    expect(res.intent).toBe('explain_payment_failures');
    expect(res.proposedPlan.map((s) => s.action)).toEqual([
      'navigate',
      'set_filter',
      'explain_failure',
    ]);
    expect(res.proposedPlan[1].params).toMatchObject({ status: 'failed', dateRange: 'today' });
  });

  it('parses Scenario 2: Prepare a report of last month failed payments', () => {
    const res = parseIntentRuleBased("Prepare a report of last month's failed payments", 'dashboard');
    expect(res.needsClarification).toBe(false);
    expect(res.intent).toBe('generate_report');
    expect(res.proposedPlan.map((s) => s.action)).toEqual([
      'navigate',
      'set_filter',
      'generate_report',
      'navigate',
    ]);
    expect(res.proposedPlan[2].params).toMatchObject({
      type: 'failed_payments',
      dateRange: 'last_month',
    });
  });

  it('parses Scenario 3: Compare TX-1001, TX-1002 and TX-1003', () => {
    const res = parseIntentRuleBased('Compare transactions TX-1001, TX-1002 and TX-1003');
    expect(res.needsClarification).toBe(false);
    expect(res.proposedPlan).toHaveLength(1);
    expect(res.proposedPlan[0].action).toBe('compare_items');
    expect(res.proposedPlan[0].params).toEqual({ ids: ['TX-1001', 'TX-1002', 'TX-1003'] });
  });

  it('parses Scenario 4: Refund transaction TX-1001', () => {
    const res = parseIntentRuleBased('Refund transaction TX-1001');
    expect(res.needsClarification).toBe(false);
    expect(res.proposedPlan[0]).toMatchObject({
      action: 'refund_transaction',
      params: { id: 'TX-1001' },
    });
  });

  it('returns clarification options for Scenario 5: ambiguous input', () => {
    const res = parseIntentRuleBased('show me the bad ones');
    expect(res.needsClarification).toBe(true);
    expect(res.proposedPlan).toEqual([]);
    expect(res.clarificationOptions?.length).toBeGreaterThanOrEqual(3);
  });

  it('strips wrapping quotes from input before parsing and display', () => {
    expect(stripWrappingQuotes('"Refund transaction TX-1001"')).toBe('Refund transaction TX-1001');
    expect(stripWrappingQuotes("'Find why payments failed today'")).toBe('Find why payments failed today');
    expect(stripWrappingQuotes('“show me the bad ones”')).toBe('show me the bad ones');

    const res = parseIntentRuleBased('"Refund transaction TX-1001"');
    expect(res.originalText).toBe('Refund transaction TX-1001');
    expect(res.proposedPlan[0]).toMatchObject({
      action: 'refund_transaction',
      params: { id: 'TX-1001' },
    });
  });
});
