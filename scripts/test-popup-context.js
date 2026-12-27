/**
 * The popup's Context tab: the real popup page in real Chrome, connected to the real service
 * worker code. Only the server is a stand-in.
 *
 *   npm i --no-save playwright-core
 *   node scripts/test-popup-context.js [part of a test's name]
 *
 * Set CHROME_PATH if Chrome is not in a standard location, and SHOTS to a folder for pictures.
 */
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright-core');
const { boot, tick } = require('./lib/boot-worker');
const { cloud, session, uuid, UUID } = require('./lib/fake-cloud');

const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
const BETA = { id: uuid(101), name: 'Beta', createdAt: '2026-01-02T00:00:00Z' };
const B = (n, title, projectId = null) => ({ id: uuid(n), title, content: `${title} text`, projectId, createdAt: `2026-01-0${n}T00:00:00Z` });
/** The actions the real sync route knows, from its own file */
const syncSchemas = fs.readFileSync(path.join(root, 'web/src/lib/validations/api.ts'), 'utf8').match(/\/api\/extension\/sync Schemas[^]*?\/api\/extension\/context Schemas/)[0];
const ACTIONS = [...syncSchemas.matchAll(/action: z\.literal\("(\w+)"\)/g)].map((m) => m[1]);
const three = () => ({ projects: [ACME, BETA], blocks: [B(1, 'Voice', ACME.id), B(2, 'Beta notes', BETA.id), B(3, 'Playbook')] });

