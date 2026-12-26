
/**
 * Clicks the extension's floating panels with a real mouse in real Chrome, using the
 * real content/main.js and styles/injected.css. The panels live in a Shadow DOM host
 * that ignores the mouse, so each one has to turn clicks back on for itself; when one
 * does not, the click lands on the page behind it.
 *
 *   npm i --no-save playwright-core
 *   node scripts/test-preview-clicks.js [path/to/main.js] [path/to/injected.css]
 *
 * Set CHROME_PATH if Chrome is not in a standard location.
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright-core');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(process.argv[2] || path.join(root, 'content', 'main.js'), 'utf8');
const styles = fs.readFileSync(process.argv[3] || path.join(root, 'styles', 'injected.css'), 'utf8');

const css = `<style>body{margin:0;font:14px sans-serif}.row{display:flex;gap:8px;align-items:center}
.box{border:1px solid #999;border-radius:20px;padding:10px;width:640px;margin:560px auto 0}
[contenteditable]{min-height:24px;min-width:300px;flex:1}button{min-width:32px;height:32px}main{display:flow-root;height:760px}</style>`;
const sites = {
  ChatGPT: ['https://chatgpt.com/', `<main><form class="box" id="c"><div class="row">
    <button type="button" aria-label="Add files and more"></button>
    <div contenteditable="true" id="prompt-textarea" class="ProseMirror"><p></p></div>
    <button type="button" data-testid="send-button" aria-label="Send message"></button></div></form></main>`],
  Claude: ['https://claude.ai/chat/1', `<main><div class="box" id="c">
    <div contenteditable="true" class="ProseMirror" aria-label="Write your prompt to Claude"><p></p></div>
    <div class="row"><button type="button" aria-label="Add content"></button>
    <button type="button" aria-label="Send message"></button></div></div></main>`],
};
const PROMPT = 'write a welcome email';
const REWRITE = 'Write a warm welcome email for new chess club members.';

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    args: ['--no-sandbox'],
  });
  let failed = 0;

  async function open(site, rewrite = REWRITE) {
    const [url, body] = sites[site];
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await context.route('**/*', (r) => {
      if (r.request().url().endsWith('/styles/injected.css')) {
        return r.fulfill({ contentType: 'text/css', headers: { 'access-control-allow-origin': '*' }, body: styles });
      }
      return r.request().isNavigationRequest()
        ? r.fulfill({ contentType: 'text/html', body: `<!doctype html>${css}<body>${body}</body>` })
        : r.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(url);
    await page.evaluate((reply) => {
      const db = { library: [{ title: 'Greeting', text: 'Say hello to the club' }], contextBlocks: [] };
      const score = { before: { total: 40 }, after: { total: 85 } };
      window.__upgrades = 0;
      window.__pageClicks = 0;
      document.addEventListener('click', (e) => { if (e.target.id !== 'promptpro-host') window.__pageClicks++; }, true);
      const answer = (m) => {
        if (m.type === 'UPGRADE_PROMPT') { window.__upgrades++; return { rewritten: reply, score, isLlmApi: true, path: 'legacy' }; }
        return m.type === 'GET_DATABASE' ? db : {};
      };
      const area = { get: (k, cb) => { cb?.({}); return Promise.resolve({}); }, set: (v, cb) => { cb?.(); return Promise.resolve(); }, remove: (k, cb) => cb?.() };
      const ev = { addListener() {}, removeListener() {} };
      window.chrome = { runtime: { id: 'x', getURL: (p) => 'https://ext.invalid/' + p, onMessage: ev, sendMessage: (m, cb) => { const a = answer(m); cb?.(a); return Promise.resolve(a); }, getManifest: () => ({}) }, storage: { local: area, sync: area, onChanged: ev } };
    }, rewrite);
    await page.addScriptTag({ content: source });
    await page.waitForSelector('#promptpro-upgrade-btn');

    const editor = page.locator('#c [contenteditable]');
    const ui = {
      page,
      close: () => context.close(),
      text: async () => (await editor.innerText()).trim(),
      isOpen: () => page.locator('#promptpro-popover').isVisible(),
      pageClicks: () => page.evaluate(() => window.__pageClicks),
      type: async (text) => { await editor.click(); await page.keyboard.type(text); },
      // A raw mouse click: it goes to whatever is on top at that point, as a user's would
      async click(selector) {
        const el = page.locator(selector).first();
        await el.waitFor({ state: 'visible' });
        await page.waitForTimeout(350); // opening animation
        const b = await el.boundingBox();
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
        await page.waitForTimeout(250);
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      },
    };
    return ui;
  }

  async function openPreview(site, rewrite) {
    const ui = await open(site, rewrite);
    await ui.type(PROMPT);
    await ui.click('#promptpro-upgrade-btn');
    await ui.page.waitForFunction((t) => document.getElementById('promptpro-preview')?.textContent.includes(t), (rewrite || REWRITE).slice(0, 12));
    return ui;
  }

  async function test(name, start, run) {
    let ui;
    let why = '';
    try {
      ui = await start();
      const before = await ui.pageClicks();
      const checks = await run(ui, before);
      why = Object.keys(checks).filter((k) => !checks[k]).join(', ');
    } catch (e) {
      why = e.message.split('\n')[0];
    }
    if (why) failed++;
    console.log(`${why ? 'FAIL' : 'PASS'}  ${name}${why ? '  -> not true: ' + why : ''}`);
    await ui?.close();
  }

  for (const site of Object.keys(sites)) {
    await test(`${site}: Apply upgrade puts the rewrite in the message box`, () => openPreview(site), async (ui, before) => {
      await ui.click('#promptpro-apply-btn');
      return {
        'rewrite applied': (await ui.text()) === REWRITE,
        'preview closed': !(await ui.isOpen()),
        'click stayed out of the page': (await ui.pageClicks()) === before,
      };
    });
  }

  await test('Cancel closes the preview and keeps the prompt', () => openPreview('ChatGPT'), async (ui, before) => {
    await ui.click('.promptpro-action-btn--cancel');
    return {
      'prompt kept': (await ui.text()) === PROMPT,
      'preview closed': !(await ui.isOpen()),
      'click stayed out of the page': (await ui.pageClicks()) === before,
    };
  });

  await test('The tone menu opens and a tone can be picked', () => openPreview('ChatGPT'), async (ui) => {
    const upgrades = await ui.page.evaluate(() => window.__upgrades);
    await ui.click('.promptpro-dropdown__trigger');
    const menuOpen = await ui.page.locator('.promptpro-dropdown__menu').isVisible();
    await ui.click('.promptpro-dropdown__item:not(.promptpro-dropdown__item--active)');
    await ui.page.waitForTimeout(800);
    return {
      'menu opened': menuOpen,
      'preview still open': await ui.isOpen(),
      'new rewrite requested': (await ui.page.evaluate(() => window.__upgrades)) === upgrades + 1,
    };
  });

  await test('The rewrite can be edited before applying', () => openPreview('ChatGPT'), async (ui) => {
    await ui.click('#promptpro-preview');
    await ui.page.keyboard.press('Control+End');
    await ui.page.keyboard.type(' Keep it short.');
    await ui.click('#promptpro-apply-btn');
    return { 'edited text applied': (await ui.text()) === `${REWRITE} Keep it short.` };
  });

  await test('Blanks are filled in, then applied', () => openPreview('ChatGPT', 'Write a welcome email for {{club}} members.'), async (ui) => {
    await ui.click('#promptpro-apply-btn');
    await ui.click('.promptpro-var-input');
    await ui.page.keyboard.type('Rook');
    await ui.click('.promptpro-vars-footer-btn--apply');
    return { 'filled text applied': (await ui.text()) === 'Write a welcome email for Rook members.' };
  });

  await test('A click on the page closes the preview, which then blocks nothing', () => openPreview('ChatGPT'), async (ui) => {
    const apply = await ui.page.locator('#promptpro-apply-btn').boundingBox();
    await ui.page.mouse.click(20, 20);
    await ui.page.waitForTimeout(400);
    const closed = !(await ui.isOpen());
    const before = await ui.pageClicks();
    await ui.page.mouse.click(apply.x + apply.width / 2, apply.y + apply.height / 2);
    return {
      'preview closed': closed,
      'page gets clicks there again': (await ui.pageClicks()) === before + 1,
    };
  });

  for (const site of Object.keys(sites)) {
    await test(`${site}: a saved prompt can be picked from the backslash menu`, () => open(site), async (ui) => {
      await ui.type('\\');
      const before = await ui.pageClicks();
      await ui.click('.promptpro-slash-menu__item');
      return {
        'saved prompt inserted': (await ui.text()) === 'Say hello to the club',
        'click stayed out of the page': (await ui.pageClicks()) === before,
      };
    });
  }

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nAll click tests passed');
  process.exit(failed ? 1 : 0);
})();
