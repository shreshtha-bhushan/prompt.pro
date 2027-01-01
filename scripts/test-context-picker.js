/**
 * The context capsule and panel beside the message box: the real content scripts in real Chrome,
 * connected to the real service worker code. Only the server and the sites' pages are stand-ins.
 *
 *   npm i --no-save playwright-core
 *   node scripts/test-context-picker.js [part of a test's name]
 *
 * Set CHROME_PATH if Chrome is not in a standard location, and SHOTS to a folder for pictures.
 */
const assert = require('assert'); const path = require('path');
const { boot, PROD } = require('./lib/boot-worker');
const { cloud, session, uuid } = require('./lib/fake-cloud');
const { sites, launch, openSite, connectWorker } = require('./lib/open-site');

const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
const BETA = { id: uuid(101), name: 'Beta', createdAt: '2026-01-02T00:00:00Z' };
const B = (n, title, content, projectId, active = true) => ({ id: uuid(n), title, content, projectId, active, createdAt: `2026-01-0${n}T00:00:00Z` });
const BLOCKS = [
  B(1, 'Brand voice', 'Warm, short sentences.\nNever say "synergy".', ACME.id), B(2, 'Decisions so far', 'Launch is in March.', ACME.id),
  B(3, 'Beta rules', 'Beta only: formal tone.', BETA.id),
  B(4, 'Newsletter playbook', 'One idea per email.', null), B(5, 'About me', 'I run a small studio.', null, false),
];
const ACME_TEXT = 'Context: Acme Co\n\nBrand voice\nWarm, short sentences.\nNever say "synergy".\n\nDecisions so far\nLaunch is in March.\n\n---\n\n';
const BETA_TEXT = 'Context: Beta\n\nBeta rules\nBeta only: formal tone.\n\n---\n\n';
const VISIT = 'Book your free visit today. Call Northside Kitchens, and we will talk through your ideas together.';
const PROMPT = 'Write this month\'s newsletter about the new menu.';
const REWRITE = 'Write a short newsletter that introduces the new menu.';
const FILE = '<div class="file" contenteditable="false">menu.pdf</div>';
const flat = (text) => text.replace(/\s+/g, '');
const same = (a, b) => assert.strictEqual(flat(a), flat(b));

