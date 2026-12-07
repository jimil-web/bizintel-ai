import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dashboardLink, readDashboardReport, rememberDashboardReport } from './dashboardLinks.js';

test('links to a specific personal dashboard report and ignores invalid selections', () => {
  assert.equal(dashboardLink(28), '/dashboard?report=28');
  assert.equal(dashboardLink(''), '/dashboard');
  assert.equal(dashboardLink('../28'), '/dashboard');
});

test('keeps last-viewed reports separate for accounts and works without browser storage', () => {
  const entries = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: { setItem: entries.set.bind(entries), getItem: entries.get.bind(entries) } },
  });
  try {
    assert.equal(readDashboardReport(1), '');
    rememberDashboardReport(7, 1);
    rememberDashboardReport(9, 2);
    assert.equal(readDashboardReport(2), '9');
    rememberDashboardReport('bad-id', 1);
    assert.equal(readDashboardReport(1), '7');
    Object.defineProperty(globalThis.window, 'localStorage', {
      get() { throw new Error('Storage disabled'); },
    });
    assert.equal(readDashboardReport(1), '');
    assert.doesNotThrow(() => rememberDashboardReport(8, 1));
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else delete globalThis.window;
  }
});
