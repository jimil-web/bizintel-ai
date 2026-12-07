export function previewImport(file, { request = fetch } = {}) {
  return uploadSpreadsheet('/api/import/preview', file, request);
}

export function analyzeSales(file, { request = fetch } = {}) {
  return uploadSpreadsheet('/api/import/sales-report', file, request);
}

export function analyzeInventory(file, { request = fetch } = {}) {
  return uploadSpreadsheet('/api/import/inventory-report', file, request);
}

export function analyzePayments(file, asOf, { request = fetch } = {}) {
  return uploadSpreadsheet('/api/import/payment-report', file, request, { as_of: asOf });
}

export function saveReport(file, { kind, currency, asOf, request = fetch }) {
  const params = { kind, currency, title: file.name };
  if (kind === 'payments') params.as_of = asOf;
  return uploadSpreadsheet('/api/reports', file, request, params);
}

export function fetchSavedReports(beforeId, { signal, request = fetch } = {}) {
  const query = beforeId ? `?${new URLSearchParams({ before_id: beforeId })}` : '';
  return fetchHistory(`/api/reports${query}`, signal, request);
}

export function fetchSavedReport(id, { signal, request = fetch } = {}) {
  return fetchHistory(`/api/reports/${encodeURIComponent(id)}`, signal, request);
}

async function fetchHistory(url, signal, request) {
  const response = await request(url, { signal });
  notifySessionExpiry(response);
  if (response.status === 404) throw new Error('This saved report could not be found.');
  if (!response.ok) throw new Error('Could not load saved reports. Try again in a moment.');
  return response.json();
}

async function uploadSpreadsheet(url, file, request, params = {}) {
  const file_format = file.name.split('.').pop().toLowerCase();
  if (!/\.(csv|xlsx)$/i.test(file.name)) {
    throw new Error('Choose a CSV or Excel (.xlsx) file.');
  }
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Choose a file no larger than 2 MB.');
  }

  let response;
  try {
    const query = new URLSearchParams({ file_format, ...params });
    response = await request(`${url}?${query}`, { method: 'POST', body: file });
  } catch {
    throw new Error('Could not reach your workspace. Try again in a moment.');
  }
  notifySessionExpiry(response);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string'
      ? body.detail
      : 'Could not process the file. Try again in a moment.');
  }
  return response.json();
}



export const sessionExpiredEvent = 'bizintel:session-expired';

function notifySessionExpiry(response) {
  if (response.status === 401) {
    globalThis.window?.dispatchEvent(new Event(sessionExpiredEvent));
  }
}

export async function fetchSession({ signal, request = fetch } = {}) {
  const response = await request('/api/session', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Could not connect to your workspace.');
  return response.json();
}

export function signIn(username, password, { request = fetch } = {}) {
  return beginSession('/api/session', username, password, request);
}

export function signUp(username, password, { request = fetch } = {}) {
  return beginSession('/api/accounts', username, password, request);
}

async function beginSession(endpoint, username, password, request) {
  const response = await request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(typeof body?.detail === 'string' ? body.detail : 'Could not open your account. Try again.');
  }
  return response.json();
}

export async function signOut({ request = fetch } = {}) {
  const response = await request('/api/session', { method: 'DELETE' });
  if (!response.ok) throw new Error('Could not sign out. Try again.');
}
