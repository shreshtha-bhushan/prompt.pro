/**
 * Runs the real background/service-worker.js against a fake browser and server.
 *   node scripts/test-extension-flows.js
 */
const fs = require('fs'); const path = require('path'); const vm = require('vm'); const assert = require('assert');
const { boot, jwt, expired, tick, PROD } = require('./lib/boot-worker');
const { cloud, session: as, uuid } = require('./lib/fake-cloud');
/** The popup's own cloud functions, with everything they touch replaced. */
function bootPopup({ session, tokens, statuses }) {
  const popup = fs.readFileSync(path.join(__dirname, '..', 'popup/popup.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = popup.indexOf('  /** The service worker renews the token'); const end = popup.indexOf('  let mergeInFlight = null;');
  assert(start > 0 && end > start, 'cloud functions not found');
  const sent = []; const stored = {}; const asked = [];
  const ctx = {
    chrome: {
      runtime: { sendMessage: (m, cb) => { asked.push(m.payload.rejected); cb({ token: tokens.shift() ?? null }); } },
      storage: { local: { set: (v) => Object.assign(stored, v) } }
    },
    fetch: async (_url, init) => { sent.push(init); const status = statuses.shift(); return { ok: status < 400, status, json: async () => ({ success: true }) }; },
    updateHeaderForAuth() {}, updateSyncStatus() {}, getActiveApiBase: () => PROD, AbortSignal
  };
  vm.runInNewContext(`let authSession = ${JSON.stringify(session)}, authExpired = false, promptDb = null;
    const isAuthenticated = () => !!(authSession && authSession.token && !authExpired);
    ${popup.slice(start, end)}
    this.cloudFetch = cloudFetch; this.flush = (db) => { promptDb = db; return flushLocalToCloud(); };`, ctx);
  return { ...ctx, sent, stored, asked };
}

/** The popup's cloud merge and sign-out. `saves` says whether each upload works; `answers` are the user's clicks. */
function bootMerge({ local, cloud = {}, lastUserId = 'user_1', saves = { sync: true, context: true }, answers = [] }) {
  const popup = fs.readFileSync(path.join(__dirname, '..', 'popup/popup.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = popup.indexOf('  /** Upgrades made on the dashboard'); const end = popup.indexOf('  // CONFIRM DRAWER');
  assert(start > 0 && end > start, 'merge functions not found');
  const store = { lastUserId, authSession: {} }; const pushed = []; const sent = []; const asked = [];
  const ctx = {
    chrome: {
      storage: { local: { get: (_k, cb) => cb({ lastUserId: store.lastUserId }), set: (v, cb) => { Object.assign(store, structuredClone(v)); cb?.(); }, remove: (keys, cb) => { for (const k of keys) delete store[k]; sent.push('signed out'); cb?.(); } } },
      tabs: { query() {} }
    },
    fetchCloudData: async () => ({ success: true, history: [], library: [], ...cloud }),
    cloudWrite: async (_action, data) => { pushed.push(structuredClone(data)); return { success: saves.sync }; },
    sendBackground: async (type, payload) => { sent.push(type); return type === 'CONTEXT_FLUSH' ? { ok: saves.context } : { ok: true, promptDb: { ...payload } }; },
    contextAction: async (type) => { sent.push(type); return true; }, loadContext() {},
    showConfirmDrawer: async (o) => { asked.push(o.title); return answers.shift(); },
    isAuthenticated: () => true, updateSyncStatus() {}, renderTabContent() {}, updateHeaderForAuth() {}, showAuthScreen() {}
  };
  vm.runInNewContext(`let promptDb = ${JSON.stringify(local)}; let authSession = { user: { id: 'user_1' } }, authExpired = false;
    const mergeDb = (db) => { promptDb = db; };
    ${popup.slice(start, end)}
    this.merge = mergeCloudAndLocal; this.signOut = signOut; this.db = () => promptDb;`, ctx);
  return { merge: ctx.merge, signOut: ctx.signOut, db: ctx.db, store, pushed, sent, asked };
}

/** The content script's preview and refinement functions, with a stand-in page. */
function bootPreview(replies) {
  const main = fs.readFileSync(path.join(__dirname, '..', 'content/main.js'), 'utf8').replace(/\r\n/g, '\n');
  const cut = (from, to) => { const a = main.indexOf(from); const b = main.indexOf(to, a); assert(a > 0 && b > a, from); return main.slice(a, b); };
  const els = {};
  const el = (id) => els[id] ??= {
    id, disabled: false, attrs: {}, text: '', classList: { add() {}, remove() {} },
    setAttribute(k, v) { this.attrs[k] = v; },
    get innerText() { return this.text; }, get textContent() { return this.text; }, set textContent(v) { this.text = v; },
    get innerHTML() { return this.text; }, set innerHTML(v) { this.text = v; }
  };
  const STATE = { originalText: 'draft', currentRewrite: null, isDiffView: false, isRefining: false };
  const toasts = []; const requests = [];
  const ctx = {
    STATE, picker: null, IDS: { PREVIEW: 'preview', APPLY: 'apply', SUGGESTIONS: 'chips' }, document: { getElementById: el },
    requestRewrite: async (text) => { requests.push(text); return replies.shift()(); },
    showToast: (m) => toasts.push(m), resolveEffectiveStyle: () => ({ tone: null, strategy: 'enhance' }),
    renderPreviewContent: () => { el('preview').textContent = STATE.currentRewrite; },
    renderContextualRefinements: () => { el('chips').innerHTML = 'chip'; },
    updateWordCountDisplay() {}, updateScoreViz() {}, blocksForUpgrade: () => [], blocksKey: () => '', showContextUsed() {}, deriveChangeSummary: () => [], usePopoverPortal: () => false,
    console: { log() {}, warn() {}, error() {} }
  };
  vm.runInNewContext(`let previewRequestId = 0;
    ${cut('  function clearRewrite()', '  function updateScoreViz(')}
    ${cut('  async function executeRefinementDirective(', '  // ═══')}
    this.refresh = () => { previewRequestId++; return refreshPreview({ siteId: 'chatgpt' }); };
    this.refine = () => executeRefinementDirective({ siteId: 'chatgpt' }, { label: 'Shorter', directive: 'be short' });`, ctx);
  return { ...ctx, el, toasts, requests };
}

const user = { id: 'user_1', email: 'a@example.test' };
const held = { userId: 'user_1', sessionId: 'sess_1', apiBase: PROD, refreshToken: 'refresh-1' };
const upgradeOk = { status: 200, body: { success: true, rewritten: 'better', path: 'v4' } };
/** A server that accepts only unexpired tokens and one refresh token. */
const realServer = (fresh) => (call) => {
  const live = call.auth && JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url')).exp * 1000 > Date.now();
  if (call.url.endsWith('/api/extension/token')) {
    if (call.body.refreshToken) return call.body.refreshToken === 'refresh-1' ? { status: 200, body: { token: fresh } } : { status: 401, body: {} };
    return live ? { status: 200, body: { refreshToken: 'refresh-1' } } : { status: 401, body: {} };
  }
  if (!live) return { status: 401, body: { code: 'AUTH_REQUIRED' } };
  return call.url.endsWith('/api/entitlement') ? { status: 200, body: { tier: 'max' } } : upgradeOk;
};
const session = (token) => ({ authSession: { token, user, apiBase: PROD } });
const PROMPT = { text: 'write a post about tea', siteId: 'chatgpt' };

const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
/** What an account holds: P is a saved prompt, U an upgrade; `local` is how the device keeps an upgrade. */
const account = (more = {}) => ({ projects: [], blocks: [], library: [], history: [], ...more });
const P = (n, title) => ({ id: uuid(n), title, text: `${title} text` });
const U = (n, text) => ({ id: uuid(n), text, createdAt: `2026-01-${n}T00:00:00Z` });
const N = (n, title) => ({ id: uuid(n), title, content: `${title} text`, projectId: null, createdAt: '2026-01-01T00:00:00Z' });
const local = ({ createdAt, ...u }) => ({ ...u, timestamp: Date.parse(createdAt), owner: 'user_1' });
/** user_1 with two prompts, upgrades and notes, on the account and on the device */
const three = () => ({
  accounts: { user_1: account({ library: [P(1, 'One'), P(2, 'Two')], history: [U(12, 'up two'), U(11, 'up one')], blocks: [N(21, 'Voice'), N(22, 'Rules')] }) },
  db: { library: [P(1, 'One'), P(2, 'Two')].map((l) => ({ ...l, tags: [], owner: 'user_1' })), history: [U(12, 'up two'), U(11, 'up one')].map(local), contextBlocks: [N(21, 'Voice'), N(22, 'Rules')].map((b) => ({ ...b, active: false })) }
});

/** The worker with an account on a fake server. Long waits happen only through wait(). */
function work({ accounts = {}, db = {}, who = 'user_1', lastUserId = who, hook = null, store, refresh, tabs } = {}, old = null) {
  const c = old?.cloud || cloud(accounts); if (hook) c.hook = hook;
  const b = boot({ clock: true, ahead: old ? old.now() - Date.now() : 0, refresh, tabs, server: c.server, store: old?.store || {
    ...(who ? { authSession: as(who), lastUserId, entitlementSnapshot: { tier: 'plus', owner: who } } : {}),
    contextMeta: { ownerId: lastUserId === who ? who : lastUserId, checkedAt: Date.now(), failed: false },
    promptDb: { historyLimit: 50, history: [], library: [], contextBlocks: [], ...structuredClone(db) }, ...store
  } });
  const syncCalls = () => b.calls.filter((x) => x.url.endsWith('/extension/sync'));
  const w = {
    ...b, cloud: c, of: (id) => { const a = c.of(id); a.history ??= []; a.library ??= []; return a; },
    titles: () => b.store.promptDb.library.map((l) => l.title), upgrades: () => b.store.promptDb.history.map((h) => h.text), notes: () => b.store.promptDb.contextBlocks.map((n) => n.title),
    item: (title) => { const { id, text } = b.store.promptDb.library.find((l) => l.title === title); return { id, title, text }; },
    sent: (action) => syncCalls().map((x) => x.body).filter((x) => x?.action === action), reads: () => syncCalls().filter((x) => !x.body).length,
    writes: () => b.calls.map((x) => x.body).filter((x) => x?.action),
    signIn: async (id) => { await b.local.set({ authSession: as(id), authExpired: false }); await tick(); await tick(); },
    /** Holds back the first answer that `test` picks, until the returned function is called */
    hold: (test) => { let release; const gate = new Promise((r) => { release = r; }); let done = false; c.hook = async (call) => { if (!done && test(call)) { done = true; const answer = JSON.parse(JSON.stringify(await (c.hook = null, c.server(call)))); await gate; return answer; } return null; }; return release; },
    restart: () => work({}, w)
  };
  return w;
}

const tests = {
  async 'a dashboard sync collects a refresh token, once per session'() {
    const b = boot({ server: realServer() });
    const sender = { origin: PROD, url: PROD + '/dashboard', tab: { id: 1 } };
    await b.send('SYNC_CLERK_TOKEN', { token: jwt(), user }, sender); await tick();
    assert.strictEqual(b.db.get('current').refreshToken, 'refresh-1');
    await b.send('SYNC_CLERK_TOKEN', { token: jwt(), user }, sender); await tick();
    assert.strictEqual(b.calls.filter((c) => c.url.endsWith('/api/extension/token')).length, 1);
    assert(!JSON.stringify(b.store).includes('refresh-1'), 'content scripts can read chrome.storage.local');
  },
  async 'an upgrade works after the dashboard is closed'() {
    const fresh = jwt();
    const b = boot({ store: session(expired()), refresh: held, server: realServer(fresh) });
    const res = await b.send('UPGRADE_PROMPT', PROMPT);
    assert.strictEqual(res.rewritten, 'better');
    assert.strictEqual(b.store.authSession.token, fresh);
  },
  async 'a locked mode names the plan, not its internal code'() {
    const ask = async (requiredTier) => {
      const server = () => ({ status: 403, body: { requiredTier } });
      return (await boot({ store: session(jwt()), server }).send('OPTIMIZE_GATED', { ...PROMPT, mode: requiredTier === 'max' ? 'max' : 'advanced' })).message;
    };
    assert.match(await ask('max'), /requires Ultra/);
    assert.match(await ask('plus'), /requires Plus/);
  },
  async 'a request for a token cannot wait for ever'() {
    const b = boot({ store: session(expired()), refresh: held, server: realServer(jwt()) });
    await b.send('GET_AUTH_TOKEN');
    assert.deepStrictEqual(b.calls.map((c) => [c.url.endsWith('/token'), c.canStop]), [[true, true]]);
  },
  async 'simultaneous requests renew once'() {
    const b = boot({ store: session(expired()), refresh: held, server: realServer(jwt()) });
    await Promise.all([b.send('UPGRADE_PROMPT', PROMPT), b.send('REFRESH_ENTITLEMENT')]);
    assert.strictEqual(b.calls.filter((c) => c.url.endsWith('/token')).length, 1);
  },
  async 'an ended session asks the user to sign in'() {
    const b = boot({ store: session(expired()), refresh: { ...held, refreshToken: 'revoked' }, server: realServer() });
    const res = await b.send('UPGRADE_PROMPT', PROMPT);
    assert.strictEqual(res.status, 401);
    assert.strictEqual(b.store.authExpired, true);
    assert.strictEqual(b.db.size, 0);
  },
  async 'being offline does not count as signed out'() {
    const b = boot({ store: session(expired()), refresh: held, server: () => { throw new Error('offline'); } });
    const res = await b.send('REFRESH_ENTITLEMENT');
    assert.strictEqual(res.authExpired, false);
    assert.strictEqual(b.db.size, 1);
  },
  async 'signing out forgets the refresh token, even during a renewal'() {
    let b;
    const server = realServer(jwt());
    b = boot({ store: session(expired()), refresh: held, server: (c) => {
      if (c.url.endsWith('/token')) delete b.store.authSession;
      return server(c);
    } });
    await b.send('REFRESH_ENTITLEMENT');
    assert.strictEqual(b.store.authSession, undefined);
    const c = boot({ store: session(jwt()), refresh: held, server });
    await c.send('CLEAR_AUTH_SESSION'); await tick();
    assert.strictEqual(c.db.size, 0);
  },
  async 'a store build never sends the token to localhost'() {
    const run = async (storeBuild) => {
      const b = boot({ store: { authSession: { token: jwt(), user } }, storeBuild, server: (c) => {
        if (c.url.startsWith(PROD)) throw new Error('offline');
        return { status: 200, body: { tier: 'max' } };
      } });
      await b.send('REFRESH_ENTITLEMENT');
      return b.calls.some((c) => c.url.startsWith('http://localhost'));
    };
    assert.strictEqual(await run(true), false);
    assert.strictEqual(await run(false), true);
  },
  async 'the popup gets a renewed token, and content scripts get none'() {
    const fresh = jwt();
    const b = boot({ store: session(expired()), refresh: held, server: realServer(fresh) });
    assert.strictEqual((await b.send('GET_AUTH_TOKEN')).token, fresh);
    assert.strictEqual((await b.send('GET_AUTH_TOKEN', {}, { tab: { id: 1 } })).token, null);
  },
  async 'the popup retries once before reporting an expired session'() {
    const s = { token: 'old', user };
    const retried = bootPopup({ session: s, tokens: ['t1', 't2'], statuses: [401, 200] });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(await retried.cloudFetch('/x'))), { success: true });
    assert.deepStrictEqual(retried.sent.map((r) => r.headers.Authorization), ['Bearer t1', 'Bearer t2']);
    assert.strictEqual(retried.asked[1], 't1');
    assert.strictEqual(retried.stored.authExpired, undefined);
    const ended = bootPopup({ session: s, tokens: ['t1', null], statuses: [401] });
    assert.strictEqual(await ended.cloudFetch('/x'), null);
    assert.strictEqual(ended.stored.authExpired, true);
  },
  async 'history without scores is saved, and a failed save is reported'() {
    const db = { history: [{ text: 'x', score: null, scoreBefore: null, originalText: 'y' }, { text: 'z', score: { total: 80 }, scoreBefore: 40 }] };
    const ok = bootPopup({ session: { token: 't', user }, tokens: ['t'], statuses: [200] });
    assert.strictEqual(await ok.flush(db), true);
    assert.deepStrictEqual(JSON.parse(ok.sent[0].body).history, [{ text: 'x', originalText: 'y' }, { text: 'z', score: 80, scoreBefore: 40 }]);
    const failed = bootPopup({ session: { token: 't', user }, tokens: ['t'], statuses: [500] });
    assert.strictEqual(await failed.flush(db), false);
    assert.strictEqual(await failed.flush({ history: [], library: [] }), true);
    assert.strictEqual(await bootPopup({ session: null, tokens: [], statuses: [] }).flush(db), false);
  },
  async 'sign-out sends no prompt of another account'() {
    const p = bootPopup({ session: { token: 't', user }, tokens: ['t'], statuses: [200] });
    const library = [{ title: 'Theirs', owner: 'user_2' }, { title: 'Mine', owner: 'user_1' }, { title: 'Signed out', owner: null }, { title: 'Old' }].map((l) => ({ ...l, text: 'x' }));
    assert.strictEqual(await p.flush({ history: [], library }), true);
    assert.deepStrictEqual(JSON.parse(p.sent[0].body).library.map((l) => l.title), ['Mine', 'Signed out', 'Old']);
  },
  async 'sign-out sends no history of another account'() {
    const p = bootPopup({ session: { token: 't', user }, tokens: ['t'], statuses: [200] });
    const history = [{ text: 'Theirs', owner: 'user_2' }, { text: 'Mine', owner: 'user_1' }, { text: 'Signed out', owner: null }, { text: 'Old' }];
    assert.strictEqual(await p.flush({ history, library: [] }), true);
    assert.deepStrictEqual(JSON.parse(p.sent[0].body).history, [{ text: 'Mine' }, { text: 'Signed out' }, { text: 'Old' }]);
  },
  async 'an error message can be neither applied nor refined'() {
    const ok = () => ({ rewritten: 'good rewrite', path: 'v4' });
    const outOfCredits = () => ({ status: 402, message: 'You are out of credits' });
    const p = bootPreview([ok, outOfCredits]);
    await p.refresh();
    assert.strictEqual(p.el('apply').disabled, false);
    assert.strictEqual(p.el('chips').innerHTML, 'chip');
    await p.refresh();
    assert.strictEqual(p.el('preview').innerText, 'You are out of credits');
    assert.strictEqual(p.el('chips').innerHTML, '');
    await p.refine();
    assert.strictEqual(p.requests.length, 2);
    assert.strictEqual(p.STATE.currentRewrite, null);
    assert.strictEqual(p.el('apply').disabled, true);
  },
  async 'a failed refinement keeps the good rewrite'() {
    const p = bootPreview([() => ({ rewritten: 'good rewrite' }), () => ({ status: 429, message: 'slow down' }), () => ({ rewritten: 'shorter' })]);
    await p.refresh(); await p.refine();
    assert.strictEqual(p.STATE.currentRewrite, 'good rewrite');
    assert.strictEqual(p.el('apply').disabled, false);
    await p.refine();
    assert.strictEqual(p.STATE.currentRewrite, 'shorter');
  },
  async 'a refinement that finishes after a refresh is dropped'() {
    let finish; const slow = new Promise((r) => { finish = r; });
    const p = bootPreview([() => ({ rewritten: 'one' }), () => slow, () => ({ rewritten: 'two' })]);
    await p.refresh();
    const refining = p.refine();
    await p.refresh();
    finish({ rewritten: 'stale' }); await refining;
    assert.strictEqual(p.STATE.currentRewrite, 'two');
  },
  async 'long context is cut to the server limit, and the user is told'() {
    const b = boot({ store: session(jwt()), server: realServer() });
    const block = (n, size) => ({ title: 'c' + n, content: String(n).repeat(size) });
    const run = async (contextBlocks) => ({
      res: await b.send('UPGRADE_PROMPT', { ...PROMPT, contextBlocks }),
      sent: b.calls.at(-1).body.contextBlocks.map((c) => c.content.length)
    });
    const four = await run([1, 2, 3, 4].map((n) => block(n, 4000)));
    assert.deepStrictEqual(four.sent, [4000, 4000, 4000]);
    assert.match(four.res.contextNotice, /1 left out/);
    const long = await run([block(1, 5000), block(2, 3000)]);
    assert.deepStrictEqual(long.sent, [4000, 3000]);
    assert.match(long.res.contextNotice, /1 shortened/);
    const fits = await run([block(1, 100)]);
    assert.strictEqual(fits.res.contextNotice, undefined);
  },
  async 'the popup merge sends no context blocks'() {
    const context = [{ id: 'c1', title: 'Brand', content: 'warm' }];
    const p = bootMerge({ local: { history: [{ text: 'h' }], library: [], contextBlocks: context }, cloud: { library: [{ id: 'l1', title: 'L', text: 't' }], contextBlocks: context } });
    await p.merge();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.pushed.map((x) => x.contextBlocks))), [[]]);
    assert.deepStrictEqual(p.sent, ['SAVE_HISTORY_LIBRARY']);
    assert.strictEqual(p.db().library[0].id, 'l1');
    assert.strictEqual(p.store.promptDb, undefined); // only the service worker writes it
  },
  async 'another account does not inherit history'() {
    const p = bootMerge({ lastUserId: 'user_0', local: { history: [{ text: 'secret' }], library: [] } });
    await p.merge();
    assert.strictEqual(p.pushed.length, 0);
    assert.strictEqual(p.db().history.length, 0);
  },
  async 'sign-out asks before discarding blocks that could not upload'() {
    const local = { history: [], library: [] };
    const stays = bootMerge({ local, saves: { sync: true, context: false }, answers: [true, false] });
    await stays.signOut();
    assert.deepStrictEqual(stays.asked, ['Sign Out?', 'Your data could not be saved']);
    assert.deepStrictEqual(stays.sent, ['CONTEXT_FLUSH']);
    const leaves = bootMerge({ local, saves: { sync: true, context: false }, answers: [true, true] });
    await leaves.signOut();
    assert.deepStrictEqual(leaves.sent, ['CONTEXT_FLUSH', 'signed out', 'SAVE_HISTORY_LIBRARY', 'CONTEXT_CLEAR']);
    const saved = bootMerge({ local, answers: [true] });
    await saved.signOut();
    assert.deepStrictEqual(saved.asked, ['Sign Out?']);
  },
  // ── The service worker owns the account's data (background/account-sync.js) ──

  async 'the worker retries once before it reports an expired session'() {
    const old = jwt({ sub: 'user_1' }); const fresh = jwt({ sub: 'user_1' });
    const run = async (refreshes) => {
      const seen = [];
      const w = work({ store: { authSession: { ...as('user_1'), token: old } }, refresh: held, hook: (call) => {
        if (call.url.endsWith('/token')) return refreshes ? { status: 200, body: { token: fresh } } : { status: 401, body: {} };
        if (!call.url.endsWith('/sync')) return null;
        seen.push(call.auth);
        return call.auth === `Bearer ${old}` ? { status: 401, body: {} } : null;
      } });
      return [await w.send('SYNC_ACCOUNT'), seen, w.store.authExpired];
    };
    const [ok, seen, expiredNow] = await run(true);
    assert.deepStrictEqual([plain(ok), seen.slice(0, 2), !!expiredNow], [{ ok: true }, [`Bearer ${old}`, `Bearer ${fresh}`], false]);
    const [ended, , expiredThen] = await run(false);
    assert.deepStrictEqual([ended.ok, ended.code, expiredThen], [false, 'SIGNED_OUT', true]);
  },
  async 'SYNC_ACCOUNT: history without scores is saved, and a failed save is reported'() {
    const history = [{ id: 'h1', text: 'x', score: null, scoreBefore: null, originalText: 'y' }, { id: 'h2', text: 'z', score: { total: 80 }, scoreBefore: 40 }];
    const w = work({ db: { history } });
    assert.deepStrictEqual(plain(await w.send('SYNC_ACCOUNT')), { ok: true });
    assert.deepStrictEqual(w.sent('bulkMerge')[0].history, [{ text: 'x', originalText: 'y' }, { text: 'z', score: 80, scoreBefore: 40 }]);
    assert.strictEqual(w.store.syncStatus.state, 'synced');
    const failing = work({ db: { history }, hook: (call) => (call.body?.action === 'bulkMerge' ? { status: 500, body: {} } : null) });
    assert.strictEqual((await failing.send('SYNC_ACCOUNT')).code, 'OFFLINE');
    assert.strictEqual(failing.store.syncStatus.state, 'error');
    assert.strictEqual(failing.store.promptDb.history.length, 2);
    assert.strictEqual((await work({ who: null, db: { history } }).send('SYNC_ACCOUNT')).code, 'SIGNED_OUT');
  },
  async 'SYNC_ACCOUNT sends no prompt and no upgrade of another account, and no context notes'() {
    const four = [{ title: 'Theirs', owner: 'user_2' }, { title: 'Mine', owner: 'user_1' }, { title: 'Signed out', owner: null }, { title: 'Old' }];
    const w = work({ db: { library: four.map((l, i) => ({ ...l, id: `l${i}`, text: 'x' })), history: four.map((h, i) => ({ id: `h${i}`, text: h.title, ...('owner' in h ? { owner: h.owner } : {}) })), contextBlocks: [{ id: uuid(1), title: 'Brand', content: 'warm' }] } });
    await w.send('SYNC_ACCOUNT');
    const [sent] = w.sent('bulkMerge');
    assert.deepStrictEqual([sent.library.map((l) => l.title), sent.history.map((h) => h.text), sent.contextBlocks], [['Mine', 'Signed out', 'Old'], ['Mine', 'Signed out', 'Old'], []]);
  },
  async 'SYNC_ACCOUNT takes what the account has, and drops what was deleted there'() {
    const w = work({ accounts: { user_1: account({ library: [P(1, 'Cloud')], history: [U(2, 'cloud upgrade')] }) }, db: { library: [{ ...P(3, 'Deleted elsewhere') }, { id: 'lib_1', title: 'New here', text: 'New here text', owner: 'user_1' }] } });
    await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual([w.titles(), w.upgrades()], [['Cloud', 'New here'], ['cloud upgrade']]);
    assert.deepStrictEqual(w.of('user_1').library.map((l) => l.title), ['Cloud', 'New here']);
  },
  async 'SYNC_ACCOUNT keeps the times of the upgrades for that account, and an older server sends none'() {
    const w = work({}); w.of('user_1').activity = [3, 2, 1]; await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual(plain(w.store.activity), { owner: 'user_1', times: [3, 2, 1] });
    await w.send('CLEAR_ALL_HISTORY', { forAccount: 'user_1' });
    assert.deepStrictEqual(plain(w.store.activity), { owner: 'user_1', times: [] });
    delete w.of('user_1').activity; await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual(plain(w.store.activity), { owner: 'user_1', times: [] });
    await w.send('SIGN_OUT', { discard: true });
    assert.strictEqual(w.store.activity, undefined);
    const old = work({}); await old.send('SYNC_ACCOUNT'); assert.strictEqual(old.store.activity, undefined);
  },
  async 'SYNC_ACCOUNT: another account does not inherit history'() {
    const w = work({ lastUserId: 'user_0', db: { history: [{ id: 'h1', text: 'secret' }] } });
    await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual([w.sent('bulkMerge'), w.upgrades(), w.store.lastUserId], [[], [], 'user_1']);
  },
  async 'SYNC_ACCOUNT twice at once makes one merge, and keeps what is saved meanwhile'() {
    const w = work({ db: { library: [{ id: 'lib_1', title: 'A', text: 'a', owner: 'user_1' }] } });
    const both = Promise.all([w.send('SYNC_ACCOUNT'), w.send('SYNC_ACCOUNT')]);
    await w.send('ADD_HISTORY', { text: 'Meanwhile', forAccount: 'user_1' });
    assert.deepStrictEqual(plain(await both), [{ ok: true }, { ok: true }]);
    assert.deepStrictEqual([w.reads(), w.sent('bulkMerge').length, w.upgrades()], [1, 1, ['Meanwhile']]);
  },
  async 'a merge under way when another account signs in sends and keeps nothing of the first'() {
    const w = work({ accounts: { user_1: account({ library: [P(1, 'First account')] }) } });
    const release = w.hold((call) => call.url.endsWith('/sync') && !call.body);
    const syncing = w.send('SYNC_ACCOUNT'); await tick();
    await w.signIn('user_2'); release(); await syncing;
    assert.deepStrictEqual([w.titles(), w.of('user_2').library, w.store.lastUserId], [[], [], 'user_2']);
  },
  async 'SAVE_PROMPT stores the prompt, and sends it to the account once'() {
    const w = work();
    const res = await w.send('SAVE_PROMPT', { title: 'Weekly', text: 'Sum up the week', tags: ['work'], forAccount: 'user_1' });
    assert.strictEqual(res.ok, true); assert.deepStrictEqual(w.titles(), ['Weekly']);
    await tick(); await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual([w.of('user_1').library.map((l) => l.title), w.titles()], [['Weekly'], ['Weekly']]);
    const out = work({ who: null });
    assert.strictEqual((await out.send('SAVE_PROMPT', { title: 'Local', text: 'x', forAccount: null })).ok, true);
    assert.deepStrictEqual([out.titles(), out.calls.length], [['Local'], 0]);
  },
  async 'DELETE_LATER is stored before it answers, hides the item, and is sent 7 seconds later'() {
    const w = work(three());
    const { ok, key } = await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    assert.strictEqual(ok, true);
    const [p] = w.store.pendingDeletes;
    assert.deepStrictEqual([p.key, p.owner, p.kind, p.state, p.tries, p.items[0].title, Math.round((p.dueAt - w.now()) / 1000)], [key, 'user_1', 'prompt', 'waiting', 0, 'One', 7]);
    assert.deepStrictEqual(w.titles(), ['Two']);
    await w.wait(6500); assert.deepStrictEqual(w.sent('deleteLibrary'), []);
    await w.wait(1000); assert.deepStrictEqual(w.sent('deleteLibrary'), [{ action: 'deleteLibrary', id: uuid(1) }]);
    assert.deepStrictEqual([w.store.pendingDeletes, w.of('user_1').library.map((l) => l.title)], [[], ['Two']]);
    assert.strictEqual((await w.send('UNDO_DELETE', { key, forAccount: 'user_1' })).code, 'TOO_LATE');
  },
  async 'UNDO_DELETE in time puts each kind back where it was, and sends nothing'() {
    const w = work(three());
    const before = plain(w.store.promptDb);
    for (const [kind, item] of [['prompt', w.item('One')], ['upgrade', { id: uuid(11), text: 'up one' }], ['note', { id: uuid(21), title: 'Voice', text: 'Voice text' }]]) {
      const { key } = await w.send('DELETE_LATER', { kind, items: [item], forAccount: 'user_1' });
      assert.notDeepStrictEqual(plain(w.store.promptDb), before, kind);
      assert.deepStrictEqual(plain(await w.send('UNDO_DELETE', { key, forAccount: 'user_1' })), { ok: true });
      assert.deepStrictEqual(plain(w.store.promptDb), before, kind);
    }
    await w.wait(9000);
    assert.deepStrictEqual([w.store.pendingDeletes, w.writes()], [[], []]);
  },
  async 'a note is deleted from the account too, and a refresh does not bring it back'() {
    const w = work(three());
    await w.send('DELETE_LATER', { kind: 'note', items: [{ id: uuid(21), title: 'Voice', text: 'Voice text' }], forAccount: 'user_1' });
    await w.send('GET_CONTEXT', { refresh: 'always' }); await w.wait(100);
    assert.deepStrictEqual(w.notes(), ['Rules']);
    await w.wait(8000);
    assert.deepStrictEqual([w.of('user_1').blocks.map((b) => b.title), w.notes(), w.store.pendingDeletes], [['Rules'], ['Rules'], []]);
  },
  async 'a merge never brings back an item that waits to be deleted'() {
    const w = work(three());
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    await w.send('DELETE_LATER', { kind: 'upgrade', items: [{ id: uuid(11), text: 'up one' }], forAccount: 'user_1' });
    await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual([w.titles(), w.upgrades()], [['Two'], ['up two']]);
    await w.wait(8000); await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual([w.titles(), w.upgrades(), w.of('user_1').library.length, w.of('user_1').history.length], [['Two'], ['up two'], 1, 1]);
  },
  async 'a delete that comes due during a merge waits for it, and the item does not come back'() {
    const w = work(three());
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    const release = w.hold((call) => call.url.endsWith('/sync') && !call.body);
    const syncing = w.send('SYNC_ACCOUNT'); await w.wait(8000);
    assert.deepStrictEqual(w.sent('deleteLibrary'), []);
    release(); await syncing; await w.wait(100);
    assert.deepStrictEqual([w.sent('deleteLibrary').length, w.titles(), w.store.pendingDeletes], [1, ['Two'], []]);
  },
  async '[R] a delete outlives the worker: it is sent once at the next start, when it is due'() {
    for (const pause of [2000, 60000]) {
      const w = work(three());
      await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
      w.stop(); w.store.pendingDeletes[0].dueAt -= pause; // the time the worker was away
      const again = w.restart(); await again.wait(100);
      assert.strictEqual(again.sent('deleteLibrary').length, pause > 7000 ? 1 : 0);
      await again.wait(8000);
      assert.deepStrictEqual([again.sent('deleteLibrary').length, again.of('user_1').library.map((l) => l.title), again.store.pendingDeletes], [1, ['Two'], []]);
    }
  },
  async 'a delete cut off while it was being sent is sent again'() {
    const w = work(three());
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    w.stop(); Object.assign(w.store.pendingDeletes[0], { state: 'sending', dueAt: w.now() - 1000 });
    const again = w.restart(); await again.wait(100);
    assert.deepStrictEqual([again.of('user_1').library.map((l) => l.title), again.store.pendingDeletes], [['Two'], []]);
  },
  async 'without a connection a delete stays hidden, and goes out at the next start, sync or connection'() {
    for (const how of ['start', 'sync', 'online', 'chrome starts']) {
      const w = work(three()); let offline = true;
      w.cloud.hook = () => { if (offline) throw new Error('offline'); };
      await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
      await w.wait(8000);
      assert.deepStrictEqual([w.store.pendingDeletes[0].state, w.store.pendingDeletes[0].tries, w.titles()], ['waiting', 1, ['Two']], how);
      assert.strictEqual((await w.send('UNDO_DELETE', { key: w.store.pendingDeletes[0].key, forAccount: 'user_1' })).code, 'TOO_LATE');
      offline = false; let now = w;
      if (how === 'start') { w.stop(); now = w.restart(); } else if (how === 'sync') await w.send('SYNC_ACCOUNT'); else if (how === 'online') w.online(); else w.chromeStarts();
      await now.wait(200);
      assert.deepStrictEqual([now.of('user_1').library.map((l) => l.title), now.titles(), now.store.pendingDeletes], [['Two'], ['Two'], []], how);
    }
  },
  async 'a refused delete says so and shows the item again; Undo then only clears the message'() {
    const w = work(three());
    w.cloud.hook = (call) => (call.body?.action === 'deleteHistory' ? { status: 400, body: {} } : null);
    const { key } = await w.send('DELETE_LATER', { kind: 'upgrade', items: [{ id: uuid(11), text: 'up one' }], forAccount: 'user_1' });
    await w.wait(8000);
    assert.deepStrictEqual([w.store.pendingDeletes[0].state, w.upgrades()], ['refused', ['up two', 'up one']]);
    await w.send('SYNC_ACCOUNT'); await w.wait(100);
    assert.strictEqual(w.sent('deleteHistory').length, 1); // not asked again
    assert.strictEqual((await w.send('UNDO_DELETE', { key, forAccount: 'user_1' })).ok, true);
    assert.deepStrictEqual(w.store.pendingDeletes, []);
  },
  async "[R] another account never sees, sends or loses anything to an account's delete, which waits for its own"() {
    const w = work({ ...three(), accounts: { ...three().accounts, user_2: account({ library: [P(31, 'One')], history: [U(32, 'up one')] }) } });
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    await w.send('DELETE_LATER', { kind: 'upgrade', items: [{ id: uuid(11), text: 'up one' }], forAccount: 'user_1' });
    await w.signIn('user_2');
    const undo = () => w.send('UNDO_DELETE', { key: w.store.pendingDeletes[0].key, forAccount: 'user_2' });
    assert.strictEqual((await undo()).code, 'ACCOUNT_CHANGED');
    await w.wait(8000); await w.send('SYNC_ACCOUNT'); await w.wait(100);
    assert.deepStrictEqual([w.writes(), w.titles(), w.upgrades(), w.of('user_2').library.length], [[], ['One'], ['up one'], 1]);
    assert.strictEqual((await undo()).code, 'ACCOUNT_CHANGED');
    await w.signIn('user_1'); await w.wait(200);
    assert.deepStrictEqual([w.of('user_1').library.map((l) => l.title), w.of('user_1').history.map((h) => h.text), w.store.pendingDeletes, w.of('user_2').library.length], [['Two'], ['up two'], [], 1]);
  },
  async 'a delete whose account does not come back for 30 days is dropped'() {
    const w = work(three());
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    await w.signIn('user_2'); w.stop();
    w.store.pendingDeletes[0].dueAt -= 29 * 864e5; let next = w.restart(); await next.wait(100);
    assert.strictEqual(next.store.pendingDeletes.length, 1);
    next.stop(); next.store.pendingDeletes[0].dueAt -= 2 * 864e5; next = next.restart(); await next.wait(100);
    assert.deepStrictEqual(next.store.pendingDeletes, []);
  },
  async 'signed out, a delete needs no server, and leaves the same prompt of who signs in alone'() {
    const w = work({ who: null, db: { library: [{ id: 'lib_1', title: 'One', text: 'One text', owner: null }] }, accounts: { user_2: account({ library: [P(31, 'One')] }) } });
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: null });
    assert.deepStrictEqual(w.titles(), []);
    await w.signIn('user_2'); await w.send('SYNC_ACCOUNT'); await w.wait(8000);
    assert.deepStrictEqual([w.titles(), w.writes(), w.store.pendingDeletes], [['One'], [], []]);
  },
  async 'two upgrades with the same text are one delete, as on the server, and one Undo'() {
    const twins = [U(11, 'same'), U(12, 'same'), U(13, 'other')];
    const w = work({ accounts: { user_1: account({ history: twins }) }, db: { history: twins.map(local) } });
    const { key } = await w.send('DELETE_LATER', { kind: 'upgrade', items: [{ id: uuid(11), text: 'same' }], forAccount: 'user_1' });
    assert.deepStrictEqual(w.upgrades(), ['other']);
    await w.send('UNDO_DELETE', { key, forAccount: 'user_1' });
    assert.deepStrictEqual(w.upgrades(), ['same', 'same', 'other']);
    await w.send('DELETE_LATER', { kind: 'upgrade', items: [{ id: uuid(11), text: 'same' }, { id: uuid(12), text: 'same' }], forAccount: 'user_1' });
    await w.wait(8000);
    assert.deepStrictEqual([w.sent('deleteHistory').length, w.of('user_1').history.map((h) => h.text)], [1, ['other']]);
  },
  async 'the same prompt saved again while its delete waits is kept'() {
    const w = work(three());
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    await w.send('SAVE_PROMPT', { title: 'One', text: 'One text', forAccount: 'user_1' });
    await w.wait(8000); await w.send('SYNC_ACCOUNT');
    assert.deepStrictEqual([w.titles().sort(), w.of('user_1').library.map((l) => l.title).sort(), w.store.pendingDeletes], [['One', 'Two'], ['One', 'Two'], []]);
  },
  async 'CLEAR_ALL_HISTORY without a connection removes nothing on the device'() {
    const w = work(three()); let offline = true;
    w.cloud.hook = () => { if (offline) throw new Error('offline'); };
    assert.strictEqual((await w.send('CLEAR_ALL_HISTORY', { forAccount: 'user_1' })).code, 'OFFLINE');
    assert.strictEqual(w.upgrades().length, 2);
    offline = false;
    assert.deepStrictEqual(plain(await w.send('CLEAR_ALL_HISTORY', { forAccount: 'user_1' })), { ok: true });
    assert.deepStrictEqual([w.upgrades(), w.of('user_1').history, w.titles()], [[], [], ['One', 'Two']]);
    const out = work({ who: null, db: { history: [{ id: 'h1', text: 'x', owner: null }] } });
    assert.strictEqual((await out.send('CLEAR_ALL_HISTORY', { forAccount: null })).ok, true);
    assert.deepStrictEqual(out.upgrades(), []);
  },
  async 'SIGN_OUT first sends what is pending, then clears, and signs out on the website'() {
    const w = work({ ...three(), db: { ...three().db, library: [...three().db.library, { id: 'lib_9', title: 'Unsent', text: 'u', owner: 'user_1' }] }, tabs: [{ id: 7, url: `${PROD}/dashboard/library` }, { id: 8, url: 'https://claude.ai/' }] });
    await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
    assert.deepStrictEqual(plain(await w.send('SIGN_OUT', { discard: false })), { ok: true });
    assert.deepStrictEqual(w.of('user_1').library.map((l) => l.title), ['Two', 'Unsent']);
    assert.deepStrictEqual([w.titles(), w.upgrades(), w.notes(), w.store.pendingDeletes], [[], [], [], []]);
    for (const key of ['authSession', 'lastUserId', 'entitlementSnapshot', 'authExpired', 'syncStatus']) assert.strictEqual(w.store[key], undefined, key);
    assert(w.store.ignoreSyncUntil > w.now()); // the open dashboard must not sign us in again at once
    assert.deepStrictEqual([w.moved, w.opened], [[[7, `${PROD}/signout`]], []]);
    const noTab = work(three()); await noTab.send('SIGN_OUT', { discard: false }); await noTab.wait(4000);
    assert.deepStrictEqual([noTab.opened, noTab.closed], [[`${PROD}/signout`], [1001]]);
  },
  async 'SIGN_OUT answers UNSAVED and keeps everything when something could not be sent; discard clears it'() {
    const cases = {
      prompt: { db: { library: [{ id: 'lib_9', title: 'Unsent', text: 'u', owner: 'user_1' }] } },
      upgrade: { db: { history: [{ id: 'h_9', text: 'unsent', owner: 'user_1' }] } },
      note: { db: { contextBlocks: [{ id: uuid(41), title: 'Unsent', content: 'u', projectId: null, pending: true }] } },
      delete: three()
    };
    for (const [name, options] of Object.entries(cases)) {
      const w = work(options); w.cloud.hook = () => { throw new Error('offline'); };
      if (name === 'delete') await w.send('DELETE_LATER', { kind: 'prompt', items: [w.item('One')], forAccount: 'user_1' });
      const before = plain(w.store.promptDb);
      assert.strictEqual((await w.send('SIGN_OUT', { discard: false })).code, 'UNSAVED', name);
      assert.deepStrictEqual([plain(w.store.promptDb), !!w.store.authSession, w.moved.length + w.opened.length, w.store.pendingDeletes?.length || 0], [before, true, 0, name === 'delete' ? 1 : 0], name);
      assert.strictEqual((await w.send('SIGN_OUT', { discard: true })).ok, true, name);
      assert.deepStrictEqual([w.titles(), w.upgrades(), w.notes(), w.store.authSession, w.store.pendingDeletes || [], w.store.parkedContext ?? null], [[], [], [], undefined, [], null], name);
    }
    const nothing = work({ store: { authExpired: true } }); nothing.cloud.hook = () => ({ status: 401, body: {} });
    assert.strictEqual((await nothing.send('SIGN_OUT', { discard: false })).ok, true);
  },
  async 'a message for another account answers ACCOUNT_CHANGED and sends nothing'() {
    const w = work(three()); const before = plain(w.store.promptDb); const { key } = await w.send('DELETE_LATER', { kind: 'prompt', items: [], forAccount: 'user_1' });
    for (const [type, payload] of [['SAVE_PROMPT', { title: 'x', text: 'x' }], ['DELETE_LATER', { kind: 'prompt', items: [w.item('One')] }], ['UNDO_DELETE', { key }], ['CLEAR_ALL_HISTORY', {}]]) {
      for (const forAccount of ['user_2', null]) assert.deepStrictEqual((await w.send(type, { ...payload, forAccount })).code, 'ACCOUNT_CHANGED', type);
    }
    assert.deepStrictEqual([plain(w.store.promptDb), w.calls], [before, []]);
  },
  async "a chat page cannot use the panel's account messages"() {
    const w = work(three()); const chat = { tab: { id: 3 }, url: 'https://claude.ai/', origin: 'https://claude.ai' };
    for (const type of ['SYNC_ACCOUNT', 'SAVE_PROMPT', 'DELETE_LATER', 'UNDO_DELETE', 'CLEAR_ALL_HISTORY', 'SIGN_OUT']) assert.strictEqual((await w.send(type, { forAccount: 'user_1', kind: 'prompt', items: [w.item('One')], discard: true }, chat)).ok, false, type);
    assert.deepStrictEqual([w.titles(), !!w.store.authSession], [['One', 'Two'], true]);
    const panelInATab = { tab: { id: 4 }, url: 'chrome-extension://ext/panel/dist/index.html', origin: 'chrome-extension://ext' };
    assert.strictEqual((await w.send('SYNC_ACCOUNT', {}, panelInATab)).ok, true);
  },
  async 'an answer that comes after the account changed writes no balance and no expired session'() {
    for (const [type, answer] of [
      ['UPGRADE_PROMPT', { status: 200, body: { success: true, rewritten: 'better', path: 'v4', creditsBalance: 3 } }], ['UPGRADE_PROMPT', { status: 401, body: {} }],
      ['REFRESH_ENTITLEMENT', { status: 200, body: { tier: 'max', creditsBalance: 3 } }], ['REFRESH_ENTITLEMENT', { status: 401, body: {} }],
      ['OPTIMIZE_GATED', { status: 200, body: { result: 'better', creditsBalance: 3 } }]
    ]) {
      let release; const gate = new Promise((r) => { release = r; });
      const theirs = { tier: 'plus', creditsBalance: 77, owner: 'user_2' };
      const b = boot({ store: { authSession: as('user_1'), entitlementSnapshot: { tier: 'plus', creditsBalance: 9, owner: 'user_1' } }, server: async (call) => { if (/upgrade|entitlement|optimize/.test(call.url)) { await gate; return answer; } throw new Error('offline'); } });
      const asked = b.send(type, { ...PROMPT, mode: 'quick' }); await tick();
      await b.local.set({ authSession: as('user_2'), authExpired: false, entitlementSnapshot: theirs });
      release(); await asked; await tick();
      assert.deepStrictEqual([plain(b.store.entitlementSnapshot), b.store.authExpired], [theirs, false], `${type} ${answer.status}`);
    }
  },
  async 'the balance is stored with its account'() {
    const b = boot({ store: { authSession: as('user_1') }, server: (call) => (call.url.endsWith('/api/entitlement') ? { status: 200, body: { tier: 'plus', creditsBalance: 9 } } : { status: 200, body: { success: true, rewritten: 'better', creditsBalance: 8 } }) });
    await b.send('REFRESH_ENTITLEMENT'); await b.send('UPGRADE_PROMPT', PROMPT); await tick();
    assert.deepStrictEqual([b.store.entitlementSnapshot.owner, b.store.entitlementSnapshot.creditsBalance, b.store.entitlementSnapshot.tier], ['user_1', 8, 'plus']);
  },
  async 'a basic rewrite makes no server call, signed in or out'() {
    for (const store of [session(jwt()), {}]) {
      const b = boot({ store, server: realServer() });
      const res = await b.send('UPGRADE_PROMPT', { ...PROMPT, basic: true });
      assert.deepStrictEqual([res.isLlmApi, res.rewritten.length > 0, b.calls.filter((c) => c.url.includes('/api/')).length], [false, true, 0]);
      if (store.authSession) assert.strictEqual((await b.send('UPGRADE_PROMPT', PROMPT)).isLlmApi, true); // the basic one is not taken for it
    }
  },
  async 'the same text in another mode is a new upgrade, and in the same mode it is not'() {
    const b = boot({ store: { ...session(jwt()), selectedOptimizeMode: 'quick' }, server: realServer() });
    const modes = () => b.calls.filter((c) => c.url.endsWith('/api/upgrade')).map((c) => c.body.mode);
    await b.send('UPGRADE_PROMPT', PROMPT); await b.send('UPGRADE_PROMPT', PROMPT);
    assert.deepStrictEqual(modes(), ['quick']);
    b.store.selectedOptimizeMode = 'max'; await b.send('UPGRADE_PROMPT', PROMPT);
    assert.deepStrictEqual(modes(), ['quick', 'max']);
  },
  async 'after a rewrite without a connection, the next try asks the server again'() {
    let offline = true; const server = realServer();
    const b = boot({ store: session(jwt()), server: (call) => { if (offline) throw new Error('offline'); return server(call); } });
    assert.strictEqual((await b.send('UPGRADE_PROMPT', PROMPT)).isLlmApi, false);
    offline = false;
    assert.strictEqual((await b.send('UPGRADE_PROMPT', PROMPT)).rewritten, 'better');
  }
};

(async () => {
  let failed = 0; let passed = 0;
  for (const [name, run] of Object.entries(tests).filter(([n]) => n.includes(process.argv[2] || ''))) {
    try { await run(); passed += 1; console.log('PASS ', name); }
    catch (err) { failed += 1; console.log('FAIL ', name, '\n     ', err.message); }
  }
  console.log(`RESULTS: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
