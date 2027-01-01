/** Loaded into the website's server by the dashboard's tests: every request to the outside goes to the stand-in. */
const { gunzipSync } = require('zlib');
const real = globalThis.fetch;
const isLocal = (url) => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
globalThis.fetch = async function fetch(input, init) {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (isLocal(url) || !process.env.STAND_IN_URL) return real(input, init);
  const headers = new Headers(request.headers);
  headers.set('x-stand-in-url', request.url);
  let body = ['GET', 'HEAD'].includes(request.method) ? undefined : Buffer.from(await request.arrayBuffer());
  // PostHog compresses its events. As text they would be damaged, and the stand-in reads JSON
  if (body?.[0] === 0x1f && body[1] === 0x8b) { body = gunzipSync(body); headers.delete('content-encoding'); }
  headers.delete('content-length');
  return real(`${process.env.STAND_IN_URL}/`, { method: request.method, headers, body, signal: init?.signal ?? request.signal });
};
