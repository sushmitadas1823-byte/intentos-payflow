import { useEffect, useState } from 'react';
import { formatCurrency, type DateRangePreset, type ReportRecord } from '@intentos/shared';
import { Download, FileSpreadsheet, Plus } from 'lucide-react';
import { api } from '../api/client';
import { useAppStore } from '../store/useAppStore';
import { notifyPageMounted } from '../engine/navigationBridge';

export function ReportsPage() {
  const reports = useAppStore((s) => s.reports);
  const loading = useAppStore((s) => s.reportsLoading);
  const reportsError = useAppStore((s) => s.reportsError);
  const loadReports = useAppStore((s) => s.loadReports);
  const role = useAppStore((s) => s.role);

  const [type, setType] = useState<ReportRecord['type']>('failed_payments');
  const [dateRange, setDateRange] = useState<DateRangePreset>('last_month');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    notifyPageMounted('reports');
    void loadReports();
  }, [loadReports]);

  const handleGenerate = async () => {
    setCreating(true);
    setError(null);
    try {
      await api.createReport({ type, dateRange });
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Exports</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generated CSV compliance ledgers and operational failure reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ReportRecord['type'])}
            aria-label="Report type"
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="failed_payments">Failed Payments</option>
            <option value="transactions_summary">Transactions Summary</option>
            <option value="refund_ledger">Refund Ledger</option>
            <option value="customer_risk">Customer Risk</option>
          </select>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as DateRangePreset)}
            aria-label="Report date range"
            className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="last_month">Last Month</option>
            <option value="90d">Last 90 Days</option>
          </select>
          <button
            onClick={() => void handleGenerate()}
            disabled={creating || role === 'Viewer'}
            title={role === 'Viewer' ? 'Viewers cannot generate reports' : 'Generate report'}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {creating ? 'Generating...' : 'Generate Report'}
          </button>
        </div>
      </div>

      {(error || reportsError) && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{error || reportsError}</span>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {loading ? (
          [1, 2].map((i) => (
            <div key={i} className="h-32 rounded-xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />
          ))
        ) : reports.length === 0 ? (
          <div className="col-span-2 p-8 text-center text-slate-400">No reports generated yet.</div>
        ) : (
          reports.map((rep) => (
            <div
              key={rep.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-indigo-500/10 text-indigo-500">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-mono text-xs text-slate-500">{rep.id}</div>
                    <h3 className="font-semibold text-base">{rep.title}</h3>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {rep.rowCount} rows · {formatCurrency(rep.totalAmount)} · Role:{' '}
                      {rep.createdByRole}
                    </div>
                  </div>
                </div>

                <a
                  href={api.getReportCsvUrl(rep.id)}
                  download={`${rep.id.toLowerCase()}.csv`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </a>
              </div>

              <div className="text-xs text-slate-500 flex items-center justify-between border-t border-slate-100 dark:border-slate-800 pt-3">
                <span>Scope: {rep.dateRange}</span>
                <span>{new Date(rep.createdAt).toLocaleString()}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
