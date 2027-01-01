/**
 * The built side panel in real Chrome, beside the AI sites' message boxes with the real content scripts, all connected
 * to the real service worker code. Only the server and the browser's own windows and tabs are stand-ins.
 * Build the panel first: npm run build --prefix panel
 */
const assert = require('assert'); const fs = require('fs'); const path = require('path');
const { boot, jwt, tick, PROD } = require('./boot-worker');
const { cloud, session } = require('./fake-cloud');
const { makeServer } = require('./fake-upgrades');
const { sites, openSite, connectWorker } = require('./open-site');

const DIST = path.join(__dirname, '../../panel/dist');
const HOME = 'https://ext.test/panel/dist/';
const OWN_PAGE = { url: 'chrome-extension://ext/panel/dist/index.html' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' };
/** What Chrome allows an extension's own page */
const RULES = "script-src 'self'; object-src 'self'";
/** Sessions that outlive the minutes the tests skip */
const as = (id, name = id === 'user_1' ? 'Asha Rao' : 'Ben Ode') => { const s = session(id, jwt({ sub: id, exp: Math.floor(Date.now() / 1000) + 1e7 })); return { ...s, user: { ...s.user, name } }; };

const MODES = { free: ['quick', 'advanced'], plus: ['quick', 'advanced'], max: ['quick', 'advanced', 'max'] };
const LIMITS = { free: { contextBlocks: 15, savedPrompts: 25 }, plus: { contextBlocks: 100, savedPrompts: 250 }, max: { contextBlocks: 'unlimited', savedPrompts: 'unlimited' } };

/** Runs `check` until it passes. Nothing here has to guess how long a busy computer takes. */
async function until(check, ms = 10000) {
  for (const end = Date.now() + ms; ;) {
    try { return await check(); } catch (error) { if (Date.now() > end) throw error; }
    await new Promise((r) => { setTimeout(r, 60); });
  }
}

/** The part of the `chrome` object that the panel uses, inside its page. */
function browserInPage(windowId) {
  const event = () => { const list = []; return { list, addListener: (l) => list.push(l), removeListener: (l) => { const i = list.indexOf(l); if (i >= 0) list.splice(i, 1); } }; };
  const on = { onActivated: event(), onUpdated: event(), onRemoved: event(), onAttached: event(), onDetached: event(), onCreated: event(), onFocusChanged: event(), onChanged: event() };
  window.__emit = (name, ...args) => { for (const l of [...on[name].list]) l(...args); };
  const ports = new Map(); let made = 0;
  window.__port = (id, message) => {
    const port = ports.get(id);
    if (!port) return;
    if (message) { for (const l of [...port.onMessage.list]) l(message); return; }
    ports.delete(id); // the page went away
    for (const l of [...port.onDisconnect.list]) l(port);
  };
  const ask = (op) => (...args) => window.__browser(op, args);
  const { onChanged, onFocusChanged, ...tabs } = on;
  window.chrome = {
    runtime: { id: 'ext', getManifest: () => ({ version: '1' }), getURL: (p) => `/${p}`, sendMessage: (m) => window.__send(m) },
    storage: { local: { get: (k) => window.__storage('get', k), set: (v) => window.__storage('set', v), remove: (k) => window.__storage('remove', k) }, session: { get: (k) => window.__session('get', k), remove: (k) => window.__session('remove', k) }, onChanged },
    windows: { getCurrent: async () => ({ id: windowId }), update: ask('focus'), onFocusChanged },
    tabs: {
      ...tabs, query: ask('query'), get: ask('get'), create: ask('create'), update: ask('update'), reload: ask('reload'), sendMessage: ask('sendMessage'),
      connect: (tabId, { name }) => {
        const id = `${windowId}.${++made}.${Math.random()}`;
        const port = { name, onMessage: event(), onDisconnect: event(), disconnect: () => { ports.delete(id); window.__browser('disconnect', [id]); } };
        ports.set(id, port);
        window.__browser('connect', [id, tabId, name]);
        return port;
      }
    }
  };
}

/**
 * One computer: an account, a server, the service worker, windows with chats, and a panel in each window that wants one.
 * With `newChats`, a chat that the panel opens gets a real page: its options are those of openSite, `then(tab)` runs when it is there.
 * `account` is what the server has: { projects, blocks, history, library }. `store` is what is on the device already.
 */
async function openWorld(browser, { who = 'user_1', tier = 'plus', account = {}, others = {}, store = {}, balance = { user_1: 100, user_2: 50 }, hook = null, before = null, newChats = null } = {}) {
  const accounts = cloud({ user_1: { projects: [], blocks: [], ...account }, ...others });
  accounts.hook = hook;
  const server = makeServer({ extension: (call) => accounts.server(call), plan: { tier, isAdmin: false, monthlyCredits: 500, creditsResetAt: new Date(Date.now() + 12 * 864e5).toISOString(), allowedModes: MODES[tier], limits: LIMITS[tier] } });
  server.balance = { ...balance };
  let worker = null; const listeners = []; const panels = []; const tabs = []; const problems = []; const ports = new Map(); const closing = []; let lastTab = 0; let opening = null; let asleep = false;
  const start = (stored, ahead = 0) => {
    worker = boot({ clock: true, ahead, store: stored, server: (call) => server.server(call), onOpen: ({ id, url, windowId, active }) => { if (windowId !== undefined) opening = addTab({ id, url, windowId, active: active !== false }); } });
    listeners.forEach((l) => worker.onStorage(l));
  };
  const restart = (ahead = 0) => { const old = worker; asleep = false; old.stop(); start(old.store, old.now() - Date.now() + ahead); };
  // Whoever is connected to the worker stays so when it is stopped and started
  const hub = { send: (...args) => worker.send(...args), local: { get: (a) => worker.local.get(a), set: (a) => worker.local.set(a), remove: (a) => worker.local.remove(a) }, onStorage: (l) => { listeners.push(l); worker.onStorage(l); } };
  start({
    ...(who ? { authSession: as(who), lastUserId: who } : {}), firstUse: { welcomed: true, upgraded: true },
    contextMeta: { ownerId: who, checkedAt: 0, failed: false }, promptDb: { historyLimit: 50, history: [], library: [], contextBlocks: [] }, ...store
  });
  if (before) await before(worker);

  // ── Windows and tabs ──
  const plain = ({ id, url, windowId, active }) => ({ id, url, windowId, active, status: 'complete' });
  const find = (id) => tabs.find((t) => t.id === id);
  const emit = (name, ...args) => Promise.all(panels.map((p) => p.page.evaluate(([n, a]) => window.__emit(n, ...a), [name, args]).catch(() => {})));
  const active = (windowId) => tabs.find((t) => t.windowId === windowId && t.active);
  function show(id) {
    const tab = find(id);
    for (const t of tabs) if (t.windowId === tab.windowId) t.active = t === tab;
    return emit('onActivated', { tabId: id, windowId: tab.windowId });
  }
  async function addTab({ id = ++lastTab, url = 'https://example.com/', windowId = 1, active: front = true, ui = null }) {
    const tab = { id, url, windowId, active: false, ui };
    tabs.push(tab);
    await emit('onCreated', plain(tab));
    if (front) await show(id);
    return tab;
  }
  async function closeTab(id) {
    const tab = find(id);
    for (const [port, p] of ports) if (p.tab === tab) { ports.delete(port); p.panel.evaluate((i) => window.__port(i), port).catch(() => {}); }
    tabs.splice(tabs.indexOf(tab), 1);
    await tab.ui?.close();
    await emit('onRemoved', id, { windowId: tab.windowId });
    worker.tabCloses(id);
    const next = tabs.find((t) => t.windowId === tab.windowId);
    if (tab.active && next) await show(next.id);
  }
  /** Another conversation in the same page, as the sites do it */
  async function move(tab, url) {
    await tab.ui.page.evaluate((u) => history.pushState(null, '', u), url);
    tab.url = new URL(url, tab.url).href;
    await emit('onUpdated', tab.id, { url: tab.url }, plain(tab));
  }
  const gone = () => { throw new Error('Could not establish connection. Receiving end does not exist.'); };
  const does = (panel) => ({
    query: async ({ active: a, windowId } = {}) => tabs.filter((t) => (windowId === undefined || t.windowId === windowId) && (!a || t.active)).map(plain),
    get: async (id) => (find(id) ? plain(find(id)) : gone()),
    create: async ({ url }) => {
      const tab = await addTab({ id: 500 + tabs.length, url, windowId: panel.windowId });
      const site = newChats && Object.keys(sites).find((name) => new URL(sites[name][0]).host === new URL(url).host);
      // As in Chrome: the tab is there at once, its page comes later
      if (site) openSite(browser, site, { ...newChats, url, connect: connectChat }).then(async (ui) => { closing.push(ui.close); tab.ui = ui; await newChats.then?.(tab); await emit('onUpdated', tab.id, { status: 'complete' }, plain(tab)); }).catch((e) => problems.push(e.message));
      return plain(tab);
    },
    update: async (id) => { await show(id); return plain(find(id)); },
    reload: async (id) => { panel.reloaded.push(id); },
    focus: async (id) => { panel.focused.push(id); },
    sendMessage: async (id, message) => (find(id)?.ui ? find(id).ui.page.evaluate((m) => window.__tell(m), message) : gone()),
    connect: async (id, tabId, name) => {
      const tab = find(tabId);
      if (!tab?.ui) return void panel.page.evaluate((i) => window.__port(i), id);
      ports.set(id, { tab, panel: panel.page });
      await tab.ui.page.evaluate(([i, n]) => { (window.__open ??= {})[i] = window.__connect(n, (m) => window.__heard(i, m)); }, [id, name]);
    },
    disconnect: async (id) => { const p = ports.get(id); ports.delete(id); await p?.tab.ui.page.evaluate((i) => { window.__open?.[i]?.close(); }, id).catch(() => {}); }
  });

  const connectChat = async (page) => {
    await connectWorker(hub)(page);
    await page.exposeFunction('__heard', (id, m) => { ports.get(id)?.panel.evaluate(([i, message]) => window.__port(i, message), [id, m]).catch(() => {}); });
  };
  /** Opens a site in a tab, with `text` in its message box. */
  async function openChat(site = 'ChatGPT', { text = '', windowId = 1, ...options } = {}) {
    const ui = await openSite(browser, site, { ...options, connect: connectChat });
    closing.push(ui.close);
    if (text) await ui.type(text);
    const tab = await addTab({ url: await ui.page.evaluate(() => location.href), windowId, ui });
    /** The message, without the line breaks that each site draws in its own way */
    return Object.assign(tab, { says: (words) => until(async () => assert.strictEqual((await ui.text()).replace(/\s+/g, ' '), words.replace(/\s+/g, ' '))), type: ui.type, more: (more) => ui.page.keyboard.type(more) });
  }

  // ── The panel ──
  async function openPanel({ windowId = 1, width = 380, height = 720, calm = false, wait = true } = {}) {
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: calm ? 'reduce' : 'no-preference' });
    const page = await context.newPage();
    const panel = { page, windowId, reloaded: [], focused: [] };
    page.setDefaultTimeout(20000);
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GL Driver Message|WebGL|GroupMarker/.test(m.text())) problems.push(m.text()); });
    await context.route('**/*', (route) => {
      const { hostname, pathname } = new URL(route.request().url());
      const file = path.join(DIST, pathname.replace('/panel/dist/', ''));
      if (hostname !== 'ext.test' || !fs.existsSync(file)) { problems.push(`the panel asked for ${route.request().url()}`); return route.abort(); }
      return route.fulfill({ contentType: TYPES[path.extname(file)], headers: { 'content-security-policy': RULES }, body: fs.readFileSync(file) });
    });
    const orders = does(panel);
    await page.exposeFunction('__send', (m) => { if (asleep) restart(); return worker.send(m.type, m.payload, OWN_PAGE); });
    await page.exposeFunction('__storage', (op, arg) => worker.local[op](arg));
    await page.exposeFunction('__session', (op, arg) => worker.session[op](arg));
    await page.exposeFunction('__browser', (op, args) => orders[op](...args));
    await page.addInitScript(browserInPage, windowId);
    listeners.push(panel.hear = (changes, area = 'local') => { page.evaluate(([c, a]) => window.__emit('onChanged', c, a), [JSON.parse(JSON.stringify(changes)), area]).catch(() => {}); });
    worker.onStorage(panel.hear);
    panels.push(panel);
    await page.goto(`${HOME}index.html`, { timeout: 20000 });
    if (wait) await page.locator('.nav, .start').first().waitFor();
    return Object.assign(panel, helpers(panel), {
      close: async () => {
        panels.splice(panels.indexOf(panel), 1); listeners.splice(listeners.indexOf(panel.hear), 1);
        await context.close();
        for (const [id, p] of ports) if (p.panel === page) { ports.delete(id); await p.tab.ui.page.evaluate((i) => { window.__open[i].close(); }, id).catch(() => {}); }
      }
    });
  }

  function helpers({ page }) {
    /** What is on top: a drawer, a page over the tabs, or the open tab. What lies under it cannot be pressed. */
    const button = (name, options) => page.getByRole('button', { name, exact: typeof name === 'string', ...options });
    const p = {
      button,
      press: (name) => button(name).click(),
      tab: (name) => page.getByRole('tab', { name }).click(),
      menu: async (from, item) => { await button(from).click(); await page.getByRole('menuitem', { name: item }).or(page.getByRole('menuitemradio', { name: item })).click(); },
      sees: (text, options) => page.getByText(text, options).first().waitFor(),
      hides: (text) => until(async () => assert.strictEqual(await page.getByText(text).filter({ visible: true }).count(), 0, `still shows ${text}`)),
      toast: (text) => until(async () => { const t = page.locator('.toast:not(.gone)'); assert.match(await t.count() ? await t.innerText() : '(no toast)', text instanceof RegExp ? text : new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))); }),
      undo: () => page.locator('.toast:not(.gone) button').click(),
      /** The names of the rows or cards of a tab */
      list: (tab) => page.locator(`#p-${tab} ${tab === 'library' ? '.card h3' : tab === 'context' ? '.swipe .tx b' : '.swipe .tx b'}`).allTextContents(),
      lists: (tab, names) => until(async () => assert.deepStrictEqual(await p.list(tab), names)),
      shot: async (name) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); } }
    };
    return p;
  }

  return {
    server, accounts, problems, tabs, tick, until, openChat, openPanel, addTab, closeTab, move, show, active, as,
    get worker() { return worker; }, get store() { return worker.store; },
    mine: (id = 'user_1') => accounts.of(id),
    /** Requests of one kind, oldest first */
    asked: (action) => worker.calls.filter((c) => c.body?.action === action).map((c) => c.body),
    /** Our website signs in. Its page takes longer to load than Chrome takes to tell the panel about the new tab. */
    website: async (id) => { await opening; await tick(); const { token, user } = as(id); return worker.send('SYNC_CLERK_TOKEN', { token, user }, { origin: PROD, url: `${PROD}/dashboard`, tab: { id: 1001 } }); },
    websiteSignsOut: () => worker.send('CLEAR_AUTH_SESSION'),
    /** As Chrome does after 30 quiet seconds, and at the next message */
    restart,
    /** The same, but it starts only when the panel sends a message */
    sleep: () => { worker.stop(); asleep = true; },
    wait: (ms) => worker.wait(ms),
    async close() {
      for (const p of panels.splice(0)) await p.page.context().close().catch(() => {});
      for (const shut of closing) await shut().catch(() => {});
      worker.stop();
    }
  };
}

/** Runs { name: [options, test(world)] } a few at a time and prints each result. `check` runs after every test. */
async function runTests(browser, tests, { pages = 3, options: open = (o) => o } = {}) {
  const queue = Object.entries(tests); const failed = [];
  await Promise.all(Array.from({ length: pages }, async () => {
    for (let next; (next = queue.shift());) {
      const [name, [options, run]] = next; let world;
      try {
        world = await openWorld(browser, open(options));
        await run(world);
        assert.deepStrictEqual(world.problems, [], 'errors in the panel, or requests that leave it');
        console.log(`PASS  ${name}`);
      } catch (e) {
        failed.push(name);
        console.log(`FAIL  ${name}\n      ${String(e.stack).split('\n').slice(0, 14).join('\n      ')}`);
      } finally { await world?.close(); }
    }
  }));
  return failed.length;
}

module.exports = { openWorld, runTests, until, as, DIST };
