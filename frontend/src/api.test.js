import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  analyzeInventory, analyzePayments, analyzeSales, fetchSavedReport,
  fetchSavedReports, fetchSession, previewImport, saveReport, signIn, signOut, signUp,
} from './api.js';
import { moneyFormatter } from './reportFormat.js';

test('sends the original file to the local preview endpoint', async () => {
  const file = new File(['product,units\nLamp,5'], 'SALES.CSV');
  const result = await previewImport(file, {
    request: async (url, options) => {
      assert.equal(url, '/api/import/preview?file_format=csv');
      assert.equal(options.method, 'POST');
      assert.equal(options.body, file);
      return Response.json({ row_count: 1 });
    },
  });
  assert.equal(result.row_count, 1);
});

test('shows the backend validation message for an invalid sheet', async () => {
  const file = new File(['a,A\n1,2'], 'duplicate.csv');
  await assert.rejects(previewImport(file, {
    request: async () => Response.json({ detail: 'Column names must be unique.' }, { status: 422 }),
  }), /Column names must be unique/);
});

test('requests the sales report using the full selected file', async () => {
  const file = new File(['date,product,channel,units,revenue,cost'], 'sales.csv');
  const result = await analyzeSales(file, {
    request: async (url, options) => {
      assert.equal(url, '/api/import/sales-report?file_format=csv');
      assert.equal(options.method, 'POST');
      assert.equal(options.body, file);
      return Response.json({ gross_profit_minor: 48500 });
    },
  });
  assert.equal(result.gross_profit_minor, 48500);
});

test('sends operations uploads with the selected report and as-of date', async () => {
  const file = new File(['demo'], 'sample.xlsx');
  for (const [upload, expected] of [
    [(request) => analyzeInventory(file, { request }), '/api/import/inventory-report?file_format=xlsx'],
    [(request) => analyzePayments(file, '2026-12-07', { request }), '/api/import/payment-report?file_format=xlsx&as_of=2026-12-07'],
  ]) {
    await upload(async (url, options) => {
      assert.equal(url, expected);
      assert.equal(options.method, 'POST');
      assert.equal(options.body, file);
      return Response.json({});
    });
  }
});

test('formats stock value without rounding large integer amounts', () => {
  const money = moneyFormatter('USD');
  assert.equal(money('900000000000000011'), '$9,000,000,000,000,000.11');
  assert.equal(money(-5), '-$0.05');
});

test('saves a payment snapshot using the file, currency, and as-of date', async () => {
  const file = new File(['demo'], 'invoices & samples.csv');
  const saved = await saveReport(file, {
    kind: 'payments',
    currency: 'INR',
    asOf: '2026-12-07',
    request: async (url, options) => {
      const parsed = new URL(url, 'http://localhost');
      assert.equal(parsed.pathname, '/api/reports');
      assert.deepEqual(Object.fromEntries(parsed.searchParams), {
        file_format: 'csv', kind: 'payments', currency: 'INR',
        title: 'invoices & samples.csv', as_of: '2026-12-07',
      });
      assert.equal(options.method, 'POST');
      assert.equal(options.body, file);
      return Response.json({ id: 21 });
    },
  });
  assert.equal(saved.id, 21);
});

test('opens paginated history and reports a missing saved record', async () => {
  const { signal } = new AbortController();
  const page = await fetchSavedReports(19, {
    signal,
    request: async (url, options) => {
      assert.equal(url, '/api/reports?before_id=19');
      assert.equal(options.signal, signal);
      return Response.json({ items: [], next_before_id: null });
    },
  });
  assert.deepEqual(page.items, []);
  await assert.rejects(fetchSavedReport('20', {
    request: async (url) => {
      assert.equal(url, '/api/reports/20');
      return new Response(null, { status: 404 });
    },
  }), /could not be found/);
});

test('checks, opens, and closes a workspace session without putting a password in the URL', async () => {
  const session = { account: null };
  const signedIn = { account: { id: 1, username: 'account-owner' } };
  assert.deepEqual(await fetchSession({
    request: async (url, options) => {
      assert.equal(url, '/api/session');
      assert.equal(options.cache, 'no-store');
      return Response.json(session);
    },
  }), session);
  assert.deepEqual(await signIn('account-owner', 'test password', {
    request: async (url, options) => {
      assert.equal(url, '/api/session');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { username: 'account-owner', password: 'test password' });
      return Response.json(signedIn);
    },
  }), signedIn);
  assert.deepEqual(await signUp('account-owner', 'test password', {
    request: async (url, options) => {
      assert.equal(url, '/api/accounts');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), { username: 'account-owner', password: 'test password' });
      return Response.json(signedIn, { status: 201 });
    },
  }), signedIn);
  await signOut({
    request: async (url, options) => {
      assert.equal(url, '/api/session');
      assert.equal(options.method, 'DELETE');
      return new Response(null, { status: 204 });
    },
  });
});

test('retains a useful sign-in error for invalid credentials', async () => {
  await assert.rejects(signIn('account-owner', 'incorrect', {
    request: async () => Response.json({ detail: 'Username or password is incorrect.' }, { status: 401 }),
  }), /Username or password is incorrect/);
});
