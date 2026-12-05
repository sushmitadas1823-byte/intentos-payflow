import { Play, ShieldAlert, Sparkles, TimerReset } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { runUserIntent } from '../engine/runIntent';

export function DemoScenariosBar() {
  const isRunning = useAppStore((s) => s.workflow.isRunning);
  const setRole = useAppStore((s) => s.setRole);
  const setDevFlag = useAppStore((s) => s.setDevFlag);

  const scenarios = [
    {
      id: 's1',
      label: '1. Why payments failed today',
      onClick: () => runUserIntent('Find why payments failed today'),
    },
    {
      id: 's2',
      label: "2. Last month's failed report",
      onClick: () => runUserIntent("Prepare a report of last month's failed payments"),
    },
    {
      id: 's3',
      label: '3. Compare TX-1001/02/03',
      onClick: () => runUserIntent('Compare transactions TX-1001, TX-1002 and TX-1003'),
    },
    {
      id: 's4',
      label: '4. Viewer Refund (RBAC Block)',
      icon: ShieldAlert,
      onClick: () => {
        setRole('Viewer');
        return runUserIntent('Refund transaction TX-1001');
      },
    },
    {
      id: 's5',
      label: '5. Ambiguous: "bad ones"',
      onClick: () => runUserIntent('show me the bad ones'),
    },
    {
      id: 's6',
      label: '6. Timeout + Retry Recovery',
      icon: TimerReset,
      onClick: () => {
        setDevFlag('forceApiTimeoutOnce', true);
        return runUserIntent('Find why payments failed today');
      },
    },
  ];

  return (
    <div className="mb-5 rounded-xl border border-indigo-500/25 bg-indigo-500/5 dark:bg-indigo-950/20 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-300 mr-1">
          <Sparkles className="w-3.5 h-3.5" />
          One-Click Demo Scenarios:
        </span>
        {scenarios.map((sc) => {
          const Icon = sc.icon ?? Play;
          return (
            <button
              key={sc.id}
              disabled={isRunning}
              onClick={() => void sc.onClick()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-indigo-500/30 bg-white dark:bg-slate-900 hover:bg-indigo-600 hover:text-white hover:border-indigo-600 disabled:opacity-50 transition cursor-pointer"
            >
              <Icon className="w-3 h-3" />
              {sc.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
