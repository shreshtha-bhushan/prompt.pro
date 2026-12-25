/** Prompts and tokens must only ever go to PromptPro's own origin. */
const fs = require('fs'); const path = require('path'); const vm = require('vm'); const assert = require('assert');
const root = path.join(__dirname, '..');
const sw = fs.readFileSync(path.join(root, 'background/service-worker.js'), 'utf8').replace(/\r\n/g, '\n');
const start = sw.indexOf('const PROD_API_BASE'); const end = sw.indexOf('async function getCookieToken');
assert(start > 0 && end > start, 'allowlist block not found');
function load(manifest) {
  const ctx = { URL, chrome: { runtime: { getManifest: () => manifest } } };
  vm.runInNewContext(sw.slice(start, end) + '\nthis.safe = safeApiBase; this.ok = isAllowedApiBase;', ctx);
  return ctx;
}
const store = load({ update_url: 'https://clients2.google.com/service/update2/crx' }); const dev = load({});
const PROD = 'https://prompt-pro-liart.vercel.app';
for (const bad of ['https://evil.vercel.app', 'https://prompt-pro-evil.com', PROD + '.evil.com', 'http://prompt-pro-liart.vercel.app', 'javascript:alert(1)', '', undefined]) {
  assert.strictEqual(store.ok(bad), false, String(bad)); assert.strictEqual(dev.ok(bad), false, String(bad));
  assert.strictEqual(store.safe(bad), PROD);
}
assert.strictEqual(store.ok(PROD + '/dashboard'), true);
assert.strictEqual(store.ok('http://localhost:3000'), false); assert.strictEqual(dev.safe('http://localhost:3000/x'), 'http://localhost:3000');
assert(!/=\s*session\.apiBase\s*\|\|/.test(sw), 'raw session.apiBase is used as a request target');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const patterns = [...manifest.host_permissions, ...manifest.content_scripts.flatMap((c) => c.matches)];
assert(!patterns.includes('https://*.vercel.app/*'), 'manifest must not trust every vercel.app site');
console.log('PASS  API origin allowlist');