async function openPopup(browser, { account = { projects: [], blocks: [] }, signedIn = true, store = {}, tier = 'plus', limit = 50, library = [], logs = [], holdMerge = false, refuseMerge = false, before = () => {} } = {}) {
  const server = cloud({ user_1: account });
  const plan = { tier, limits: { contextBlocks: limit } };
  const worker = boot({ server: (call) => (call.url.endsWith('/api/entitlement') ? { status: 200, body: plan } : server.server(call)), store: {
    skipLogin: true, entitlementSnapshot: plan,
    ...(signedIn ? { authSession: session('user_1'), lastUserId: 'user_1' } : {}), ...store
  } });
  await before(worker); // what happens in chats and on the dashboard before the popup opens
  const context = await browser.newContext({ viewport: { width: 400, height: 600 } });
  // The account's saved prompts. `ok` false is no answer at all, `refuse` turns down deletions, `refuseMerge` uploads.
  const synced = []; const pushed = []; const upgrades = []; const sync = { ok: true, refuse: false, refuseMerge, library: structuredClone(library), history: structuredClone(logs) };
  let release; const held = new Promise((r) => { release = r; }); let holding = holdMerge;
  // Work under way in the popup: requests being answered, and calls to the extension. A wait that a test asked for is not work.
  let busy = 0; let reads = 0;
  const working = (fn) => async (...args) => { busy++; try { return await fn(...args); } finally { busy--; } };
  const pause = async (promise) => { busy--; try { await promise; } finally { busy++; } };
  const add = ({ title, text }) => sync.library.push({ id: uuid(900 + synced.length + sync.library.length), title, text });
  await context.route('**/*', working(async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'ext.test') {
      const file = path.join(root, url.pathname);
      if (!fs.existsSync(file)) return route.abort();
      let content = fs.readFileSync(file);
      // Nothing on the popup calls signOut yet, so the test takes it from inside the page's script
      if (url.pathname === '/popup/popup.js') content = String(content).replace('async function signOut() {', 'window.__signOut = signOut; $&');
      return route.fulfill({ contentType: TYPES[path.extname(file)], body: content });
    }
    if (url.pathname !== '/api/extension/sync') return route.abort();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const body = route.request().postDataJSON();
    if (body) synced.push(body); else reads++;
    if (body?.library) {
      const account = JSON.parse(Buffer.from(route.request().headers().authorization.split('.')[1], 'base64url')).sub;
      pushed.push([account, body.library.map((l) => l.title)]); upgrades.push([account, body.history.map((h) => h.text)]);
    }
    if (body?.action !== 'bulkMerge') await pause(sync.wait); // a slow server: set to a promise
    let status = sync.ok ? 200 : 500;
    if (body && status === 200) {
      const badId = body.id !== undefined && !UUID.test(body.id);
      if (!ACTIONS.includes(body.action) || (/^delete(Library|History)$/.test(body.action) && badId)) status = 400; // as the real route does
      else if (body.action === 'bulkMerge' && sync.refuseMerge) status = 500;
      else if (body.action === 'saveLibrary') add(body);
      else if (body.action === 'bulkMerge') {
        (body.library || []).filter((l) => !sync.library.some((m) => m.title === l.title && m.text === l.text)).forEach(add);
        for (const h of body.history || []) if (!sync.history.some((m) => m.text === h.text)) sync.history.push({ ...h, id: uuid(500 + sync.history.length), createdAt: '2026-01-01T00:00:00Z' });
      } else if (/^delete/.test(body.action) && sync.refuse) status = 500;
      else if (body.action === 'deleteLibrary') sync.library = sync.library.filter((l) => l.id !== body.id);
      else if (body.action === 'deleteHistory') sync.history = sync.history.filter((h) => h.id !== body.id && h.text !== body.text);
    }
    // What the old route still returns: context blocks among the rest
    const answer = JSON.stringify({ success: true, history: sync.history, library: sync.library, contextBlocks: [{ id: 'old', title: 'From old sync', content: 'x' }] });
    if (!body && holding) { holding = false; await pause(held); } // an answer read before what happens meanwhile
    return route.fulfill({ status, headers, contentType: 'application/json', body: answer });
  }));
  const page = await context.newPage();
  /** Waits at least `ms`, and then until the popup has had nothing to do for a while. A slow computer needs longer than any fixed time. */
  const settle = async (ms) => {
    await page.waitForTimeout(ms);
    for (let quiet = 0, i = 0; quiet < 4 && i < 200; i++) {
      await page.evaluate(() => new Promise((r) => setTimeout(r, 40))); // the page's own turn, after what it had queued
      quiet = busy ? 0 : quiet + 1;
    }
  };
  /** After the popup opens: until it has asked for the account's data, when it is going to */
  const opened = async (before, ms) => {
    for (let i = 0; i < 100 && worker.store.authSession && !worker.store.authExpired && reads === before; i++) await page.waitForTimeout(50);
    await settle(ms);
  };
  page.setDefaultTimeout(20000); // a busy computer can take seconds to draw the page
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.exposeFunction('__send', working((m) => worker.send(m.type, m.payload)));
  await page.exposeFunction('__storage', working((op, arg) => worker.local[op](arg)));
  await page.addInitScript(() => {
    // Keeps what the popup asked for, and lets a test make it shorter
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout = (ms) => { (window.__timeouts ||= []).push(ms); return timeout(window.__timeoutAfter ?? ms); };
    const listeners = []; window.__changed = (c) => listeners.forEach((l) => l(c, 'local'));
    const call = (op) => (arg, cb) => { const p = window.__storage(op, arg); if (cb) p.then(cb); return p; };
    const event = { addListener() {} };
    window.chrome = {
      runtime: { id: 'ext', getManifest: () => ({ version: '1' }), onMessage: event, getURL: (p) => p,
        sendMessage: (m, cb) => { const p = window.__send(m); if (cb) p.then(cb); return p; } },
      storage: { local: { get: call('get'), set: call('set'), remove: call('remove') }, onChanged: { addListener: (l) => listeners.push(l) } },
      tabs: { query: (_q, cb) => { cb?.([]); return Promise.resolve([]); }, create() {}, update() {}, remove: async () => {}, onUpdated: event }
    };
  });
  worker.onStorage((changes) => { page.evaluate((c) => window.__changed(c), JSON.parse(JSON.stringify(changes))).catch(() => {}); });
  await page.goto('https://ext.test/popup/popup.html', { timeout: 20000 });
  await page.locator('.bottom-nav__item[data-tab="context"]').click();
  await opened(0, 500);
  return {
    page, settle, worker, server, synced, pushed, upgrades, sync, errors, release,
    saved: () => worker.store.promptDb.library.map((l) => l.title),
    history: () => worker.store.promptDb.history.map((h) => h.text),
    prompts: () => page.getByTitle('Delete saved prompt').evaluateAll((buttons) => buttons.map((b) => b.closest('#library-content > *').querySelector('[class*=title]')?.textContent)),
    /** `before` runs while the item is open, before Delete is clicked */
    deleteUpgrade: async (before = () => {}) => {
      await page.locator('.bottom-nav__item[data-tab="history"]').click();
      await page.locator('.popup__history-row').first().click(); await before();
      const button = page.getByLabel('Delete from history');
      await button.click(); await button.click(); await settle(300);
    },
    reopen: async () => { const before = reads; await page.reload(); await opened(before, 500); },
    savePrompt: async (title) => {
      await page.locator('.bottom-nav__item[data-tab="library"]').click();
      await page.fill('#library-title', title); await page.fill('#library-text', `${title} text`);
      await page.click('#library-add-btn'); await settle(300);
    },
    upgradesShown: () => page.locator('.popup__history-body').allTextContents(),
    /** `before` runs while the popup asks "Delete saved prompt?" */
    deletePrompt: async (before = () => {}) => {
      await page.locator('.bottom-nav__item[data-tab="library"]').click();
      await page.getByTitle('Delete saved prompt').first().click(); await before();
      await page.locator('.confirm-drawer--open #confirm-drawer-ok').click(); await settle(300);
    },
    rows: () => page.locator('#context-list .popup__context-title').allTextContents(),
    row: (title) => page.locator('#context-list .popup__context-row', { hasText: title }),
    fill: async (title, body) => { await page.click('#context-add-open'); await page.fill('#context-title', title); await page.fill('#context-body', body); },
    save: async () => { await page.click('#context-add-btn'); await settle(200); },
    confirm: async () => { await page.locator('.confirm-drawer--open #confirm-drawer-ok').click(); await settle(300); },
    text: (selector) => page.locator(selector).innerText(),
    shot: async (name) => { if (process.env.SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); } },
    mine: () => server.of('user_1'),
    close: () => context.close()
  };
}

