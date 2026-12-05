import { useEffect } from 'react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Activity, AlertTriangle, ArrowUpRight, Clock, IndianRupee, ShieldAlert } from 'lucide-react';
import { formatCurrency } from '@intentos/shared';
import { useAppStore } from '../store/useAppStore';
import { notifyPageMounted } from '../engine/navigationBridge';

export function DashboardPage() {
  const metrics = useAppStore((s) => s.metrics);
  const dashboardError = useAppStore((s) => s.dashboardError);
  const loadMetrics = useAppStore((s) => s.loadMetrics);
  const setPage = useAppStore((s) => s.setPage);
  const loadTransactions = useAppStore((s) => s.loadTransactions);

  useEffect(() => {
    notifyPageMounted('dashboard');
    void loadMetrics();
  }, [loadMetrics]);

  if (dashboardError && !metrics) {
    return (
      <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm space-y-3">
        <div className="font-semibold text-rose-600 dark:text-rose-300">
          Unable to load dashboard metrics
        </div>
        <p className="text-slate-600 dark:text-slate-300">{dashboardError}</p>
        <button
          type="button"
          onClick={() => void loadMetrics()}
          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-80 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
          <div className="h-80 rounded-xl bg-slate-200 dark:bg-slate-800/60" />
        </div>
      </div>
    );
  }

  const { totals, dailySeries, reasonBreakdown } = metrics;
  const successRate =
    totals.totalCount > 0 ? ((totals.successCount / totals.totalCount) * 100).toFixed(1) : '0.0';

  const kpis = [
    {
      label: '90-Day Processed Volume',
      value: formatCurrency(totals.totalVolume || 0),
      sub: `${totals.totalCount} total transactions`,
      icon: IndianRupee,
      accent: 'text-indigo-500 bg-indigo-500/10',
    },
    {
      label: 'Authorization Rate',
      value: `${successRate}%`,
      sub: `${totals.successCount} succeeded · ${totals.refundedCount} refunded`,
      icon: Activity,
      accent: 'text-emerald-500 bg-emerald-500/10',
    },
    {
      label: 'Failed Payment Exposure',
      value: formatCurrency(totals.failedVolume || 0),
      sub: `${totals.failedCount} failed transactions`,
      icon: AlertTriangle,
      accent: 'text-rose-500 bg-rose-500/10',
    },
    {
      label: 'Avg Gateway Latency',
      value: `${totals.avgLatencyMs || 0} ms`,
      sub: `${totals.pendingCount} currently pending`,
      icon: Clock,
      accent: 'text-amber-500 bg-amber-500/10',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Operations Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time PayFlow settlement health, failure telemetry, and intent-driven controls.
          </p>
        </div>
        <button
          onClick={() => {
            setPage('transactions');
            void loadTransactions({ status: 'failed', dateRange: 'today' });
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4" />
          Inspect Today&apos;s Failures
          <ArrowUpRight className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {kpi.label}
                </span>
                <span className={`p-2 rounded-lg ${kpi.accent}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 text-2xl font-bold">{kpi.value}</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold">14-Day Settlement vs Failure Trend</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily transaction counts across all payment rails
              </p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailySeries}>
                <defs>
                  <linearGradient id="successGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="failedGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} tickFormatter={(v) => String(v).slice(5)} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="success"
                  name="Succeeded"
                  stroke="#10b981"
                  fill="url(#successGrad)"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="failed"
                  name="Failed"
                  stroke="#f43f5e"
                  fill="url(#failedGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h2 className="text-base font-semibold">Failure Reasons (90d)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            Distribution by processor error code
          </p>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reasonBreakdown} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis
                  type="category"
                  dataKey="reason"
                  width={125}
                  tick={{ fontSize: 10 }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.5rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Failures" fill="#f43f5e" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
