const endpoints = /^\/api\/(?:health|session|accounts|reports(?:\/[1-9][0-9]{0,18})?|import\/(?:preview|sales-report|inventory-report|payment-report))$/;
const maxBody = 2 * 1024 * 1024;
export const config = { path: '/api/*' };

function error(status, detail) {
  return Response.json({ detail }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export default async function handler(request) {
  const incoming = new URL(request.url);
  if (!endpoints.test(incoming.pathname)) return error(404, 'Endpoint not found.');
  const read = request.method === 'GET' || request.method === 'HEAD';
  if (!read && !['POST', 'DELETE'].includes(request.method)) return error(405, 'Method not allowed.');
  if (!read && request.headers.get('origin') !== incoming.origin) {
    return error(403, 'Open BizIntel from its public site address.');
  }

  let upstream;
  try {
    upstream = new URL(process.env.BIZINTEL_API_ORIGIN);
    if (upstream.protocol !== 'https:' || upstream.username || upstream.password ||
        upstream.pathname !== '/' || upstream.search || upstream.hash) throw new Error();
  } catch {
    return error(503, 'The workspace server address is not configured.');
  }
  upstream.pathname = incoming.pathname;
  upstream.search = incoming.search;

  const headers = new Headers();
  for (const name of ['cookie', 'content-type']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (!read) headers.set('Origin', upstream.origin);

  try {
    if (Number(request.headers.get('content-length')) > maxBody) return error(413, 'Choose a file no larger than 2 MB.');
    const body = request.body ? await request.arrayBuffer() : undefined;
    if (body && body.byteLength > maxBody) return error(413, 'Choose a file no larger than 2 MB.');
    const response = await fetch(upstream, { method: request.method, headers, body, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) return error(502, 'The workspace server redirected unexpectedly.');
    const output = new Headers({ 'Cache-Control': 'no-store' });
    const contentType = response.headers.get('content-type');
    if (contentType) output.set('Content-Type', contentType);
    for (const cookie of response.headers.getSetCookie()) output.append('Set-Cookie', cookie);
    return new Response(response.body, { status: response.status, headers: output });
  } catch {
    return error(502, 'Could not reach the workspace server. Try again shortly.');
  }
}
