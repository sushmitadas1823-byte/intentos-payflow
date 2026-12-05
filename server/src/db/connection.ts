import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/payflow.db');

let dbInstance: Database.Database | null = null;

export function getDb(customPath?: string): Database.Database {
  if (dbInstance && !customPath) {
    return dbInstance;
  }

  const targetPath = customPath || process.env.DB_PATH || DEFAULT_DB_PATH;
  const resolved = targetPath === ':memory:' ? ':memory:' : path.resolve(targetPath);

  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new Database(resolved);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initializeSchema(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      company TEXT NOT NULL,
      tier TEXT NOT NULL CHECK (tier IN ('enterprise', 'growth', 'starter')),
      country TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      merchant TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'pending', 'refunded')),
      failure_reason TEXT,
      payment_method TEXT NOT NULL CHECK (payment_method IN ('card', 'ach', 'wire', 'wallet')),
      card_last4 TEXT,
      gateway_latency_ms INTEGER NOT NULL,
      risk_score INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      refunded_at TEXT,
      notes TEXT,
      FOREIGN KEY (customer_id) REFERENCES customers(id)
    );

    CREATE INDEX IF NOT EXISTS idx_tx_created_at ON transactions(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
    CREATE INDEX IF NOT EXISTS idx_tx_reason ON transactions(failure_reason);
    CREATE INDEX IF NOT EXISTS idx_tx_customer ON transactions(customer_id);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      date_range TEXT NOT NULL,
      filters_json TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      total_amount REAL NOT NULL,
      csv_content TEXT NOT NULL,
      created_by_role TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_runs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      user_name TEXT NOT NULL,
      role TEXT NOT NULL,
      original_text TEXT NOT NULL,
      intent TEXT NOT NULL,
      source TEXT NOT NULL,
      confidence REAL NOT NULL,
      plan_json TEXT NOT NULL,
      steps_json TEXT NOT NULL,
      outcome TEXT NOT NULL,
      duration_ms INTEGER NOT NULL,
      summary TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_runs(timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_outcome ON audit_runs(outcome);
  `);
}