async function open(browser, site, { blocks = BLOCKS, projects = [ACME, BETA], current = ACME.id, signedIn = true, editor, account, prompt = PROMPT, rewrite = REWRITE, library = [], ...options } = {}) {
  const server = cloud({ user_1: account || { projects, blocks: blocks.map(({ active, ...b }) => b) } });
  const worker = boot({
    server: (call) => {
      if (call.url.endsWith('/api/upgrade')) return { status: 200, body: { success: true, rewritten: rewrite, path: 'v4' } };
      return call.url.endsWith('/api/entitlement') ? { status: 200, body: { tier: 'max' } } : server.server(call);
    },
    store: {
      settings: { autocompleteEnabled: true }, // off until the user turns it on
      projects, currentProjectId: current, promptDb: { history: [], library, historyLimit: 50, contextBlocks: blocks },
      contextMeta: { ownerId: signedIn ? 'user_1' : null, checkedAt: Date.now(), failed: false },
      ...(signedIn ? { authSession: session('user_1'), lastUserId: 'user_1' } : {}),
    },
  });
  const ui = await openSite(browser, site, { ...options, editor, connect: connectWorker(worker) });
  if (prompt) await ui.type(prompt);
  await ui.page.waitForTimeout(300);
  const panel = ui.page.locator('.promptpro-picker');
  const submit = panel.locator('[data-key="attach"]');
  return {
    ...ui, worker, server, panel, submit,
    button: ui.page.locator('.promptpro-picker-btn'),
    quick: ui.page.locator('.promptpro-picker-add'),
    /** The capsule's two parts, as words: "Acme Co | Add 2 notes to message" */
    label: async () => `${(await ui.page.locator('.promptpro-picker-btn').innerText()).trim()} | ${await ui.page.locator('.promptpro-picker-add').getAttribute('aria-label')}`,
    openPanel: async () => { await ui.click('.promptpro-picker-btn'); await panel.waitFor({ state: 'visible' }); },
    /** Presses the panel's button, and waits for the panel to close. It closes for a press beside the button too */
    attach: async (name = /^Add \d+ notes?$/) => {
      assert.match(await submit.innerText(), name);
      const before = await ui.text();
      await ui.click('.promptpro-picker [data-key="attach"]'); await panel.waitFor({ state: 'hidden' });
      for (let i = 0; i < 60 && await ui.text() === before; i++) await ui.page.waitForTimeout(50);
      assert.notStrictEqual(await ui.text(), before, 'the notes were not added');
    },
    remove: async () => { await ui.click('.promptpro-picker [data-key="remove"]'); await panel.waitFor({ state: 'hidden' }); },
    /** The keys of the buttons that show below the notes */
    actions: () => panel.locator('.promptpro-glass__main:visible').evaluateAll((all) => all.map((b) => b.dataset.key + (b.getAttribute('aria-disabled') === 'true' ? ' off' : ''))),
    titles: () => panel.locator('.promptpro-picker__home .promptpro-glass__text b').allInnerTexts(),
    /** The user changes March to April in the attached context, then goes back to the end */
    editContext: async () => {
      await ui.editor.evaluate((e) => {
        e.focus();
        const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) if (n.data.includes('March')) { const at = n.data.indexOf('March'); getSelection().setBaseAndExtent(n, at, n, at + 5); return; }
        throw new Error('no context to edit');
      });
      await ui.page.waitForTimeout(50); await ui.page.keyboard.type('April'); await ui.page.waitForTimeout(100);
      await ui.page.keyboard.press('Control+End'); await ui.page.waitForTimeout(50);
    },
    pick: async (name) => {
      await panel.locator('[data-key="projects"]').click(); await panel.locator('.promptpro-picker__projects').getByText(name, { exact: true }).click();
      await ui.page.waitForTimeout(250);
    },
    upgrade: async () => {
      await ui.click('#promptpro-upgrade-btn');
      await ui.page.waitForFunction((t) => document.querySelector('#promptpro-preview')?.textContent.includes(t), REWRITE.slice(0, 20));
      return worker.calls.filter((c) => c.url.endsWith('/api/upgrade')).at(-1).body;
    },
    /** Presses Apply, and waits until the preview closes or an error shows: on a busy computer that takes longer than a moment */
    apply: async () => {
      await ui.click('#promptpro-apply-btn');
      const end = Date.now() + 8000;
      while (await ui.isOpen() && !(await ui.page.locator('.promptpro-toast--error').count()) && Date.now() < end) await ui.page.waitForTimeout(25);
      await ui.page.waitForTimeout(100);
    },
    /** From now on the page is drawn only so often, or never */
    drawEvery: (ms) => ui.page.evaluate((late) => {
      const frame = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (run) => (late === null ? 0 : setTimeout(() => frame(run), late));
    }, ms),
    applyLabel: async () => (await ui.page.locator('#promptpro-apply-btn').innerText()).trim(),
    used: ui.page.locator('#promptpro-context-used'),
    shot: async (name) => { if (process.env.SHOTS) { await ui.page.waitForTimeout(300); await ui.page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`), clip: { x: 300, y: 180, width: 700, height: 500 } }); } },
  };
}

/** The worker answers changes only once the returned function is called, as on a busy computer */
const holdAnswers = ({ worker }) => {
  const { send } = worker; let release;
  const released = new Promise((r) => { release = r; });
  worker.send = async (type, payload) => { if (type.startsWith('CONTEXT_SET_')) await released; return send(type, payload); };
  return release;
};

/** What is sent to the server's autocomplete */
const predicted = (p) => p.worker.calls.filter((c) => c.url.endsWith('/api/autocomplete')).map((c) => c.body.text);

/** On every site */
/** Waits for the capsule's button to say so: on a busy computer that takes longer than a moment */
const shows = async (p, what) => { const end = Date.now() + 5000; while (!what.test(await p.label()) && Date.now() < end) await p.page.waitForTimeout(50); await p.page.waitForTimeout(150); };

/** Apply on a message with Acme's notes, where the editor never takes the selection over */
async function givesUp(p) {
  const start = Date.now();
  await p.apply();
  const took = Date.now() - start;
  same(await p.text(), ACME_TEXT + PROMPT);
  assert.match(await p.page.locator('#promptpro-toast').innerText(), /Couldn't apply\. Copy the text instead\./);
  assert(took > 3500 && took < 7000, `${took} ms`);
  assert.deepStrictEqual([await p.isOpen(), await p.applyLabel(), await p.page.locator('#promptpro-apply-btn').getAttribute('aria-busy')], [true, 'Apply upgrade', null]);
}

const everywhere = {
  'the capsule is visible, clickable and names the project': [{}, async (p) => {
    assert.strictEqual(await p.label(), 'Acme Co | Add 2 notes to message');
    const box = await p.page.locator('.promptpro-picker-cap').boundingBox(); const composer = await p.page.locator('#c').boundingBox();
    assert(box.x > composer.x && box.x + box.width < composer.x + composer.width);
    const before = await p.pageClicks();
    await p.openPanel();
    assert.deepStrictEqual(await p.titles(), ['Brand voice', 'Decisions so far']);
    assert.match(await p.panel.innerText(), /Warm, short sentences\. Never say "synergy"\./);
    await p.panel.getByText('Acme Co', { exact: true }).first().click();
    assert.strictEqual(await p.pageClicks(), before + 1); // only the button itself is on the page
  }],
  'attaching keeps the text already typed': [{}, async (p, site) => {
    await p.openPanel(); await p.shot(`picker-${site}`);
    await p.attach();
    same(await p.text(), ACME_TEXT + PROMPT);
    await p.page.keyboard.type(' Thanks!'); // the cursor is back at the end of the message
    await p.page.waitForTimeout(100);
    same(await p.text(), `${ACME_TEXT}${PROMPT} Thanks!`);
    await p.shot(`attached-${site}`);
  }],
  '+ adds the notes at once, turns into ✓, and ✓ takes them out again': [{}, async (p, site) => {
    await p.click('.promptpro-picker-add'); await shows(p, /Remove/);
    same(await p.text(), ACME_TEXT + PROMPT);
    assert.strictEqual(await p.panel.isVisible(), false);
    assert.strictEqual(await p.label(), 'Acme Co | Remove context from message');
    await p.shot(`capsule-${site}`);
    await p.click('.promptpro-picker-add'); await shows(p, /Add 2/);
    assert.strictEqual(await p.text(), PROMPT);
    assert.strictEqual(await p.label(), 'Acme Co | Add 2 notes to message');
  }],
  'a note named after its own first words is written once, and ✓ takes it out again': [{ blocks: [B(1, 'Book your free visit today. Call Northside Kitchens, and we', VISIT, ACME.id)] }, async (p) => {
    await p.click('.promptpro-picker-add'); await shows(p, /Remove/);
    same(await p.text(), `Context: Acme Co\n\n${VISIT}\n\n---\n\n${PROMPT}`);
    await p.click('.promptpro-picker-add'); await shows(p, /Add 1/);
    assert.strictEqual(await p.text(), PROMPT);
  }],
  'with only notes in the message, ✓ leaves an empty box without blank lines': [{ prompt: '' }, async (p) => {
    const lines = () => p.editor.evaluate((e) => [e.children.length, e.textContent]);
    const before = await lines();
    await p.click('.promptpro-picker-add'); await shows(p, /Remove/);
    same(await p.text(), ACME_TEXT);
    await p.click('.promptpro-picker-add'); await shows(p, /Add 2/);
    assert.deepStrictEqual(await lines(), before);
    await p.page.keyboard.type('Hello'); await p.page.waitForTimeout(100);
    assert.strictEqual(await p.text(), 'Hello');
  }],
  '✓ is + again once the message is sent, and + then adds to the next one': [{}, async (p) => {
    await p.click('.promptpro-picker-add'); await shows(p, /Remove/);
    await p.editor.click(); await p.page.keyboard.press('Control+A'); await p.page.waitForTimeout(50); await p.page.keyboard.press('Backspace'); await shows(p, /Add 2/);
    assert.strictEqual(await p.label(), 'Acme Co | Add 2 notes to message');
    await p.type('And now a poster.');
    await p.click('.promptpro-picker-add'); await shows(p, /Remove/);
    same(await p.text(), `${ACME_TEXT}And now a poster.`);
  }],
  'a double click on + adds the notes and does not take them out again': [{}, async (p) => {
    const { x, y, width, height } = await p.page.locator('.promptpro-picker-add').boundingBox();
    const at = [x + width / 2, y + height / 2];
    await p.page.mouse.click(...at); await p.page.waitForTimeout(220); await p.page.mouse.move(...at);
    await p.page.mouse.down({ clickCount: 2 }); await p.page.mouse.up({ clickCount: 2 }); await p.page.waitForTimeout(500);
    same(await p.text(), ACME_TEXT + PROMPT);
  }],
  'Enter held down on + adds the notes once, and never reaches the message box': [{}, async (p) => {
    await p.page.evaluate(() => { window.__enters = 0; document.querySelector('#c [contenteditable="true"], #c textarea').addEventListener('keydown', (e) => { if (e.key === 'Enter') window.__enters++; }); });
    await p.page.locator('.promptpro-picker-add').focus();
    for (let i = 0; i < 25; i++) { await p.page.keyboard.down('Enter'); await p.page.waitForTimeout(40); }
    await p.page.keyboard.up('Enter'); await p.page.waitForTimeout(300);
    same(await p.text(), ACME_TEXT + PROMPT);
    assert.strictEqual(await p.page.evaluate(() => window.__enters), 0);
    await p.page.keyboard.press('Enter'); // a new press is the user's own again
    assert.strictEqual(await p.page.evaluate(() => window.__enters), 1);
  }],
  'with the notes in the message, the panel offers only to remove them': [{}, async (p) => {
    await p.openPanel(); await p.attach(); await p.openPanel();
    assert.deepStrictEqual(await p.actions(), ['remove']);
  }],
  'another project gives "Update message", and only the new context remains': [{}, async (p, site) => {
    await p.openPanel(); await p.attach(); await p.openPanel(); await p.pick('Beta');
    assert.match(await p.panel.innerText(), /This message has context from Acme Co, not Beta\./);
    await p.shot(`replace-${site}`);
    assert.deepStrictEqual(await p.actions(), ['attach', 'remove']);
    await p.attach(/^Update message$/);
    same(await p.text(), BETA_TEXT + PROMPT);
    assert.strictEqual(await p.label(), 'Beta | Remove context from message');
  }],
  'removing the context leaves the user\'s text': [{}, async (p) => {
    await p.openPanel(); await p.attach(); await p.openPanel();
    await p.remove();
    assert.strictEqual(await p.text(), PROMPT);
    await p.openPanel(); assert.strictEqual(await p.submit.innerText(), 'Add 2 notes');
  }],
  'an attached file stays when context is attached, replaced and removed': [{ change: (html) => html.replace('id="c">', `id="c">${FILE}`) }, async (p) => {
    await p.page.evaluate(() => { window.__file = document.querySelector('.file'); });
    const file = () => p.page.evaluate(() => window.__file.isConnected && window.__file.textContent);
    await p.openPanel(); await p.attach(); assert.strictEqual(await file(), 'menu.pdf');
    await p.openPanel(); await p.pick('Beta'); await p.attach(/^Update message$/); assert.strictEqual(await file(), 'menu.pdf');
    await p.openPanel(); await p.remove();
    assert.strictEqual(await file(), 'menu.pdf'); same((await p.text()), PROMPT);
  }],
  'Upgrade sends only the user text, plus the attached blocks': [{}, async (p) => {
    await p.openPanel(); await p.attach(); await p.openPanel(); await p.pick('Beta'); await p.page.keyboard.press('Escape'); await p.panel.waitFor({ state: 'hidden' });
    const sent = await p.upgrade();
    assert.strictEqual(sent.text, PROMPT);
    assert.deepStrictEqual(sent.contextBlocks.map((b) => b.title), ['Brand voice', 'Decisions so far']);
    // What was used, not what is chosen now
    assert.strictEqual(await p.used.innerText(), 'Using Acme Co: Brand voice, Decisions so far');
  }],
  'Apply replaces the user text and leaves the context above unchanged': [{}, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    await p.apply();
    same(await p.text(), ACME_TEXT + REWRITE);
    assert.strictEqual(await p.isOpen(), false);
    assert.strictEqual(await p.label(), 'Acme Co | Remove context from message');
  }],
  'attaching reports only the site and sizes': [{}, async (p, site) => {
    await p.openPanel(); await p.attach(); await p.page.waitForTimeout(150);
    const sent = p.worker.events.filter((e) => e.event === 'context_attached');
    assert.deepStrictEqual(sent.map(({ properties: { site, blocks, characters } }) => ({ site, blocks, characters })), [{ site: site.split(' ')[0].toLowerCase(), blocks: 2, characters: 62 }]);
    assert.doesNotMatch(JSON.stringify(p.worker.events), /Acme|Brand voice|synergy|newsletter/i);
    await p.openPanel(); await p.remove(); await p.page.waitForTimeout(300);
    assert.strictEqual(p.worker.events.filter((e) => e.event === 'context_attached').length, 1);
  }],
  'the buttons cover nothing, with and without text': [{}, async (p, site) => {
    const overlaps = () => p.page.evaluate(() => {
      const box = (e) => e.getBoundingClientRect(); const own = box(document.querySelector('.promptpro-container')); const form = box(document.querySelector('#c'));
      const hits = [...document.querySelectorAll('#c button, #c [contenteditable="true"]')].filter((e) => !e.closest('.promptpro-container')).filter((e) => {
        const r = box(e); return r.left < own.right - 1 && r.right > own.left + 1 && r.top < own.bottom - 1 && r.bottom > own.top + 1;
      }).map((e) => e.getAttribute('aria-label'));
      return [hits, own.left > form.left && own.right < form.right && own.top > form.top && own.bottom < form.bottom, document.querySelectorAll('.promptpro-container').length];
    });
    assert.deepStrictEqual(await overlaps(), [[], true, 1]);
    await p.editor.click(); await p.page.keyboard.press('Control+A'); await p.page.waitForTimeout(50); await p.page.keyboard.press('Backspace'); await p.page.waitForTimeout(400);
    assert.strictEqual(await p.text(), '');
    assert.deepStrictEqual(await overlaps(), [[], true, 1]);
    await p.shot(`empty-box-${site}`);
  }],
  'without context, Apply replaces the whole message, line by line': [{ blocks: [], projects: [], current: null, rewrite: `${REWRITE}\n\n- One dish\n- One price` }, async (p) => {
    await p.upgrade(); await p.apply();
    same(await p.text(), `${REWRITE}- One dish- One price`);
    assert.strictEqual(await p.isOpen(), false);
  }],
  'the \\ menu puts in a saved prompt of several lines': [{ prompt: '', library: [{ id: 'l1', title: 'Weekly report', text: 'Sum up the week.\nName one risk.' }] }, async (p) => {
    await p.type('Please \\week'); await p.page.locator('.promptpro-slash-menu__item').first().waitFor({ timeout: 4000 });
    await p.page.keyboard.press('Enter'); await p.page.waitForTimeout(400);
    same(await p.text(), 'Please Sum up the week.Name one risk.');
  }],
  'a suggestion is only shown after the cursor; Tab puts it in': [{ prompt: '' }, async (p, site) => {
    await p.type('Write about the'); const ghost = p.page.locator('.promptpro-ghost-text'); await ghost.waitFor({ timeout: 4000 });
    assert.strictEqual(await p.text(), 'Write about the');
    assert.strictEqual(await p.editor.locator('.promptpro-ghost-text').count(), 0);
    const at = await p.editor.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const c = r.getClientRects(); const l = c[c.length - 1]; return { right: l.right, top: l.top, limit: e.getBoundingClientRect().right }; });
    const box = await ghost.boundingBox();
    assert(Math.abs(box.x - at.right) < 4 && Math.abs(box.y - at.top) < 6 && box.x + box.width <= at.limit + 1, JSON.stringify({ at, box }));
    await p.shot(`suggestion-${site}`);
    await p.page.keyboard.type(' new'); await p.page.waitForTimeout(100);
    assert.strictEqual(await p.text(), 'Write about the new'); assert.strictEqual(await ghost.count(), 0);
    await p.page.keyboard.type(' menu on the', { delay: 50 }); await p.page.waitForTimeout(150); // as fast as a person
    assert.strictEqual(await ghost.count(), 1);
    await p.page.keyboard.press('Tab'); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.text(), 'Write about the new menu on the topic in depth with supporting evidence and examples');
  }],
  'attached context is never sent for suggestions': [{}, async (p) => {
    await p.page.waitForTimeout(700); const before = predicted(p).length;
    await p.openPanel(); await p.attach(); await p.page.waitForTimeout(900);
    assert.deepStrictEqual(predicted(p).slice(before).filter((t) => t !== PROMPT), []);
    await p.page.keyboard.type(' Keep it short'); await p.page.waitForTimeout(900);
    assert.strictEqual(predicted(p).at(-1), `${PROMPT} Keep it short`);
    const count = predicted(p).length;
    await p.editContext();
    await p.page.keyboard.type(' and warm'); await p.page.waitForTimeout(900);
    assert.strictEqual(predicted(p).length, count);
    assert.doesNotMatch(JSON.stringify(predicted(p)), /synergy|Acme|Launch/);
  }],
  'an edited context is sent as user text, without blocks still in it': [{}, async (p) => {
    await p.openPanel(); await p.attach();
    await p.editContext();
    const sent = await p.upgrade();
    same(sent.text, ACME_TEXT.replace('March', 'April') + PROMPT);
    assert.deepStrictEqual(sent.contextBlocks.map((b) => b.title), ['Decisions so far']);
  }],
};

/** One layout is enough for these */
const chatgpt = {
  'an editor that turns --- into a line counts as edited; nothing is deleted or doubled': [{ editor: 'rule' }, async (p) => {
    const expected = ACME_TEXT.replace('---', '') + PROMPT;
    await p.openPanel(); await p.attach(); same(await p.text(), expected);
    await p.openPanel();
    assert.deepStrictEqual(await p.actions(), ['attach off']);
    assert.strictEqual(await p.submit.innerText(), 'Already in your message');
    await p.pick('Beta');
    assert.match(await p.panel.innerText(), /This message still has edited context from Acme Co\. Delete it by hand if you don't need it\./);
    await p.page.keyboard.press('Escape');
    const sent = await p.upgrade(); same(sent.text, expected);
    assert.deepStrictEqual(sent.contextBlocks.map((b) => b.title), ['Beta rules']);
  }],
  'a block whose words happen to be in the message is still attached and used': [{ blocks: [B(1, 'Language', 'English', ACME.id)], prompt: 'Compare English and French verbs.' }, async (p) => {
    await p.openPanel(); assert.deepStrictEqual(await p.actions(), ['attach']);
    await p.page.keyboard.press('Escape');
    assert.deepStrictEqual((await p.upgrade()).contextBlocks.map((b) => b.title), ['Language']);
    await p.page.keyboard.press('Escape'); await p.openPanel(); await p.attach();
    same(await p.text(), 'Context: Acme Co\n\nLanguage\nEnglish\n\n---\n\nCompare English and French verbs.');
  }],
  'context the user edited is pointed out, in the same project too': [{}, async (p) => {
    await p.openPanel(); await p.attach();
    await p.editContext();
    for (let i = 0; i < 40 && !/Add 2 notes/.test(await p.label()); i++) await p.page.waitForTimeout(100);
    assert.match(await p.label(), /Add 2 notes/); // ✓ would not be true
    await p.openPanel();
    assert.match(await p.panel.innerText(), /This message still has edited context from Acme Co\. Delete it by hand if you don't need it\./);
  }],
  'on a narrow Gemini page, where Dictate is alone at the end, the buttons stay in its row': [{ site: 'Gemini', change: (h) => h.replace('id="c"', 'id="c" style="width:388px"').replace(/<div><button[^>]*bard-mode-menu-button[^>]*><\/button><\/div>/, ''), prompt: '' }, async (p) => {
    const rows = () => p.page.evaluate(() => { const mid = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return Math.round(r.top + r.height / 2); }; return [mid('.promptpro-container'), mid('[aria-label="Ask Gemini"]')].map((y) => y - mid('[aria-label="Dictate"]')); });
    assert((await rows()).every((d) => Math.abs(d) <= 2), JSON.stringify(await rows()));
    await p.type('Write about it'); await p.page.waitForTimeout(300);
    assert((await rows()).every((d) => Math.abs(d) <= 2), JSON.stringify(await rows()));
    await p.shot('narrow-gemini');
  }],
  'a Gemini page that is slow to draw still gets the \\ menu and suggestions': [{ site: 'Gemini', prompt: '', library: [{ id: 'l1', title: 'Weekly report', text: 'Sum up the week.' }] }, async (p) => {
    await p.page.evaluate(() => { window.__drawDelay = 150; });
    await p.type('\\'); await p.page.locator('.promptpro-slash-menu__item').first().waitFor({ timeout: 3000 });
    await p.page.keyboard.press('Backspace'); await p.page.waitForTimeout(400);
    assert.strictEqual(await p.page.locator('.promptpro-slash-menu__item').count(), 0);
    await p.page.keyboard.type('Write about the'); await p.page.locator('.promptpro-ghost-text').waitFor({ timeout: 3000 });
  }],
  'on a page that is slow to draw, Apply says that it is at work, and a second press does nothing': [{ site: 'Claude' }, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    await p.page.waitForTimeout(400);
    await p.drawEvery(500);
    await p.click('#promptpro-apply-btn'); await p.page.waitForTimeout(200);
    assert.strictEqual(await p.applyLabel(), 'Applying…');
    assert.strictEqual(await p.page.locator('#promptpro-apply-btn').getAttribute('aria-busy'), 'true');
    await p.apply();
    same(await p.text(), ACME_TEXT + REWRITE);
    assert.strictEqual(await p.isOpen(), false);
    assert.strictEqual(p.worker.store.promptDb.history.length, 1);
    await p.upgrade();
    assert.strictEqual(await p.applyLabel(), 'Apply upgrade');
  }],
  // Claude's editor may still hold its old cursor then, and the text would land there
  'on a page that draws nothing, Apply writes nothing, gives up after about 4 seconds and says so': [{ site: 'Claude' }, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    await p.page.waitForTimeout(400);
    await p.drawEvery(null);
    await givesUp(p);
  }],
  'an editor that keeps moving its cursor on a slow page is given up after about 4 seconds, and the user is told': [{ site: 'Claude' }, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    await p.page.waitForTimeout(400);
    await p.drawEvery(500);
    await p.page.evaluate(() => {
      const box = document.querySelector('[contenteditable="true"]');
      setInterval(() => { if (document.activeElement === box) { getSelection().selectAllChildren(box); getSelection().collapseToEnd(); } }, 200);
    });
    await givesUp(p);
  }],
  'words typed while Apply waits stay, and the user is told that the message changed': [{ site: 'Claude' }, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    await p.page.waitForTimeout(400);
    await p.drawEvery(500);
    await p.page.evaluate(() => { setTimeout(() => { getSelection().selectAllChildren(document.querySelector('[contenteditable="true"]')); getSelection().collapseToEnd(); document.execCommand('insertText', false, ' Thanks'); }, 700); });
    await p.apply();
    same(await p.text(), `${ACME_TEXT}${PROMPT} Thanks`);
    assert.match(await p.page.locator('#promptpro-toast').innerText(), /Your message changed\. Upgrade it again\./);
  }],
  'when the message box takes no text, Apply says so and keeps the rewrite': [{ editor: 'refuses', site: 'Gemini', blocks: [], projects: [], current: null, change: (h) => h.replace('<p><br></p>', `<p>${PROMPT}</p>`), prompt: '' }, async (p) => {
    await p.upgrade(); await p.apply();
    assert.strictEqual(await p.text(), PROMPT);
    assert.match(await p.page.locator('#promptpro-toast').innerText(), /Couldn't apply\. Copy the text instead\./);
    assert.strictEqual(await p.isOpen(), true);
  }],
  'an editor that never takes the selection over is left as it was, and the user is told': [{ editor: 'keepsCursor', site: 'Claude' }, async (p) => {
    await p.openPanel(); await p.submit.click();
    await p.page.getByText("Couldn't add it. Copy it from the PromptPro side panel instead.").waitFor({ timeout: 3000 });
    same(await p.text(), PROMPT);
  }],
  'an editor that refuses the text is left as it was, and the user is told': [{ editor: 'refuses', change: (h) => h.replace('<p><br></p>', `<p>${PROMPT}</p>`), prompt: '' }, async (p) => {
    await p.openPanel(); await p.submit.click(); await p.page.waitForTimeout(900);
    assert.strictEqual(await p.text(), PROMPT);
    assert.match(await p.page.locator('#promptpro-toast').innerText(), /Couldn't add it\. Copy it from the PromptPro side panel instead\./);
    assert.strictEqual(await p.submit.innerText(), 'Add 2 notes');
  }],
  'a plain text field works too': [{ change: (h) => h.replace(/<div contenteditable.*<\/div>\n/, '<textarea id="prompt-textarea" style="flex:1"></textarea>\n') }, async (p) => {
    await p.page.evaluate(() => { window.__inputs = 0; document.addEventListener('input', () => { window.__inputs++; }); });
    await p.openPanel(); await p.attach(); assert.strictEqual(await p.text(), ACME_TEXT + PROMPT);
    assert.strictEqual(await p.page.evaluate(() => window.__inputs), 1); // the site hears about it
    await p.openPanel(); await p.pick('Beta'); await p.attach(/^Update message$/); assert.strictEqual(await p.text(), BETA_TEXT + PROMPT);
    await p.upgrade(); await p.apply();
    assert.strictEqual(await p.text(), BETA_TEXT + REWRITE);
  }],
  'formatting, mentions and empty boxes survive': [{ prompt: '', change: (h) => h.replace('<p><br></p>', '<p><span class="chip" contenteditable="false">@Canvas</span> write <strong>one</strong> line</p><p>and stop</p>') }, async (p) => {
    await p.openPanel(); await p.attach();
    same(await p.text(), `${ACME_TEXT}@Canvas write one line and stop`);
    await p.openPanel(); await p.remove();
    assert.deepStrictEqual(await p.editor.evaluate((e) => [e.querySelector('.chip').textContent, e.querySelector('strong').textContent, e.lastElementChild.textContent]), ['@Canvas', 'one', 'and stop']);
    same(await p.text(), '@Canvas write one line and stop');
    await p.editor.evaluate((e) => { e.innerHTML = '<p><br></p>'; });
    await p.openPanel(); await p.attach(); same(await p.text(), ACME_TEXT);
    await p.click('#promptpro-upgrade-btn');
    assert.match(await p.page.locator('#promptpro-toast').innerText(), /Type a prompt first before upgrading/);
    assert.strictEqual(await p.isOpen(), false);
  }],
  'with only notes in the message, ✓ keeps what is in the box without words': [{ prompt: '', change: (h) => h.replace('<p><br></p>', '<p><br></p><p><img alt="menu" width="20" height="20"></p>') }, async (p) => {
    await p.click('.promptpro-picker-add'); await shows(p, /Remove/);
    await p.click('.promptpro-picker-add'); await shows(p, /Add 2/);
    assert.deepStrictEqual([await p.text(), await p.editor.locator('img').count()], ['', 1]);
  }],
  'attaching never sends the message': [{}, async (p) => {
    await p.page.evaluate(() => { window.__sent = 0; document.addEventListener('submit', (e) => { e.preventDefault(); window.__sent++; }, true);
      document.querySelector('#prompt-textarea').addEventListener('input', () => document.querySelector('[data-testid="send-button"]').click()); });
    await p.openPanel(); await p.attach();
    assert.strictEqual(await p.page.evaluate(() => window.__sent), 0);
    await p.page.waitForTimeout(100);
    assert.strictEqual(await p.page.locator('[data-testid="send-button"]').isDisabled(), false);
  }],
  'changing the context while Upgrade is open never loses it': [{}, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    await p.editor.evaluate((e) => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.data.includes('Launch')) n.data = 'Launch is in April.'; });
    await p.apply();
    same(await p.text(), ACME_TEXT.replace('March', 'April') + PROMPT);
    assert.match(await p.page.locator('#promptpro-toast').innerText(), /Your message changed\. Upgrade it again\./);
  }],
  'an upgrade is kept in the history of the account it was made for, and of no other': [{ blocks: [], projects: [], current: null }, async (p) => {
    const history = () => p.worker.store.promptDb.history.map((h) => [h.text, h.owner]);
    const { apply } = p;
    await p.upgrade(); await apply();
    assert.deepStrictEqual(history(), [[REWRITE, 'user_1']]);
    await p.worker.local.set({ promptDb: { ...p.worker.store.promptDb, history: [] } });
    await p.upgrade();
    await p.worker.local.set({ authSession: session('user_2') }); await p.page.waitForTimeout(400);
    await apply();
    assert.deepStrictEqual(history(), []);
    assert.strictEqual(await p.text(), REWRITE); // the text itself is still applied
  }],
  '12,000 characters of context and a short prompt can still be upgraded': [{ blocks: ['one', 'two', 'three', 'four'].map((t, i) => B(i + 1, t, `${t} ${'x'.repeat(3500)}`, ACME.id)) }, async (p) => {
    await p.openPanel();
    assert.match(await p.panel.innerText(), /These notes are long\. Upgrade can use only the first 12,000 characters\./);
    await p.attach();
    const sent = await p.upgrade();
    assert.strictEqual(sent.text, PROMPT);
    assert.strictEqual(sent.contextBlocks.reduce((n, b) => n + b.content.length, 0), 12000);
  }],
  'the Upgrade panel names exactly contextUsed, and hides the line when empty': [{ blocks: [B(1, 'Mine', 'My text', null), ...Array.from({ length: 11 }, (_, i) => ({ ...B(2, `Note ${i}`, `note ${i} text`, null), id: uuid(20 + i) }))], current: null }, async (p) => {
    await p.upgrade();
    assert.strictEqual(await p.used.innerText(), `Using: Mine, ${Array.from({ length: 9 }, (_, i) => `Note ${i}`).join(', ')}`); // Upgrade takes ten
    for (const b of p.worker.store.promptDb.contextBlocks) await p.worker.send('CONTEXT_SET_ACTIVE', { id: b.id, active: false });
    await p.page.waitForTimeout(1200); // the preview refreshes on its own
    assert.deepStrictEqual(p.worker.calls.filter((c) => c.url.endsWith('/api/upgrade')).at(-1).body.contextBlocks, []);
    assert.strictEqual(await p.used.isVisible(), false);
  }],
  'the backslash menu lists only the current project': [{ prompt: 'x \\' }, async (p) => {
    const titles = await p.page.locator('.promptpro-slash-menu__item-title').allInnerTexts();
    assert.deepStrictEqual(titles.sort(), ['Brand voice', 'Decisions so far']);
  }],
  'a mouse click opens the panel without a focus ring, and Tab still starts at the project': [{}, async (p) => {
    await p.openPanel();
    const inPanel = (fn) => p.page.evaluate(`(${fn})(document.getElementById('promptpro-host').shadowRoot)`);
    assert.strictEqual(await inPanel((r) => r.activeElement?.id), 'promptpro-picker'); // focus is in the panel
    assert.strictEqual(await inPanel((r) => getComputedStyle(r.activeElement).outlineStyle), 'none');
    await p.page.keyboard.press('Tab');
    assert.strictEqual(await inPanel((r) => r.activeElement?.dataset.key), 'projects');
  }],
  'Tab, Space, Enter and Escape work in the panel': [{}, async (p) => {
    const focus = () => p.page.evaluate(() => document.getElementById('promptpro-host').shadowRoot.activeElement?.dataset.key);
    await p.button.focus(); await p.page.keyboard.press('Enter'); await p.panel.waitFor({ state: 'visible' });
    assert.strictEqual(await focus(), 'projects');
    await p.page.keyboard.press('Tab'); assert.strictEqual(await focus(), 'library');
    await p.page.keyboard.press('Tab'); assert.strictEqual(await focus(), uuid(1));
    await p.page.keyboard.press('Space'); await p.page.waitForTimeout(300);
    assert.strictEqual(await focus(), uuid(1)); // drawn again, focus kept
    assert.strictEqual(await p.label(), 'Acme Co | Add 1 note to message');
    await p.page.keyboard.press('Escape'); await p.panel.waitFor({ state: 'hidden' });
    assert.strictEqual(await p.page.evaluate(() => document.activeElement.className), 'promptpro-picker-btn');
    await p.page.keyboard.press('Enter'); await p.panel.waitFor({ state: 'visible' });
    for (let i = 0; i < 4; i++) await p.page.keyboard.press('Tab');
    assert.strictEqual(await focus(), 'attach');
    await p.page.keyboard.press('Enter'); await p.panel.waitFor({ state: 'hidden' });
    same(await p.text(), ACME_TEXT.replace(/Brand voice[^]*?synergy"\.\s*/, '') + PROMPT);
  }],
  'Projects opens inside the panel; Escape goes back, then closes': [{}, async (p) => {
    const focus = () => p.page.evaluate(() => document.getElementById('promptpro-host').shadowRoot.activeElement?.dataset.key);
    const before = async () => { await p.page.waitForTimeout(600); const { x, y, height } = await p.panel.boundingBox(); return [x, y + height]; };
    await p.openPanel(); const at = await before();
    await p.panel.locator('[data-key="projects"]').click(); assert.strictEqual(await focus(), 'back');
    assert.deepStrictEqual(await p.panel.locator('.promptpro-picker__projects .promptpro-glass__text').allInnerTexts(), ['Acme Co\n2 notes', 'Beta\n1 note', 'General\n2 notes']);
    assert.strictEqual(await p.panel.locator('[aria-current="true"] b').innerText(), 'Acme Co');
    assert.deepStrictEqual(await before(), at); // it stays where it was
    await p.shot('projects');
    await p.page.keyboard.press('Escape'); assert.strictEqual(await focus(), 'projects');
    assert.strictEqual(await p.panel.isVisible(), true);
    await p.page.keyboard.press('Tab'); assert.strictEqual(await focus(), 'library'); // nothing hidden takes the focus
    await p.pick('General');
    assert.deepStrictEqual(await p.titles(), ['Newsletter playbook', 'About me']);
    assert.strictEqual(await p.label(), 'General | Add 1 note to message');
    assert.strictEqual(await focus(), 'projects');
    await p.page.keyboard.press('Escape'); await p.panel.waitFor({ state: 'hidden' });
  }],
  'with no note turned on, + opens the panel, which says what to do': [{ blocks: BLOCKS.map((b) => ({ ...b, active: false })) }, async (p) => {
    assert.strictEqual(await p.label(), 'Acme Co | Choose notes to add');
    await p.click('.promptpro-picker-add'); await p.panel.waitFor({ state: 'visible' });
    assert.strictEqual(await p.submit.innerText(), 'Turn on a note to add it');
    assert.deepStrictEqual(await p.actions(), ['attach off']);
    await p.submit.click({ force: true }); await p.page.waitForTimeout(200);
    assert.strictEqual(await p.text(), PROMPT);
    await p.panel.getByLabel('Brand voice').click();
    assert.strictEqual(await p.submit.innerText(), 'Add 1 note');
  }],
  'when all notes are turned off again, they can still be removed': [{}, async (p) => {
    await p.openPanel(); await p.attach(); await p.openPanel();
    for (const name of ['Brand voice', 'Decisions so far']) await p.panel.getByLabel(name).click();
    assert.deepStrictEqual(await p.actions(), ['remove']);
    await p.remove(); assert.strictEqual(await p.text(), PROMPT);
  }],
  'a switch keeps its place in the page when the panel is drawn again': [{}, async (p) => {
    await p.openPanel();
    const row = await p.panel.getByLabel('Decisions so far').elementHandle();
    await p.panel.getByLabel('Decisions so far').click(); await p.page.waitForTimeout(300);
    assert.deepStrictEqual(await row.evaluate((e) => [e.isConnected, e.getAttribute('aria-checked')]), [true, 'false']);
  }],
  'the panel is above the whole message box, and inside a small window': [{}, async (p) => {
    const inside = async () => { await p.page.waitForTimeout(700); const b = await p.panel.boundingBox(); const v = p.page.viewportSize(); assert(b.x >= 8 && b.y >= 7.9 && b.x + b.width <= v.width - 8 && b.y + b.height <= v.height - 7.9, JSON.stringify([b, v])); return b; };
    await p.openPanel();
    const b = await inside(); assert(b.y + b.height <= (await p.page.locator('#c').boundingBox()).y);
    await p.page.setViewportSize({ width: 400, height: 320 });
    await inside();
    await p.panel.getByLabel('Decisions so far').scrollIntoViewIfNeeded(); await p.shot('small-window');
    await p.submit.scrollIntoViewIfNeeded(); await p.submit.click(); await p.panel.waitFor({ state: 'hidden' });
    assert.match(await p.text(), /I run a small|Brand voice/);
  }],
  'a click outside closes the panel, and Upgrade and the panel are never both open': [{}, async (p) => {
    await p.openPanel(); await p.page.mouse.click(20, 20); await p.panel.waitFor({ state: 'hidden' });
    await p.upgrade(); await p.openPanel(); assert.strictEqual(await p.isOpen(), false);
    await p.upgrade(); assert.strictEqual(await p.panel.isVisible(), false);
    await p.click('.promptpro-picker-add'); assert.strictEqual(await p.isOpen(), false);
  }],
  'a tick counts at once, before the worker has answered': [{}, async (p) => {
    await p.openPanel(); await p.page.waitForTimeout(300);
    const answer = holdAnswers(p);
    await p.panel.getByLabel('Decisions so far').click();
    await p.attach(); answer();
    const text = await p.text();
    assert.match(text, /Brand voice/); assert.doesNotMatch(text, /Decisions so far/);
  }],
  'another project counts at once, before the worker has answered': [{}, async (p) => {
    await p.openPanel(); await p.page.waitForTimeout(300);
    const answer = holdAnswers(p);
    await p.pick('Beta');
    await p.attach(); answer();
    assert.match(await p.text(), /^Context: Beta\s/); assert.doesNotMatch(await p.text(), /Brand voice/);
  }],
  'an answer that comes while Add is pressed does not lose the press': [{}, async (p) => {
    await p.openPanel(); await p.page.waitForTimeout(300);
    const answer = holdAnswers(p);
    await p.panel.getByLabel('Decisions so far').click();
    await p.submit.hover(); await p.page.mouse.down();
    answer(); await p.page.waitForTimeout(400);
    await p.page.mouse.up(); await p.panel.waitFor({ state: 'hidden', timeout: 3000 });
    assert.doesNotMatch(await p.text(), /Decisions so far/);
  }],
  'a tick that could not be saved is undone': [{}, async (p) => {
    await p.openPanel(); await p.page.waitForTimeout(300);
    const { send } = p.worker;
    p.worker.send = async (type, payload) => (type === 'CONTEXT_SET_ACTIVE' ? null : send(type, payload));
    await p.panel.getByLabel('Decisions so far').click(); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.panel.getByLabel('Decisions so far').isChecked(), true);
    assert.strictEqual(await p.label(), 'Acme Co | Add 2 notes to message');
    assert.match(await p.panel.innerText(), /Couldn't reach PromptPro\. Reload this page and try again\./);
  }],
  'a change in another tab shows here': [{}, async (p) => {
    await p.openPanel();
    await p.worker.send('CONTEXT_SET_PROJECT', { id: BETA.id }); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.label(), 'Beta | Add 1 note to message');
    assert.deepStrictEqual(await p.titles(), ['Beta rules']);
  }],
  'signed out, blocks on this device still work': [{ signedIn: false, projects: [], current: null, blocks: BLOCKS.filter((b) => !b.projectId) }, async (p) => {
    assert.strictEqual(await p.label(), 'Context | Add 1 note to message');
    await p.openPanel(); await p.shot('signed-out-notes');
    assert.match(await p.panel.innerText(), /Sign in to use your projects here\./);
    assert.deepStrictEqual(await p.actions(), ['attach', 'start']);
    await p.attach(); same(await p.text(), `Context\n\nNewsletter playbook\nOne idea per email.\n\n---\n\n${PROMPT}`);
  }],
  'with no blocks yet, the panel says what they are for': [{ blocks: [], projects: [], current: null }, async (p) => {
    assert.strictEqual(await p.label(), 'Context | Choose notes to add');
    await p.click('.promptpro-picker-add'); await p.panel.waitFor({ state: 'visible' }); await p.shot('picker-empty');
    assert.match(await p.panel.innerText(), /Nothing saved yet\s+Highlight text in any chat to save it, or write a note in your Library\./);
    assert.deepStrictEqual(await p.actions(), ['start']);
    await p.panel.getByText('Write a note', { exact: true }).click(); await p.page.waitForTimeout(100);
    assert.deepStrictEqual(p.worker.opened, [`${PROD}/dashboard/library`]);
  }],
  'signed out with nothing saved, the panel asks for the sign-in': [{ signedIn: false, blocks: [], projects: [], current: null }, async (p) => {
    await p.openPanel(); await p.shot('signed-out');
    assert.match(await p.panel.innerText(), /Your notes, in every chat\s+Sign in to use your projects here\./);
    assert.deepStrictEqual(await p.actions(), ['start']);
    assert.strictEqual(await p.panel.locator('[data-key="projects"]').isDisabled(), true);
  }],
  'an empty place does not say that nothing is saved when other projects have notes': [{ current: BETA.id, blocks: BLOCKS.filter((b) => b.projectId === ACME.id) }, async (p) => {
    await p.openPanel(); await p.shot('empty-project'); const said = await p.panel.innerText();
    assert.match(said, /No notes in Beta yet\s+Your other notes are in your other projects\. Choose one above\./);
    assert.doesNotMatch(said, /Nothing saved yet/);
    await p.pick('Acme Co'); assert.deepStrictEqual(await p.titles(), ['Brand voice', 'Decisions so far']);
  }],
  'an empty project says so, and ↗ opens the Library': [{ blocks: BLOCKS.filter((b) => b.projectId !== ACME.id) }, async (p) => {
    await p.openPanel(); assert.match(await p.panel.innerText(), /No notes in Acme Co yet\s+Your other notes are in your other projects\. Choose one above\./);
    await p.panel.locator('[data-key="library"]').click(); await p.page.waitForTimeout(100);
    assert.deepStrictEqual(p.worker.opened, [`${PROD}/dashboard/library`]);
  }],
  'a refresh that fails says so and keeps the blocks': [{}, async (p) => {
    p.server.hook = () => { throw new Error('offline'); };
    await p.worker.local.set({ contextMeta: { ownerId: 'user_1', checkedAt: 0, failed: false } });
    await p.openPanel(); await p.page.waitForTimeout(400);
    assert.match(await p.panel.innerText(), /Couldn't refresh/);
    assert.strictEqual((await p.titles()).length, 2);
  }],
  'names are shown as text, never as HTML': [{ projects: [{ ...ACME, name: '<img src=x onerror=window.__x=1>' }], blocks: [B(1, '<img src=x onerror=window.__x=1>', '<b>x</b>', ACME.id)] }, async (p) => {
    await p.openPanel(); await p.attach(); await p.upgrade();
    assert.strictEqual(await p.page.evaluate(() => window.__x), undefined);
  }],
  'rules are counted apart from notes': [{ blocks: [B(1, 'Voice', 'Warm.', ACME.id), { ...B(2, 'Rules', '- No emojis\n- Never say "cheap"', ACME.id), kind: 'rules' }] }, async (p) => {
    assert.strictEqual(await p.label(), 'Acme Co | Add 1 note and 2 rules to message');
    await p.openPanel(); assert.strictEqual(await p.submit.innerText(), 'Add 1 note and 2 rules');
  }],
  'a narrow message box shows only the icons': [{ change: (h) => h.replace('id="c"', 'id="c" style="width:380px"') }, async (p) => {
    assert.strictEqual(await p.label(), ' | Add 2 notes to message');
    assert.strictEqual(await p.button.getAttribute('aria-label'), 'Acme Co: PromptPro context, 2 notes on');
  }],
  'the button survives when the site redraws its message box': [{}, async (p) => {
    await p.page.evaluate(() => { const c = document.getElementById('c'); const n = c.cloneNode(true); n.querySelectorAll('.promptpro-container').forEach((e) => e.remove()); c.replaceWith(n); });
    await p.page.waitForSelector('.promptpro-picker-btn');
    await p.openPanel(); assert.deepStrictEqual([await p.button.count(), await p.panel.count()], [1, 1]);
    await p.attach(); same(await p.text(), ACME_TEXT + PROMPT);
  }],
};

(async () => {
  const browser = await launch();
  const queue = require('./lib/part')([
    ...Object.keys(sites).flatMap((site) => Object.entries(everywhere).map(([name, t]) => [`${site}: ${name}`, site, ...t])),
    ...Object.entries(chatgpt).map(([name, t]) => [name, t[0].site || 'ChatGPT', ...t]),
  ].filter(([name]) => name.includes(process.argv[2] || '')));
  let passed = 0; let failed = 0;
  await Promise.all(Array.from({ length: require('./lib/part').pages(6) }, async () => {
    while (queue.length) {
      const [name, site, options, run] = queue.shift();
      let p;
      try {
        p = await open(browser, site, options);
        await run(p, site);
        assert.deepStrictEqual(p.errors, []);
        passed++; console.log(`PASS  ${name}`);
      } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 8).join('\n      ')}`); }
      await p?.close();
    }
  }));
  console.log(`\n${passed} passed, ${failed} failed`);
  await require('./lib/finish')(browser, failed);
})();
