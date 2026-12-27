/**
 * Runs the real content scripts on the live Grok or Gemini page, signed out, with a stand-in
 * PromptPro account. The page is taken offline before anything is typed, so nothing can be sent.
 * Not part of the test run: it needs the internet, and the sites change.
 *   node scripts/live/check-site.cjs <grok|gemini> [width] [folder for pictures]
 */
const path = require('path'); const fs = require('fs'); const os = require('os');
const root = path.join(__dirname, '../..'); const lib = (f) => require(path.join(root, 'scripts/lib', f));
const { launch } = lib('open-site.js'); const { boot } = lib('boot-worker.js'); const { cloud, session, uuid } = lib('fake-cloud.js');
const URLS = { grok: 'https://grok.com/', gemini: 'https://gemini.google.com/app' };
(async () => {
  const site = process.argv[2]; const viewport = { width: Number(process.argv[3] || 1280), height: 800 };
  const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
  const blocks = [{ id: uuid(1), title: 'Brand voice', content: 'Warm, short sentences.\nNever say "synergy".', projectId: ACME.id, active: true, createdAt: '2026-01-01T00:00:00Z' }];
  const server = cloud({ user_1: { projects: [ACME], blocks } });
  const worker = boot({ server: (c) => c.url.endsWith('/api/upgrade') ? { status: 200, body: { success: true, rewritten: 'First line of the rewrite.\n\nSecond line of it.', path: 'v4' } } : c.url.endsWith('/api/entitlement') ? { status: 200, body: { tier: 'max' } } : server.server(c),
    store: { projects: [ACME], currentProjectId: ACME.id, promptDb: { history: [], library: [{ id: 'l1', title: 'Saved one', text: 'Saved line one\nSaved line two' }], historyLimit: 50, contextBlocks: blocks }, contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false }, authSession: session('user_1'), lastUserId: 'user_1' } });
  const browser = await launch();
  const ctx = await browser.newContext({ viewport, bypassCSP: true, colorScheme: 'dark' });
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  await page.goto(URLS[site], { timeout: 60000, waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000);
  console.log('title', await page.title(), '| editors', await page.locator('[contenteditable="true"]').count());
  const folder = process.argv[4] || path.join(os.tmpdir(), 'promptpro-live'); fs.mkdirSync(folder, { recursive: true });
  const shot = (n) => page.screenshot({ path: path.join(folder, `${site}-${viewport.width}-${n}.png`) });
  await shot('0');
  if (!(await page.locator('[contenteditable="true"]').count())) { console.log((await page.locator('body').innerText()).slice(0, 400)); return browser.close(); }
  await ctx.setOffline(true); // from here on nothing can leave this computer
  if (await page.evaluate(() => fetch('/', { cache: 'no-store' }).then(() => true, () => false))) throw new Error('still online');
  await page.exposeFunction('__send', (m) => worker.send(m.type, m.payload));
  await page.exposeFunction('__storage', (op, arg) => worker.local[op](arg));
  await page.evaluate((cssUrl) => {
    const ls = []; window.__changed = (c) => ls.forEach((l) => l(c, 'local'));
    const call = (op) => (a, cb) => { const p = window.__storage(op, a); if (cb) p.then(cb); return p; }; const event = { addListener() {}, removeListener() {} };
    window.chrome = { runtime: { id: 'ext', getManifest: () => ({ version: '1' }), onMessage: event, onConnect: event, getURL: (p) => (p.endsWith('.css') ? cssUrl : `https://ext.invalid/${p}`), sendMessage: (m, cb) => { const p = window.__send(m); if (cb) p.then(cb); return p; } }, storage: { local: { get: call('get'), set: call('set'), remove: call('remove') }, onChanged: { addListener: (l) => ls.push(l) } } };
  }, `data:text/css,${encodeURIComponent(fs.readFileSync(path.join(root, 'styles/injected.css'), 'utf8'))}`);
  worker.onStorage((c) => page.evaluate((x) => window.__changed?.(x), JSON.parse(JSON.stringify(c))).catch(() => {}));
  const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
  const css = read('styles/injected.css');
  await page.addStyleTag({ content: css });
  for (const f of JSON.parse(read('manifest.json')).content_scripts[0].js) await page.evaluate(read(f));
  await page.waitForTimeout(4000);
  const box = page.locator('[data-query-bar-editor], [data-test-id="prompt-input"], .ql-editor').first();
  const text = () => box.evaluate((e) => e.innerText);
  const where = async () => page.evaluate(() => { const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(','); }; const c = document.querySelector('.promptpro-container'); return { container: r(c), form: r(document.querySelector('form')), upgrade: r(document.querySelector('#promptpro-upgrade-btn')), siblings: c && [...c.parentElement.children].map((e) => `${e.tagName}.${e.getAttribute('aria-label') || e.className.slice?.(0, 20)} ${r(e)}`) }; });
  console.log('empty', JSON.stringify(await where())); await shot('1-empty');
  if (!(await page.locator('.promptpro-picker-btn').count())) { console.log('NO BUTTON', errors); return browser.close(); }
  const step = async (name, run) => { try { await run(); } catch (e) { console.log(name, 'ERR', e.message.split('\n')[0]); await shot(`err-${name}`); } };
  const panel = page.locator('.promptpro-picker');
  await step('type', async () => { await box.click(); await page.keyboard.type('Write about the new menu', { delay: 20 }); await page.waitForTimeout(1200); console.log('typed', JSON.stringify(await text()), JSON.stringify(await where())); await shot('2-typed'); });
  await step('attach', async () => { await page.click('.promptpro-picker-btn', { timeout: 5000 }); await page.waitForTimeout(500); await shot('3-panel'); await panel.locator('[data-key="attach"]').click({ timeout: 5000 }); await page.waitForTimeout(1500); console.log('attached', JSON.stringify(await text())); await shot('4-attached'); });
  await step('type-after', async () => { await page.keyboard.type(' please', { delay: 20 }); await page.waitForTimeout(1200); console.log('typed on', JSON.stringify((await text()).slice(-60))); });
  await step('+ and ✓', async () => { const add = page.locator('.promptpro-picker-add'); const label = () => add.getAttribute('aria-label'); console.log('capsule', await label()); await add.click({ timeout: 5000 }); await page.waitForTimeout(1200); console.log('✓ pressed', await label(), JSON.stringify(await text())); await add.click(); await page.waitForTimeout(1200); console.log('+ pressed', await label(), JSON.stringify(await text())); });
  await step('upgrade+apply', async () => { await page.click('#promptpro-upgrade-btn', { timeout: 5000 }); await page.waitForTimeout(3500); await shot('5-preview'); await page.click('#promptpro-apply-btn', { timeout: 5000 }); await page.waitForTimeout(1500); console.log('applied', JSON.stringify(await text())); await shot('6-applied'); });
  await step('remove', async () => { await page.click('.promptpro-picker-btn', { timeout: 5000 }); await page.waitForTimeout(400); await panel.locator('[data-key="remove"]').click({ timeout: 5000 }); await page.waitForTimeout(1200); console.log('removed', JSON.stringify(await text())); });
  await step('plain apply', async () => { if (await panel.isVisible()) await page.keyboard.press('Escape'); await panel.waitFor({ state: 'hidden', timeout: 3000 }); await page.click('#promptpro-upgrade-btn', { timeout: 5000 }); await page.waitForTimeout(3500); await page.click('#promptpro-apply-btn', { timeout: 5000 }); await page.waitForTimeout(1500); console.log('plain applied', JSON.stringify(await text())); });
  await step('menu', async () => { await box.click(); await page.waitForTimeout(300); await page.keyboard.press('Control+A'); await page.waitForTimeout(100); await page.keyboard.press('Delete'); await page.keyboard.type('\\Saved', { delay: 40 }); await page.waitForTimeout(900); await shot('7-menu'); await page.locator('.promptpro-slash-menu__item').first().waitFor({ timeout: 2000 }); await page.keyboard.press('Enter'); await page.waitForTimeout(1200); console.log('menu', JSON.stringify(await text()), 'url', page.url()); });
  await step('ghost', async () => { await box.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); await page.keyboard.type('Write about the', { delay: 40 }); await page.waitForTimeout(900); console.log('ghost', JSON.stringify(await text()), await page.locator('.promptpro-ghost-text').count()); await shot('8-ghost'); await page.keyboard.press('Tab'); await page.waitForTimeout(500); console.log('tab', JSON.stringify(await text())); });
  await step('clear', async () => { await box.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete'); });
  console.log('page errors', errors.slice(0, 4), 'url', page.url());
  await browser.close();
})().catch((e) => { console.log('FAILED', e.message.slice(0, 400)); process.exit(1); });
