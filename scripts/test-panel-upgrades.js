/**
 * Upgrades started in the panel (background/upgrades.js), in the real service worker, against a server
 * that keeps results by request ID as reserve_credits does.
 *   node scripts/test-panel-upgrades.js [part of a name]
 */
const assert = require('assert');
const { boot, tick, jwt, expired, PROD } = require('./lib/boot-worker');
const fakeCloud = require('./lib/fake-cloud');

const plain = (v) => JSON.parse(JSON.stringify(v ?? null));
/** A session that outlives the minutes the tests skip */
const as = (id) => fakeCloud.session(id, jwt({ sub: id, exp: Math.floor(Date.now() / 1000) + 1e7 }));
const COST = { quick: 1, advanced: 5, max: 10 };
const CHOICES = {
  tabId: 5, url: 'https://claude.ai/chat/1', siteId: 'claude', projectId: 'p1', projectName: 'Acme',
  blocks: [{ title: 'Voice', content: 'Warm' }], text: 'write a post', strategy: 'enhance', tone: null, mode: 'advanced', basic: false
};

/**
 * The server. `answer(call)` may answer an upgrade in place of the model; `before(call)` runs before anything else and
 * may throw to be offline; `after(call)` runs once the work is done, and may throw: the answer got lost.
 */
function makeServer({ status = true } = {}) {
  const s = { requests: new Map(), charges: [], balance: { user_1: 100, user_2: 50 }, before: null, answer: null, after: null, status, refused: new Set() };
  s.server = async (call) => {
    await s.before?.(call);
    const path = new URL(call.url).pathname;
    if (path === '/api/extension/token') return { status: 401, body: {} };
    if (path.startsWith('/api/extension/')) return { status: 200, body: path.endsWith('context') ? { projects: [], blocks: [] } : { success: true, history: [], library: [] } };
    if (s.refused.has(call.auth) || !call.auth) return { status: 401, body: { code: 'AUTH_REQUIRED', message: 'Sign in required to optimize prompts.' } };
    const user = JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url')).sub;
    if (path === '/api/entitlement') return { status: 200, body: { tier: 'plus', creditsBalance: s.balance[user] } };
    if (path !== '/api/upgrade') return { status: 404, body: {} };
    const key = `${user} ${call.id || new URL(call.url).searchParams.get('requestId')}`;
    const known = s.requests.get(key);
    if (call.method === 'GET') {
      if (!s.status) return { status: 405, body: {} };
      return { status: 200, body: { state: known ? known.state : 'unknown', ...(known?.result ? { result: known.result } : {}), creditsBalance: s.balance[user] } };
    }
    if (known && known.body !== JSON.stringify(call.body)) return { status: 409, body: { code: 'REQUEST_ID_REUSED', message: 'x' } };
    if (known?.state === 'running') return { status: 429, body: { code: 'REQUEST_IN_PROGRESS', message: 'This upgrade is still running.' } };
    if (known) return known.result ? { status: 200, body: { success: true, ...known.result, creditsBalance: s.balance[user] } } : { status: 409, body: { code: 'REQUEST_ALREADY_COMPLETED', message: 'x' } };
    const refusal = await s.answer?.(call);
    if (refusal) return refusal;
    const request = { state: 'running', body: JSON.stringify(call.body) };
    s.requests.set(key, request);
    s.balance[user] -= COST[call.body.mode]; s.charges.push(COST[call.body.mode]);
    const left = s.balance[user]; // as it was when this one was charged
    await s.running?.(call);
    Object.assign(request, { state: 'done', result: { rewritten: `better: ${call.body.text}`, path: 'v4' } });
    await s.after?.(call);
    return { status: 200, body: { success: true, ...request.result, creditsBalance: left } };
  };
  return s;
}

/** Holds everything that waits for the returned `wait` until `release()` */
const gate = () => { let release; const p = new Promise((r) => { release = r; }); return { wait: () => p, release }; };

