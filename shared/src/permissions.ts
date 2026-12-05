/**
 * Role-based access control (RBAC) permission matrix and plain-language
 * denial messages shared between client pre-flight checks and server endpoints.
 */
import type { ActionName, Permission, Role } from './types.js';

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  Admin: new Set<Permission>([
    'view:dashboard',
    'view:transactions',
    'filter:transactions',
    'view:customers',
    'analyze:failures',
    'compare:transactions',
    'export:csv',
    'generate:report',
    'refund:transaction',
    'view:audit',
  ]),
  Analyst: new Set<Permission>([
    'view:dashboard',
    'view:transactions',
    'filter:transactions',
    'view:customers',
    'analyze:failures',
    'compare:transactions',
    'export:csv',
    'generate:report',
    'view:audit',
  ]),
  Viewer: new Set<Permission>([
    'view:dashboard',
    'view:transactions',
    'filter:transactions',
    'view:customers',
    'analyze:failures',
    'compare:transactions',
    'view:audit',
  ]),
};

export const ACTION_REQUIRED_PERMISSION: Record<ActionName, Permission> = {
  navigate: 'view:dashboard',
  set_filter: 'filter:transactions',
  search_transactions: 'view:transactions',
  open_transaction: 'view:transactions',
  select_transactions: 'view:transactions',
  compare_items: 'compare:transactions',
  explain_failure: 'analyze:failures',
  generate_report: 'generate:report',
  refund_transaction: 'refund:transaction',
  export_csv: 'export:csv',
};

const PERMISSION_EXPLANATIONS: Record<Permission, { label: string; requiredRoles: string }> = {
  'view:dashboard': { label: 'Navigation & dashboard access', requiredRoles: 'Viewer, Analyst, or Admin' },
  'view:transactions': { label: 'Viewing transactions', requiredRoles: 'Viewer, Analyst, or Admin' },
  'filter:transactions': { label: 'Filtering transactions', requiredRoles: 'Viewer, Analyst, or Admin' },
  'view:customers': { label: 'Viewing customers', requiredRoles: 'Viewer, Analyst, or Admin' },
  'analyze:failures': { label: 'Running failure root-cause analysis', requiredRoles: 'Viewer, Analyst, or Admin' },
  'compare:transactions': { label: 'Comparing transactions', requiredRoles: 'Viewer, Analyst, or Admin' },
  'export:csv': { label: 'Exporting CSV data', requiredRoles: 'Analyst or Admin' },
  'generate:report': { label: 'Generating & saving reports', requiredRoles: 'Analyst or Admin' },
  'refund:transaction': { label: 'Issuing refunds', requiredRoles: 'Admin' },
  'view:audit': { label: 'Viewing the audit log', requiredRoles: 'Viewer, Analyst, or Admin' },
};

export interface PermissionCheckResult {
  allowed: boolean;
  role: Role;
  permission: Permission;
  reason: string;
}

export function checkRolePermission(role: Role, action: ActionName): PermissionCheckResult {
  const permission = ACTION_REQUIRED_PERMISSION[action];
  const allowed = ROLE_PERMISSIONS[role].has(permission);
  const meta = PERMISSION_EXPLANATIONS[permission];

  if (allowed) {
    return {
      allowed: true,
      role,
      permission,
      reason: `${role} is permitted for ${meta.label.toLowerCase()}`,
    };
  }

  return {
    allowed: false,
    role,
    permission,
    reason: `${meta.label} requires ${meta.requiredRoles} role (current role: ${role}).`,
  };
}
