/**
 * Live Workflow Timeline side panel.
 * Displays interpreted intent, parser provenance badge, per-step status/timing,
 * collapsible execution details, clarification options, and recovery actions.
 */
import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  HelpCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import type { StepStatus } from '@intentos/shared';
import { useAppStore } from '../store/useAppStore';
import { runUserIntent } from '../engine/runIntent';
import { OutcomeBadge } from './StatusBadge';

function StepStatusIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case 'running':
      return <Loader2 className="w-4 h-4 text-indigo-500 animate-spin" />;
    case 'verified':
      return <CheckCircle2 className="w-4 h-4 text-emerald-500" />;
    case 'blocked':
      return <ShieldAlert className="w-4 h-4 text-amber-500" />;
    case 'retried':
      return <RefreshCw className="w-4 h-4 text-amber-500 animate-spin" />;
    case 'rolled_back':
    case 'failed':
      return <AlertCircle className="w-4 h-4 text-rose-500" />;
    default:
      return <Circle className="w-4 h-4 text-slate-400" />;
  }
}

export function WorkflowTimeline() {
  const workflow = useAppStore((s) => s.workflow);
  const setWorkflowState = useAppStore((s) => s.setWorkflowState);
  const setDevToolsOpen = useAppStore((s) => s.setDevToolsOpen);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});

  if (!workflow.isOpen) return null;

  const toggleStep = (stepId: string) => {
    setExpandedSteps((prev) => ({ ...prev, [stepId]: !prev[stepId] }));
  };

  return (
    <aside
      aria-label="Workflow Execution Timeline"
      className="fixed inset-y-0 right-0 z-40 w-full sm:w-96 md:static md:w-96 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:max-h-[calc(100vh-3.5rem)] md:sticky md:top-14 shadow-2xl md:shadow-none"
    >
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-indigo-500" />
          <h2 className="font-semibold text-sm">Workflow Timeline</h2>
        </div>
        <button
          type="button"
          onClick={() => setWorkflowState({ isOpen: false })}
          aria-label="Close Workflow Timeline"
          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        {/* Interpreted Intent Header */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-1.5">
          <div className="text-[11px] uppercase tracking-wider font-medium text-slate-500">
            Interpreted Goal
          </div>
          <div className="text-sm font-medium break-words">&ldquo;{workflow.originalText}&rdquo;</div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-mono">
              {workflow.intent}
            </span>
            <span
              className={`px-2 py-0.5 rounded font-medium ${
                workflow.source === 'gemini'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {workflow.source === 'gemini'
                ? 'Interpreted by Gemini'
                : 'Interpreted by rule-based fallback'}{' '}
              ({Math.round(workflow.confidence * 100)}%)
            </span>
            {workflow.outcome && <OutcomeBadge outcome={workflow.outcome} />}
          </div>
        </div>

        {/* Clarification Prompt */}
        {workflow.needsClarification && (
          <div className="rounded-xl border border-sky-500/40 bg-sky-500/5 p-3.5 space-y-3">
            <div className="flex items-start gap-2">
              <HelpCircle className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
              <p className="text-sm font-medium text-sky-900 dark:text-sky-200">
                {workflow.clarificationQuestion}
              </p>
            </div>
            <div className="space-y-2">
              {workflow.clarificationOptions.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => void runUserIntent(opt.resolvedInput)}
                  className="w-full text-left p-2.5 rounded-lg border border-sky-500/30 bg-white dark:bg-slate-900 hover:border-indigo-500 hover:bg-indigo-500/5 focus-visible:outline-2 focus-visible:outline-indigo-500 transition cursor-pointer"
                >
                  <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">
                    {opt.label}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{opt.description}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Steps List with Collapsible Details */}
        {workflow.steps.length > 0 && (
          <div className="space-y-2.5">
            {workflow.steps.map((step, idx) => {
              const showDetails =
                expandedSteps[step.stepId] ??
                (step.status === 'blocked' || step.status === 'rolled_back' || step.status === 'failed' || step.retried);
              return (
                <div
                  key={step.stepId}
                  className={`rounded-xl border p-3 transition-all duration-200 ${
                    step.status === 'running'
                      ? 'border-indigo-500 bg-indigo-500/5 animate-step-running'
                      : step.status === 'blocked'
                      ? 'border-amber-500/50 bg-amber-500/5'
                      : step.status === 'rolled_back' || step.status === 'failed'
                      ? 'border-rose-500/50 bg-rose-500/5'
                      : step.status === 'verified'
                      ? 'border-emerald-500/40 bg-emerald-500/5'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleStep(step.stepId)}
                    aria-expanded={showDetails}
                    className="w-full flex items-start justify-between gap-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-500 rounded"
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5">
                        <StepStatusIcon status={step.status} />
                      </div>
                      <div>
                        <div className="text-xs font-semibold">
                          {idx + 1}. <span className="font-mono text-indigo-500">{step.action}</span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {step.description}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {step.durationMs > 0 && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {step.durationMs}ms
                        </span>
                      )}
                      {showDetails ? (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </div>
                  </button>

                  {showDetails && (
                    <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800/70 text-[11px] space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Permission ({step.permissionRequired}):</span>
                        <span
                          className={
                            step.permissionGranted
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-amber-600 dark:text-amber-400 font-semibold'
                          }
                        >
                          {step.permissionGranted ? 'Allowed' : 'Blocked'}
                        </span>
                      </div>
                      {!step.permissionGranted && step.permissionReason && (
                        <div className="text-amber-700 dark:text-amber-300 font-medium">
                          {step.permissionReason}
                        </div>
                      )}
                      {step.retried && (
                        <div className="text-amber-600 dark:text-amber-300 font-medium">
                          Transient error encountered — retried automatically
                          {step.usedAlternativePath ? ' & used fallback path' : ''}.
                        </div>
                      )}
                      <div className="text-slate-600 dark:text-slate-300">
                        Verify: {step.verificationMessage}
                      </div>
                      {step.error && step.permissionGranted && (
                        <div className="text-rose-500 font-medium">{step.error}</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Outcome / One-line Human Summary */}
        {workflow.outcome && !workflow.needsClarification && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-2 ${
              workflow.outcome === 'failed_rolled_back'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                : workflow.outcome === 'blocked' || workflow.outcome === 'cancelled'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <div className="font-semibold">Summary</div>
            <div className="leading-relaxed">{workflow.summary}</div>

            {workflow.outcome === 'failed_rolled_back' && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void runUserIntent(workflow.originalText)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Retry Workflow
                </button>
                <button
                  type="button"
                  onClick={() => setDevToolsOpen(true)}
                  className="px-2.5 py-1 rounded-md border border-rose-500/40 hover:bg-rose-500/10 font-medium cursor-pointer"
                >
                  Check Dev Tools
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
