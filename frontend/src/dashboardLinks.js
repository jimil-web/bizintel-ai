const selectionKey = (accountId) => `bizintel.dashboard.report.${accountId}`;

export function reportId(value) {
  const id = String(value ?? '');
  return /^[1-9][0-9]{0,18}$/.test(id) ? id : '';
}

export function dashboardLink(value) {
  const id = reportId(value);
  return id ? `/dashboard?report=${id}` : '/dashboard';
}

export function readDashboardReport(accountId) {
  try {
    return reportId(window.localStorage.getItem(selectionKey(accountId)));
  } catch {
    return '';
  }
}

export function rememberDashboardReport(value, accountId) {
  const id = reportId(value);
  if (!id) return;
  try {
    window.localStorage.setItem(selectionKey(accountId), id);
  } catch {
    // The report URL still works when browser storage is unavailable.
  }
}
