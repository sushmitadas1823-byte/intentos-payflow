import type Database from 'better-sqlite3';
import type { FailureReason, PaymentMethod, TransactionStatus } from '@intentos/shared';
import { getDb } from './connection.js';

// Deterministic PRNG (Mulberry32) so seeded IDs like TX-1001..TX-1003 are consistent across runs.
function createRng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'Aria', 'Liam', 'Maya', 'Noah', 'Elena', 'Marcus', 'Priya', 'Lucas', 'Sora', 'Daniel',
  'Nadia', 'Ethan', 'Chloe', 'Vikram', 'Hannah', 'Mateo', 'Zara', 'Owen', 'Leila', 'Caleb',
];
const LAST_NAMES = [
  'Patel', 'Chen', 'Rodriguez', 'Kim', 'Vance', 'Okonkwo', 'Lindqvist', 'Sato', 'Mercer', 'Alvarez',
  'Nair', 'Kowalski', 'Dupont', 'Rossi', 'Hassan', 'Brooks', 'Tanaka', 'Weber', 'Singh', 'Bennett',
];
const COMPANIES = [
  'CloudScale Inc', 'NovaCart Retail', 'FinLedger AI', 'PulseHealth Systems', 'AeroLogistics',
  'VoltEnergy Corp', 'BeaconPay Labs', 'Vertex Analytics', 'Kinetix Robotics', 'Harbor Freight Digital',
  'Stratos Media', 'Nimbus Security', 'Crestline Supply', 'Cobalt Commerce', 'Meridian Bio',
];
const MERCHANTS = [
  'CloudScale Billing', 'NovaCart Checkout', 'FinLedger Pro', 'PulseHealth Portal',
  'AeroLogistics Freight', 'VoltEnergy Grid', 'Vertex SaaS', 'Nimbus Vault',
];
const COUNTRIES = ['US', 'UK', 'CA', 'DE', 'SG', 'IN', 'AU', 'FR'];
const FAILURE_REASONS: FailureReason[] = [
  'INSUFFICIENT_FUNDS',
  'CARD_EXPIRED',
  'BANK_TIMEOUT',
  'FRAUD_SUSPECTED',
  'GATEWAY_ERROR',
];
const METHODS: PaymentMethod[] = ['card', 'ach', 'wire', 'wallet'];

function pick<T>(rng: () => number, items: T[]): T {
  return items[Math.floor(rng() * items.length)];
}

