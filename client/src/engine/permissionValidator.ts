/**
 * Validates step and workflow permissions against the active operator role.
 */
import {
  checkRolePermission,
  type ActionName,
  type PermissionCheckResult,
  type PlannedStep,
  type Role,
} from '@intentos/shared';

export function validateStepPermission(role: Role, action: ActionName): PermissionCheckResult {
  return checkRolePermission(role, action);
}

export function validatePlanPermissions(
  role: Role,
  plan: PlannedStep[]
): { allAllowed: boolean; results: Array<PermissionCheckResult & { stepId: string; action: ActionName }> } {
  const results = plan.map((step) => ({
    stepId: step.id,
    action: step.action,
    ...checkRolePermission(role, step.action),
  }));
  return {
    allAllowed: results.every((r) => r.allowed),
    results,
  };
}
