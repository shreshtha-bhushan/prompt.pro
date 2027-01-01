/**
 * Signing in from the panel (background/sign-in.js), and what happens to the things on the device, in the real service worker.
 *   node scripts/test-sign-in.js [part of a name]
 */
const assert = require('assert');
const { boot, tick, jwt, expired, PROD } = require('./lib/boot-worker');
const { cloud, session, uuid } = require('./lib/fake-cloud');

const MINUTE = 60 * 1000;
const LOCAL = 'http://localhost:3000';
const LOCAL_SITE = { origin: LOCAL, url: `${LOCAL}/dashboard`, tab: { id: 1002 } };
const SITE = { origin: PROD, url: `${PROD}/dashboard`, tab: { id: 1001 } };
/** A session that outlives the minutes the tests skip */
const as = (id) => session(id, jwt({ sub: id, exp: Math.floor(Date.now() / 1000) + 1e7 }));
const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
const upgrade = (id, owner = null) => ({ id, text: `text ${id}`, originalText: `was ${id}`, score: 80, scoreBefore: 30, timestamp: 1, owner });
const prompt = (id, owner = null) => ({ id, title: `Title ${id}`, text: `text ${id}`, tags: [], owner });
const lists = (db = {}) => ({ historyLimit: 50, history: [], library: [], contextBlocks: [], ...db });

function work({ store = {}, server = cloud(), refresh, old = null, tabs, storeBuild } = {}) {
  const b = boot({ clock: true, ahead: old ? old.now() - Date.now() : 0, store: old?.store ?? store, server: (call) => server.server(call), refresh, tabs, storeBuild });
  return {
    ...b, server,
    start: (more = {}) => b.send('START_SIGN_IN', { windowId: 3, backTo: 5, ...more }, { url: 'chrome-extension://ext/panel/dist/index.html' }),
    cancel: () => b.send('CANCEL_SIGN_IN', {}, { url: 'chrome-extension://ext/panel/dist/index.html' }),
    website: async (id, more = {}, from = SITE) => { const { token, user } = as(id); const res = await b.send('SYNC_CLERK_TOKEN', { token, user, ...more }, from); await settle(); return res; },
    sync: async () => { const res = await b.send('SYNC_ACCOUNT'); await settle(); return res; },
    restart: () => { b.stop(); return work({ server, old: { store: b.store, now: b.now } }); },
    /** Requests to our server, without the anonymous usage numbers */
    asked: () => b.calls.filter((c) => !c.url.includes('/ingest'))
  };
}

