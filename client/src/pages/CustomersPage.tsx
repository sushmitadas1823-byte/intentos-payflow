import { useEffect, useState } from 'react';
import { formatCurrency } from '@intentos/shared';
import { Building2, Search, Users } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { notifyPageMounted } from '../engine/navigationBridge';

export function CustomersPage() {
  const customers = useAppStore((s) => s.customers);
  const loading = useAppStore((s) => s.customersLoading);
  const customersError = useAppStore((s) => s.customersError);
  const loadCustomers = useAppStore((s) => s.loadCustomers);
  const setPage = useAppStore((s) => s.setPage);
  const loadTransactions = useAppStore((s) => s.loadTransactions);

  const [search, setSearch] = useState('');
  const [tier, setTier] = useState('all');

  useEffect(() => {
    notifyPageMounted('customers');
  }, []);

  useEffect(() => {
    void loadCustomers({ search, tier });
  }, [loadCustomers, search, tier]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Customers</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {customers.length} active merchant accounts and payment risk profiles.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or company..."
              className="pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
          <select
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            aria-label="Filter customer tier"
            className="px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
          >
            <option value="all">All Tiers</option>
            <option value="enterprise">Enterprise</option>
            <option value="growth">Growth</option>
            <option value="starter">Starter</option>
          </select>
        </div>
      </div>

      {customersError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-sm flex items-center justify-between gap-3">
          <span className="text-rose-700 dark:text-rose-300">{customersError}</span>
          <button
            type="button"
            onClick={() => void loadCustomers({ search, tier })}
            className="px-3 py-1 rounded-lg bg-rose-600 text-white text-xs font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-xs uppercase text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-3">Customer</th>
                <th className="p-3">Company</th>
                <th className="p-3">Tier</th>
                <th className="p-3">Region</th>
                <th className="p-3 text-right">Volume</th>
                <th className="p-3 text-right">Txns</th>
                <th className="p-3 text-right">Failed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={7} className="p-3">
                      <div className="h-5 rounded bg-slate-200 dark:bg-slate-800/70" />
                    </td>
                  </tr>
                ))
              ) : customers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    <Users className="w-6 h-6 mx-auto mb-2 opacity-40" />
                    No customers match your search.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => {
                      setPage('transactions');
                      void loadTransactions({ searchQuery: c.name });
                    }}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                  >
                    <td className="p-3">
                      <div className="font-medium">{c.name}</div>
                      <div className="text-xs text-slate-500">{c.email}</div>
                    </td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400" />
                        {c.company}
                      </span>
                    </td>
                    <td className="p-3 capitalize">
                      <span className="px-2 py-0.5 text-xs rounded-md bg-slate-100 dark:bg-slate-800 font-medium">
                        {c.tier}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-xs">{c.country}</td>
                    <td className="p-3 text-right font-mono font-medium">
                      {formatCurrency(c.totalVolume)}
                    </td>
                    <td className="p-3 text-right font-mono">{c.transactionCount}</td>
                    <td className="p-3 text-right font-mono text-rose-500">{c.failedCount}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
