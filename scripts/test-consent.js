/**
 * Nothing is sent before the user has read "What leaves your device" and gone on, and Autocomplete only for those who
 * turned it on. The Chrome Web Store asks for this. Runs the real service worker.
 *   node scripts/test-consent.js [part of a name]
 */
const assert = require('assert');
const { boot, tick, jwt, PROD } = require('./lib/boot-worker');
const { session } = require('./lib/fake-cloud');

const SITE = { origin: PROD, url: `${PROD}/dashboard`, tab: { id: 1001 } };
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };
const as = (id) => session(id, jwt({ sub: id, exp: Math.floor(Date.now() / 1000) + 1e7 }));
const NEW = { firstUse: { welcomed: false, upgraded: false } };
const DONE = { firstUse: { welcomed: true, upgraded: false } };
const ON = { settings: { autocompleteEnabled: true } };
const work = (store = {}) => {
  const w = boot({ store, server: async (call) => (call.url.endsWith('/api/autocomplete') ? { status: 200, body: { completion: 'for a small cafe' } } : call.url.endsWith('/api/upgrade') ? { status: 200, body: { success: true, rewritten: 'Better', path: 'v4' } } : { status: 200, body: {} }) });
  return { ...w, to: (path) => w.calls.filter((c) => c.url.endsWith(path)), named: () => w.events.map((e) => e.event) };
};
const type = async (w) => ({ ...(await w.send('AUTOCOMPLETE_PREDICT', { text: 'Write a menu' })) });
const upgrade = (w) => w.send('UPGRADE_PROMPT', { text: 'write about coffee', siteId: 'chatgpt' });

const tests = {
  async 'a new installation: Autocomplete is off, and nothing is sent'() {
    const w = work(); w.install(); await settle();
    assert.strictEqual(w.store.settings.autocompleteEnabled, false);
    assert.deepStrictEqual([w.store.firstUse.welcomed, w.events, w.calls], [false, [], []]);
  },
  async 'Autocomplete sends a draft with the account\'s token once it is on'() {
    const w = work({ ...DONE, ...ON, authSession: as('user_1') });
    assert.deepStrictEqual(await type(w), { completion: 'for a small cafe' });
    const [call] = w.to('/api/autocomplete');
    assert.deepStrictEqual([call.body, call.auth], [{ text: 'Write a menu' }, `Bearer ${w.store.authSession.token}`]);
  },
  async 'Autocomplete sends nothing before the welcome, without an account, when off, or when nobody chose'() {
    for (const store of [
      { ...NEW, ...ON, authSession: as('user_1') }, { ...DONE, ...ON }, { ...DONE, authSession: as('user_1') },
      { ...DONE, settings: { autocompleteEnabled: false }, authSession: as('user_1') }
    ]) {
      const w = work(store);
      assert.deepStrictEqual([await type(w), w.to('/api/autocomplete')], [{ completion: null }, []]);
    }
  },
  async 'Upgrade before the welcome: rewritten on the device, with a word about what to do'() {
    const w = work({ ...NEW, authSession: as('user_1') });
    const res = await upgrade(w);
    assert.deepStrictEqual([w.to('/api/upgrade'), res.isLlmApi, !!res.rewritten], [[], false, true]);
    assert.match(res.contextNotice, /PromptPro icon/);
    await w.local.set(DONE);
    assert.strictEqual((await upgrade(w)).rewritten, 'Better');
  },
  async 'the install and the first sign-in are counted after the welcome, once'() {
    const w = work(); w.install(); await settle();
    const { token, user } = as('user_1');
    await w.send('SYNC_CLERK_TOKEN', { token, user }, SITE); await settle();
    assert.deepStrictEqual(w.events, []);
    await w.local.set({ firstUse: { welcomed: true, upgraded: false } }); await settle();
    await w.local.set({ firstUse: { welcomed: true, upgraded: true } }); await settle();
    assert.deepStrictEqual(w.named(), ['extension_installed', '$identify', 'extension_authenticated']);
  },
  async 'what was saved before the welcome goes to the account only after it'() {
    const note = { id: 'note', title: 'T', content: 'mine', projectId: null, pending: true };
    const saved = { id: 'h1', text: 'Better', originalText: 'mine', timestamp: 1 };
    const w = work({ ...NEW, authSession: as('user_1'), lastUserId: 'user_1', promptDb: { historyLimit: 50, history: [saved], library: [], contextBlocks: [{ ...note, id: '00000000-0000-4000-8000-000000000001' }] } });
    const sent = () => w.calls.filter((c) => c.url.includes('/api/extension/') && !c.url.endsWith('/token') && c.method === 'POST');
    await w.send('SYNC_ACCOUNT', {}, { url: 'chrome-extension://ext/panel/dist/index.html' }); await settle();
    const res = await w.send('SAVE_LIBRARY_ENTRY', { title: 'P', text: 'my prompt', tags: [], forAccount: 'user_1' }); await settle();
    assert.deepStrictEqual(sent(), [], JSON.stringify(res));
    await w.local.set(DONE); await settle(); await settle();
    assert.ok(sent().length > 0, 'nothing went up afterwards');
  },
  async 'usage analytics switched off in the welcome: never counted'() {
    const w = work(); w.install(); await settle();
    await w.local.set({ pp_analytics_opt_out: true }); await w.local.set(DONE); await settle();
    await upgrade(w); await settle();
    assert.deepStrictEqual(w.events, []);
  }
};

(async () => {
  let failed = 0;
  for (const [name, run] of Object.entries(tests).filter(([n]) => n.includes(process.argv[2] || ''))) {
    try { await run(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.stack).split('\n').slice(0, 6).join('\n      ')}`); }
  }
  process.exit(failed ? 1 : 0);
})();