const PROMPT = { title: 'Greeting', text: 'hi', tags: [] };
const local = (id = 'lib_1') => ({ store: { promptDb: { historyLimit: 50, history: [], library: [{ ...PROMPT, id }], contextBlocks: [] } } });
// Without a database of its own the popup seeds an example prompt
const empty = { store: { promptDb: { historyLimit: 50, history: [], library: [], contextBlocks: [] } } };
const inAccount = { id: uuid(7), title: 'Greeting', text: 'hi' };
/** A prompt saved in a chat by whoever is signed in there */
const saveInChat = async (worker, title) => {
  const { state } = await worker.send('GET_CONTEXT', {});
  assert.strictEqual((await worker.send('SAVE_LIBRARY_ENTRY', { title, text: `${title} text`, tags: [], forAccount: state.accountId })).ok, true);
};
const dashboardSignOut = (worker) => worker.send('CLEAR_AUTH_SESSION');
const dashboardSignIn = async (worker, id) => { await worker.local.set({ authSession: session(id) }); await tick(); };
const deletions = (p) => p.synced.filter((b) => /^delete/.test(b.action));
const stall = (p) => { let answer; p.sync.wait = new Promise((r) => { answer = r; }); return () => answer(); };
const delButton = async (p) => {
  const b = p.page.locator('#library-content .popup__context-del-btn');
  return [await b.textContent(), await b.isDisabled()];
};
/** The prompt stays, here and in the account, and the user is told */
const kept = async (p, message = /Couldn't delete\. Check your connection and try again\./) => {
  assert.match(await p.text('.popup-toast'), message);
  assert.deepStrictEqual([p.saved(), await p.prompts(), p.sync.library.length], [['Greeting'], ['Greeting'], 1]);
};