function work({ who = 'user_1', server = makeServer(), store = {}, refresh, history = [] } = {}, old = null) {
  const b = boot({ clock: true, ahead: old ? old.now() - Date.now() : 0, server: (call) => server.server(call), refresh, store: old?.store || {
    ...(who ? { authSession: as(who), lastUserId: who, entitlementSnapshot: { tier: 'plus', creditsBalance: 100, owner: who } } : {}),
    contextMeta: { ownerId: who, checkedAt: Date.now(), failed: false }, promptDb: { historyLimit: 50, history, library: [], contextBlocks: [] }, ...store
  } });
  const w = {
    ...b, server,
    start: (more = {}, forAccount = who) => b.send('START_UPGRADE', { ...CHOICES, ...more, forAccount }),
    all: () => b.store.upgrades || [], one: () => w.all()[0], history: () => b.store.promptDb.history.map((h) => h.text),
    posts: () => b.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/api/upgrade')), asks: () => b.calls.filter((c) => c.url.includes('requestId=')),
    balance: () => b.store.entitlementSnapshot?.creditsBalance,
    signIn: async (id) => { await b.local.set({ authSession: as(id), authExpired: false, entitlementSnapshot: { tier: 'plus', creditsBalance: server.balance[id], owner: id } }); await tick(); await tick(); },
    restart: () => { b.stop(); return work({ who, server }, w); }
  };
  return w;
}
const settle = async () => { for (let i = 0; i < 4; i++) await tick(); };

