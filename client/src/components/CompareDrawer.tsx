import { formatCurrency, type Transaction } from '@intentos/shared';
import { GitCompare, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { FailureReasonBadge, TxStatusBadge } from './StatusBadge';

export function CompareDrawer() {
  const compareOpen = useAppStore((s) => s.compareOpen);
  const compareItems = useAppStore((s) => s.compareItems);
  const setCompareOpen = useAppStore((s) => s.setCompareOpen);

  if (!compareOpen || compareItems.length === 0) return null;

  const amounts = compareItems.map((t) => t.amount);
  const maxAmount = Math.max(...amounts);

  const rows: Array<{ label: string; render: (tx: Transaction) => React.ReactNode }> = [
    { label: 'Status', render: (tx) => <TxStatusBadge status={tx.status} /> },
    {
      label: 'Amount',
      render: (tx) => (
        <span className={`font-mono font-bold ${tx.amount === maxAmount ? 'text-indigo-500' : ''}`}>
          {formatCurrency(tx.amount, true)}
        </span>
      ),
    },
    { label: 'Customer', render: (tx) => tx.customerName },
    { label: 'Merchant', render: (tx) => tx.merchant },
    { label: 'Method', render: (tx) => <span className="uppercase">{tx.paymentMethod}</span> },
    { label: 'Failure Reason', render: (tx) => <FailureReasonBadge reason={tx.failureReason} /> },
    {
      label: 'Gateway Latency',
      render: (tx) => (
        <span className={`font-mono ${tx.gatewayLatencyMs > 2000 ? 'text-rose-500 font-semibold' : ''}`}>
          {tx.gatewayLatencyMs} ms
        </span>
      ),
    },
    {
      label: 'Risk Score',
      render: (tx) => (
        <span className={`font-mono ${tx.riskScore >= 75 ? 'text-rose-500 font-semibold' : ''}`}>
          {tx.riskScore} / 100
        </span>
      ),
    },
    { label: 'Timestamp', render: (tx) => <span className="text-xs">{new Date(tx.createdAt).toLocaleString()}</span> },
    { label: 'Notes', render: (tx) => <span className="text-xs text-slate-500">{tx.notes ?? '—'}</span> },
  ];

  return (
    <div
      role="dialog"
      aria-label="Compare transactions"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-indigo-500" />
            <h2 className="text-lg font-bold">Side-by-Side Transaction Comparison</h2>
          </div>
          <button
            onClick={() => setCompareOpen(false)}
            aria-label="Close comparison"
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-x-auto p-6">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-2 pr-4 text-xs uppercase text-slate-500 w-40">Attribute</th>
                {compareItems.map((tx) => (
                  <th key={tx.id} className="py-2 px-4 font-mono text-indigo-500">
                    {tx.id}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="py-2.5 pr-4 font-medium text-slate-500 dark:text-slate-400">
                    {row.label}
                  </td>
                  {compareItems.map((tx) => (
                    <td key={tx.id} className="py-2.5 px-4">
                      {row.render(tx)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
