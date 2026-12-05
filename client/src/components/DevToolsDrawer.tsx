import { useState } from 'react';
import type { ActionName } from '@intentos/shared';
import { FlaskConical, Play, RotateCcw, Wrench, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { runSingleManualAction } from '../engine/workflowExecutor';

const MANUAL_ACTION_SAMPLES: Array<{
  label: string;
  action: ActionName;
  params: Record<string, unknown>;
}> = [
  { label: 'navigate(transactions)', action: 'navigate', params: { page: 'transactions' } },
  { label: 'set_filter(failed, today)', action: 'set_filter', params: { status: 'failed', dateRange: 'today' } },
  { label: 'search_transactions(CloudScale)', action: 'search_transactions', params: { query: 'CloudScale' } },
  { label: 'open_transaction(TX-1002)', action: 'open_transaction', params: { id: 'TX-1002' } },
  { label: 'select_transactions(TX-1001,1002)', action: 'select_transactions', params: { ids: ['TX-1001', 'TX-1002'] } },
  { label: 'compare_items(1001,1002,1003)', action: 'compare_items', params: { ids: ['TX-1001', 'TX-1002', 'TX-1003'] } },
  { label: 'explain_failure(today)', action: 'explain_failure', params: { filter: { dateRange: 'today' } } },
  { label: 'generate_report(last_month)', action: 'generate_report', params: { type: 'failed_payments', dateRange: 'last_month' } },
  { label: 'export_csv(current_view)', action: 'export_csv', params: { scope: 'current_view' } },
  { label: 'refund_transaction(TX-1001)', action: 'refund_transaction', params: { id: 'TX-1001', reason: 'Manual verification' } },
];

export function DevToolsDrawer() {
  const devToolsOpen = useAppStore((s) => s.devToolsOpen);
  const setDevToolsOpen = useAppStore((s) => s.setDevToolsOpen);
  const forceApiTimeoutOnce = useAppStore((s) => s.forceApiTimeoutOnce);
  const forcePersistentFailure = useAppStore((s) => s.forcePersistentFailure);
  const forceRuleBasedParser = useAppStore((s) => s.forceRuleBasedParser);
  const setDevFlag = useAppStore((s) => s.setDevFlag);
  const resetFilters = useAppStore((s) => s.resetFilters);

  const [lastResult, setLastResult] = useState<string | null>(null);

  if (!devToolsOpen) return null;

  const triggerManual = async (sample: (typeof MANUAL_ACTION_SAMPLES)[number]) => {
    const res = await runSingleManualAction(sample.action, sample.params);
    setLastResult(`${res.ok ? 'PASS' : 'FAIL'}: ${res.message}`);
  };

  return (
    <div
      role="region"
      aria-label="Developer tools"
      className="fixed bottom-4 right-4 z-40 w-96 max-w-[calc(100vw-2rem)] rounded-2xl border border-amber-500/40 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-amber-500/10">
        <div className="flex items-center gap-2 font-semibold text-sm text-amber-600 dark:text-amber-300">
          <Wrench className="w-4 h-4" />
          Dev Tools &amp; Failure Simulation
        </div>
        <button
          onClick={() => setDevToolsOpen(false)}
          aria-label="Close Dev Tools"
          className="p-1 rounded hover:bg-amber-500/20 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
        <div className="space-y-2">
          <div className="font-semibold uppercase tracking-wider text-[11px] text-slate-500">
            Fault Injection &amp; Parser Controls
          </div>

          <label className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <div className="font-medium">Force API Timeout (Retry Demo)</div>
              <div className="text-[11px] text-slate-500">
                Fails next API request with 504 so executor retries and recovers
              </div>
            </div>
            <input
              type="checkbox"
              checked={forceApiTimeoutOnce}
              onChange={(e) => setDevFlag('forceApiTimeoutOnce', e.target.checked)}
              className="w-4 h-4 accent-amber-500"
            />
          </label>

          <label className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <div className="font-medium">Force Persistent API Failure</div>
              <div className="text-[11px] text-slate-500">
                Keeps failing API calls to test alternative path &amp; snapshot rollback
              </div>
            </div>
            <input
              type="checkbox"
              checked={forcePersistentFailure}
              onChange={(e) => setDevFlag('forcePersistentFailure', e.target.checked)}
              className="w-4 h-4 accent-rose-500"
            />
          </label>

          <label className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <div className="font-medium">Force Rule-Based Parser (Offline LLM)</div>
              <div className="text-[11px] text-slate-500">
                Bypass Gemini API and use deterministic keyword parser
              </div>
            </div>
            <input
              type="checkbox"
              checked={forceRuleBasedParser}
              onChange={(e) => setDevFlag('forceRuleBasedParser', e.target.checked)}
              className="w-4 h-4 accent-indigo-500"
            />
          </label>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <div className="font-semibold uppercase tracking-wider text-[11px] text-slate-500 flex items-center gap-1">
              <FlaskConical className="w-3.5 h-3.5" />
              Manual Action Registry Triggers
            </div>
            <button
              onClick={() => void resetFilters()}
              className="inline-flex items-center gap-1 text-[11px] text-indigo-500 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset state
            </button>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {MANUAL_ACTION_SAMPLES.map((sample) => (
              <button
                key={sample.label}
                onClick={() => void triggerManual(sample)}
                className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-left font-mono text-[11px] cursor-pointer"
              >
                <span>{sample.label}</span>
                <Play className="w-3 h-3 text-indigo-500 shrink-0" />
              </button>
            ))}
          </div>
          {lastResult && (
            <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] font-mono break-words">
              {lastResult}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
