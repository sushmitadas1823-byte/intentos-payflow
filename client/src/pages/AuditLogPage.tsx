import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Play, Search, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { OutcomeBadge, RoleBadge } from '../components/StatusBadge';
import { notifyPageMounted } from '../engine/navigationBridge';

export function AuditLogPage({ onReplay }: { onReplay?: (text: string) => void }) {
  const auditRuns = useAppStore((s) => s.auditRuns);
  const loading = useAppStore((s) => s.auditLoading);
  const auditError = useAppStore((s) => s.auditError);
  const loadAuditRuns = useAppStore((s) => s.loadAuditRuns);

  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [dateRange, setDateRange] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    notifyPageMounted('audit');
  }, []);

  useEffect(() => {
    void loadAuditRuns({ search, outcome, role: roleFilter, dateRange });
  }, [loadAuditRuns, search, outcome, roleFilter, dateRange]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Audit Trail</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Immutable SQLite log of every intent interpretation, RBAC decision, state verification, and outcome.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search command or intent..."
              className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            aria-label="Filter by outcome"
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Outcomes</option>
            <option value="completed">Completed</option>
            <option value="blocked">Blocked</option>
            <option value="failed_rolled_back">Rolled Back</option>
            <option value="clarification_required">Needs Clarification</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter by role"
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Roles</option>
            <option value="Admin">Admin</option>
            <option value="Analyst">Analyst</option>
            <option value="Viewer">Viewer</option>
          </select>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            aria-label="Filter by date range"
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>
      </div>

      {auditError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm flex items-center justify-between gap-2">
          <span className="text-rose-700 dark:text-rose-300">{auditError}</span>
          <button
            type="button"
            onClick={() => void loadAuditRuns({ search, outcome, role: roleFilter, dateRange })}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="space-y-2.5">
        {loading ? (
          [1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
          ))
        ) : auditRuns.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-slate-400">
            <ShieldCheck className="w-7 h-7 mx-auto mb-2 opacity-50" />
            No workflow runs logged yet. Run a command or demo scenario to create an auditable trail.
          </div>
        ) : (
          auditRuns.map((run) => {
            const isOpen = expandedId === run.id;
            return (
              <div
                key={run.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
              >
                <div
                  onClick={() => setExpandedId(isOpen ? null : run.id)}
                  className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="font-medium truncate">&ldquo;{run.originalText}&rdquo;</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2 mt-0.5">
                        <span className="font-mono">{run.id}</span>
                        <span>·</span>
                        <span>Intent: {run.intent}</span>
                        <span>·</span>
                        <span>Parser: {run.source}</span>
                        <span>·</span>
                        <span>{run.durationMs} ms</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <RoleBadge role={run.role} />
                    <OutcomeBadge outcome={run.outcome} />
                    {onReplay && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onReplay(run.originalText);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        Replay
                      </button>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>
                        <strong>Actor:</strong> {run.user} ({run.role})
                      </span>
                      <span>
                        <strong>Timestamp:</strong> {new Date(run.timestamp).toLocaleString()}
                      </span>
                      <span>
                        <strong>Confidence:</strong> {Math.round(run.confidence * 100)}%
                      </span>
                    </div>

                    <div className="text-slate-700 dark:text-slate-200">
                      <strong>Summary:</strong> {run.summary}
                    </div>

                    <div className="space-y-1.5">
                      <div className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                        Step Execution &amp; Verification Trace
                      </div>
                      {run.steps.map((step, i) => (
                        <div
                          key={step.stepId}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div>
                            <span className="font-mono font-semibold text-indigo-500">
                              {i + 1}. {step.action}
                            </span>{' '}
                            <span className="text-slate-600 dark:text-slate-300">
                              — {step.description}
                            </span>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Permission: {step.permissionRequired} (
                              {step.permissionGranted ? 'Granted' : `Denied: ${step.permissionReason}`}) · Verify:{' '}
                              {step.verificationMessage}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-slate-400">
                              {step.durationMs}ms
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium capitalize">
                              {step.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
