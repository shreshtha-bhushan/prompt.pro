/**
 * The Save bar by selected chat text, and its form: the real content scripts in
 * real Chrome, connected to the real service worker code. Only the server and the sites' pages
 * are stand-ins.
 *
 *   npm i --no-save playwright-core
 *   node scripts/test-save-selection.js [part of a test's name]
 *
 * Set CHROME_PATH if Chrome is not in a standard location.
 */
const assert = require('assert');
const { boot, expired } = require('./lib/boot-worker');
const { cloud, session, uuid, UUID } = require('./lib/fake-cloud');
const { sites, launch, openSite, connectWorker } = require('./lib/open-site');

const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
const BETA = { id: uuid(101), name: 'Beta', createdAt: '2026-01-02T00:00:00Z' };
const block = (n, projectId = null) => ({ id: uuid(n), title: `Note ${n}`, content: `Text ${n}`, projectId, active: true, createdAt: `2026-01-0${n}T00:00:00Z` });
const UNLIMITED = { tier: 'max', limits: { savedPrompts: 'unlimited', contextBlocks: 'unlimited' } };
const FREE = { tier: 'free', limits: { savedPrompts: 25, contextBlocks: 5 } };
const PLUS = { tier: 'plus', limits: { savedPrompts: 250, contextBlocks: 50 } };
const six = [1, 2, 3, 4, 5, 6].map((n) => block(n));
const sixteen = Array.from({ length: 16 }, (_, i) => ({ ...block(i + 1), createdAt: `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z` }));

const LINES = ['Launch is in March.', 'No discounts before then.'];
const REPLY = LINES.join('\n\n');
const CHAT = {
  ChatGPT: ['chatgpt', '/c/abc?model=x', 'https://chatgpt.com/c/abc'],
  Claude: ['claude', '/chat/abc', 'https://claude.ai/chat/abc'],
  Gemini: ['gemini', '/app/abc', 'https://gemini.google.com/app/abc'],
  'Gemini (older page)': ['gemini', '/app/abc', 'https://gemini.google.com/app/abc'],
  Grok: ['grok', '/c/abc?rid=1', 'https://grok.com/c/abc'],
};
const OFFLINE = "Couldn't save. Check your connection and try again.";
const SWITCHED = "You've switched accounts. Select the text again to save it.";

/** A reply above the message box, with links around it, an edit box and a line of nine characters */
const chatPage = (at) => (html) => html.replace('<main>', `<main><div style="position:absolute;top:80px;${at};line-height:24px">
  <a href="#before" id="before">Before</a>
  <article id="reply"><p style="margin:0 0 16px">${LINES[0]}</p><p style="margin:0">${LINES[1]}</p></article>
  <a href="#after" id="after">After</a>
  <p id="nine">123456789</p><textarea id="edit" style="width:300px;height:40px">An older message of the user</textarea></div>`);

async function open(browser, site, { projects = [ACME, BETA], blocks = [], current = ACME.id, signedIn = true, plan = UNLIMITED, library = [], store = {}, at = 'left:320px;width:640px', ...options } = {}) {
  const server = cloud({ user_1: { projects: structuredClone(projects), blocks: blocks.map(({ active, ...b }) => b) } });
  server.plan = plan; // what the account has now; the device may still hold an older one
  const entitlement = () => (server.plan ? { status: 200, body: server.plan } : { status: 500, body: {} });
  const worker = boot({
    server: (call) => (call.url.endsWith('/api/entitlement') ? entitlement() : server.server(call)),
    store: {
      projects: signedIn ? projects : [], currentProjectId: signedIn ? current : null,
      promptDb: { history: [], library, historyLimit: 50, contextBlocks: blocks },
      contextMeta: { ownerId: signedIn ? 'user_1' : null, checkedAt: Date.now(), failed: false },
      ...(plan ? { entitlementSnapshot: plan } : {}),
      ...(signedIn ? { authSession: session('user_1'), lastUserId: 'user_1' } : {}),
      ...store,
    },
  });
  const sent = [];
  const { send } = worker;
  worker.send = (type, payload, sender) => { sent.push({ type, payload }); return send(type, payload, sender); };
  const ui = await openSite(browser, site, { change: chatPage(at), ...options, connect: connectWorker(worker) });
  const { page } = ui;
  await page.evaluate((path) => history.pushState({}, '', path), CHAT[site][1]);
  await page.waitForTimeout(500); // our buttons are placed again on the new address
  const button = page.locator('.promptpro-save__bar.promptpro-glass--open');
  const form = page.locator('.promptpro-save__form');
  const field = (name) => form.locator(`[data-key="${name}"]`);
  const p = {
    ...ui, worker, server, sent, button, form, field,
    planRequests: () => sent.filter((m) => m.type === 'REFRESH_ENTITLEMENT').length,
    saves: () => sent.filter((m) => ['CONTEXT_SAVE_BLOCK', 'SAVE_LIBRARY_ENTRY'].includes(m.type)),
    /** Drags the mouse over the text of an element, as a user does */
    select: async (selector = '#reply') => {
      await page.evaluate(() => getSelection().removeAllRanges()); // pressing on selected text would drag it
      const [from, to] = await page.locator(selector).evaluate((el) => {
        const range = document.createRange(); range.selectNodeContents(el);
        const rects = [...range.getClientRects()].filter((r) => r.width);
        const first = rects[0]; const last = rects[rects.length - 1];
        return [[first.left + 1, first.top + first.height / 2], [last.right - 1, last.top + last.height / 2]];
      });
      await page.mouse.move(...from); await page.mouse.down();
      await page.mouse.move((from[0] + to[0]) / 2, to[1], { steps: 3 }); await page.mouse.move(to[0] + 6, to[1]); await page.mouse.up();
      await page.waitForTimeout(150);
    },
    openForm: async (selector) => {
      await p.select(selector);
      await ui.click('.promptpro-save__bar [data-key="open"]');
      await form.waitFor({ state: 'visible' });
    },
    /** Selects the text and saves it in one press */
    saveNow: async () => { await p.select(); await ui.click('.promptpro-save__bar [data-key="now"]'); },
    /** What the bar says once the text is saved */
    said: async () => { const said = button.locator('output'); await said.waitFor(); return said.innerText(); },
    undo: async () => { await ui.click('.promptpro-save__bar [data-key="undo"]'); },
    save: async () => { await ui.click('.promptpro-save__form [data-key="save"]'); },
    pick: (label) => field('project').selectOption({ label }),
    chosen: () => field('project').evaluate((s) => s.selectedOptions[0].textContent),
    focused: () => page.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a?.dataset?.key || a?.id || a?.className || a?.tagName; }),
    toast: () => page.locator('.promptpro-toast__text').last().innerText(),
  };
  return p;
}

