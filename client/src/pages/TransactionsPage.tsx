import { useEffect, useState } from 'react';
import {
  formatCurrency,
  transactionsToCsv,
  type DateRangePreset,
  type FailureReason,
  type PaymentMethod,
  type Transaction,
  type TransactionStatus,
} from '@intentos/shared';
import {
  CheckSquare,
  Download,
  GitCompare,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { FailureReasonBadge, TxStatusBadge } from '../components/StatusBadge';
import { notifyPageMounted } from '../engine/navigationBridge';

export function TransactionsPage() {
  const transactions = useAppStore((s) => s.transactions);
  const loading = useAppStore((s) => s.transactionsLoading);
  const transactionsError = useAppStore((s) => s.transactionsError);
  const filters = useAppStore((s) => s.filters);
  const selectedIds = useAppStore((s) => s.selectedIds);
  const highlightedIds = useAppStore((s) => s.highlightedIds);
  const activeTransaction = useAppStore((s) => s.activeTransaction);
  const failureAnalysis = useAppStore((s) => s.failureAnalysis);
  const loadTransactions = useAppStore((s) => s.loadTransactions);
  const updateFilters = useAppStore((s) => s.updateFilters);
  const resetFilters = useAppStore((s) => s.resetFilters);
  const setSelectedIds = useAppStore((s) => s.setSelectedIds);
  const setActiveTransaction = useAppStore((s) => s.setActiveTransaction);
  const setFailureAnalysis = useAppStore((s) => s.setFailureAnalysis);

  const [localSearch, setLocalSearch] = useState(filters.searchQuery);

  useEffect(() => {
    setLocalSearch(filters.searchQuery);
  }, [filters.searchQuery]);

  useEffect(() => {
    notifyPageMounted('transactions');
    const state = useAppStore.getState();
    // During an active workflow, the executor drives data loading so mount doesn't race with filters
    if (!state.workflow.isRunning && !state.transactionsLoaded && !state.transactionsLoading) {
      void state.loadTransactions();
    }
  }, []);

  const toggleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const handleManualExport = () => {
    const csv = transactionsToCsv(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `payflow-transactions-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openCompareSelected = () => {
    const picked = transactions.filter((t) => selectedIds.includes(t.id));
    if (picked.length >= 2) {
      useAppStore.getState().setCompareItems(picked.slice(0, 5), true);
    }
  };

  const activeFilterChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (filters.status !== 'all') {
    activeFilterChips.push({
      key: 'status',
      label: `Status: ${filters.status}`,
      onClear: () => void loadTransactions({ status: 'all' }),
    });
  }
  if (filters.dateRange !== 'all') {
    activeFilterChips.push({
      key: 'dateRange',
      label: `Date: ${filters.dateRange}`,
      onClear: () => void loadTransactions({ dateRange: 'all' }),
    });
  }
  if (filters.reason !== 'all') {
    activeFilterChips.push({
      key: 'reason',
      label: `Reason: ${filters.reason}`,
      onClear: () => void loadTransactions({ reason: 'all' }),
    });
  }
  if (filters.method !== 'all') {
    activeFilterChips.push({
      key: 'method',
      label: `Method: ${filters.method.toUpperCase()}`,
      onClear: () => void loadTransactions({ method: 'all' }),
    });
  }
  if (typeof filters.minAmount === 'number') {
    activeFilterChips.push({
      key: 'minAmount',
      label: `Min Amount: ${formatCurrency(filters.minAmount)}`,
      onClear: () => void loadTransactions({ minAmount: null }),
    });
  }
  if (filters.searchQuery) {
    activeFilterChips.push({
      key: 'searchQuery',
      label: `Search: "${filters.searchQuery}"`,
      onClear: () => void loadTransactions({ searchQuery: '' }),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Transactions</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Showing {transactions.length} matching records · {selectedIds.length} selected
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length >= 2 && (
            <button
              onClick={openCompareSelected}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
            >
              <GitCompare className="w-3.5 h-3.5" />
              Compare ({selectedIds.length})
            </button>
          )}
          <button
            onClick={handleManualExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            onClick={() => void resetFilters()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Root-Cause Failure Analysis Summary Card (populated by explain_failure action) */}
      {failureAnalysis && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/5 dark:bg-rose-950/30 p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                    Root-Cause Failure Analysis ({failureAnalysis.scopeLabel})
                  </h2>
                  {failureAnalysis.topReason && (
                    <FailureReasonBadge reason={failureAnalysis.topReason} />
                  )}
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-200 mt-1">
                  {failureAnalysis.summary}
                </p>
              </div>
            </div>
            <button
              onClick={() => setFailureAnalysis(null)}
              aria-label="Dismiss failure analysis"
              className="p-1 rounded hover:bg-rose-500/10 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {failureAnalysis.breakdown.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {failureAnalysis.breakdown.slice(0, 3).map((item, idx) => (
                <div
                  key={item.reason}
                  className={`rounded-lg p-3 border ${
                    idx === 0
                      ? 'border-rose-500/50 bg-white dark:bg-slate-900 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <FailureReasonBadge reason={item.reason} />
                    <span className="text-xs font-semibold">
                      {item.count} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Impact: {formatCurrency(item.totalAmount)} · Top merchant: {item.topMerchant}
                  </div>
                  <div className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {item.recommendation}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="lg:col-span-2 relative">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void loadTransactions({ searchQuery: localSearch });
              }
            }}
            placeholder="Search TX-ID, customer, merchant..."
            aria-label="Search transactions"
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={filters.status}
          onChange={(e) => void loadTransactions({ status: e.target.value as TransactionStatus | 'all' })}
          className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          <option value="all">All Statuses</option>
          <option value="success">Success</option>
          <option value="failed">Failed</option>
          <option value="pending">Pending</option>
          <option value="refunded">Refunded</option>
        </select>

        <select
          aria-label="Filter by date range"
          value={filters.dateRange}
          onChange={(e) => void loadTransactions({ dateRange: e.target.value as DateRangePreset })}
          className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          <option value="all">All Dates (90d)</option>
          <option value="today">Today</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="last_month">Last Month</option>
          <option value="90d">Last 90 Days</option>
        </select>

        <select
          aria-label="Filter by failure reason"
          value={filters.reason}
          onChange={(e) => void loadTransactions({ reason: e.target.value as FailureReason | 'all' })}
          className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          <option value="all">All Failure Reasons</option>
          <option value="BANK_TIMEOUT">BANK_TIMEOUT</option>
          <option value="GATEWAY_ERROR">GATEWAY_ERROR</option>
          <option value="INSUFFICIENT_FUNDS">INSUFFICIENT_FUNDS</option>
          <option value="CARD_EXPIRED">CARD_EXPIRED</option>
          <option value="FRAUD_SUSPECTED">FRAUD_SUSPECTED</option>
        </select>

        <select
          aria-label="Filter by payment method"
          value={filters.method}
          onChange={(e) => {
            const val = e.target.value as PaymentMethod | 'all';
            updateFilters({ method: val });
            void loadTransactions({ method: val });
          }}
          className="px-2.5 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
        >
          <option value="all">All Methods</option>
          <option value="card">Card</option>
          <option value="ach">ACH</option>
          <option value="wire">Wire</option>
          <option value="wallet">Wallet</option>
        </select>
      </div>

      {/* Live Active Filter Chips (highlights state mutations visually) */}
      {activeFilterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          <span className="text-xs font-medium text-slate-500">Active Filters:</span>
          {activeFilterChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30"
            >
              {chip.label}
              <button
                type="button"
                onClick={chip.onClear}
                aria-label={`Remove ${chip.label}`}
                className="hover:text-rose-500 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {transactionsError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm flex items-center justify-between gap-3">
          <span className="text-rose-700 dark:text-rose-300">{transactionsError}</span>
          <button
            type="button"
            onClick={() => void loadTransactions()}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3 w-10">
                  <CheckSquare className="w-4 h-4 opacity-50" />
                </th>
                <th className="p-3">ID</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Merchant</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3">Method</th>
                <th className="p-3">Status</th>
                <th className="p-3">Failure Reason</th>
                <th className="p-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={9} className="p-3">
                      <div className="h-5 rounded bg-slate-200 dark:bg-slate-800/70" />
                    </td>
                  </tr>
                ))
              ) : transactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-400">
                    No transactions match the current filters.
                  </td>
                </tr>
              ) : (
                transactions.map((tx: Transaction) => {
                  const isHighlighted = highlightedIds.includes(tx.id);
                  const isSelected = selectedIds.includes(tx.id);
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setActiveTransaction(tx)}
                      className={`cursor-pointer transition-colors ${
                        isHighlighted
                          ? 'bg-rose-500/10 dark:bg-rose-500/15 ring-1 ring-inset ring-rose-500/40'
                          : isSelected
                          ? 'bg-indigo-500/10 dark:bg-indigo-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td
                        className="p-3"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSelect(tx.id);
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {}}
                          aria-label={`Select ${tx.id}`}
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                      </td>
                      <td className="p-3 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        {tx.id}
                      </td>
                      <td className="p-3 font-medium">{tx.customerName}</td>
                      <td className="p-3 text-slate-600 dark:text-slate-300">{tx.merchant}</td>
                      <td className="p-3 text-right font-mono font-medium">
                        {formatCurrency(tx.amount, true)}
                      </td>
                      <td className="p-3 uppercase text-xs font-medium text-slate-500">
                        {tx.paymentMethod}
                      </td>
                      <td className="p-3">
                        <TxStatusBadge status={tx.status} />
                      </td>
                      <td className="p-3">
                        <FailureReasonBadge reason={tx.failureReason} />
                      </td>
                      <td className="p-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(tx.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Transaction Detail Drawer */}
      {activeTransaction && (
        <div className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl p-6 overflow-y-auto">
          <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <span className="text-xs font-mono text-indigo-500">{activeTransaction.id}</span>
              <h3 className="text-lg font-bold">{activeTransaction.merchant}</h3>
            </div>
            <button
              onClick={() => setActiveTransaction(null)}
              aria-label="Close transaction detail"
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-5 space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Status</span>
              <TxStatusBadge status={activeTransaction.status} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Amount</span>
              <span className="text-lg font-bold font-mono">
                {formatCurrency(activeTransaction.amount, true)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Customer</span>
              <span className="font-medium">{activeTransaction.customerName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Payment Method</span>
              <span className="uppercase font-medium">
                {activeTransaction.paymentMethod}
                {activeTransaction.cardLast4 ? ` •••• ${activeTransaction.cardLast4}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Failure Reason</span>
              <FailureReasonBadge reason={activeTransaction.failureReason} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Gateway Latency</span>
              <span className="font-mono">{activeTransaction.gatewayLatencyMs} ms</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Risk Score</span>
              <span className="font-mono">{activeTransaction.riskScore} / 100</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Timestamp</span>
              <span>{new Date(activeTransaction.createdAt).toLocaleString()}</span>
            </div>
            {activeTransaction.notes && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-xs font-medium text-slate-500 mb-1">Processor Notes</div>
                <div>{activeTransaction.notes}</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
