/**
 * Shared Indian Rupee (INR / ₹) currency formatter and CSV transaction serializer.
 * Uses 'en-IN' digit grouping (e.g. ₹1,83,41,460 or ₹2,450.00).
 */
import type { Transaction } from './types.js';

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrPaiseFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatCurrency(amount: number, showPaise = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return showPaise ? inrPaiseFormatter.format(safe) : inrWholeFormatter.format(safe);
}

export function transactionsToCsv(rows: Transaction[]): string {
  const headers = [
    'id',
    'customer_id',
    'customer_name',
    'merchant',
    'amount_inr',
    'status',
    'failure_reason',
    'payment_method',
    'gateway_latency_ms',
    'risk_score',
    'created_at',
  ];

  const escapeCell = (val: unknown): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.join(',')];
  for (const tx of rows) {
    lines.push(
      [
        tx.id,
        tx.customerId,
        tx.customerName,
        tx.merchant,
        formatCurrency(tx.amount, true),
        tx.status,
        tx.failureReason ?? '',
        tx.paymentMethod,
        tx.gatewayLatencyMs,
        tx.riskScore,
        tx.createdAt,
      ]
        .map(escapeCell)
        .join(',')
    );
  }
  return lines.join('\n');
}