/** Escape closes the form, and the page's own listeners never hear of it */
const escapeWorks = async (p) => {
  await p.page.evaluate(() => document.addEventListener('keydown', (e) => { (window.__keys ||= []).push(e.key); }));
  await p.page.keyboard.press('Escape');
  await closed(p);
  assert.strictEqual(await p.page.evaluate(() => window.__keys), undefined);
};
const closed = (p) => p.form.waitFor({ state: 'hidden' });
const inside = async (p, locator) => {
  const b = await locator.boundingBox(); const { width, height } = p.page.viewportSize();
  assert(b.x >= 8 && b.y >= 8 && b.x + b.width <= width - 8 && b.y + b.height <= height - 8, JSON.stringify(b));
};

/** It glides to its new place after the window changes: it has 5 seconds to get there. */
const comesInside = async (p, locator) => {
  for (const end = Date.now() + 5000; Date.now() < end; await p.page.waitForTimeout(100)) {
    try { return await inside(p, locator); } catch { /* still on its way */ }
  }
  await inside(p, locator);
};

/** On every layout */
const everywhere = {
  'selecting a reply shows the button, and clicking it opens the form with that text': [{}, async (p) => {
    assert.strictEqual(await p.button.isVisible(), false);
    await p.select();
    assert.strictEqual(await p.button.innerText(), 'Save to Acme Co');
    const end = await p.page.locator('#reply p').last().boundingBox(); const b = await p.button.boundingBox();
    assert(b.y >= end.y + end.height, 'the button is below the selection');
    assert.strictEqual(await p.page.evaluate(() => getSelection().toString()), REPLY);
    await p.click('.promptpro-save__bar [data-key="open"]');
    await p.form.waitFor({ state: 'visible' });
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
    assert.strictEqual(await p.field('title').inputValue(), LINES[0]);
    assert.strictEqual(await p.chosen(), 'Acme Co');
    assert.strictEqual(await p.button.isVisible(), false);
    assert.strictEqual(await p.field('save').innerText(), 'Save to Acme Co');
  }],
  'no button for the message box, an edit box on the page, our own panels, or 9 characters': [{}, async (p) => {
    const none = async (why) => { await p.page.waitForTimeout(150); assert.strictEqual(await p.button.isVisible(), false, why); };
    await p.type('This text is in the message box');
    await p.page.keyboard.press('Control+A'); await none('Ctrl+A in the message box');
    await p.editor.dblclick(); await none('a double click in the message box');
    await p.page.locator('#edit').click(); await p.page.keyboard.press('Control+A'); await none('an edit box');
    await p.select('#nine'); await none('nine characters');
    await p.click('.promptpro-picker-btn');
    await p.page.locator('.promptpro-picker').getByText('Nothing saved yet').click({ clickCount: 3 }); await none('the picker');
    await p.page.keyboard.press('Escape');
    await p.page.locator('#reply').click(); await p.page.keyboard.press('Control+A'); await none('the whole page');
  }],
  'the button goes when the selection does, and copying still works': [{}, async (p) => {
    await p.select();
    await p.page.evaluate(() => document.addEventListener('copy', (e) => { window.__copied = [getSelection().toString(), e.defaultPrevented]; }));
    await p.page.keyboard.press('Control+C');
    assert.deepStrictEqual(await p.page.evaluate(() => window.__copied), [REPLY, false]);
    assert.strictEqual(await p.button.isVisible(), true);
    await p.page.mouse.click(200, 400); await p.page.waitForTimeout(150);
    assert.strictEqual(await p.button.isVisible(), false);
  }],
  'one press saves the text with a title to the current project, and Undo takes it back': [{}, async (p, site) => {
    await p.saveNow();
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
    const [siteId, , url] = CHAT[site];
    const [{ payload }, more] = p.saves();
    assert.strictEqual(more, undefined);
    assert.deepStrictEqual({ ...payload, id: 0 }, { id: 0, title: LINES[0], content: REPLY, projectId: ACME.id, active: true, source: { site: siteId, url }, forAccount: 'user_1' });
    assert.strictEqual(p.server.of('user_1').blocks.length, 1);
    assert.strictEqual(await p.form.isVisible(), false);
    if (process.env.SHOTS) await p.page.screenshot({ path: `${process.env.SHOTS}/saved-${site}.png` });
    await p.undo();
    assert.deepStrictEqual(p.server.of('user_1').blocks, []);
    assert.deepStrictEqual(p.worker.store.promptDb.contextBlocks, []);
    assert.strictEqual(await p.button.innerText(), 'Save to Acme Co'); // the text is still selected
  }],
  'saving sends the text, title, project, tick, site and chat link, and nothing was sent before Save': [{}, async (p, site) => {
    await p.openForm();
    await p.field('title').fill('Launch plan'); await p.field('text').fill(`${LINES[0]} Really.`);
    assert.deepStrictEqual(p.saves(), []);
    assert(!JSON.stringify([p.sent, p.worker.calls]).includes('Launch is'), 'text left the page before Save');
    await p.save(); await closed(p);
    const [siteId, , url] = CHAT[site];
    const [{ payload }, more] = p.saves();
    assert.strictEqual(more, undefined);
    assert.match(payload.id, UUID);
    assert.deepStrictEqual({ ...payload, id: 0 }, { id: 0, title: 'Launch plan', content: `${LINES[0]} Really.`, projectId: ACME.id, active: true, source: { site: siteId, url }, forAccount: 'user_1' });
    assert.deepStrictEqual(p.server.of('user_1').blocks.map((b) => [b.title, b.projectId, b.source]), [['Launch plan', ACME.id, { site: siteId, url }]]);
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
    assert.strictEqual(await p.text(), '');
  }],
  'typing in the form stays there when the page moves every key press to its message box': [{}, async (p) => {
    await p.openForm();
    await p.page.evaluate(() => {
      const box = document.querySelector('#c [contenteditable="true"]');
      window.addEventListener('keydown', () => box.focus(), true);
      document.addEventListener('keyup', () => setTimeout(() => box.focus(), 0), true); // and once more, late
      // Every event Chrome has a handler for, and the ones that have none
      const types = new Set(['textInput', 'compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'focusin', 'focusout', 'DOMActivate', 'editcontext', 'textupdate']);
      for (let o of [window, document, document.body, document.createElement('textarea')]) for (; o; o = Object.getPrototypeOf(o)) for (const k of Object.getOwnPropertyNames(o)) if (/^on[a-z]/.test(k)) types.add(k.slice(2));
      window.__leaked = {};
      for (const type of types) document.addEventListener(type, (e) => { if (e.target.id === 'promptpro-host') (window.__leaked[type] ||= []).push(e.data || ''); });
    });
    await p.field('title').click(); await p.page.keyboard.press('Control+A');
    await p.page.keyboard.type('Big \\ news'); await p.page.waitForTimeout(100);
    await p.page.keyboard.press('Control+A'); await p.page.keyboard.press('Control+C');
    await p.field('text').click(); await p.page.keyboard.press('Control+End');
    await p.page.keyboard.press('Enter'); await p.page.keyboard.press('Control+V');
    await p.page.keyboard.press('Shift+Home'); await p.page.keyboard.press('Control+X'); await p.page.keyboard.press('Control+V');
    await p.page.waitForTimeout(100);
    assert.strictEqual(await p.field('title').inputValue(), 'Big \\ news');
    await p.field('title').click(); await p.page.keyboard.press('End');
    await p.page.waitForTimeout(100); // the late focus theft would end the composition
    const cdp = await p.page.context().newCDPSession(p.page); // typing Japanese, for example
    await cdp.send('Input.imeSetComposition', { text: '\u306b\u307b', selectionStart: 2, selectionEnd: 2 });
    await cdp.send('Input.insertText', { text: '\u65e5\u672c' });
    assert.strictEqual(await p.field('title').inputValue(), 'Big \\ news\u65e5\u672c');
    assert.strictEqual(await p.field('text').inputValue(), `${REPLY}\nBig \\ news`);
    assert.strictEqual(await p.text(), '');
    // What a click ends with, and where the pointer and focus are, hold no text
    const harmless = /^(DOMActivate$|pointer(raw|up|move|over|out|enter|leave)|mouse(move|over|out|enter|leave)|focus)/;
    const leaked = await p.page.evaluate(() => window.__leaked);
    assert.deepStrictEqual(Object.entries(leaked).filter(([type]) => !harmless.test(type)), []);
    assert.strictEqual(await p.page.locator('.promptpro-slash-menu').count(), 0);
  }],
};

/** On ChatGPT */
const chatgpt = {
  'the form keeps its text when the reply it came from is redrawn': [{}, async (p) => {
    await p.openForm();
    await p.field('text').press('Control+End'); await p.page.keyboard.type(' Noted.');
    await p.page.evaluate(() => { document.getElementById('reply').innerHTML = '<p>Another answer that streams in</p>'; });
    await p.page.waitForTimeout(300);
    assert.strictEqual(await p.field('text').inputValue(), `${REPLY} Noted.`);
    await p.save(); await closed(p);
    assert.strictEqual(p.saves()[0].payload.content, `${REPLY} Noted.`);
  }],
  'the checkbox is on for a project, off for "General", and stays put once changed': [{}, async (p) => {
    await p.openForm();
    const tick = p.field('active');
    assert.strictEqual(await tick.isChecked(), true);
    assert.match(await p.form.innerText(), /Turn on after saving/);
    await p.pick('General');
    assert.strictEqual(await tick.isChecked(), false);
    assert.strictEqual(await p.field('save').innerText(), 'Save to General');
    await p.pick('Beta'); assert.strictEqual(await tick.isChecked(), true);
    await tick.click();
    await p.pick('General'); await p.pick('Acme Co'); assert.strictEqual(await tick.isChecked(), false);
    await p.save(); await closed(p);
    assert.strictEqual(p.saves()[0].payload.active, false);
    assert.strictEqual(p.worker.store.promptDb.contextBlocks[0].active, false);
  }],
  'with no current project it starts as "General"': [{ current: null }, async (p) => {
    await p.openForm();
    assert.strictEqual(await p.chosen(), 'General');
    await p.save(); await closed(p);
    const { projectId, active } = p.saves()[0].payload;
    assert.deepStrictEqual([projectId, active], [null, false]);
    assert.strictEqual(await p.said(), 'Saved to General');
  }],
  'choosing another project sends no CONTEXT_SET_PROJECT': [{}, async (p) => {
    await p.openForm(); await p.pick('Beta'); await p.save(); await closed(p);
    assert.strictEqual(p.saves()[0].payload.projectId, BETA.id);
    assert.strictEqual(p.sent.some((m) => m.type === 'CONTEXT_SET_PROJECT'), false);
    assert.strictEqual(p.worker.store.currentProjectId, ACME.id);
    assert.strictEqual(await p.said(), 'Saved to Beta');
  }],
  'Prompt hides project and checkbox, and sends SAVE_LIBRARY_ENTRY': [{}, async (p) => {
    await p.openForm(); await p.field('prompt').click();
    assert.deepStrictEqual([await p.field('project').isVisible(), await p.field('active').isVisible()], [false, false]);
    assert.strictEqual(await p.field('save').innerText(), 'Save to prompts');
    await p.save(); await closed(p);
    assert.deepStrictEqual(p.saves(), [{ type: 'SAVE_LIBRARY_ENTRY', payload: { title: LINES[0], text: REPLY, tags: [], forAccount: 'user_1' } }]);
    assert.strictEqual(p.worker.store.promptDb.library[0].text, REPLY);
    assert.strictEqual(await p.said(), 'Saved to your prompts');
  }],
  'a prompt that could not be saved keeps the text': [{}, async (p) => {
    await p.openForm(); await p.field('prompt').click();
    const { set } = p.worker.local;
    p.worker.local.set = () => Promise.reject(new Error('disk full'));
    await p.save();
    await p.form.getByText(OFFLINE).waitFor(); // the disk works again only once the save has failed
    p.worker.local.set = set;
    assert.match(await p.form.innerText(), new RegExp(OFFLINE.replace(/\./g, '\\.')));
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
  }],
  'OFFLINE keeps the text, and the second try sends the same id': [{}, async (p) => {
    await p.openForm();
    await p.field('title').fill('Launch plan');
    let lost = true; // the server saves it, and the answer never arrives
    p.server.hook = async (call) => {
      if (call.body?.action !== 'saveBlock' || !lost) return null;
      lost = false; p.server.of('user_1').blocks.push({ ...call.body, action: undefined }); throw new Error('offline');
    };
    await p.save();
    assert((await p.form.innerText()).includes(OFFLINE));
    assert.deepStrictEqual([await p.field('title').inputValue(), await p.field('text').inputValue()], ['Launch plan', REPLY]);
    await p.save(); await closed(p);
    const [a, b] = p.saves().map((m) => m.payload.id);
    assert.strictEqual(a, b);
    assert.strictEqual(p.server.of('user_1').blocks.length, 1);
  }],
  'PROJECT_GONE keeps the text, clears the project, and Save waits for a new choice': [{}, async (p) => {
    await p.openForm();
    p.server.of('user_1').projects.shift(); // deleted on another device
    await p.save();
    assert.match(await p.form.innerText(), /That project no longer exists\. Choose another\./);
    assert.strictEqual(await p.chosen(), 'Choose a project');
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
    assert.strictEqual(await p.field('save').isDisabled(), true);
    assert.deepStrictEqual(p.server.of('user_1').blocks, []);
    assert(!(await p.field('project').innerText()).includes('Acme Co'));
    assert.strictEqual(await p.focused(), 'project');
    await p.pick('Beta'); await p.save(); await closed(p);
    assert.deepStrictEqual(p.server.of('user_1').blocks.map((b) => b.projectId), [BETA.id]);
  }],
  'a project chosen while the save is out is not the one marked as gone': [{}, async (p) => {
    await p.openForm();
    p.server.of('user_1').projects.shift(); // Acme Co, deleted on another device
    let release; const gate = new Promise((r) => { release = r; });
    p.server.hook = async (call) => { if (call.body?.action === 'saveBlock') await gate; return null; };
    await p.save(); await p.pick('Beta');
    p.server.hook = null; release();
    await p.form.getByText('The project you chose first no longer exists. Save again to use this one.').waitFor();
    assert.strictEqual(await p.chosen(), 'Beta');
    assert(!(await p.field('project').innerText()).includes('Acme Co'));
    await p.save(); await closed(p);
    assert.deepStrictEqual(p.server.of('user_1').blocks.map((b) => b.projectId), [BETA.id]);
  }],
  'Escape still closes the form after PROJECT_GONE': [{}, async (p) => {
    await p.openForm(); p.server.of('user_1').projects.shift();
    await p.field('save').focus(); await p.page.keyboard.press('Enter');
    await p.form.getByText('That project no longer exists. Choose another.').waitFor();
    await p.page.waitForTimeout(200);
    await escapeWorks(p);
  }],
  'a project deleted while the form is open is not replaced by "General"': [{}, async (p) => {
    await p.openForm();
    await p.worker.local.set({ projects: [BETA] }); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.chosen(), 'Choose a project');
    assert.match(await p.form.innerText(), /That project no longer exists\. Choose another\./);
    assert.strictEqual(await p.field('save').isDisabled(), true);
  }],
  'selection_saved has only site, type and characters': [{ projects: [{ ...ACME, name: 'SECRETNAME' }] }, async (p) => {
    const tracked = () => p.sent.filter((m) => m.type === 'TRACK_EVENT').map((m) => m.payload);
    const expected = (type) => ({ eventName: 'selection_saved', properties: { site: 'chatgpt', type, characters: 10 } });
    await p.openForm();
    await p.field('title').fill('SECRETTITLE'); await p.field('text').fill('SECRETTEXT');
    let lost = true; // the server saves it, and the answer never arrives
    p.server.hook = async (call) => {
      if (call.body?.action !== 'saveBlock' || !lost) return null;
      lost = false; p.server.of('user_1').blocks.push({ ...call.body, action: undefined }); throw new Error('offline');
    };
    await p.save();
    assert((await p.form.innerText()).includes(OFFLINE));
    assert.deepStrictEqual(tracked(), []);
    await p.save(); await closed(p);
    assert.deepStrictEqual(tracked(), [expected('context')]);
    await p.openForm(); await p.field('prompt').click();
    await p.field('title').fill('SECRETTITLE'); await p.field('text').fill('  SECRETTEXT  ');
    await p.save(); await closed(p);
    assert.deepStrictEqual(tracked(), [expected('context'), expected('prompt')]);
  }],
  'a double click on Save sends one message': [{}, async (p) => {
    await p.openForm();
    p.server.hook = async () => { await new Promise((r) => setTimeout(r, 300)); return null; };
    const b = await p.field('save').boundingBox();
    await p.page.mouse.dblclick(b.x + 20, b.y + 16);
    await closed(p);
    assert.strictEqual(p.saves().length, 1);
  }],
  'the form closes with a message when the account changes while it is open': [{}, async (p) => {
    await p.openForm();
    await p.worker.local.set({ authSession: session('user_2'), lastUserId: 'user_2' });
    await closed(p);
    assert.strictEqual(await p.toast(), SWITCHED);
    assert.deepStrictEqual(p.saves(), []);
  }],
  'an account change during a save closes the form with the same message': [{}, async (p) => {
    await p.openForm();
    p.server.hook = async (call) => {
      if (call.body?.action !== 'saveBlock') return null;
      await p.worker.local.set({ authSession: session('user_2'), lastUserId: 'user_2' });
      await new Promise((r) => setTimeout(r, 200)); return null;
    };
    await p.save(); await closed(p); await p.page.waitForTimeout(400);
    assert.strictEqual(await p.toast(), SWITCHED);
    assert(!JSON.stringify(p.worker.store.promptDb).includes('Launch'));
    assert.deepStrictEqual(p.server.of('user_2').blocks, []);
  }],
  'a prompt is not saved after the account changed unseen': [{}, async (p) => {
    await p.openForm(); await p.field('prompt').click();
    p.worker.store.authSession = session('user_2'); // no storage event reaches the page
    await p.save(); await closed(p);
    assert.strictEqual(await p.toast(), SWITCHED);
    assert.deepStrictEqual(p.saves(), []);
  }],
  'a prompt is not saved when the account changes just before it is stored': [{}, async (p) => {
    await p.openForm(); await p.field('prompt').click();
    const { send } = p.worker;
    p.worker.send = (type, ...rest) => {
      if (type === 'SAVE_LIBRARY_ENTRY') p.worker.store.authSession = session('user_2');
      return send(type, ...rest);
    };
    await p.save(); await closed(p);
    assert.strictEqual(await p.toast(), SWITCHED);
    assert(!JSON.stringify(p.worker.store).includes('Launch'));
  }],
  'a prompt can be saved signed out': [{ signedIn: false }, async (p) => {
    await p.openForm(); await p.field('prompt').click(); await p.save(); await closed(p);
    assert.strictEqual(p.saves()[0].payload.forAccount, null);
    assert.strictEqual(p.worker.store.promptDb.library[0].owner, null);
    assert.strictEqual(await p.said(), 'Saved on this device');
  }],
  'at the limit, the plan message and upgrade link show, and nothing is sent': [{ plan: PLUS, blocks: Array.from({ length: 50 }, (_, i) => block(i + 1)) }, async (p) => {
    await p.openForm();
    assert.match(await p.form.innerText(), /You've used all 50 context blocks on Plus\./);
    assert.strictEqual(await p.field('save').isDisabled(), true);
    await p.save();
    assert.deepStrictEqual(p.saves(), []);
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
    await p.click('.promptpro-save__form [data-key="upgrade"]');
    assert.deepStrictEqual(p.worker.opened, ['https://app.promptpro.one/upgrade']);
    await p.field('prompt').click(); // prompts have their own limit
    assert.strictEqual(await p.field('save').isDisabled(), false);
  }],
  'an ended session has no plan limit: the save stays on the device': [{ plan: PLUS, blocks: six, store: { authSession: session('user_1', expired()) } }, async (p) => {
    await p.worker.send('REFRESH_ENTITLEMENT'); // as Upgrade does: it finds the session over
    assert.deepStrictEqual([p.worker.store.authExpired, p.worker.store.entitlementSnapshot.limits], [true, undefined]);
    await p.openForm();
    assert.doesNotMatch(await p.form.innerText(), /You've used all/);
    await p.save(); await closed(p);
    assert.strictEqual(await p.said(), 'Saved on this device');
    assert.strictEqual(p.worker.store.promptDb.contextBlocks.find((b) => b.content === REPLY).pending, true);
  }],
  'signed out, the Free limit stays and the plan is not asked for': [{ signedIn: false, plan: null, blocks: sixteen.map((b) => ({ ...b, pending: true })) }, async (p) => {
    await p.openForm();
    assert.match(await p.form.innerText(), /You've used all 15 context blocks on Free\./);
    assert.strictEqual(p.planRequests(), 0);
  }],
  'an upgrade is seen when the user comes back to the open form': [{ plan: FREE, blocks: six }, async (p) => {
    const comeBack = async () => { await p.page.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.page.waitForTimeout(400); };
    await p.openForm(); await p.page.waitForTimeout(400);
    assert.match(await p.form.innerText(), /You've used all 5 context blocks on Free\./);
    assert.strictEqual(p.planRequests(), 1);
    await comeBack();
    assert.strictEqual(p.planRequests(), 2);
    p.server.plan = PLUS; await comeBack();
    assert.doesNotMatch(await p.form.innerText(), /You've used all/);
    assert.strictEqual(p.planRequests(), 3);
    await comeBack();
    assert.strictEqual(p.planRequests(), 3); // there is room now
    await p.save(); await closed(p);
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
  }],
  'a plan stored without limits is asked for once': [{ plan: PLUS, blocks: sixteen, store: { entitlementSnapshot: { tier: 'plus' } } }, async (p) => {
    await p.openForm(); await p.page.waitForTimeout(400);
    assert.doesNotMatch(await p.form.innerText(), /You've used all/);
    assert.strictEqual(await p.field('save').isDisabled(), false);
    assert.strictEqual(p.planRequests(), 1);
  }],
  'no plan data means Free, for prompts too': [{ plan: null, library: Array.from({ length: 25 }, (_, i) => ({ id: `lib_${i}`, title: 'x', text: 'x', tags: [] })) }, async (p) => {
    await p.openForm(); await p.field('prompt').click();
    assert.match(await p.form.innerText(), /You've used all 25 saved prompts on Free\./);
    assert.strictEqual(await p.field('save').isDisabled(), true);
  }],
  'a limit reached while the form is open is seen before saving': [{ plan: FREE, blocks: [1, 2, 3, 4].map((n) => block(n)) }, async (p) => {
    await p.openForm();
    assert.strictEqual(await p.field('save').isDisabled(), false);
    p.worker.store.promptDb.contextBlocks.push(block(5));
    await p.save();
    assert.match(await p.form.innerText(), /You've used all 5 context blocks on Free\./);
    assert.deepStrictEqual(p.saves(), []);
    assert.strictEqual(await p.focused(), 'upgrade');
    await escapeWorks(p);
  }],
  '4,001 characters shows the Upgrade note; 20,001 disables Save': [{}, async (p) => {
    await p.openForm();
    const NOTE = 'Upgrade can use only the first 4,000 characters of a note.';
    const size = async (n) => { await p.field('text').fill('x'.repeat(n)); return [(await p.form.innerText()).includes(NOTE), await p.field('save').isDisabled()]; };
    assert.deepStrictEqual(await size(4000), [false, false]);
    assert.deepStrictEqual(await size(4001), [true, false]);
    assert.deepStrictEqual(await size(20000), [true, false]);
    assert.strictEqual((await size(20001))[1], true);
    await p.field('text').fill('   '); assert.strictEqual(await p.field('save').isDisabled(), true);
  }],
  'signed out: no project field, and the save still works': [{ signedIn: false }, async (p) => {
    await p.openForm();
    assert.strictEqual(await p.field('project').isVisible(), false);
    assert.match(await p.form.innerText(), /Stays on this device until you sign in\./);
    assert.strictEqual(await p.field('save').innerText(), 'Save on this device');
    await p.save(); await closed(p);
    assert.strictEqual(p.saves()[0].payload.forAccount, null);
    assert.strictEqual(p.saves()[0].payload.projectId, null);
    const [saved] = p.worker.store.promptDb.contextBlocks;
    assert.deepStrictEqual([saved.content, saved.pending, saved.source], [REPLY, true, { site: 'chatgpt', url: 'https://chatgpt.com/c/abc' }]);
    assert.strictEqual(await p.said(), 'Saved on this device');
  }],
  'Tab reaches every field in order; Escape closes and returns focus': [{}, async (p) => {
    await p.openForm();
    await p.field('cancel').focus();
    const order = [await p.focused()];
    for (let i = 0; i < 6; i++) { await p.page.keyboard.press('Tab'); order.push(await p.focused()); }
    assert.deepStrictEqual(order, ['cancel', 'context', 'title', 'text', 'project', 'active', 'save']);
    await p.page.keyboard.press('Escape');
    await closed(p);
    assert.strictEqual(await p.page.evaluate(() => getSelection().toString()), REPLY); // as it was before the form
    assert.strictEqual(await p.focused(), 'open');
    await p.page.keyboard.press('Enter'); await p.form.waitFor({ state: 'visible' });
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
    assert.strictEqual(await p.focused(), 'title');
    await p.page.evaluate(() => { document.getElementById('reply').innerHTML = ''; });
    await p.page.keyboard.press('Escape');
    assert.strictEqual(await p.focused(), 'prompt-textarea'); // the selection is gone
  }],
  'after selecting with the keyboard, Tab goes to the bar and then on from the text': [{}, async (p) => {
    const first = await p.page.locator('#reply p').first().boundingBox();
    const select = async () => {
      await p.page.mouse.click(100, 300);
      await p.page.mouse.dblclick(first.x + 10, first.y + 12); // one word, too short
      await p.page.waitForTimeout(150);
      assert.strictEqual(await p.button.isVisible(), false);
      await p.page.keyboard.press('Shift+End'); await p.page.waitForTimeout(150);
      assert.strictEqual(await p.button.isVisible(), true);
    };
    await select();
    await p.page.keyboard.press('Tab'); assert.strictEqual(await p.focused(), 'now');
    await p.page.keyboard.press('Tab'); assert.strictEqual(await p.focused(), 'open');
    await p.page.keyboard.press('Tab'); assert.strictEqual(await p.focused(), 'after');
    await select();
    await p.page.keyboard.press('Tab'); await p.page.keyboard.press('Shift+Tab'); assert.strictEqual(await p.focused(), 'before');
    assert.strictEqual(await p.page.locator('#reply [tabindex]').count(), 0);
    await p.select(); // with the mouse, Tab is the page's own
    await p.page.keyboard.press('Tab'); assert.strictEqual(await p.focused(), 'after');
  }],
  'one of our panels at a time': [{}, async (p) => {
    const picker = p.page.locator('.promptpro-picker');
    await p.click('.promptpro-picker-btn'); await p.openForm();
    assert.strictEqual(await picker.isVisible(), false);
    await p.click('.promptpro-picker-btn'); await closed(p);
    assert.deepStrictEqual([await picker.isVisible(), await p.form.isVisible(), await p.button.isVisible()], [true, false, false]);
    await p.page.keyboard.press('Escape');
    await p.openForm(); await p.editor.click({ position: { x: 2, y: 10 } }); await p.page.keyboard.type('Hello \\');
    await p.page.locator('.promptpro-slash-menu').waitFor();
    await closed(p);
    await p.page.keyboard.press('Escape'); await p.page.keyboard.press('Backspace');
    await p.openForm(); await p.click('#promptpro-upgrade-btn');
    assert.deepStrictEqual([await p.isOpen(), await p.form.isVisible()], [true, false]);
    await p.openForm();
    assert.strictEqual(await p.isOpen(), false);
  }],
  'a click beside the form keeps it, and ✕ closes it': [{}, async (p) => {
    await p.openForm(); await p.field('text').fill('Edited by hand');
    await p.page.mouse.click(100, 300);
    assert.strictEqual(await p.field('text').inputValue(), 'Edited by hand');
    await p.click('.promptpro-save__form [data-key="cancel"]');
    await closed(p);
    assert.deepStrictEqual(p.saves(), []);
  }],
  'an extension that was updated under the page says to copy the text and reload': [{}, async (p) => {
    const UPDATED = 'PromptPro was updated. Copy your text, then reload this page.';
    await p.openForm();
    await p.field('text').press('Control+End'); await p.page.keyboard.type(' Noted.');
    await p.page.evaluate(() => { // as Chrome leaves an old page
      delete chrome.runtime.id;
      chrome.runtime.sendMessage = () => { throw new Error('Extension context invalidated.'); };
    });
    await p.save();
    assert((await p.form.innerText()).includes(UPDATED));
    assert(!(await p.form.innerText()).includes(OFFLINE));
    await p.field('text').click(); await p.page.keyboard.press('Control+A'); await p.page.keyboard.press('Control+C');
    await p.page.locator('#edit').click({ position: { x: 4, y: 20 } }); await p.page.keyboard.press('Control+A'); await p.page.keyboard.press('Control+V');
    assert.strictEqual(await p.page.locator('#edit').inputValue(), `${REPLY} Noted.`);
    await p.field('text').click(); await p.page.keyboard.press('Escape'); await closed(p); await p.openForm(); // and from the start
    assert((await p.form.innerText()).includes(UPDATED));
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
  }],
  'one press with no current project saves to General, turned off': [{ current: null }, async (p) => {
    await p.select(); assert.strictEqual(await p.button.innerText(), 'Save to General');
    await p.click('.promptpro-save__bar [data-key="now"]');
    assert.strictEqual(await p.said(), 'Saved to General');
    const { projectId, active } = p.saves()[0].payload;
    assert.deepStrictEqual([projectId, active], [null, false]);
  }],
  'one press at the limit opens the form with the text and the reason': [{ plan: FREE, blocks: six }, async (p) => {
    await p.saveNow(); await p.form.waitFor({ state: 'visible' });
    assert.match(await p.form.innerText(), /You've used all 5 context blocks on Free\./);
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
    assert.deepStrictEqual(p.saves(), []);
  }],
  'one press asks for the plan again before it says that the plan is full': [{ plan: PLUS, blocks: sixteen, store: { entitlementSnapshot: { tier: 'plus' } } }, async (p) => {
    await p.saveNow();
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
    assert.strictEqual(p.planRequests(), 1);
  }],
  'one press offline opens the form, and a second try cannot save twice': [{}, async (p) => {
    let lost = true; // the server saves it, and the answer never arrives
    p.server.hook = async (call) => {
      if (call.body?.action !== 'saveBlock' || !lost) return null;
      lost = false; p.server.of('user_1').blocks.push({ ...call.body, action: undefined }); throw new Error('offline');
    };
    await p.saveNow(); await p.form.waitFor({ state: 'visible' });
    assert((await p.form.innerText()).includes(OFFLINE));
    assert.strictEqual(await p.field('text').inputValue(), REPLY);
    await p.save(); await closed(p);
    assert.strictEqual(p.server.of('user_1').blocks.length, 1);
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
    await p.undo(); assert.deepStrictEqual(p.server.of('user_1').blocks, []);
  }],
  'one press when the project was deleted elsewhere asks for another one': [{}, async (p) => {
    p.server.of('user_1').projects.shift();
    await p.saveNow(); await p.form.waitFor({ state: 'visible' });
    assert.match(await p.form.innerText(), /That project no longer exists\. Choose another\./);
    assert.deepStrictEqual(p.server.of('user_1').blocks, []);
  }],
  'one press signed out saves on this device, and Undo works there too': [{ signedIn: false }, async (p) => {
    await p.select(); assert.strictEqual(await p.button.innerText(), 'Save on this device');
    await p.click('.promptpro-save__bar [data-key="now"]');
    assert.strictEqual(await p.said(), 'Saved on this device');
    assert.strictEqual(p.worker.store.promptDb.contextBlocks.length, 1);
    await p.undo(); assert.deepStrictEqual(p.worker.store.promptDb.contextBlocks, []);
  }],
  'a double click on "Save to" saves once and does not press Undo': [{}, async (p) => {
    await p.select(); await p.page.waitForTimeout(500);
    const b = await p.button.locator('[data-key="open"]').boundingBox(); // the end of the button is where Undo comes
    await p.page.mouse.click(b.x - 8, b.y + 20, { clickCount: 2, delay: 60 });
    await p.page.waitForTimeout(500);
    assert.strictEqual(p.saves().length, 1);
    assert.strictEqual(p.server.of('user_1').blocks.length, 1);
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
  }],
  'by keyboard: Enter held down saves once, the focus goes to Undo, and Enter undoes': [{}, async (p) => {
    const first = await p.page.locator('#reply p').first().boundingBox();
    await p.page.mouse.dblclick(first.x + 10, first.y + 12); await p.page.waitForTimeout(100); await p.page.keyboard.press('Shift+End'); await p.button.waitFor();
    await p.page.keyboard.press('Tab'); assert.strictEqual(await p.focused(), 'now');
    for (let i = 0; i < 12; i++) { await p.page.keyboard.down('Enter'); await p.page.waitForTimeout(40); }
    await p.page.keyboard.up('Enter');
    assert.strictEqual(await p.said(), 'Saved to Acme Co');
    assert.strictEqual(p.saves().length, 1);
    assert.strictEqual(p.server.of('user_1').blocks.length, 1);
    assert.strictEqual(await p.focused(), 'undo');
    await p.page.keyboard.press('Enter'); await p.page.waitForTimeout(300);
    assert.deepStrictEqual(p.server.of('user_1').blocks, []);
    assert.strictEqual(await p.focused(), 'now');
  }],
  'Enter held down on the form\'s Save never reaches the message box, and still repeats in the text': [{}, async (p) => {
    const hold = async () => { for (let i = 0; i < 15; i++) { await p.page.keyboard.down('Enter'); await p.page.waitForTimeout(40); } await p.page.keyboard.up('Enter'); };
    await p.page.evaluate(() => { window.__enters = 0; document.querySelector('#c [contenteditable="true"], #c textarea').addEventListener('keydown', (e) => { if (e.key === 'Enter') window.__enters++; }); });
    await p.editor.click({ position: { x: 2, y: 10 } });
    await p.openForm();
    await p.field('text').focus(); await p.page.keyboard.press('Control+End'); await hold();
    assert.strictEqual((await p.field('text').inputValue()).slice(REPLY.length), '\n'.repeat(15));
    await p.field('save').focus(); await hold(); await closed(p);
    assert.strictEqual(p.saves().length, 1);
    assert.strictEqual(await p.page.evaluate(() => window.__enters), 0);
  }],
  'Undo of a prompt removes it, unless the account has it already': [{}, async (p) => {
    const savePrompt = async () => { await p.openForm(); await p.field('prompt').click(); await p.save(); assert.strictEqual(await p.said(), 'Saved to your prompts'); };
    await savePrompt(); await p.undo();
    assert.deepStrictEqual(p.worker.store.promptDb.library, []);
    await savePrompt();
    p.worker.store.promptDb.library[0].synced = true;
    await p.undo();
    assert.strictEqual(await p.toast(), "Couldn't undo it. Delete it in your Library instead.");
    assert.strictEqual(p.worker.store.promptDb.library.length, 1);
  }],
  'an Undo that fails says so, and the note stays': [{}, async (p) => {
    await p.saveNow(); await p.said();
    p.server.hook = (call) => { if (call.body?.action === 'deleteBlock') throw new Error('offline'); return null; };
    await p.undo();
    assert.strictEqual(await p.toast(), "Couldn't undo it. Delete it in your Library instead.");
    assert.strictEqual(p.worker.store.promptDb.contextBlocks.length, 1);
  }],
  'Undo goes when the account changes': [{}, async (p) => {
    await p.saveNow(); await p.said();
    await p.worker.local.set({ authSession: session('user_2'), lastUserId: 'user_2' }); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.button.isVisible(), false);
    assert.strictEqual(p.server.of('user_1').blocks.length, 1);
  }],
  'an account change during a one-press save says so and offers no Undo': [{}, async (p) => {
    p.server.hook = async (call) => {
      if (call.body?.action !== 'saveBlock') return null;
      await p.worker.local.set({ authSession: session('user_2'), lastUserId: 'user_2' });
      await new Promise((r) => setTimeout(r, 200)); return null;
    };
    await p.saveNow(); await p.page.waitForTimeout(700);
    assert.strictEqual(await p.toast(), SWITCHED);
    assert.strictEqual(await p.button.isVisible(), false);
    assert.deepStrictEqual(p.server.of('user_2').blocks, []);
  }],
  'Undo leaves by itself, but not while the pointer is on it': [{}, async (p) => {
    await p.saveNow(); await p.said(); // the pointer is still there
    await p.page.mouse.click(100, 300); await p.button.locator('output').hover();
    await p.page.waitForTimeout(6500); assert.strictEqual(await p.button.isVisible(), true);
    await p.page.mouse.move(100, 300);
    await p.button.waitFor({ state: 'hidden', timeout: 7000 });
  }],
  'the bar names the project that is current now': [{}, async (p) => {
    await p.select();
    await p.worker.send('CONTEXT_SET_PROJECT', { id: BETA.id }); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.button.innerText(), 'Save to Beta');
    await p.click('.promptpro-save__bar [data-key="now"]');
    assert.strictEqual(await p.said(), 'Saved to Beta');
  }],
  'a new chat keeps only the site': [{}, async (p) => {
    await p.page.evaluate(() => history.pushState({}, '', '/')); await p.page.waitForTimeout(500);
    await p.openForm(); await p.save(); await closed(p);
    assert.deepStrictEqual(p.saves()[0].payload.source, { site: 'chatgpt', url: null });
  }],
  'names are shown as text, never as HTML': [{ projects: [{ ...ACME, name: '<img src=x onerror=window.__x=1>' }] }, async (p) => {
    await p.openForm(); await p.save(); await closed(p);
    assert.strictEqual(await p.page.evaluate(() => window.__x), undefined);
  }],
  'the button and form stay inside a 400-pixel-wide window': [{ viewport: { width: 400, height: 800 }, at: 'left:16px;width:368px' }, async (p) => {
    await p.select(); await inside(p, p.button);
    await p.click('.promptpro-save__bar [data-key="open"]'); await p.page.waitForTimeout(600); await inside(p, p.form);
    await p.page.setViewportSize({ width: 400, height: 320 });
    await p.page.waitForFunction(() => document.getElementById('promptpro-host').shadowRoot.querySelector('.promptpro-save__form').offsetHeight <= 304);
    await comesInside(p, p.form); await inside(p, p.field('save'));
  }],
  'the button follows the text when the page scrolls, and never covers the message box': [{ change: (h) => chatPage('left:320px;width:640px')(h).replace('<main>', '<main style="height:2000px">').replace('id="c"', 'id="c" style="position:fixed;bottom:20px;left:300px;margin:0"') }, async (p) => {
    await p.select();
    const gap = async () => (await p.button.boundingBox()).y - (await p.page.locator('#reply p').last().boundingBox()).y;
    const before = await gap();
    await p.page.mouse.wheel(0, 60); await p.page.waitForTimeout(300);
    assert(Math.abs(await gap() - before) < 1);
    await p.page.mouse.wheel(0, 600); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.button.isVisible(), false);
    await p.page.mouse.wheel(0, -900); await p.page.waitForTimeout(300);
    assert.strictEqual(await p.button.isVisible(), true);
    const top = (await p.page.locator('#c').boundingBox()).y;
    await p.page.locator('#reply').evaluate((el, y) => { el.style.cssText = `position:absolute;width:640px;top:${y}px`; }, top - 80 - 72); // its last line ends 8 pixels above the box
    await p.select();
    const b = await p.button.boundingBox();
    assert(b.y + b.height <= top, `${JSON.stringify(b)} covers the message box at ${top}`);
  }],
  'the button stays off the message box when the text scrolls behind it': [{ change: (h) => chatPage('left:320px;width:640px')(h).replace('<main>', '<main style="height:2000px">').replace('top:80px', 'top:700px').replace('id="c"', 'id="c" style="position:fixed;bottom:20px;left:300px;margin:0;background:#fff"') }, async (p) => {
    // The page hears of a scroll when it next draws
    const scroll = (y) => p.page.evaluate((to) => { window.scrollTo(0, to); return new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); }); }, y);
    await scroll(300); await p.select();
    await p.button.waitFor(); // it fades in
    const { y: top } = await p.page.locator('#c').boundingBox();
    let seen = 0; let behind = 0;
    for (let y = 300; y >= 0; y -= 12) {
      await scroll(y);
      const b = (await p.button.isVisible()) ? await p.button.boundingBox() : null;
      const end = await p.page.locator('#reply p').last().boundingBox();
      if (b) { seen++; if (end.y > top) behind++; assert(b.y >= 8 && b.y + b.height <= top, `at ${y}: ${b.y} covers the box at ${top}`); }
    }
    assert(seen > 5 && behind > 0, `${seen} ${behind}`); // clamped above the box while the text still shows
    assert.strictEqual(await p.button.isVisible(), false); // all of the text is behind the box or lower
    await scroll(300); await p.button.waitFor();
  }],
  'text in a panel beside the message box gets its button below it': [{ change: (h) => chatPage('left:320px;width:640px')(h).replace('id="c"', 'id="c" style="position:fixed;bottom:200px;left:300px;margin:0"').replace('</main>', `<p id="side" style="position:absolute;left:980px;top:570px;width:280px;margin:0">${LINES[1]}</p><p id="under" style="position:absolute;left:780px;top:570px;margin:0">${LINES[0]}</p></main>`) }, async (p) => {
    const box = await p.page.locator('#c').boundingBox();
    await p.select('#side');
    const text = await p.page.locator('#side').boundingBox(); const b = await p.button.boundingBox();
    assert(text.y > box.y && text.x > box.x + box.width, 'the text is beside the box, below its top');
    assert(b && b.y >= text.y + text.height, JSON.stringify(b));
    // Over the box's own buttons, right of the text field, it would still be in the way
    const hidden = await p.page.locator('#under').boundingBox();
    assert(hidden.x + hidden.width < box.x + box.width);
    await p.page.evaluate(() => getSelection().selectAllChildren(document.getElementById('under')));
    await p.page.keyboard.press('Shift'); await p.page.waitForTimeout(150);
    assert.strictEqual(await p.button.isVisible(), false);
  }],
};

(async () => {
  const browser = await launch();
  const queue = require('./lib/part')([
    ...Object.keys(sites).flatMap((site) => Object.entries(everywhere).map(([name, t]) => [`${site}: ${name}`, site, ...t])),
    ...Object.entries(chatgpt).map(([name, t]) => [name, 'ChatGPT', ...t]),
  ].filter(([name]) => name.includes(process.argv[2] || '')));
  let passed = 0; let failed = 0;
  await Promise.all(Array.from({ length: require('./lib/part').pages(4) }, async () => {
    while (queue.length) {
      const [name, site, options, run] = queue.shift();
      let p;
      try {
        p = await open(browser, site, options);
        await run(p, site);
        assert.deepStrictEqual(p.errors, []);
        passed++; console.log(`PASS  ${name}`);
      } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(process.env.STACK ? e.stack : e.message).split('\n').slice(0, process.env.STACK ? 30 : 8).join('\n      ')}`); }
      await p?.close();
    }
  }));
  console.log(`\n${passed} passed, ${failed} failed`);
  await require('./lib/finish')(browser, failed);
})();
