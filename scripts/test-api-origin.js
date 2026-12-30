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
const PROD = 'https://app.promptpro.one';
for (const bad of ['https://evil.vercel.app', 'https://prompt-pro-evil.com', PROD + '.evil.com', 'http://app.promptpro.one', 'https://promptpro.one', 'https://prompt-pro-liart.vercel.app', 'javascript:alert(1)', '', undefined]) {
  assert.strictEqual(store.ok(bad), false, String(bad)); assert.strictEqual(dev.ok(bad), false, String(bad));
  assert.strictEqual(store.safe(bad), PROD);
}
assert.strictEqual(store.ok(PROD + '/dashboard'), true);
assert.strictEqual(store.ok('http://localhost:3000'), false); assert.strictEqual(dev.safe('http://localhost:3000/x'), 'http://localhost:3000');
assert(!/=\s*session\.apiBase\s*\|\|/.test(sw), 'raw session.apiBase is used as a request target');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const patterns = [...manifest.host_permissions, ...manifest.content_scripts.flatMap((c) => c.matches)];
assert(!patterns.includes('https://*.vercel.app/*'), 'manifest must not trust every vercel.app site');
// A session linked at the old address goes on at the new one
assert.strictEqual(store.safe('https://prompt-pro-liart.vercel.app'), PROD);
assert(patterns.includes(`${PROD}/*`) && !patterns.some((p) => /vercel\.app|accounts\.dev/.test(p)), 'the manifest names the app address, and no old one');
for (const file of ['background/service-worker.js', 'background/analytics.js', 'background/account-sync.js', 'background/upgrades.js', 'background/sign-in.js', 'content/main.js', 'content/panel-bridge.js']) {
  assert(!fs.readFileSync(path.join(root, file), 'utf8').includes('prompt-pro-liart'), `${file} still uses the old address`);
}
console.log('PASS  API origin allowlist');
