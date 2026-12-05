import { describe, expect, it } from 'vitest';
import { validateAndOptimizePlan } from '../client/src/engine/workflowPlanner';
import type { PlannedStep } from '@intentos/shared';

describe('workflowPlanner', () => {
  it('skips redundant navigate step when already on the target page', () => {
    const plan: PlannedStep[] = [
      { id: '1', action: 'navigate', params: { page: 'transactions' }, description: 'Go to transactions' },
      { id: '2', action: 'set_filter', params: { status: 'failed', dateRange: 'today' }, description: 'Filter' },
    ];
    const res = validateAndOptimizePlan(plan, 'transactions');
    expect(res.valid).toBe(true);
    expect(res.normalizedPlan).toHaveLength(1);
    expect(res.normalizedPlan[0].action).toBe('set_filter');
  });

  it('auto-prepends navigate(transactions) before set_filter when starting from dashboard', () => {
    const plan: PlannedStep[] = [
      { id: '1', action: 'set_filter', params: { status: 'failed' }, description: 'Filter failed' },
    ];
    const res = validateAndOptimizePlan(plan, 'dashboard');
    expect(res.valid).toBe(true);
    expect(res.normalizedPlan).toHaveLength(2);
    expect(res.normalizedPlan[0].action).toBe('navigate');
    expect(res.normalizedPlan[0].params.page).toBe('transactions');
  });

  it('rejects unknown action names and invalid Zod parameter schemas', () => {
    const invalidIdPlan: PlannedStep[] = [
      { id: '1', action: 'open_transaction', params: { id: 'INVALID' }, description: 'Open bad id' },
    ];
    const res1 = validateAndOptimizePlan(invalidIdPlan, 'dashboard');
    expect(res1.valid).toBe(false);
    expect(res1.errors[0]).toContain('TX-XXXX');

    const badComparePlan: PlannedStep[] = [
      { id: '1', action: 'compare_items', params: { ids: ['TX-1001'] }, description: 'Compare 1' },
    ];
    const res2 = validateAndOptimizePlan(badComparePlan, 'dashboard');
    expect(res2.valid).toBe(false);
    expect(res2.errors[0]).toContain('At least 2');
  });
});
