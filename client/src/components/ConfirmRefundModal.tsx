import { AlertTriangle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function ConfirmRefundModal() {
  const pending = useAppStore((s) => s.workflow.pendingConfirmation);
  const setWorkflowState = useAppStore((s) => s.setWorkflowState);

  if (!pending) return null;

  const decide = (confirmed: boolean) => {
    const resolver = pending.resolve;
    setWorkflowState({ pendingConfirmation: null });
    resolver(confirmed);
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={pending.title}
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-500/40 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-500 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold">{pending.title}</h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{pending.message}</p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            onClick={() => decide(false)}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={() => decide(true)}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
          >
            Confirm Refund
          </button>
        </div>
      </div>
    </div>
  );
}
