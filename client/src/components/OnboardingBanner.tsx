/**
 * First-load onboarding hint pointing operators to the Command Bar,
 * Demo Scenarios strip, and header Role Switcher.
 */
import { Info, Sparkles, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function OnboardingBanner() {
  const dismissed = useAppStore((s) => s.onboardingDismissed);
  const dismiss = useAppStore((s) => s.dismissOnboarding);
  const setCommandModalOpen = useAppStore((s) => s.setCommandModalOpen);

  if (dismissed) return null;

  return (
    <div
      role="note"
      aria-label="Getting started with PayFlow IntentOS"
      className="mb-4 rounded-xl border border-sky-500/30 bg-sky-500/5 dark:bg-sky-950/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
    >
      <div className="flex items-start sm:items-center gap-2.5 text-slate-700 dark:text-slate-200">
        <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5 sm:mt-0" />
        <span>
          <strong>Welcome to IntentOS:</strong> Type a goal in the{' '}
          <button
            type="button"
            onClick={() => setCommandModalOpen(true)}
            className="underline font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer"
          >
            Command Bar (Ctrl/Cmd+K)
          </button>
          , click any <strong>Demo Scenario</strong> below, or switch roles (
          <strong>Admin / Analyst / Viewer</strong>) in the header to test RBAC enforcement live.
        </span>
      </div>
      <div className="flex items-center gap-2 ml-auto">
        <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-sky-600 dark:text-sky-300 font-medium">
          <Sparkles className="w-3 h-3" /> Real state mutations
        </span>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss onboarding hint"
          className="p-1 rounded-md hover:bg-sky-500/15 text-slate-500 focus-visible:outline-2 focus-visible:outline-sky-500 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
