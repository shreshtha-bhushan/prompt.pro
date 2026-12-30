/** Runs the real background/service-worker.js against a fake browser and server. */
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const read = (file) => fs.readFileSync(path.join(__dirname, '../../background', file), 'utf8');
const PROD = 'https://app.promptpro.one';
const tick = () => new Promise((r) => setTimeout(r, 80));


const jwt = (over = {}) => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'none' })}.${b64({ sub: 'user_1', sid: 'sess_1', exp: Math.floor(Date.now() / 1000) + 60, n: Math.random(), ...over })}.sig`;
};
const expired = (over = {}) => jwt({ ...over, exp: Math.floor(Date.now() / 1000) - 60 });

/** Only what the service worker uses: one store with get, put and delete. */
function fakeIndexedDB(data) {
  const later = (fn) => setTimeout(fn, 0);
  return {
    open() {
      const req = {};
      later(() => {
        req.result = {
          createObjectStore() {}, close() {},
          transaction() {
            const tx = {};
            const done = (result) => { later(() => tx.oncomplete()); return { result }; };
            tx.objectStore = () => ({
              get: (k) => done(data.get(k)),
              put: (v, k) => { data.set(k, v); return done(k); },
              delete: (k) => { data.delete(k); return done(undefined); }
            });
            return tx;
          }
        };
        req.onupgradeneeded?.(); req.onsuccess();
      });
      return req;
    }
  };
}

/**
 * server(url, init) returns { status, body }, or throws for a network error.
 * With `clock`, waits of a second or more happen only when the test calls wait(ms), which moves the time on.
 * To start the worker again as Chrome does, call stop() and boot with the same `store`, `ahead` by the time that passed.
 * `tabs` are the open tabs; what the worker does with them is in `opened`, `moved` and `closed`. `onOpen(tab)` hears of a new one.
 */
function boot({ store = {}, refresh, cookie = null, server, storeBuild = true, clock = false, ahead = 0, tabs = [], onOpen = () => {}, onPanel = () => {} }) {
  let stopped = false;
  const db = new Map(refresh ? [['current', refresh]] : []);
  const calls = []; const opened = []; const events = []; const messageListeners = []; const storageListeners = [];
  const notify = (changes) => storageListeners.forEach((l) => l(changes, 'local'));
  const over = () => new Promise(() => {}); // a stopped worker does nothing more
  const local = {
    get(keys, cb) {
      if (stopped) return over();
      const out = {}; for (const k of [].concat(keys)) if (k in store) out[k] = structuredClone(store[k]);
      return cb ? void setTimeout(() => cb(out), 0) : Promise.resolve(out);
    },
    set(values, cb) {
      if (stopped) return over();
      const changes = {};
      for (const [k, v] of Object.entries(values)) { changes[k] = { oldValue: store[k], newValue: v }; store[k] = structuredClone(v); }
      notify(changes); cb?.(); return Promise.resolve();
    },
    remove(keys, cb) {
      const changes = {};
      for (const k of [].concat(keys)) if (k in store) { changes[k] = { oldValue: store[k] }; delete store[k]; }
      notify(changes); cb?.(); return Promise.resolve();
    }
  };
  const event = (list) => ({ addListener: (l) => list.push(l) });
  const waiting = new Set(); const startupListeners = []; const onlineListeners = []; const moved = []; const closed = [];
  const tabUpdated = []; const tabRemoved = []; const installed = []; const panel = {};
  const now = () => Date.now() + ahead;
  class Clock extends Date { constructor(...args) { if (args.length) super(...args); else super(now()); } static now() { return now(); } }
  const later = (fn, ms = 0, ...args) => {
    if (!clock || ms < 1000) return setTimeout(() => { if (!stopped) fn(...args); }, ms);
    const timer = { at: now() + ms, run: () => fn(...args) }; waiting.add(timer); return timer;
  };
  const forget = (timer) => { if (!waiting.delete(timer)) clearTimeout(timer); };
  const wait = async (ms) => {
    await tick(); // what was asked for just before
    const end = now() + ms;
    for (;;) {
      const next = [...waiting].filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next || stopped) break;
      waiting.delete(next); ahead += Math.max(0, next.at - now()); next.run(); await tick();
    }
    ahead += Math.max(0, end - now()); await tick(); await tick();
  };
  const memory = {}; const menus = []; const menuListeners = []; const panelOpened = [];
  const session = {
    get: async (key) => structuredClone(key in memory ? { [key]: memory[key] } : {}),
    set: async (values) => { Object.assign(memory, structuredClone(values)); storageListeners.forEach((l) => l(Object.fromEntries(Object.entries(values).map(([k, newValue]) => [k, { newValue }])), 'session')); },
    remove: async (key) => { delete memory[key]; }
  };
  const chrome = {
    contextMenus: { removeAll: (cb) => { menus.length = 0; cb(); }, create: (item) => menus.push(item), onClicked: event(menuListeners) },
    runtime: { id: 'ext', getManifest: () => ({ version: '1', ...(storeBuild ? { update_url: 'x' } : {}) }), onMessage: event(messageListeners), onInstalled: event(installed), onStartup: event(startupListeners), getURL: (p) => `chrome-extension://ext/${p}` },
    storage: { local, session, onChanged: event(storageListeners) },
    tabs: {
      onUpdated: event(tabUpdated),
      onRemoved: event(tabRemoved),
      create: ({ url, windowId, active }, cb) => { opened.push(url); const tab = { id: 1000 + opened.length, url }; onOpen({ ...tab, windowId, active }); cb?.(tab); return Promise.resolve(tab); },
      get: (id) => { const tab = tabs.find((t) => t.id === id); return tab ? Promise.resolve(tab) : Promise.reject(new Error(`No tab with id: ${id}.`)); },
      query: (_q, cb) => { cb?.(tabs); return Promise.resolve(tabs); },
      update: (id, { url }) => { moved.push([id, url]); return Promise.resolve(); },
      remove: (id) => { closed.push(id); return Promise.resolve(); }
    },
    sidePanel: { setPanelBehavior: async (how) => { Object.assign(panel, how); }, open: async (where) => { panelOpened.push(where); onPanel(where); } },
    cookies: { get: (_q, cb) => cb(cookie && { value: cookie }), getAll: (_q, cb) => cb([]) }
  };
  const fetch = async (url, init = {}) => {
    if (String(url).includes('/ingest')) {
      events.push(...JSON.parse(init.body).batch);
      return { ok: true, status: 200, json: async () => ({}) };
    }
    const call = { url: String(url), auth: init.headers?.Authorization, body: init.body ? JSON.parse(init.body) : null, canStop: !!init.signal, method: init.method || 'GET', id: init.headers?.['X-Request-Id'] };
    calls.push(call);
    const { status, body } = await server(call);
    if (stopped) return over();
    return { ok: status < 400, status, json: async () => body };
  };
  const quiet = { log() {}, warn() {}, error() {} };
  const context = vm.createContext({
    chrome, fetch, URL, atob, btoa, setTimeout: later, clearTimeout: forget, console: quiet, indexedDB: fakeIndexedDB(db), structuredClone, crypto, AbortSignal,
    ...(clock ? { Date: Clock } : {}),
    importScripts: (...files) => files.forEach((file) => vm.runInContext(read(file), context, { filename: file })),
    addEventListener: (type, l) => { if (type === 'online') onlineListeners.push(l); }
  });
  vm.runInContext(read('service-worker.js'), context, { filename: 'service-worker.js' });
  // Not answered at all: `undefined` when the worker does not know the message, as Chrome does
  const send = (type, payload, sender = {}) => new Promise((resolve) => {
    if (messageListeners[0]({ type, payload }, { id: 'ext', ...sender }, resolve) === false) setTimeout(() => resolve(undefined), 0);
  });
  return {
    send, tabs, store, db, memory, session, menus, panelOpened, rightClick: (info, tab) => menuListeners.forEach((l) => l(info, tab)), calls, opened, moved, closed, events, local, panel, onStorage: (l) => storageListeners.push(l), wait, now,
    stop: () => { stopped = true; storageListeners.length = 0; },
    install: (reason = 'install') => installed.forEach((l) => l({ reason })),
    tabShows: (id, url) => tabUpdated.forEach((l) => l(id, { status: 'complete' }, { id, url })), tabCloses: (id) => tabRemoved.forEach((l) => l(id, {})),
    chromeStarts: () => startupListeners.forEach((l) => l()), online: () => onlineListeners.forEach((l) => l())
  };
}

module.exports = { boot, jwt, expired, tick, PROD };
