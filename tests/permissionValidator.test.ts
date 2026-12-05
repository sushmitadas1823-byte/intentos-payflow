import { describe, expect, it } from 'vitest';
import { validatePlanPermissions, validateStepPermission } from '../client/src/engine/permissionValidator';
import type { PlannedStep } from '@intentos/shared';

describe('permissionValidator', () => {
  it('allows Viewer to navigate, filter, explain failures, and compare', () => {
    expect(validateStepPermission('Viewer', 'navigate').allowed).toBe(true);
    expect(validateStepPermission('Viewer', 'set_filter').allowed).toBe(true);
    expect(validateStepPermission('Viewer', 'explain_failure').allowed).toBe(true);
    expect(validateStepPermission('Viewer', 'compare_items').allowed).toBe(true);
  });

  it('blocks Viewer from exporting CSV, generating reports, and refunding', () => {
    const csvCheck = validateStepPermission('Viewer', 'export_csv');
    expect(csvCheck.allowed).toBe(false);
    expect(csvCheck.reason).toContain('Analyst or Admin');

    const reportCheck = validateStepPermission('Viewer', 'generate_report');
    expect(reportCheck.allowed).toBe(false);

    const refundCheck = validateStepPermission('Viewer', 'refund_transaction');
    expect(refundCheck.allowed).toBe(false);
    expect(refundCheck.reason).toContain('Admin');
  });

  it('allows Analyst to generate reports and export CSV, but blocks refunds', () => {
    expect(validateStepPermission('Analyst', 'generate_report').allowed).toBe(true);
    expect(validateStepPermission('Analyst', 'export_csv').allowed).toBe(true);
    expect(validateStepPermission('Analyst', 'refund_transaction').allowed).toBe(false);
  });

  it('allows Admin to execute all actions including refunds', () => {
    expect(validateStepPermission('Admin', 'refund_transaction').allowed).toBe(true);
    expect(validateStepPermission('Admin', 'generate_report').allowed).toBe(true);
  });

  it('validates multi-step plan permissions accurately', () => {
    const plan: PlannedStep[] = [
      { id: '1', action: 'navigate', params: { page: 'transactions' }, description: 'Go to tx' },
      { id: '2', action: 'refund_transaction', params: { id: 'TX-1001' }, description: 'Refund' },
    ];
    expect(validatePlanPermissions('Viewer', plan).allAllowed).toBe(false);
    expect(validatePlanPermissions('Admin', plan).allAllowed).toBe(true);
  });
});
