/** Runs the real background/service-worker.js against a fake browser and server. */
const fs = require('fs'); const path = require('path'); const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '../..', 'background/service-worker.js'), 'utf8');
const PROD = 'https://prompt-pro-liart.vercel.app';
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

/** server(url, init) returns { status, body }, or throws for a network error. */
function boot({ store = {}, refresh, cookie = null, server, storeBuild = true }) {
  const db = new Map(refresh ? [['current', refresh]] : []);
  const calls = []; const opened = []; const events = []; const messageListeners = []; const storageListeners = [];
  const notify = (changes) => storageListeners.forEach((l) => l(changes, 'local'));
  const local = {
    get(keys, cb) {
      const out = {}; for (const k of [].concat(keys)) if (k in store) out[k] = structuredClone(store[k]);
      return cb ? void setTimeout(() => cb(out), 0) : Promise.resolve(out);
    },
    set(values, cb) {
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
  const chrome = {
    runtime: { id: 'ext', getManifest: () => ({ version: '1', ...(storeBuild ? { update_url: 'x' } : {}) }), onMessage: event(messageListeners), onInstalled: event([]) },
    storage: { local, onChanged: event(storageListeners) },
    tabs: { onUpdated: event([]), create: ({ url }) => { opened.push(url); } },
    cookies: { get: (_q, cb) => cb(cookie && { value: cookie }), getAll: (_q, cb) => cb([]) }
  };
  const fetch = async (url, init = {}) => {
    if (String(url).includes('/ingest')) {
      events.push(...JSON.parse(init.body).batch);
      return { ok: true, status: 200, json: async () => ({}) };
    }
    const call = { url: String(url), auth: init.headers?.Authorization, body: init.body ? JSON.parse(init.body) : null, canStop: !!init.signal };
    calls.push(call);
    const { status, body } = await server(call);
    return { ok: status < 400, status, json: async () => body };
  };
  const quiet = { log() {}, warn() {}, error() {} };
  vm.runInNewContext(source, { chrome, fetch, URL, atob, btoa, setTimeout, clearTimeout, console: quiet, indexedDB: fakeIndexedDB(db), structuredClone, crypto, AbortSignal });
  const send = (type, payload, sender = {}) => new Promise((resolve) => {
    messageListeners[0]({ type, payload }, { id: 'ext', ...sender }, resolve);
  });
  return { send, store, db, calls, opened, events, local, onStorage: (l) => storageListeners.push(l) };
}

module.exports = { boot, jwt, expired, tick, PROD };