const tests = {
  async 'an upgrade is stored before it is sent, and holds its result when it is done'() {
    const states = [];
    const w = work(); const g = gate(); w.server.before = (call) => { if (call.method === 'POST' && call.url.endsWith('/upgrade')) states.push(w.one().state); }; w.server.running = g.wait;
    w.onStorage((c) => { if (c.upgrades) states.push(c.upgrades.newValue[0]?.state); });
    const { ok, id } = await w.start(); await settle();
    assert.deepStrictEqual([ok, w.one().id, w.posts()[0].id], [true, id, id]);
    assert.deepStrictEqual(states, ['ready', 'sent', 'sent']); // stored, stored, and what was stored when the server was asked
    const { body, startedAt, ...entry } = plain(w.one());
    assert.deepStrictEqual(entry, { id, owner: 'user_1', ...CHOICES, change: null, original: null, cost: 5, state: 'sent', left: false });
    assert.deepStrictEqual(plain(w.posts()[0].body), body);
    assert.deepStrictEqual([body.text, body.mode, body.site, body.contextBlocks], ['write a post', 'advanced', 'claude', CHOICES.blocks]);
    g.release(); await settle();
    const done = plain(w.one());
    assert.deepStrictEqual([done.state, done.result.rewritten, done.result.contextUsed, typeof done.result.score.before, typeof done.result.score.after], ['done', 'better: write a post', ['Voice'], 'number', 'number']);
    assert.deepStrictEqual([w.history(), w.store.promptDb.history[0].owner, w.balance()], [['better: write a post'], 'user_1', 95]);
    assert.strictEqual((await w.send('CLOSE_UPGRADE', { id, forAccount: 'user_1' })).ok, true);
    assert.deepStrictEqual([w.all(), w.history().length], [[], 1]);
  },
  async 'bad input and another account start nothing'() {
    const w = work();
    assert.deepStrictEqual([(await w.start({ text: '  ' })).code, (await w.start({ text: 'x'.repeat(10001) })).code, (await w.start({}, 'user_2')).code, (await w.start({}, null)).code], ['EMPTY', 'TOO_LONG', 'ACCOUNT_CHANGED', 'ACCOUNT_CHANGED']);
    assert.deepStrictEqual([w.all(), w.posts()], [[], []]);
    const id = (await w.start()).id; await settle();
    for (const type of ['LEAVE_UPGRADE', 'CLOSE_UPGRADE']) assert.strictEqual((await w.send(type, { id, forAccount: 'user_2' })).code, 'ACCOUNT_CHANGED');
    assert.strictEqual((await w.send('START_UPGRADE', { ...CHOICES, forAccount: 'user_1' }, { tab: { id: 5 }, url: 'https://claude.ai/' })).ok, false);
  },
  async '[R] what is chosen after the start changes neither the request nor what is stored'() {
    const token = gate(); const w = work(); w.server.running = token.wait;
    const { id } = await w.start(); const before = plain(w.one()); await settle();
    await w.local.set({ selectedOptimizeMode: 'max', currentProjectId: null, projects: [], settings: { lowTokenEnabled: true, noFluff: false } });
    await w.send('CONTEXT_CLEAR'); await settle();
    assert.deepStrictEqual({ ...plain(w.one()), state: 'ready' }, { ...before, state: 'ready' });
    assert.deepStrictEqual([w.posts().length, w.posts()[0].body.mode, w.posts()[0].body.contextBlocks.length, w.posts()[0].body.lowTokenEnabled], [1, 'advanced', 1, false]);
    token.release(); await settle();
    assert.deepStrictEqual([w.one().id, w.one().result.contextUsed], [id, ['Voice']]);
  },
  async '[R] left before it is sent: no request, and it is gone'() {
    const g = gate(); // the token has to be renewed first, which takes time
    const old = expired({ sub: 'user_1' });
    const w = work({ store: { authSession: { ...as('user_1'), token: old } }, refresh: { userId: 'user_1', sessionId: 's', apiBase: PROD, refreshToken: 'r' } });
    w.server.before = (call) => (call.url.endsWith('/token') ? g.wait() : null);
    const { id } = await w.start(); await settle();
    assert.strictEqual(w.one().state, 'ready');
    assert.deepStrictEqual(plain(await w.send('LEAVE_UPGRADE', { id, forAccount: 'user_1' })), { ok: true, sent: false, cost: 5 });
    g.release(); await settle();
    assert.deepStrictEqual([w.all(), w.posts(), w.history(), w.server.charges], [[], [], [], []]);
  },
  async '[R] left after it is sent: the result goes to History, and nothing else happens'() {
    for (const [mode, cost] of Object.entries(COST)) {
      const g = gate(); const w = work(); w.server.running = g.wait;
      const { id } = await w.start({ mode }); await settle();
      assert.deepStrictEqual(plain(await w.send('LEAVE_UPGRADE', { id, forAccount: 'user_1' })), { ok: true, sent: true, cost });
      assert.strictEqual(w.one().left, true);
      g.release(); await settle();
      assert.deepStrictEqual([w.all(), w.history(), w.balance(), w.opened, w.moved], [[], ['better: write a post'], 100 - cost, [], []]);
    }
  },
  async "[R] another account signs in meanwhile: the result waits for its own, whose History gets it once"() {
    const g = gate(); const w = work(); w.server.running = g.wait;
    await w.start(); await settle();
    await w.signIn('user_2'); g.release(); await settle();
    assert.deepStrictEqual([w.history(), w.balance(), w.one().owner, w.one().state], [[], 50, 'user_1', 'done']);
    assert(!JSON.stringify(await w.send('GET_DATABASE')).includes('better'));
    await w.signIn('user_1'); await settle();
    assert.deepStrictEqual([w.history(), w.all()], [['better: write a post'], []]);
    await w.signIn('user_2'); await w.signIn('user_1'); await settle();
    assert.strictEqual(w.history().filter((t) => t === 'better: write a post').length <= 1, true);
  },
  async 'the account changes before it is sent: nothing is sent for either'() {
    const g = gate(); const old = expired({ sub: 'user_1' });
    const w = work({ store: { authSession: { ...as('user_1'), token: old } }, refresh: { userId: 'user_1', sessionId: 's', apiBase: PROD, refreshToken: 'r' } });
    w.server.before = (call) => (call.url.endsWith('/token') ? g.wait() : null);
    await w.start(); await settle(); await w.signIn('user_2'); g.release(); await settle();
    assert.deepStrictEqual([w.posts(), w.history()], [[], []]);
  },
  async 'the same upgrade started again while it runs is the same one; another runs beside it'() {
    const g = gate(); const w = work(); w.server.running = g.wait;
    const { id } = await w.start(); await settle();
    await w.send('LEAVE_UPGRADE', { id, forAccount: 'user_1' });
    assert.strictEqual((await w.start()).id, id);
    assert.deepStrictEqual([w.one().left, w.posts().length], [false, 1]);
    const other = await w.start({ mode: 'quick' }); await settle();
    assert.notStrictEqual(other.id, id); assert.strictEqual(w.all().length, 2);
    g.release(); await settle();
    assert.deepStrictEqual([w.server.charges, w.all().map((u) => u.state)], [[5, 1], ['done', 'done']]);
    assert.notStrictEqual((await w.start()).id, id); // finished: a new one
  },
  async '[R] the worker stops while it runs: the server is asked, and nothing is paid twice'() {
    const g = gate(); let w = work(); w.server.running = g.wait;
    const { id } = await w.start(); await settle();
    w = w.restart(); await settle();
    assert.deepStrictEqual([w.one().state, w.posts().length, w.asks().length], ['sent', 0, 1]);
    await w.wait(4100); assert.strictEqual(w.asks().length, 3); // every 2 seconds
    g.release(); await w.wait(2100);
    assert.deepStrictEqual([w.one().id, w.one().state, w.one().result.rewritten, w.posts().length, w.server.charges, w.history().length], [id, 'done', 'better: write a post', 0, [5], 1]);
    const asked = w.asks().length; await w.wait(10000); assert.strictEqual(w.asks().length, asked);
  },
  async 'a request that never ends is given up after 60 seconds'() {
    let w = work(); w.server.running = () => new Promise(() => {});
    await w.start(); await settle(); w = w.restart(); await w.wait(50000);
    assert.strictEqual(w.one().state, 'sent');
    await w.wait(13000); const asked = w.asks().length;
    assert.strictEqual(w.one().state, 'lost'); assert(asked <= 32, asked);
    await w.wait(10000); assert.strictEqual(w.asks().length, asked);
  },
  async '[R] the server never got it: sent again under the same ID while the user waits, otherwise lost'() {
    for (const left of [false, true]) {
      let w = work(); const { id } = await w.start(); await settle();
      Object.assign(w.store.upgrades[0], { state: 'sent', left }); delete w.store.upgrades[0].result; delete w.store.upgrades[0].saved; w.store.promptDb.history = [];
      w.server.requests.clear(); w.server.charges.length = 0;
      w = w.restart(); await settle(); await w.wait(100);
      assert.deepStrictEqual([w.posts().map((p) => p.id), w.server.charges, w.one()?.state, w.history().length], left ? [[], [], 'lost', 0] : [[id], [5], 'done', 1]);
    }
  },
  async 'a server without the new answer: sent again under the same ID when it is recent and the user waits'() {
    for (const [left, minutes, state] of [[false, 1, 'done'], [true, 1, 'lost'], [false, 11, 'lost']]) {
      const server = makeServer({ status: false });
      let w = work({ server }); w.server.after = () => new Promise(() => {}); // the answer never arrives
      const { id } = await w.start(); await settle(); w.server.after = null;
      if (left) await w.send('LEAVE_UPGRADE', { id, forAccount: 'user_1' });
      w.store.upgrades[0].startedAt -= minutes * 60000;
      w = w.restart(); await settle(); await w.wait(100);
      assert.deepStrictEqual([w.one().state, server.charges, w.posts().length], [state, [5], state === 'done' ? 1 : 0], `${left} ${minutes}`);
    }
  },
  async 'an old one the server never got is not sent and paid for much later'() {
    let w = work(); await w.start(); await settle();
    Object.assign(w.store.upgrades[0], { state: 'sent', startedAt: w.now() - 11 * 60000 }); w.server.requests.clear();
    w = w.restart(); await settle(); await w.wait(100);
    assert.deepStrictEqual([w.one().state, w.posts().length], ['lost', 0]);
  },
  async 'the connection breaks after sending: the result is fetched, not paid for again'() {
    const w = work(); w.server.after = () => { w.server.after = null; throw new Error('connection lost'); };
    await w.start(); await settle(); await w.wait(2100);
    assert.deepStrictEqual([w.one().state, w.one().result.rewritten, w.server.charges, w.posts().length], ['done', 'better: write a post', [5], 1]);
  },
  async 'no connection at all: it stays open for a minute, and Try again asks for the same one'() {
    const w = work(); let offline = false;
    w.server.before = () => { if (offline) throw new Error('offline'); }; w.server.after = () => { offline = true; throw new Error('offline'); };
    const { id } = await w.start(); await settle(); await w.wait(30000);
    assert.strictEqual(w.one().state, 'sent');
    await w.wait(35000); assert.strictEqual(w.one().state, 'lost');
    offline = false; w.server.after = null;
    assert.strictEqual((await w.start()).id, id); await settle();
    assert.deepStrictEqual([w.one().state, w.server.charges, w.all().length], ['done', [5], 1]);
  },
  async 'a result the server has cleared is lost, and Try again is a new upgrade'() {
    let w = work(); w.server.after = () => new Promise(() => {});
    const { id } = await w.start(); await settle(); w.server.after = null;
    for (const r of w.server.requests.values()) delete r.result;
    w = w.restart(); await settle(); await w.wait(100);
    assert.deepStrictEqual([w.one().state, w.balance()], ['lost', 95]);
    const again = await w.start(); await settle();
    assert.notStrictEqual(again.id, id); assert.deepStrictEqual([w.all().length, w.one().state], [1, 'done']);
  },
  async 'one that was never sent starts over, unless it is old'() {
    for (const minutes of [1, 11]) {
      let w = work(); await w.start(); await settle();
      Object.assign(w.store.upgrades[0], { state: 'ready', startedAt: w.now() - minutes * 60000 }); delete w.store.upgrades[0].result;
      w.server.requests.clear(); w.server.charges.length = 0;
      w = w.restart(); await settle(); await w.wait(100);
      assert.deepStrictEqual([w.one().state, w.server.charges], minutes < 10 ? ['done', [5]] : ['failed', []]);
    }
  },
  async 'an ended session is renewed once, with the same ID; otherwise it asks to sign in and keeps the text'() {
    const old = jwt({ sub: 'user_1' }); const fresh = jwt({ sub: 'user_1' });
    for (const renews of [true, false]) {
      const server = makeServer(); const inner = server.server; server.refused.add(`Bearer ${old}`);
      server.server = (call) => (renews && call.url.endsWith('/token') ? { status: 200, body: { token: fresh } } : inner(call));
      const w = work({ server, store: { authSession: { ...as('user_1'), token: old } }, refresh: { userId: 'user_1', sessionId: 's', apiBase: PROD, refreshToken: 'r' } });
      const { id } = await w.start(); await settle();
      if (renews) assert.deepStrictEqual([w.posts().map((p) => p.id), w.one().state, server.charges], [[id, id], 'done', [5]]);
      else assert.deepStrictEqual([w.one().state, w.one().error.code, w.one().text, w.store.authExpired, server.charges], ['failed', 'SIGNED_OUT', 'write a post', true, []]);
    }
    const out = work({ who: null }); await out.start(); await settle();
    assert.deepStrictEqual([out.one().state, out.one().error.code, out.posts()], ['failed', 'SIGNED_OUT', []]);
  },
  async 'a refusal is kept with its message, and is never a basic rewrite'() {
    for (const [status, code] of [[402, 'INSUFFICIENT_CREDITS'], [403, 'TIER_LOCKED'], [413, 'PROMPT_TOO_LONG'], [429, 'TOO_MANY_ACTIVE'], [500, 'OPT_INTERNAL_ERROR'], [503, 'DB_ERROR']]) {
      const w = work(); w.server.answer = () => ({ status, body: { code, message: `Because ${status}` } }); w.server.balance.user_1 = 3;
      await w.start(); await settle();
      assert.deepStrictEqual([w.one().state, plain(w.one().error), w.one().result, w.history(), w.balance()], ['failed', { code, message: `Because ${status}`, status }, undefined, [], 3], status);
    }
    const w = work(); w.server.answer = () => ({ status: 502, body: null }); await w.start(); await settle();
    assert.deepStrictEqual([w.one().state, w.one().error.code, w.one().error.message.length > 10], ['failed', 'HTTP_502', true]);
  },
  async 'a basic rewrite is made on the device: free, done at once, no server'() {
    for (const who of ['user_1', null]) {
      const w = work({ who }); await w.start({ basic: true }); await settle();
      assert.deepStrictEqual([w.one().state, w.one().cost, w.one().owner, w.one().result.rewritten.length > 0, w.posts(), w.history().length], ['done', 0, who, true, [], 1]);
    }
    const off = work({ store: { settings: { openrouterEnabled: false } } }); await off.start(); await settle();
    assert.deepStrictEqual([off.one().basic, off.one().cost, off.posts()], [true, 0, []]); // AI optimization is off in the settings
  },
  async 'two that end in the other order leave the number the server has'() {
    const first = gate(); const second = gate(); const w = work();
    w.server.after = (call) => (call.body.mode === 'max' ? first : second).wait();
    await w.start({ mode: 'max' }); await settle(); await w.start({ mode: 'quick' }); await settle();
    second.release(); await settle(); first.release(); await settle();
    assert.deepStrictEqual([w.server.balance.user_1, w.balance()], [89, 89]);
  },
  async 'a quick change is sent like the chat sends it, and History keeps the message it began with'() {
    const w = work(); const text = 'Better text.\n\n[Refinement Directive: Make this prompt shorter. Keep every requirement.]';
    await w.start({ text, original: 'write a post', change: 'short' }); await settle();
    assert.strictEqual(w.posts()[0].body.text, text);
    assert.deepStrictEqual([w.one().original, w.one().change, w.store.promptDb.history[0].originalText], ['write a post', 'short', 'write a post']);
    assert.strictEqual(w.one().result.score.before, w.store.promptDb.history[0].scoreBefore);
    const plainOne = work(); await plainOne.start(); await settle();
    assert.deepStrictEqual([plainOne.one().result.score.before, plainOne.one().original], [w.one().result.score.before, null]);
  },
  async 'a quick change of a basic rewrite changes only that, on the device'() {
    const w = work({ who: null });
    for (const [change, expected] of [['steps', 'Better text.\n\nWork through it step by step.'], ['format', 'Better text.\n\nAnswer with a short heading for each part, then three main points.'], ['expert', 'Act as an expert in this field.\n\nBetter text.']]) {
      await w.start({ basic: true, text: 'Better text.\n\n[Refinement Directive: Anything here.]', original: 'write a post', change }); await settle();
      const done = w.all().find((u) => u.change === change);
      assert.strictEqual(done.result.rewritten, expected);
    }
    assert.deepStrictEqual(w.posts(), []);
  },
  async 'finished ones nobody closes go away after a day, those of an absent account after 30'() {
    const day = 864e5; let w = work(); await w.start(); await settle();
    w.store.upgrades[0].startedAt -= day + 1000; w = w.restart(); await settle();
    assert.deepStrictEqual([w.all(), w.history().length], [[], 1]);
    await w.start({ text: 'two' }); await settle(); Object.assign(w.store.upgrades[0], { owner: 'user_2', startedAt: w.now() - 29 * day });
    w = w.restart(); await settle(); assert.strictEqual(w.all().length, 1);
    w.store.upgrades[0].startedAt -= 2 * day; w = w.restart(); await settle(); assert.deepStrictEqual(w.all(), []);
  },
  async 'our pages open in a new tab, and Get Ultra names the plan'() {
    const w = work(); for (const type of ['HISTORY', 'LIBRARY', 'ACCOUNT', 'BILLING', 'PRIVACY', 'UPGRADE']) await w.send(`OPEN_${type}`);
    for (const tier of ['max', 'x&y=1']) await w.send('OPEN_UPGRADE', { tier });
    assert.deepStrictEqual(w.opened, ['dashboard/history', 'dashboard/library', 'dashboard/settings', 'dashboard/billing', 'privacy', 'upgrade', 'upgrade?tier=max', 'upgrade'].map((p) => `${PROD}/${p}`));
  },
  async 'signing out while one runs says so and keeps it; signing out anyway drops it'() {
    const g = gate(); const w = work(); w.server.running = g.wait; await w.start(); await settle();
    assert.strictEqual((await w.send('SIGN_OUT', { discard: false })).code, 'UNSAVED');
    assert.strictEqual(w.one().state, 'sent');
    assert.strictEqual((await w.send('SIGN_OUT', { discard: true })).ok, true); g.release(); await settle();
    assert.deepStrictEqual([w.all(), w.history(), w.store.authSession], [[], [], undefined]);
  }
};

(async () => {
  let failed = 0; let passed = 0;
  await Promise.all(Object.entries(tests).filter(([n]) => n.includes(process.argv[2] || '')).map(async ([name, run]) => {
    try { await Promise.race([run(), new Promise((_, no) => setTimeout(() => no(new Error('took too long')), 20000))]); passed += 1; console.log('PASS ', name); }
    catch (e) { failed += 1; console.error('FAIL ', name, '\n     ', e.stack.split('\n').filter((l) => !l.includes('node:')).slice(0, 22).join('\n      ')); }
  }));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
