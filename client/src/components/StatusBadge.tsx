import type { FailureReason, Role, TransactionStatus, WorkflowOutcome } from '@intentos/shared';

export function TxStatusBadge({ status }: { status: TransactionStatus }) {
  const styles: Record<TransactionStatus, string> = {
    success: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    failed: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
    pending: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
    refunded: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30',
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border capitalize ${styles[status]}`}
    >
      {status}
    </span>
  );
}

export function FailureReasonBadge({ reason }: { reason: FailureReason | null }) {
  if (!reason) return <span className="text-slate-400 text-xs">—</span>;
  return (
    <span className="inline-flex items-center px-2 py-0.5 text-[11px] font-mono font-medium rounded bg-rose-500/10 text-rose-600 dark:text-rose-300 border border-rose-500/20">
      {reason}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  const styles: Record<Role, string> = {
    Admin: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
    Analyst: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-500/30',
    Viewer: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded-md border ${styles[role]}`}>
      {role}
    </span>
  );
}

export function OutcomeBadge({ outcome }: { outcome: WorkflowOutcome }) {
  const map: Record<WorkflowOutcome, { label: string; cls: string }> = {
    completed: {
      label: 'Completed',
      cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
    },
    blocked: {
      label: 'Blocked (RBAC)',
      cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
    },
    failed_rolled_back: {
      label: 'Rolled Back',
      cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
    },
    clarification_required: {
      label: 'Needs Clarification',
      cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
    },
    cancelled: {
      label: 'Cancelled',
      cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30',
    },
  };
  const info = map[outcome];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full border ${info.cls}`}>
      {info.label}
    </span>
  );
}
