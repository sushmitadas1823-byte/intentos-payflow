/**
 * Application shell with responsive navigation, Role Switcher,
 * cold-start server indicator, theme toggle, and accessible landmarks.
 */
import type { ReactNode } from 'react';
import { useEffect } from 'react';
import type { PageRoute, Role } from '@intentos/shared';
import {
  Activity,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  Loader2,
  Moon,
  ScrollText,
  Shield,
  Sun,
  Users,
  Wrench,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const NAV_ITEMS: Array<{ id: PageRoute; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'audit', label: 'Audit Log', icon: ScrollText },
];

export function Layout({
  children,
  topSlot,
  rightSlot,
}: {
  children: ReactNode;
  topSlot?: ReactNode;
  rightSlot?: ReactNode;
}) {
  const currentPage = useAppStore((s) => s.currentPage);
  const setPage = useAppStore((s) => s.setPage);
  const role = useAppStore((s) => s.role);
  const setRole = useAppStore((s) => s.setRole);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const devToolsOpen = useAppStore((s) => s.devToolsOpen);
  const setDevToolsOpen = useAppStore((s) => s.setDevToolsOpen);
  const serverWaking = useAppStore((s) => s.serverWaking);
  const toastMessage = useAppStore((s) => s.toastMessage);
  const setToast = useAppStore((s) => s.setToast);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toastMessage, setToast]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <div className="font-bold text-sm leading-tight tracking-tight">
                PayFlow <span className="text-indigo-500">IntentOS</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Payments Operations Console
              </div>
            </div>
          </div>

          <div className="order-3 md:order-2 w-full md:w-auto md:flex-1 md:max-w-2xl">
            {topSlot}
          </div>

          <div className="order-2 md:order-3 flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1">
              <Shield className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <label
                htmlFor="role-switcher"
                className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:inline"
              >
                Active Role:
              </label>
              <select
                id="role-switcher"
                aria-label="Switch active user role"
                value={role}
                onChange={(e) => setRole(e.target.value as Role)}
                className="text-xs font-semibold bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded cursor-pointer"
              >
                <option value="Admin" className="bg-white dark:bg-slate-900">
                  Admin
                </option>
                <option value="Analyst" className="bg-white dark:bg-slate-900">
                  Analyst
                </option>
                <option value="Viewer" className="bg-white dark:bg-slate-900">
                  Viewer
                </option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setDevToolsOpen(!devToolsOpen)}
              title="Toggle Dev Tools (failure simulation & manual action triggers)"
              aria-label="Toggle Dev Tools"
              className={`p-2 rounded-lg border text-xs transition focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer ${
                devToolsOpen
                  ? 'border-amber-500 bg-amber-500/10 text-amber-500'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Wrench className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {serverWaking && (
          <div
            role="status"
            className="px-4 py-2 bg-amber-500/15 border-t border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-center gap-2"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>
              Server waking up, please wait ~30–60s — initial data will appear automatically once ready.
            </span>
          </div>
        )}
      </header>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <aside className="w-14 sm:w-16 md:w-52 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 sm:p-2 md:p-3 flex flex-col justify-between">
          <nav aria-label="Primary navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = currentPage === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPage(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  className={`w-full flex items-center justify-center md:justify-start gap-2.5 px-2.5 md:px-3 py-2 rounded-lg text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-indigo-500 cursor-pointer ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 text-[11px] text-slate-500 dark:text-slate-400">
            <div className="font-semibold text-slate-700 dark:text-slate-200">
              Deterministic Mode
            </div>
            <p className="mt-1 leading-relaxed">
              Every action is schema-checked, RBAC-validated, verified, and audited.
            </p>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-3 sm:p-4 md:p-6 overflow-y-auto">{children}</main>

        {/* Optional Workflow Timeline Side Panel */}
        {rightSlot}
      </div>

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-medium shadow-xl max-w-[90vw] text-center"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
