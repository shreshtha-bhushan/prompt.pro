/**
 * Runs the real background/service-worker.js against a fake browser and server.
 *   node scripts/test-extension-flows.js
 */
const fs = require('fs'); const path = require('path'); const vm = require('vm'); const assert = require('assert');
const { boot, jwt, expired, tick, PROD } = require('./lib/boot-worker');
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
  }
};

(async () => {
  let failed = 0;
  for (const [name, run] of Object.entries(tests)) {
    try { await run(); console.log('PASS ', name); }
    catch (err) { failed += 1; console.log('FAIL ', name, '\n     ', err.message); }
  }
  console.log(`RESULTS: ${Object.keys(tests).length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