const tests = {
  async 'START_SIGN_IN opens the dashboard and stores who waits'() {
    const w = work(); const res = await w.start();
    assert.deepStrictEqual([res.ok, w.opened], [true, [`${PROD}/dashboard`]]);
    const { startedAt, ...rest } = w.store.signIn;
    assert.deepStrictEqual(rest, { state: 'waiting', tabId: 1001, windowId: 3, backTo: 5 });
    assert.ok(Math.abs(startedAt - w.now()) < 5000);
    assert.deepStrictEqual(w.asked(), []);
  },
  async 'a web page or a chat page cannot start or cancel it'() {
    const w = work();
    const res = await w.send('START_SIGN_IN', { windowId: 1 }, { url: 'https://chatgpt.com/', tab: { id: 5 } });
    assert.deepStrictEqual([res?.ok, w.opened, w.store.signIn], [false, [], undefined]);
  },
  async 'a sign-in is counted once, not again for every new token, and without the email address'() {
    const w = work(); const at = (id, n) => ({ token: jwt({ sub: id, exp: Math.floor(Date.now() / 1000) + 1e7 + n }) });
    const seen = () => w.events.filter((e) => e.event === 'extension_authenticated').map((e) => e.distinct_id);
    for (const n of [1, 2, 3]) await w.website('user_1', at('user_1', n));
    assert.deepStrictEqual(seen(), ['user_1']);
    await w.website('user_2', at('user_2', 1)); assert.deepStrictEqual(seen(), ['user_1', 'user_2']);
    assert.ok(!JSON.stringify(w.events).includes('@'));
  },
  async 'success: the account is there, nothing waits any more, and the tab stays open'() {
    const w = work(); await w.start(); await w.website('user_1');
    assert.deepStrictEqual([w.store.authSession.user.id, w.store.signIn, w.closed], ['user_1', undefined, []]);
  },
  async 'only a new token of the account that is signed in already is success too, when its session had ended'() {
    const w = work({ store: { authSession: session('user_1', expired('user_1')), authExpired: true, promptDb: lists() } });
    await w.start(); await w.website('user_1');
    assert.deepStrictEqual([w.store.authExpired, w.store.signIn], [false, undefined]);
  },
  async '[R] cancelling, or closing the website tab, leaves everything as it was'() {
    for (const end of [(w) => w.cancel(), (w) => w.tabCloses(1001)]) {
      const w = work({ store: { skipLogin: true, promptDb: lists({ history: [upgrade('a')] }) } });
      await settle(); const before = structuredClone(w.store);
      await w.start(); await end(w); await settle();
      assert.deepStrictEqual(w.store, before);
    }
  },
  async 'closing another tab changes nothing'() {
    const w = work(); await w.start(); w.tabCloses(77); await settle(); assert.strictEqual(w.store.signIn.state, 'waiting');
  },
  async 'trying again waits for the new tab; the old one can be closed'() {
    const w = work(); await w.start(); await w.start(); w.tabCloses(1001); await settle();
    assert.deepStrictEqual([w.store.signIn.state, w.store.signIn.tabId], ['waiting', 1002]);
    w.tabCloses(1002); await settle(); assert.strictEqual(w.store.signIn, undefined);
  },
  async '[R] after 10 minutes it is late'() {
    const w = work(); await w.start(); await w.wait(9 * MINUTE); assert.strictEqual(w.store.signIn.state, 'waiting');
    await w.wait(1.1 * MINUTE); assert.strictEqual(w.store.signIn.state, 'late');
    w.tabCloses(1001); await settle(); assert.strictEqual(w.store.signIn.state, 'late'); // still says why
  },
  async '[R] late too when the worker was stopped meanwhile'() {
    let w = work(); await w.start(); await settle(); w.store.signIn.startedAt -= 11 * MINUTE; w = w.restart(); await settle();
    assert.strictEqual(w.store.signIn.state, 'late');
    w = work(); await w.start(); await w.wait(6 * MINUTE); w = w.restart(); await w.wait(4.5 * MINUTE);
    assert.strictEqual(w.store.signIn.state, 'late');
  },
  async 'the website signs in after Cancel, and after 10 minutes: it counts'() {
    for (const before of [(w) => w.cancel(), (w) => w.wait(11 * MINUTE)]) {
      const w = work(); await w.start(); await before(w); await w.website('user_1');
      assert.deepStrictEqual([w.store.authSession.user.id, w.store.signIn], ['user_1', undefined]);
    }
  },
  async '[R] the session ends: items stay, and signing in again as the same account sends what waited'() {
    const w = work({ store: {
      authSession: session('user_1', expired('user_1')), lastUserId: 'user_1', contextMeta: { ownerId: 'user_1', checkedAt: 1, failed: false },
      promptDb: lists({ history: [upgrade('a', 'user_1')], library: [prompt('b', 'user_1')] })
    } });
    assert.strictEqual((await w.sync()).ok, false);
    assert.deepStrictEqual([w.store.authExpired, w.store.promptDb.history.length, w.store.promptDb.library.length], [true, 1, 1]);
    await w.start(); await w.website('user_1'); await w.sync();
    const mine = w.server.of('user_1');
    assert.deepStrictEqual([mine.history.map((h) => h.text), mine.library.map((l) => l.text)], [['text a'], ['text b']]);
  },
  async 'what a guest made goes to the first account once, and to no other'() {
    const w = work({ store: { skipLogin: true, promptDb: lists({
      history: ['a', 'b', 'c'].map((id) => upgrade(id)), library: [prompt('p')] }) } });
    for (const n of [1, 2]) await w.send('CONTEXT_SAVE_BLOCK', { id: uuid(n), title: `Note ${n}`, content: `Fact ${n}`, projectId: null, active: true, forAccount: null });
    await w.start(); await w.website('user_1'); await w.sync(); await w.sync(); await settle();
    const first = w.server.of('user_1');
    assert.deepStrictEqual([first.history.length, first.library.length, first.blocks.length], [3, 1, 2]);
    await w.website('user_2'); await w.sync();
    const second = w.server.of('user_2');
    assert.deepStrictEqual([second.history ?? [], second.library ?? [], second.blocks], [[], [], []]);
    assert.deepStrictEqual([w.store.promptDb.history, w.store.promptDb.library, w.store.promptDb.contextBlocks], [[], [], []]);
  },
  async '[R] account B signs in over A: nothing of A in its lists or requests, and what A had pending waits'() {
    const SECRET = 'only for A';
    const pending = [{ key: 'd', owner: 'user_a', kind: 'prompt', items: [{ id: uuid(9), title: SECRET, text: SECRET }], removed: [], dueAt: Date.now(), tries: 0, state: 'waiting' }];
    const running = [{ id: 'u', owner: 'user_a', state: 'ready', text: SECRET, startedAt: Date.now(), mode: 'quick', body: { text: SECRET }, tabId: 1 }];
    const w = work({ store: {
      authSession: session('user_a', expired('user_a')), authExpired: true, lastUserId: 'user_a', contextMeta: { ownerId: 'user_a', checkedAt: 1, failed: false },
      promptDb: lists({ history: [{ ...upgrade('a', 'user_a'), text: SECRET }], library: [{ ...prompt('b', 'user_a'), text: SECRET }], contextBlocks: [{ id: uuid(1), title: SECRET, content: SECRET, projectId: null, active: true }] }),
      projects: [{ id: uuid(2), name: SECRET }], pendingDeletes: pending, upgrades: running
    } });
    await w.start(); await w.website('user_b'); await w.sync(); await settle();
    const seen = JSON.stringify([w.store.promptDb, w.store.projects]);
    assert.ok(!seen.includes(SECRET), seen);
    const token = as('user_b').token;
    for (const call of w.asked().filter((c) => c.auth === `Bearer ${token}`)) assert.ok(!JSON.stringify(call.body).includes(SECRET), call.url);
    assert.deepStrictEqual([w.store.pendingDeletes.length, w.store.upgrades.length], [1, 1]);
  },
  async '[R] what an account had not sent waits for it, also when another one signs in and out meanwhile'() {
    const note = { id: uuid(1), title: 'Voice', content: 'Warm', projectId: null, active: true, pending: true };
    const mine = { history: [upgrade('a', 'user_1'), { ...upgrade('sent', 'user_1'), synced: true }], library: [prompt('b', 'user_1')], contextBlocks: [note] };
    for (const signedOutFirst of [true, false]) {
      const w = work({ store: { authSession: as('user_1'), lastUserId: 'user_1', contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false }, promptDb: lists(mine) } });
      w.server.hook = (call) => (call.auth === `Bearer ${w.store.authSession?.token}` && w.store.authSession.user.id === 'user_1' && !back ? { status: 503, body: {} } : null); let back = false;
      if (signedOutFirst) { await w.send('CLEAR_AUTH_SESSION', {}, SITE); await settle(); }
      await w.website('user_2'); await w.sync();
      assert.deepStrictEqual([w.store.promptDb.history, w.store.promptDb.library, w.store.promptDb.contextBlocks], [[], [], []]);
      await w.send('SIGN_OUT', {}, { url: 'chrome-extension://ext/panel/dist/index.html' }); await settle();
      back = true; await w.wait(6000); await w.website('user_1'); await w.sync();
      const [a, b] = [w.server.of('user_1'), w.server.of('user_2')];
      assert.deepStrictEqual([a.history.map((h) => h.text), a.library.map((l) => l.text), a.blocks.map((n) => n.title)], [['text a'], ['text b'], ['Voice']], `signed out first: ${signedOutFirst}`);
      assert.deepStrictEqual([b.history ?? [], b.library ?? [], b.blocks], [[], [], []]);
    }
  },
  async 'it waits 30 days, and goes when that account signs out in the panel'() {
    const store = () => ({ authSession: as('user_1'), lastUserId: 'user_1', contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false }, promptDb: lists({ history: [upgrade('a', 'user_1')] }) });
    const w = work({ store: store() }); await w.website('user_2');
    assert.ok(JSON.stringify(w.store.parkedAccounts).includes('text a'));
    await w.wait(31 * 24 * 60 * MINUTE); await w.sync();
    assert.ok(!JSON.stringify(w.store).includes('text a'));
    const out = work({ store: store() }); await out.send('SIGN_OUT', { discard: true }, { url: 'chrome-extension://ext/panel/dist/index.html' }); await settle();
    assert.ok(!JSON.stringify(out.store).includes('text a'));
  },
  async 'notes that an older version put aside come back too'() {
    const note = { id: uuid(1), title: 'Voice', content: 'Warm', projectId: null, active: true, pending: true };
    const w = work({ store: { contextMeta: { ownerId: null, checkedAt: 0, failed: false }, promptDb: lists(), parkedContext: { ownerId: 'user_1', blocks: [note] } } });
    await w.website('user_1'); await w.sync();
    assert.deepStrictEqual([w.server.of('user_1').blocks.map((n) => n.title), w.store.parkedContext ?? null], [['Voice'], null]);
  },
  async 'one that is too long for the account stays here, and the rest is sent'() {
    const long = { ...upgrade('long', 'user_1'), text: 'x'.repeat(10001) }; const words = { ...prompt('long', 'user_1'), text: 'y'.repeat(20001) };
    const w = work({ store: { authSession: as('user_1'), lastUserId: 'user_1', contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false }, promptDb: lists({ history: [long, { ...upgrade('a', 'user_1'), originalText: 'z'.repeat(10001) }], library: [words, prompt('b', 'user_1')] }) } });
    assert.strictEqual((await w.sync()).ok, true); const mine = w.server.of('user_1');
    assert.deepStrictEqual([mine.history.map((h) => h.text), mine.library.map((l) => l.text), w.store.syncStatus.state], [['text a'], ['text b'], 'synced']);
    assert.deepStrictEqual([w.store.promptDb.history.length, w.store.promptDb.library.length, w.store.promptDb.history.find((h) => h.id === 'long').synced], [2, 2, undefined]);
    assert.strictEqual((await w.send('SIGN_OUT', {}, { url: 'chrome-extension://ext/panel/dist/index.html' })).code, 'UNSAVED'); // it would be lost
    const res = await w.send('SAVE_PROMPT', { title: 'Long', text: 'x'.repeat(20001), forAccount: 'user_1' }, { url: 'chrome-extension://ext/panel/dist/index.html' });
    assert.deepStrictEqual([res.ok, res.code, w.store.promptDb.library.length], [false, 'TOO_LONG', 2]);
  },
  async 'signing out on the website also ends "session ended"'() {
    const w = work({ store: { authSession: session('user_1', expired('user_1')), authExpired: true, promptDb: lists() } });
    await w.send('CLEAR_AUTH_SESSION', {}, SITE); await settle();
    assert.deepStrictEqual([w.store.authSession, w.store.authExpired ?? false], [undefined, false]);
  },
  async 'a plan that could not be read is not made up'() {
    const w = work({ store: { authSession: as('user_1'), promptDb: lists() } }); w.server.hook = () => ({ status: 500, body: {} });
    await w.send('REFRESH_ENTITLEMENT'); await settle();
    assert.strictEqual(w.store.entitlementSnapshot, undefined);
  },
  async 'the website signs out: what the account had not sent waits for it'() {
    const note = { id: uuid(1), title: 'Voice', content: 'Warm', projectId: null, active: true, unsaved: true };
    const w = work({ store: { authSession: as('user_1'), lastUserId: 'user_1', contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false }, promptDb: lists({ history: [upgrade('a', 'user_1')], contextBlocks: [note] }) } });
    await w.send('CLEAR_AUTH_SESSION', {}, SITE); await settle();
    assert.deepStrictEqual([w.store.authSession, w.store.promptDb.history.map((h) => h.owner)], [undefined, ['user_1']]);
    await w.website('user_1'); await w.sync();
    assert.deepStrictEqual(w.server.of('user_1').history.map((h) => h.text), ['text a']);
  },
  async 'two websites are open with an account each: the extension stays with the one it has'() {
    for (const [mine, other] of [[SITE, LOCAL_SITE], [LOCAL_SITE, SITE]]) {
      const w = work({ storeBuild: false }); await w.website('user_1', {}, mine);
      const seen = [];
      for (let i = 0; i < 3; i++) for (const [id, from] of [['user_2', other], ['user_1', mine]]) {
        await w.website(id, {}, from); seen.push(`${w.store.authSession.user.id} ${w.store.authSession.apiBase}`);
      }
      assert.deepStrictEqual([...new Set(seen)], [`user_1 ${mine.origin}`]);
      assert.strictEqual((await w.website('user_2', {}, other)).success, false);
    }
  },
  async 'signing out on the other website does not sign the extension out'() {
    const w = work({ storeBuild: false }); await w.website('user_1');
    await w.send('CLEAR_AUTH_SESSION', {}, LOCAL_SITE); await settle();
    assert.strictEqual(w.store.authSession?.user.id, 'user_1');
    await w.send('CLEAR_AUTH_SESSION', {}, SITE); await settle();
    assert.strictEqual(w.store.authSession, undefined);
  },
  async 'after signing out, the other website can sign in'() {
    const w = work({ storeBuild: false }); await w.website('user_1'); await w.send('CLEAR_AUTH_SESSION', {}, SITE); await settle();
    await w.website('user_2', {}, LOCAL_SITE);
    assert.deepStrictEqual([w.store.authSession.user.id, w.store.authSession.apiBase], ['user_2', LOCAL]);
  },
  async 'another account on the same website still replaces the one before'() {
    const w = work({ storeBuild: false }); await w.website('user_1'); await w.website('user_2');
    assert.strictEqual(w.store.authSession.user.id, 'user_2');
  },
  async 'when a session has ended, the live website can take over from a local one, never the other way round'() {
    for (const [mine, other, then] of [[SITE, LOCAL_SITE, 'user_1'], [LOCAL_SITE, SITE, 'user_2']]) {
      const w = work({ storeBuild: false, store: { authSession: { ...session('user_1', expired('user_1')), apiBase: mine.origin }, authExpired: true, promptDb: lists() } });
      await w.website('user_2', {}, other);
      assert.strictEqual(w.store.authSession.user.id, then);
    }
  },
  async 'an address with a token in it does nothing'() {
    const w = work(); const other = jwt({ sub: 'attacker', exp: Math.floor(Date.now() / 1000) + 3600 });
    for (const name of ['token', 'extensionToken']) w.tabShows(7, `${PROD}/?${name}=${other}`);
    await settle();
    assert.deepStrictEqual([w.store.authSession, w.asked()], [undefined, []]);
  },
  async 'without an account: a basic rewrite, notes, prompts and History ask the server nothing'() {
    const w = work({ store: { skipLogin: true, promptDb: lists(), firstUse: { welcomed: true, upgraded: false } } });
    const res = await w.send('START_UPGRADE', { tabId: 1, url: 'https://claude.ai/new', siteId: 'claude', projectId: null, projectName: '', blocks: [], text: 'write a post', strategy: 'enhance', tone: null, mode: 'quick', basic: true, forAccount: null });
    await w.send('SAVE_PROMPT', { title: 'A', text: 'B', forAccount: null });
    await w.send('CONTEXT_SAVE_BLOCK', { id: uuid(1), title: 'Voice', content: 'Warm', projectId: null, active: true, forAccount: null });
    await settle();
    assert.deepStrictEqual([res.ok, w.store.upgrades[0].state], [true, 'done']);
    assert.deepStrictEqual([w.store.promptDb.history.length, w.store.promptDb.library.length, w.store.promptDb.contextBlocks.length], [1, 1, 1]);
    assert.deepStrictEqual(w.asked(), []);
    assert.deepStrictEqual(w.store.firstUse, { welcomed: true, upgraded: true }); // and the first upgrade is remembered
  },
  async 'an upgrade from the button in the chat counts as the first one too'() {
    const w = work({ store: { firstUse: { welcomed: true, upgraded: false } } });
    await w.send('ADD_HISTORY', { text: 'a', originalText: 'b' }); await settle();
    assert.strictEqual(w.store.firstUse.upgraded, true);
  },
  async 'a new installation starts with the welcome; an update counts as welcomed'() {
    const fresh = work(); fresh.install(); await settle();
    assert.deepStrictEqual([fresh.store.firstUse, fresh.asked()], [{ welcomed: false, upgraded: false }, []]);
    const old = work({ store: { skipLogin: true } }); old.install('update'); await settle();
    assert.deepStrictEqual(old.store.firstUse, { welcomed: true, upgraded: true });
    const never = work({ store: {} }); never.install('update'); await settle();
    assert.strictEqual(never.store.firstUse.welcomed, false); // installed before, and never opened
  }
};

(async () => {
  let failed = 0; let passed = 0;
  await Promise.all(Object.entries(tests).filter(([n]) => n.includes(process.argv[2] || '')).map(async ([name, run]) => {
    try { await Promise.race([run(), new Promise((_, no) => setTimeout(() => no(new Error('took too long')), 20000))]); passed += 1; console.log('PASS ', name); }
    catch (e) { failed += 1; console.error('FAIL ', name, '\n     ', e.stack.split('\n').filter((l) => !l.includes('node:')).slice(0, 18).join('\n      ')); }
  }));
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
