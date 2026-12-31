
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
const { sites, launch, openSite } = require('./lib/open-site');

const replace = {
  ...(process.argv[2] ? { 'content/main.js': process.argv[2] } : {}),
  ...(process.argv[3] ? { 'styles/injected.css': process.argv[3] } : {}),
};
const PROMPT = 'write a welcome email';
const REWRITE = 'Write a warm welcome email for new chess club members.';

(async () => {
  const browser = await launch();
  let failed = 0;

  async function open(site, rewrite = REWRITE, db = { library: [{ title: 'Greeting', text: 'Say hello to the club' }], contextBlocks: [] }) {
    return openSite(browser, site, { replace, connect: (page) => page.evaluate(({ reply, db }) => {
      const score = { before: { total: 40 }, after: { total: 85 } };
      window.__upgrades = 0;
      const answer = (m) => {
        if (m.type === 'UPGRADE_PROMPT') { window.__upgrades++; if (window.__limited) return { status: 429, error: 'rate_limited', message: 'Too many requests. Try again.' }; if (window.__down) return window.__down === 'worker' ? { error: 'UPGRADE_FAILED' } : { rewritten: 'Basic words.', score, isLlmApi: false, path: 'fallback', aiFailed: window.__down === 'server' }; return { rewritten: reply, score, isLlmApi: true, path: 'legacy' }; }
        return m.type === 'GET_DATABASE' ? db : {};
      };
      const area = { get: (k, cb) => { cb?.({}); return Promise.resolve({}); }, set: (v, cb) => { cb?.(); return Promise.resolve(); }, remove: (k, cb) => cb?.() };
      const ev = { addListener() {}, removeListener() {} };
      window.chrome = { runtime: { id: 'x', getURL: (p) => 'https://ext.invalid/' + p, onMessage: ev, onConnect: ev, sendMessage: (m, cb) => { const a = answer(m); cb?.(a); return Promise.resolve(a); }, getManifest: () => ({}) }, storage: { local: area, sync: area, onChanged: ev } };
    }, { reply: rewrite, db }) });
  }

  async function openPreview(site, rewrite) {
    const ui = await open(site, rewrite);
    await ui.type(PROMPT);
    await ui.click('#promptpro-upgrade-btn');
    await ui.page.waitForFunction((t) => document.getElementById('promptpro-preview')?.textContent.includes(t), (rewrite || REWRITE).slice(0, 12));
    return ui;
  }

  const tests = [];
  const test = (...args) => tests.push(args);

  async function runTest(name, start, run) {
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
    test(`${site}: Apply upgrade puts the rewrite in the message box`, () => openPreview(site), async (ui, before) => {
      await ui.click('#promptpro-apply-btn');
      for (let i = 0; i < 30 && await ui.isOpen(); i++) await ui.page.waitForTimeout(100); // it closes once the text is in
      return {
        'rewrite applied': (await ui.text()) === REWRITE,
        'preview closed': !(await ui.isOpen()),
        'click stayed out of the page': (await ui.pageClicks()) === before,
      };
    });
  }

  test('Cancel closes the preview and keeps the prompt', () => openPreview('ChatGPT'), async (ui, before) => {
    await ui.click('.promptpro-action-btn--cancel');
    return {
      'prompt kept': (await ui.text()) === PROMPT,
      'preview closed': !(await ui.isOpen()),
      'click stayed out of the page': (await ui.pageClicks()) === before,
    };
  });

  test('The tone menu opens and a tone can be picked', () => openPreview('ChatGPT'), async (ui) => {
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

  test('The rewrite can be edited before applying', () => openPreview('ChatGPT'), async (ui) => {
    await ui.click('#promptpro-preview');
    await ui.page.keyboard.press('Control+End');
    await ui.page.keyboard.type(' Keep it short.');
    await ui.click('#promptpro-apply-btn');
    return { 'edited text applied': (await ui.text()) === `${REWRITE} Keep it short.` };
  });

  test('Blanks are filled in, then applied', () => openPreview('ChatGPT', 'Write a welcome email for {{club}} members.'), async (ui) => {
    await ui.click('#promptpro-apply-btn');
    await ui.click('.promptpro-var-input');
    await ui.page.keyboard.type('Rook');
    await ui.click('.promptpro-vars-footer-btn--apply');
    return { 'filled text applied': (await ui.text()) === 'Write a welcome email for Rook members.' };
  });

  test('A click on the page closes the preview, which then blocks nothing', () => openPreview('ChatGPT'), async (ui) => {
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
    test(`${site}: a saved prompt can be picked from the backslash menu`, () => open(site), async (ui) => {
      await ui.type('\\');
      const before = await ui.pageClicks();
      await ui.click('.promptpro-slash-menu__item');
      return {
        'saved prompt inserted': (await ui.text()) === 'Say hello to the club',
        'click stayed out of the page': (await ui.pageClicks()) === before,
      };
    });
  }

  test('A long rewrite scrolls with the wheel', () => openPreview('ChatGPT', 'Write one more line.\n'.repeat(60)), async (ui) => ({
    'preview scrolled': (await ui.wheel('#promptpro-preview', 150)) > 0,
  }));

  test('The tone menu fits in the window, scrolls, and is closed next time', () => openPreview('ChatGPT'), async (ui) => {
    await ui.page.setViewportSize({ width: 1280, height: 660 });
    await ui.click('.promptpro-dropdown__trigger');
    const b = await ui.page.locator('.promptpro-dropdown__menu').boundingBox();
    const scrolled = await ui.wheel('.promptpro-dropdown__menu', 60);
    await ui.page.mouse.click(20, 20);
    await ui.page.waitForTimeout(300);
    await ui.click('#promptpro-upgrade-btn');
    return {
      'menu inside the window': b.y >= 0 && b.y + b.height <= 660,
      'menu scrolled': scrolled > 0,
      'preview open again': await ui.isOpen(),
      'tone menu closed again': !(await ui.page.locator('.promptpro-dropdown__menu').isVisible()),
    };
  });

  test('After an error every button shown works', async () => {
    const ui = await open('ChatGPT');
    await ui.page.evaluate(() => { window.__limited = true; });
    await ui.type(PROMPT);
    await ui.click('#promptpro-upgrade-btn');
    return ui;
  }, async (ui) => {
    const shown = (selector) => ui.page.locator(selector).first().isVisible();
    const checks = {
      'message shown': (await ui.page.locator('#promptpro-preview').innerText()).includes('Too many requests'),
      'no dead buttons': !(await shown('#promptpro-apply-btn')) && !(await shown('#promptpro-diff-toggle')),
    };
    await ui.page.evaluate(() => { window.__limited = false; });
    await ui.click('.promptpro-action-btn--retry');
    await ui.click('#promptpro-apply-btn');
    return { ...checks, 'Try again, then Apply, works': (await ui.text()) === REWRITE };
  });

  for (const down of ['server', 'worker']) {
    test(`Without the AI it says so, and both Apply and Try again work (${down})`, async () => {
      const ui = await open('ChatGPT');
      await ui.page.evaluate((d) => { window.__down = d; }, down);
      await ui.type(PROMPT);
      await ui.click('#promptpro-upgrade-btn');
      return ui;
    }, async (ui) => {
      const says = () => ui.page.locator('#promptpro-change-summary').innerText();
      const shown = (selector) => ui.page.locator(selector).first().isVisible();
      await ui.page.locator('#promptpro-apply-btn').waitFor();
      const checks = {
        'says the AI is missing': /AI isn't available right now.*basic rewrite/i.test(await says()),
        'no score as if it were as good': !(await shown('.promptpro-score-container')),
        'Apply is there': await shown('#promptpro-apply-btn'),
      };
      if (process.env.SHOTS) await ui.page.screenshot({ path: `${process.env.SHOTS}/basic-${down}.png` });
      await ui.page.evaluate(() => { window.__down = null; });
      await ui.click('.promptpro-action-btn--retry');
      await ui.page.waitForFunction((t) => document.getElementById('promptpro-preview')?.textContent.includes(t), REWRITE.slice(0, 12));
      const back = !/basic rewrite/i.test(await says()) && !(await shown('.promptpro-action-btn--retry')) && (await shown('.promptpro-score-container'));
      await ui.click('#promptpro-apply-btn');
      return { ...checks, 'with the AI back nothing of it is left': back, 'Try again, then Apply, works': (await ui.text()) === REWRITE };
    });
  }

  test('A basic rewrite that was chosen is not called a failure', async () => {
    const ui = await open('ChatGPT');
    await ui.page.evaluate(() => { window.__down = 'chosen'; });
    await ui.type(PROMPT);
    await ui.click('#promptpro-upgrade-btn');
    return ui;
  }, async (ui) => {
    await ui.page.locator('#promptpro-apply-btn').waitFor();
    const says = await ui.page.locator('#promptpro-change-summary').innerText();
    return { 'named': /basic rewrite/i.test(says), 'no failure': !/available/i.test(says), 'no Try again': !(await ui.page.locator('.promptpro-action-btn--retry').isVisible()) };
  });

  test('One preview remains when the site redraws its message box', () => open('ChatGPT'), async (ui) => {
    for (let i = 0; i < 2; i++) {
      await ui.page.evaluate(() => { const c = document.getElementById('c'); const n = c.cloneNode(true); n.querySelectorAll('.promptpro-container').forEach((e) => e.remove()); c.replaceWith(n); });
      await ui.page.waitForSelector('#promptpro-upgrade-btn');
    }
    return { 'one preview': (await ui.page.locator('#promptpro-popover').count()) === 1 };
  });

  const DB = {
    contextBlocks: [{ title: 'Tech stack', content: 'React and Postgres' }, { title: 'Chess club', content: 'A club for beginners' }],
    library: [{ title: 'Claude Prompt', text: '**Role:** Chemist\n**Task:** Explain esters. Use tables.' }, ...Array.from({ length: 20 }, (_, i) => ({ title: `Saved ${i}`, text: `Prompt text ${i}` }))],
  };
  for (const site of Object.keys(sites)) {
    test(`${site}: the backslash menu lists context blocks and saved prompts above the message box`, () => open(site, REWRITE, DB), async (ui) => {
      await ui.type('invite people to the chess club \\');
      await ui.page.waitForTimeout(300);
      const menu = await ui.page.locator('#promptpro-slash-menu').boundingBox();
      const box = await ui.page.locator('#c').boundingBox();
      const texts = (selector) => ui.page.locator(`.promptpro-slash-menu__${selector}`).allTextContents();
      const titles = await texts('item-title');
      return {
        'both sections': (await texts('category')).join() === 'Context blocks,Saved prompts',
        'best match first': titles[0] === 'Chess club',
        'plain, telling titles': titles.includes('Explain esters'),
        'lined up with the message box': Math.abs(menu.x - box.x) < 2 && Math.abs(menu.width - box.width) < 2,
        'directly above it': box.y - (menu.y + menu.height) > 0 && box.y - (menu.y + menu.height) < 16,
        'scrolls with the wheel': (await ui.wheel('#promptpro-slash-menu', 200)) > 0,
      };
    });
  }

  test('The backslash menu filters by content and works from the keyboard', () => open('Claude', REWRITE, DB), async (ui) => {
    const menu = ui.page.locator('#promptpro-slash-menu');
    await ui.type('use \\postgres');
    let found = [];
    for (let i = 0; i < 30 && found.join() !== 'Tech stack'; i++) { // the menu may still be filtering
      if (i) await ui.page.waitForTimeout(100);
      found = await ui.page.locator('.promptpro-slash-menu__item-title').allInnerTexts();
    }
    await ui.page.keyboard.press('Enter');
    const inserted = await ui.text();
    await ui.page.keyboard.type(' \\');
    const back = await menu.waitFor({ timeout: 3000 }).then(() => true, () => false);
    await ui.page.keyboard.press('Escape');
    await ui.page.keyboard.type('sa');
    return {
      'found by content': found.join() === 'Tech stack',
      'Enter inserts it': /^use\sReact and Postgres$/.test(inserted),
      'opens again': back,
      'Escape keeps it closed': (await menu.count()) === 0,
    };
  });

  // Each test has a browser window of its own, so a few can run at once
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (tests.length) await runTest(...tests.shift());
  }));

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nAll click tests passed');
  process.exit(failed ? 1 : 0);
})();