export function seedDatabase(db: Database.Database, force = false): { customers: number; transactions: number } {
  const existing = db.prepare('SELECT COUNT(*) as count FROM transactions').get() as { count: number };
  if (existing.count > 0 && !force) {
    const custCount = (db.prepare('SELECT COUNT(*) as count FROM customers').get() as { count: number }).count;
    return { customers: custCount, transactions: existing.count };
  }

  const rng = createRng(20260405);
  const now = new Date();

  const clearAndSeed = db.transaction(() => {
    if (force) {
      db.exec('DELETE FROM transactions; DELETE FROM customers; DELETE FROM reports; DELETE FROM audit_runs;');
    }

    const insertCustomer = db.prepare(`
      INSERT INTO customers (id, name, email, company, tier, country, created_at)
      VALUES (@id, @name, @email, @company, @tier, @country, @created_at)
    `);

    const customers: Array<{ id: string; name: string }> = [];
    const tiers: Array<'enterprise' | 'growth' | 'starter'> = ['enterprise', 'growth', 'starter'];

    for (let i = 1; i <= 60; i++) {
      const first = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
      const last = LAST_NAMES[Math.floor((i - 1) * 3) % LAST_NAMES.length];
      const name = `${first} ${last}`;
      const company = COMPANIES[(i - 1) % COMPANIES.length];
      const id = `CUST-${100 + i}`;
      const daysAgo = 95 + Math.floor(rng() * 240);
      const createdAt = new Date(now.getTime() - daysAgo * 86400000).toISOString();
      const email = `${first.toLowerCase()}.${last.toLowerCase()}${i}@${company.toLowerCase().replace(/[^a-z]/g, '')}.com`;

      insertCustomer.run({
        id,
        name,
        email,
        company,
        tier: tiers[i % 5 === 0 ? 0 : i % 2 === 0 ? 1 : 2],
        country: pick(rng, COUNTRIES),
        created_at: createdAt,
      });

      customers.push({ id, name });
    }

    const insertTx = db.prepare(`
      INSERT INTO transactions (
        id, customer_id, customer_name, merchant, amount, currency,
        status, failure_reason, payment_method, card_last4,
        gateway_latency_ms, risk_score, created_at, refunded_at, notes
      ) VALUES (
        @id, @customer_id, @customer_name, @merchant, @amount, @currency,
        @status, @failure_reason, @payment_method, @card_last4,
        @gateway_latency_ms, @risk_score, @created_at, @refunded_at, @notes
      )
    `);

    // Anchor transactions TX-1001, TX-1002, TX-1003 so demo comparisons & refund checks are deterministic and meaningful.
    const anchorRows = [
      {
        id: 'TX-1001',
        customer_id: customers[0].id,
        customer_name: customers[0].name,
        merchant: 'CloudScale Billing',
        amount: 2450.0,
        currency: 'USD',
        status: 'success' as TransactionStatus,
        failure_reason: null,
        payment_method: 'card' as PaymentMethod,
        card_last4: '4242',
        gateway_latency_ms: 192,
        risk_score: 14,
        created_at: new Date(now.getTime() - 2 * 3600000).toISOString(),
        refunded_at: null,
        notes: 'Annual enterprise seat renewal',
      },
      {
        id: 'TX-1002',
        customer_id: customers[1].id,
        customer_name: customers[1].name,
        merchant: 'AeroLogistics Freight',
        amount: 4890.5,
        currency: 'USD',
        status: 'failed' as TransactionStatus,
        failure_reason: 'BANK_TIMEOUT' as FailureReason,
        payment_method: 'ach' as PaymentMethod,
        card_last4: null,
        gateway_latency_ms: 5420,
        risk_score: 22,
        created_at: new Date(now.getTime() - 95 * 60000).toISOString(),
        refunded_at: null,
        notes: 'Upstream clearing bank timed out during settlement',
      },
      {
        id: 'TX-1003',
        customer_id: customers[2].id,
        customer_name: customers[2].name,
        merchant: 'NovaCart Checkout',
        amount: 1625.0,
        currency: 'USD',
        status: 'failed' as TransactionStatus,
        failure_reason: 'FRAUD_SUSPECTED' as FailureReason,
        payment_method: 'card' as PaymentMethod,
        card_last4: '8819',
        gateway_latency_ms: 310,
        risk_score: 91,
        created_at: new Date(now.getTime() - 45 * 60000).toISOString(),
        refunded_at: null,
        notes: 'Velocity rule triggered across mismatched IP ASN',
      },
    ];

    for (const row of anchorRows) {
      insertTx.run(row);
    }

    // Generate 22 additional transactions for TODAY with a clear incident pattern (BANK_TIMEOUT spike)
    for (let i = 0; i < 22; i++) {
      const txId = `TX-${1004 + i}`;
      const cust = pick(rng, customers);
      const isFailed = i < 13; // 13 failed today (+2 anchors = 15 failed today)
      const status: TransactionStatus = isFailed ? 'failed' : i < 19 ? 'success' : 'pending';
      let reason: FailureReason | null = null;
      if (status === 'failed') {
        if (i < 7) reason = 'BANK_TIMEOUT';
        else if (i < 10) reason = 'GATEWAY_ERROR';
        else if (i < 12) reason = 'INSUFFICIENT_FUNDS';
        else reason = 'CARD_EXPIRED';
      }
      const method: PaymentMethod = reason === 'BANK_TIMEOUT' ? (i % 2 === 0 ? 'ach' : 'wire') : pick(rng, METHODS);
      const minutesAgo = 10 + Math.floor(rng() * Math.max(60, now.getHours() * 55));
      const createdAt = new Date(Math.max(now.getTime() - minutesAgo * 60000, new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() + 60000)).toISOString();

      insertTx.run({
        id: txId,
        customer_id: cust.id,
        customer_name: cust.name,
        merchant: reason === 'BANK_TIMEOUT' ? (i % 2 === 0 ? 'AeroLogistics Freight' : 'FinLedger Pro') : pick(rng, MERCHANTS),
        amount: Number((75 + rng() * 4800).toFixed(2)),
        currency: 'USD',
        status,
        failure_reason: reason,
        payment_method: method,
        card_last4: method === 'card' ? String(1000 + Math.floor(rng() * 8999)) : null,
        gateway_latency_ms: reason === 'BANK_TIMEOUT' ? 4200 + Math.floor(rng() * 2500) : 110 + Math.floor(rng() * 450),
        risk_score: 5 + Math.floor(rng() * 45),
        created_at: createdAt,
        refunded_at: null,
        notes: reason ? `Automated gateway code: ${reason}` : null,
      });
    }

    // Generate remaining ~575 transactions across the past 90 days (ensuring solid last_month data too)
    for (let i = 0; i < 575; i++) {
      const txId = `TX-${1026 + i}`;
      const cust = pick(rng, customers);
      const daysAgo = 1 + Math.floor(rng() * 89);
      const createdDate = new Date(now.getTime() - daysAgo * 86400000 - Math.floor(rng() * 43200000));
      const roll = rng();
      let status: TransactionStatus = 'success';
      if (roll < 0.18) status = 'failed';
      else if (roll < 0.23) status = 'pending';
      else if (roll < 0.27) status = 'refunded';

      const reason: FailureReason | null =
        status === 'failed'
          ? FAILURE_REASONS[Math.floor(rng() * FAILURE_REASONS.length)]
          : null;
      const method = pick(rng, METHODS);
      const refundedAt =
        status === 'refunded'
          ? new Date(createdDate.getTime() + 3600000 * 6).toISOString()
          : null;

      insertTx.run({
        id: txId,
        customer_id: cust.id,
        customer_name: cust.name,
        merchant: pick(rng, MERCHANTS),
        amount: Number((24 + Math.pow(rng(), 1.6) * 8500).toFixed(2)),
        currency: 'USD',
        status,
        failure_reason: reason,
        payment_method: method,
        card_last4: method === 'card' ? String(1000 + Math.floor(rng() * 8999)) : null,
        gateway_latency_ms: reason === 'BANK_TIMEOUT' ? 3500 + Math.floor(rng() * 3000) : 95 + Math.floor(rng() * 520),
        risk_score: reason === 'FRAUD_SUSPECTED' ? 78 + Math.floor(rng() * 21) : Math.floor(rng() * 55),
        created_at: createdDate.toISOString(),
        refunded_at: refundedAt,
        notes: reason ? `Processor returned ${reason}` : status === 'refunded' ? 'Customer requested adjustment' : null,
      });
    }

    // Seed 1 initial historical report so Reports page isn't empty on first visit
    db.prepare(`
      INSERT INTO reports (id, title, type, date_range, filters_json, row_count, total_amount, csv_content, created_by_role, created_at)
      VALUES (@id, @title, @type, @date_range, @filters_json, @row_count, @total_amount, @csv_content, @created_by_role, @created_at)
    `).run({
      id: 'RPT-9001',
      title: 'Baseline 30-Day Settlement Snapshot',
      type: 'transactions_summary',
      date_range: '30d',
      filters_json: JSON.stringify({ status: 'all' }),
      row_count: 190,
      total_amount: 284120.5,
      csv_content: 'id,customer_name,merchant,amount,status\nTX-1001,Aria Patel,CloudScale Billing,2450.00,success\n',
      created_by_role: 'Admin',
      created_at: new Date(now.getTime() - 2 * 86400000).toISOString(),
    });
  });

  clearAndSeed();

  const finalCust = (db.prepare('SELECT COUNT(*) as count FROM customers').get() as { count: number }).count;
  const finalTx = (db.prepare('SELECT COUNT(*) as count FROM transactions').get() as { count: number }).count;
  return { customers: finalCust, transactions: finalTx };
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.ts');
if (isDirectRun) {
  const force = process.argv.includes('--force');
  const db = getDb();
  const res = seedDatabase(db, force);
  console.info(`[PayFlow Seed] Seeded ${res.customers} customers and ${res.transactions} transactions (force=${force}).`);
}