const LOG = { id: uuid(5), text: 'Better prompt', originalText: 'prompt', score: 80, scoreBefore: 40, site: 'claude', strategy: 'enhance', createdAt: '2026-01-01T00:00:00Z' };
const upgraded = (id = 'h_1') => ({ store: { promptDb: { ...empty.store.promptDb, history: [{ id, text: LOG.text, originalText: 'prompt', timestamp: 1 }] } } });
/** The upgrade stays, here and in the account, and the user is told */
const upgradeKept = async (p) => {
  assert.match(await p.text('.popup-toast'), /Couldn't delete\. Check your connection and try again\./);
  assert.deepStrictEqual([p.history(), (await p.upgradesShown()).length, p.sync.history.length], [[LOG.text], 1, 1]);
};

/** One prompt and one upgrade on the device, under these ids */
const both = (prompt, upgrade) => ({ promptDb: { ...empty.store.promptDb, library: [{ ...PROMPT, id: prompt }], history: upgraded(upgrade).store.promptDb.history } });

const tests = {
  'what was deleted on the dashboard is removed here, not sent again': [{ store: both(uuid(7), uuid(5)) }, async (p) => {
    assert.deepStrictEqual([p.saved(), p.history(), await p.prompts()], [[], [], []]);
    assert.deepStrictEqual([p.sync.library, p.sync.history], [[], []]);
  }],
  'a prompt renamed on the dashboard does not come back under its old name': [{ store: both(uuid(7), uuid(5)), library: [{ ...inAccount, title: 'Hello' }] }, async (p) => {
    assert.deepStrictEqual([p.saved(), p.sync.library.map((l) => l.title)], [['Hello'], ['Hello']]);
  }],
  'what this device sent, and the dashboard then deleted, does not come back': [{ store: both('lib_1', 'h_1') }, async (p) => {
    assert.deepStrictEqual([p.saved(), p.history(), p.sync.library.length, p.sync.history.length], [['Greeting'], [LOG.text], 1, 1]);
    p.sync.library = []; p.sync.history = [];
    await p.reopen();
    assert.deepStrictEqual([p.saved(), p.history(), p.sync.library, p.sync.history], [[], [], [], []]);
  }],
  'an item the account did not confirm is sent again': [{ store: both('lib_1', 'h_1'), refuseMerge: true }, async (p) => {
    assert.deepStrictEqual([p.saved(), p.history(), p.sync.library.length], [['Greeting'], [LOG.text], 0]);
    p.sync.refuseMerge = false;
    await p.reopen();
    assert.deepStrictEqual([p.saved(), p.history(), p.sync.library.length, p.sync.history.length], [['Greeting'], [LOG.text], 1, 1]);
  }],
  'a prompt saved in the popup, and then deleted on the dashboard, does not come back': [empty, async (p) => {
    await p.savePrompt('Mine');
    assert.deepStrictEqual([p.saved(), p.sync.library.map((l) => l.title)], [['Mine'], ['Mine']]);
    p.sync.library = [];
    await p.reopen();
    assert.deepStrictEqual([p.saved(), p.sync.library], [[], []]);
  }],
  'a prompt saved in the popup while the account is being read is kept': [{ ...empty, holdMerge: true }, async (p) => {
    await p.savePrompt('Mine');
    p.release(); await p.settle(800);
    assert.deepStrictEqual([p.saved(), p.sync.library.map((l) => l.title)], [['Mine'], ['Mine']]);
  }],
  'a prompt missing from a full answer is kept, but not sent again': [{ store: both(uuid(7), uuid(5)), library: Array.from({ length: 499 }, (_, n) => ({ id: uuid(1000 + n), title: `P${n}`, text: 'x' })) }, async (p) => { // and one context note
    assert.deepStrictEqual([p.saved().length, p.saved().includes('Greeting'), p.sync.library.length], [500, true, 499]);
  }],
  'signing out does not send back what the dashboard deleted': [{ ...empty, library: [inAccount], logs: [LOG] }, async (p) => {
    p.sync.library = []; p.sync.history = [];
    await p.page.evaluate(() => { window.__signOut(); });
    await p.confirm(); await p.settle(1000);
    assert.deepStrictEqual([p.sync.library, p.sync.history, p.worker.store.authSession], [[], [], undefined]);
  }],
  'deleting a history item removes it from the account': [{ ...empty, logs: [LOG] }, async (p) => {
    await p.deleteUpgrade();
    assert.deepStrictEqual(deletions(p), [{ action: 'deleteHistory', id: LOG.id, text: LOG.text }]);
    assert.deepStrictEqual([p.history(), await p.upgradesShown(), p.sync.history], [[], [], []]);
    assert.match(await p.text('.popup-toast'), /Prompt Deleted/);
  }],
  'deleting a history item still under its local id removes the account\'s copy': [upgraded(), async (p) => {
    assert.strictEqual(p.sync.history.length, 1); // the merge sent it, and the popup kept its own id
    assert.strictEqual(p.worker.store.promptDb.history[0].id, 'h_1');
    await p.deleteUpgrade();
    assert.deepStrictEqual([p.history(), p.sync.history], [[], []]);
  }],
  'a history deletion the account refuses keeps the item and says so': [{ ...empty, logs: [LOG] }, async (p) => {
    p.sync.refuse = true; await p.deleteUpgrade(); await upgradeKept(p);
  }],
  'a history item deleted while a merge is running does not come back': [{ ...upgraded(), logs: [LOG], holdMerge: true }, async (p) => {
    await p.deleteUpgrade();
    p.release(); await p.settle(800);
    assert.deepStrictEqual([p.history(), await p.upgradesShown(), p.sync.history], [[], [], []]);
  }],
  'a history item is not deleted from an account that signed in meanwhile': [{ ...empty, logs: [LOG] }, async (p) => {
    await p.deleteUpgrade(async () => { await dashboardSignIn(p.worker, 'user_2'); await p.settle(500); }); // it has the same upgrade
    assert.deepStrictEqual(deletions(p), []);
    await upgradeKept(p);
  }],
  'signed out, a history item is deleted on the device': [{ ...upgraded(), signedIn: false }, async (p) => {
    await p.deleteUpgrade();
    assert.deepStrictEqual([p.history(), await p.upgradesShown(), p.synced], [[], [], []]);
  }],
  'deleting a saved prompt with the account\'s id removes it from the account': [{ ...empty, library: [inAccount] }, async (p) => {
    await p.deletePrompt();
    assert.deepStrictEqual(deletions(p), [{ action: 'deleteLibrary', id: inAccount.id }]);
    assert.deepStrictEqual([p.saved(), p.sync.library], [[], []]);
  }],
  'deleting a prompt still under its local id removes the account\'s copy': [local(), async (p) => {
    assert.strictEqual(p.sync.library.length, 1); // the merge sent it, and the popup kept its own id
    assert.strictEqual(p.worker.store.promptDb.library[0].id, 'lib_1');
    await p.deletePrompt();
    assert.deepStrictEqual([p.saved(), p.sync.library], [[], []]);
  }],
  'a deletion the account refuses keeps the prompt and says so': [{ ...empty, library: [inAccount] }, async (p) => {
    p.sync.refuse = true; await p.deletePrompt(); await kept(p);
  }],
  'a prompt under its local id is kept when the account cannot be reached': [local(), async (p) => {
    p.sync.ok = false; await p.deletePrompt(); await kept(p);
  }],
  'with an expired session the prompt is kept': [{ ...empty, library: [inAccount] }, async (p) => {
    await p.worker.local.set({ authExpired: true }); await p.settle(400);
    await p.deletePrompt(); await kept(p, /Couldn't delete\. Sign in again and try again\./);
  }],
  'a prompt that never reached the account is deleted on the device': [empty, async (p) => {
    await p.worker.local.set({ promptDb: local().store.promptDb }); await p.settle(400);
    await p.deletePrompt();
    assert.deepStrictEqual([p.saved(), deletions(p)], [[], []]);
  }],
  'a prompt deleted while a merge is running does not come back': [{ ...local(), library: [inAccount], holdMerge: true }, async (p) => {
    await p.deletePrompt();
    p.release(); await p.settle(800);
    assert.deepStrictEqual([p.saved(), await p.prompts(), p.sync.library], [[], [], []]);
  }],
  'deleting a prompt the dashboard made a context note removes the pushed copy, by its words': [{ ...empty, library: [inAccount] }, async (p) => {
    p.sync.library = [{ ...inAccount, id: uuid(8) }]; // the note keeps uuid(7), and the merge pushed the prompt again
    await p.deletePrompt();
    assert.deepStrictEqual(deletions(p).map((d) => d.id).sort(), [uuid(7), uuid(8)]);
    assert.deepStrictEqual([p.saved(), p.sync.library], [[], []]);
  }],
  'a slow server shows Deleting until the prompt is gone': [{ ...empty, library: [inAccount] }, async (p) => {
    const answer = stall(p);
    await p.deletePrompt();
    assert.deepStrictEqual(await delButton(p), ['Deleting\u2026', true]);
    await p.shot('popup-deleting');
    answer(); await p.settle(800);
    assert.deepStrictEqual([p.saved(), await p.prompts(), p.sync.library], [[], [], []]);
  }],
  'a server that never answers times out, and the row comes back': [{ ...empty, library: [inAccount] }, async (p) => {
    await p.page.evaluate(() => { window.__timeoutAfter = 1500; window.__timeouts = []; });
    stall(p);
    await p.deletePrompt();
    assert.deepStrictEqual(await delButton(p), ['Deleting\u2026', true]);
    await p.settle(1800);
    await kept(p);
    assert.deepStrictEqual(await delButton(p), ['\u2715', false]);
    assert.strictEqual((await p.page.evaluate(() => window.__timeouts))[0], 30000);
  }],
  'signing out waits for a deletion under way': [{ ...empty, library: [inAccount] }, async (p) => {
    const answer = stall(p);
    await p.deletePrompt();
    await p.page.evaluate(() => { window.__signOut(); });
    await p.confirm();
    assert(p.worker.store.authSession, 'signed out while the deletion was under way');
    answer(); await p.settle(1500);
    assert.deepStrictEqual([p.sync.library, p.worker.store.authSession], [[], undefined]);
  }],
  'a session that ends while the deletion waits does not leave a deletion on the device only': [{ ...local(), library: [inAccount], holdMerge: true }, async (p) => {
    await p.deletePrompt();
    await p.worker.local.remove('authSession'); await p.settle(300);
    p.release(); await p.settle(800);
    assert.match(await p.text('.popup-toast'), /Couldn't delete/);
    assert.strictEqual(p.sync.library.length, 1);
  }],
  'a deletion that waits while another account signs in is not made in that account': [{ ...local(), library: [inAccount], holdMerge: true }, async (p) => {
    await p.deletePrompt();
    await dashboardSignIn(p.worker, 'user_2'); await p.settle(300); // it has the same prompt
    p.release(); await p.settle(1200);
    assert.deepStrictEqual(deletions(p), []);
    await kept(p);
  }],
  'nor is one confirmed after the account changed': [{ ...empty, library: [inAccount] }, async (p) => {
    await p.deletePrompt(async () => { await dashboardSignIn(p.worker, 'user_2'); await p.settle(500); });
    assert.deepStrictEqual(deletions(p), []);
    await kept(p);
  }],
  'nor one asked for signed out': [{ ...local(), signedIn: false, library: [inAccount] }, async (p) => {
    await p.deletePrompt(async () => { await dashboardSignIn(p.worker, 'user_2'); await p.settle(500); });
    assert.deepStrictEqual(deletions(p), []);
    await kept(p);
  }],
  'a prompt saved in a chat never reaches the next account, though the popup was never opened': [{ store: { ...empty.store, lastUserId: undefined }, before: async (w) => {
    await saveInChat(w, 'Private'); await dashboardSignOut(w); await dashboardSignIn(w, 'user_2');
  } }, async (p) => {
    assert.deepStrictEqual([p.pushed, p.saved(), await p.prompts()], [[], [], []]);
  }],
  'a prompt saved in a chat survives the first merge of its own account': [{ ...empty, before: async (w) => {
    await dashboardSignOut(w); await dashboardSignIn(w, 'user_2'); await saveInChat(w, 'Mine');
  } }, async (p) => {
    assert.deepStrictEqual([p.pushed, p.saved(), await p.prompts()], [[['user_2', ['Mine']]], ['Mine'], ['Mine']]);
  }],
  'that first merge still removes the last account\'s older prompts': [{ ...local(), before: async (w) => {
    await dashboardSignOut(w); await dashboardSignIn(w, 'user_2'); await saveInChat(w, 'Mine');
  } }, async (p) => {
    assert.deepStrictEqual([p.pushed, p.saved()], [[['user_2', ['Mine']]], ['Mine']]);
  }],
  'a prompt saved signed out goes to whoever signs in next': [{ ...empty, before: async (w) => {
    await dashboardSignOut(w); await saveInChat(w, 'Signed out'); await dashboardSignIn(w, 'user_2');
  } }, async (p) => {
    assert.deepStrictEqual([p.pushed, p.saved()], [[['user_2', ['Signed out']]], ['Signed out']]);
  }],
  'a merge under way when another account signs in sends and keeps nothing of the first': [{ ...local(), holdMerge: true }, async (p) => {
    await dashboardSignIn(p.worker, 'user_2'); await saveInChat(p.worker, 'Mine'); await p.settle(300);
    p.release(); await p.settle(1200);
    assert.deepStrictEqual([p.pushed, p.saved(), p.worker.store.lastUserId], [[['user_2', ['Mine']]], ['Mine'], 'user_2']);
  }],
  'an upgrade never reaches the next account, though the popup was never opened': [{ store: { ...empty.store, lastUserId: undefined }, before: async (w) => {
    await w.send('ADD_HISTORY', { text: 'Private' }); await dashboardSignOut(w); await dashboardSignIn(w, 'user_2');
  } }, async (p) => {
    assert.deepStrictEqual([p.upgrades, p.history()], [[], []]);
  }],
  'an upgrade survives the first merge of its own account, which removes the last account\'s older ones': [{ store: { promptDb: { ...empty.store.promptDb, history: [{ id: 'h_1', text: 'Old', timestamp: 1 }] } }, before: async (w) => {
    await dashboardSignOut(w); await dashboardSignIn(w, 'user_2'); await w.send('ADD_HISTORY', { text: 'Mine' });
  } }, async (p) => {
    assert.deepStrictEqual([p.upgrades, p.history()], [[['user_2', ['Mine']]], ['Mine']]);
  }],
  'history from before it named its account still syncs to the same account': [{ store: { promptDb: { ...empty.store.promptDb, history: [{ id: 'h_1', text: 'Old', timestamp: 1 }] } } }, async (p) => {
    assert.deepStrictEqual([p.upgrades, p.history()], [[['user_1', ['Old']]], ['Old']]);
  }],
  'an upgrade made while a merge is running is kept': [{ ...local(), before: (w) => {
    const { send } = w;
    w.send = async (type, payload, sender) => {
      if (type === 'GET_AUTH_TOKEN' && !w.saved && ++w.tokens > 1) { w.saved = true; await send('ADD_HISTORY', { text: 'Meanwhile' }); await tick(); }
      return send(type, payload, sender);
    };
    w.tokens = 0;
  } }, async (p) => {
    assert.deepStrictEqual(p.history(), ['Meanwhile']);
  }],
  'a prompt saved while a merge is running is kept': [{ ...local(), before: (w) => {
    const { send } = w; // the popup's last step is to store the merged list
    w.send = async (type, payload, sender) => {
      if (type === 'GET_AUTH_TOKEN' && !w.saved && ++w.tokens > 1) { w.saved = true; await saveInChat({ send }, 'Mine'); await tick(); }
      return send(type, payload, sender);
    };
    w.tokens = 0;
  } }, async (p) => {
    assert.deepStrictEqual(p.saved().sort(), ['Greeting', 'Mine']);
  }],
  'the project menu shows only that project': [{ account: three() }, async (p) => {
    assert.deepStrictEqual(await p.rows(), ['Playbook']);
    await p.page.selectOption('#context-project', { label: 'Acme Co' }); await p.settle(300);
    assert.deepStrictEqual(await p.rows(), ['Voice']);
    assert.doesNotMatch(await p.text('#context-list'), /General|Playbook/);
    assert.strictEqual(p.worker.store.currentProjectId, ACME.id);
    await p.shot('popup-project');
  }],
  'a new project becomes the current one, and new blocks go into it': [{}, async (p) => {
    assert.match(await p.text('#context-list'), /Save your brand voice, rules or decisions once, then add them to any chat\./);
    await p.shot('popup-empty');
    await p.page.selectOption('#context-project', { label: 'New project…' });
    await p.page.fill('#context-project-name', 'Acme Co'); await p.page.keyboard.press('Enter'); await p.settle(300);
    assert.match(await p.text('#context-list'), /No context in Acme Co yet\./);
    await p.fill('Voice', 'Warm'); await p.save();
    assert.strictEqual(p.mine().blocks[0].projectId, p.mine().projects[0].id);
    assert.strictEqual(await p.row('Voice').locator('input[type=checkbox]').isChecked(), true);
    assert.strictEqual(await p.page.inputValue('#context-body'), '');
  }],
  'a name that is taken is explained and stays in the field': [{ account: three() }, async (p) => {
    await p.page.selectOption('#context-project', { label: 'New project…' });
    await p.page.fill('#context-project-name', 'acme co'); await p.page.keyboard.press('Enter'); await p.settle(300);
    assert.match(await p.text('#tab-context'), /You already have a project called acme co\./);
    assert.strictEqual(await p.page.inputValue('#context-project-name'), 'acme co');
  }],
  'a project can be renamed, and deleting it says how many blocks go': [{ account: three(), store: { currentProjectId: ACME.id, projects: [ACME, BETA] } }, async (p) => {
    await p.page.click('#context-project-rename');
    assert.strictEqual(await p.page.inputValue('#context-project-name'), 'Acme Co');
    await p.page.fill('#context-project-name', 'Acme Inc'); await p.page.keyboard.press('Enter'); await p.settle(300);
    assert.strictEqual(p.mine().projects[0].name, 'Acme Inc');
    await p.page.click('#context-project-delete');
    assert.match(await p.text('#confirm-drawer-root'), /Delete Acme Inc and its 1 block\?\s+This can't be undone\. Move it first to keep it\./);
    await p.shot('popup-delete');
    await p.confirm();
    assert.deepStrictEqual(await p.rows(), ['Playbook']);
    assert.deepStrictEqual(p.mine().blocks.map((b) => b.title), ['Beta notes', 'Playbook']);
  }],
  'a block can be ticked, edited, moved and deleted': [{ account: three() }, async (p) => {
    await p.row('Playbook').locator('input[type=checkbox]').check(); await p.settle(300);
    assert.strictEqual(p.worker.store.promptDb.contextBlocks.find((b) => b.title === 'Playbook').active, true);
    await p.row('Playbook').getByRole('button', { name: 'Edit' }).click();
    assert.strictEqual(await p.page.inputValue('#context-body'), 'Playbook text');
    await p.page.fill('#context-body', 'New text'); await p.page.selectOption('#context-block-project', { label: 'Beta' });
    await p.shot('popup-edit');
    await p.save();
    const saved = p.mine().blocks.find((b) => b.id === uuid(3));
    assert.deepStrictEqual([saved.content, saved.projectId, p.mine().blocks.length], ['New text', BETA.id, 3]);
    assert.deepStrictEqual(await p.rows(), []);
    await p.page.selectOption('#context-project', { label: 'Beta' }); await p.settle(300);
    await p.row('Playbook').getByRole('button', { name: 'Delete' }).click(); await p.confirm();
    assert.deepStrictEqual(await p.rows(), ['Beta notes']);
    assert.strictEqual(p.mine().blocks.length, 2);
  }],
  'a failed save keeps the typed text': [{}, async (p) => {
    p.server.hook = () => { throw new Error('offline'); };
    await p.fill('Voice', 'Typed a lot'); await p.save();
    assert.match(await p.text('#tab-context'), /Couldn't save\. Check your connection and try again\./);
    assert.strictEqual(await p.page.inputValue('#context-body'), 'Typed a lot');
    p.server.hook = null; await p.save();
    assert.deepStrictEqual(await p.rows(), ['Voice']);
    assert.doesNotMatch(await p.text('#tab-context'), /Couldn't save/);
  }],
  'text being typed survives a refresh': [{ account: three() }, async (p) => {
    await p.fill('Half', 'typed');
    p.mine().blocks.push(B(4, 'From dashboard'));
    await p.worker.send('GET_CONTEXT', { refresh: 'always' }); await p.settle(400);
    assert.deepStrictEqual(await p.rows(), ['Playbook', 'From dashboard']);
    assert.strictEqual(await p.page.inputValue('#context-body'), 'typed');
  }],
  'signed out, blocks still work and projects ask for sign-in': [{ signedIn: false }, async (p) => {
    assert.match(await p.text('#tab-context'), /Sign in to use projects\./);
    assert.strictEqual(await p.page.locator('#context-project').isVisible(), false);
    await p.fill('Note', 'x'); await p.save();
    assert.deepStrictEqual(await p.rows(), ['Note']);
    await p.shot('popup-signed-out');
  }],
  'the plan limit stops a new block but not an edit': [{ account: { projects: [], blocks: [B(1, 'One'), B(2, 'Two')] }, tier: 'free', limit: 2 }, async (p) => {
    await p.fill('Three', 'x'); await p.save();
    assert.strictEqual(p.mine().blocks.length, 2);
    await p.row('One').getByRole('button', { name: 'Edit' }).click();
    await p.page.fill('#context-body', 'changed'); await p.save();
    assert.strictEqual(p.mine().blocks[0].content, 'changed');
  }],
  'a plan without a limit takes a sixth block': [{ account: { projects: [], blocks: [1, 2, 3, 4, 5].map((n) => B(n, `Block ${n}`)) }, tier: 'max', limit: 'unlimited' }, async (p) => {
    await p.fill('Six', 'x'); await p.save();
    assert.strictEqual(p.mine().blocks.length, 6);
  }],
  'saving again after a lost answer adds no second copy': [{}, async (p) => {
    p.server.hook = async (call) => { p.server.hook = null; await p.server.server(call); throw new Error('answer lost'); };
    await p.fill('Voice', 'x'); await p.save(); await p.save();
    assert.deepStrictEqual([p.mine().blocks.length, await p.rows()], [1, ['Voice']]);
  }],
  'a refresh that fails says so and keeps the blocks': [{ account: three() }, async (p) => {
    p.server.hook = () => ({ status: 503, body: {} });
    await p.worker.send('GET_CONTEXT', { refresh: 'always' }); await p.settle(400);
    assert.match(await p.text('#tab-context'), /Couldn't refresh/);
    assert.deepStrictEqual(await p.rows(), ['Playbook']);
  }],
  'block text is shown as text, never as HTML': [{ account: { projects: [{ ...ACME, name: '<img src=x onerror=window.__x=1>' }], blocks: [{ ...B(1, '<img src=x onerror=window.__x=1>', ACME.id), content: '<b>x</b>' }] } }, async (p) => {
    await p.page.selectOption('#context-project', { index: 1 }); await p.settle(300);
    assert.strictEqual(await p.page.evaluate(() => window.__x), undefined);
    assert.match(await p.text('#context-list'), /<b>x<\/b>/);
  }],
  'the old sync neither sends nor brings back context blocks': [{ account: three(), store: { promptDb: { history: [{ text: 'h' }], library: [], historyLimit: 50, contextBlocks: [] } } }, async (p) => {
    assert(p.synced.length > 0);
    for (const body of p.synced) assert.deepStrictEqual(body.contextBlocks ?? [], []);
    assert(!JSON.stringify(p.worker.store.promptDb).includes('From old sync'));
  }],
  'deleting a saved prompt or a history item leaves context alone': [{ signedIn: false, store: { promptDb: { historyLimit: 50, history: [{ id: 'h1', text: 'old prompt', timestamp: 1 }], library: [{ id: 'l1', title: 'Greeting', text: 'hi', tags: [] }], contextBlocks: [B(1, 'Voice')] } } }, async (p) => {
    await p.page.locator('.bottom-nav__item[data-tab="library"]').click();
    await p.page.getByTitle('Delete saved prompt').click(); await p.confirm();
    assert.deepStrictEqual(p.worker.store.promptDb.library, []);
    assert.strictEqual(p.worker.store.promptDb.contextBlocks.length, 1);
  }]
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome', args: ['--no-sandbox'] });
  const print = ([name, error]) => console.log(error ? `FAIL  ${name}\n      ${error.split('\n').slice(0, 10).join('\n      ')}` : `PASS  ${name}`);
  const queue = require('./lib/part')(Object.entries(tests).filter(([name]) => new RegExp(process.argv[2] || '').test(name))); const results = [];
  await Promise.all(Array.from({ length: require('./lib/part').pages(5) }, async () => {
    for (let next; (next = queue.shift());) {
      const [name, [options, run]] = next; let p;
      try { p = await openPopup(browser, options); await run(p); assert.deepStrictEqual(p.errors, []); results.push([name]); }
      catch (e) { results.push([name, e.message]); }
      finally { await p?.close(); }
      print(results.at(-1));
    }
  }));
  const failed = results.filter(([, e]) => e).length;
  console.log(`${results.length - failed} passed, ${failed} failed`);
  await require('./lib/finish')(browser, failed);
})();
