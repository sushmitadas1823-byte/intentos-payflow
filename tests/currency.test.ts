import { describe, expect, it } from 'vitest';
import { formatCurrency, transactionsToCsv, type Transaction } from '@intentos/shared';

describe('formatCurrency (INR)', () => {
  it('formats aggregate amounts in Indian digit grouping with no paise by default', () => {
    expect(formatCurrency(18341460)).toBe('₹1,83,41,460');
    expect(formatCurrency(122423.6)).toBe('₹1,22,424');
  });

  it('formats individual transaction amounts with 2 decimal places when showPaise is true', () => {
    expect(formatCurrency(2450, true)).toBe('₹2,450.00');
    expect(formatCurrency(122423.6, true)).toBe('₹1,22,423.60');
  });

  it('serializes CSV with amount_inr header and INR-formatted values', () => {
    const sample: Transaction = {
      id: 'TX-1001',
      customerId: 'CUST-101',
      customerName: 'Aria Patel',
      merchant: 'CloudScale Billing',
      amount: 2450,
      currency: 'USD',
      status: 'success',
      failureReason: null,
      paymentMethod: 'card',
      cardLast4: '4242',
      gatewayLatencyMs: 192,
      riskScore: 14,
      createdAt: '2026-12-01T10:00:00.000Z',
      refundedAt: null,
      notes: null,
    };
    const csv = transactionsToCsv([sample]);
    expect(csv).toContain('id,customer_id,customer_name,merchant,amount_inr,status');
    expect(csv).toContain('"₹2,450.00"');
  });
});
