import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../server/src/index';
import { getDb } from '../server/src/db/connection';
import { seedDatabase } from '../server/src/db/seed';

describe('PayFlow Express API & SQLite Integration', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.DB_PATH = ':memory:';
    const db = getDb();
    seedDatabase(db, true);
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 4000;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves seeded 600 transactions and 60 customers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.counts).toEqual({ transactions: 600, customers: 60 });
  });

  it('enforces RBAC on /refund (403 for Viewer, 200 for Admin)', async () => {
    const viewerRes = await fetch(`${baseUrl}/api/transactions/TX-1001/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-payflow-role': 'Viewer' },
      body: JSON.stringify({ reason: 'Test' }),
    });
    expect(viewerRes.status).toBe(403);

    const adminRes = await fetch(`${baseUrl}/api/transactions/TX-1001/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-payflow-role': 'Admin' },
      body: JSON.stringify({ reason: 'Integration test refund' }),
    });
    expect(adminRes.status).toBe(200);
    const refunded = await adminRes.json();
    expect(refunded.transaction.status).toBe('refunded');
  });

  it('persists reports and generates downloadable CSV', async () => {
    const createRes = await fetch(`${baseUrl}/api/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-payflow-role': 'Analyst' },
      body: JSON.stringify({ type: 'failed_payments', dateRange: 'last_month' }),
    });
    expect(createRes.status).toBe(201);
    const report = await createRes.json();
    expect(report.rowCount).toBeGreaterThan(0);

    const csvRes = await fetch(`${baseUrl}/api/reports/${report.id}/csv`);
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('id,customer_id,customer_name,merchant,amount_inr');
    expect(csvText).toContain('₹');
  });

  it('restricts CORS headers to configured CLIENT_URL origin', async () => {
    const allowedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(allowedRes.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');

    const blockedRes = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-attacker.example.com' },
    });
    expect(blockedRes.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('returns JSON 404 for unknown /api routes', async () => {
    const res = await fetch(`${baseUrl}/api/non-existent-endpoint`);
    expect(res.status).toBe(404);
    const json = await res.json();
    expect(json.code).toBe('NOT_FOUND');
  });
});
