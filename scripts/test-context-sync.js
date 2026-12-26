/**
 * Projects and context blocks in the real service worker, against a fake browser and server.
 *   node scripts/test-context-sync.js
 */
const assert = require('assert');
const { boot, jwt, expired, tick, PROD } = require('./lib/boot-worker');

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const plain = (v) => JSON.parse(JSON.stringify(v));
const session = (id = 'user_1', token = jwt({ sub: id })) => ({ token, user: { id, email: `${id}@example.test` }, apiBase: PROD });

/** The context route's rules in memory. `hook(call)` may answer first, wait, or throw to be offline. */
function cloud(accounts = {}) {
  const c = { accounts, complete: true, hook: null };
  c.of = (id) => accounts[id] ??= { projects: [], blocks: [] };
  c.server = async (call) => {
    const answer = await c.hook?.(call);
    if (answer) return answer;
    if (!call.url.endsWith('/api/extension/context')) return { status: 401, body: {} };
    const claims = JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url'));
    if (claims.exp * 1000 < Date.now()) return { status: 401, body: {} };
    const mine = c.of(claims.sub); const a = call.body;
    if (!a) return { status: 200, body: { ...structuredClone(mine), complete: c.complete } };
    const put = (list, row) => { const i = list.findIndex((r) => r.id === row.id); if (i < 0) list.push({ createdAt: new Date().toISOString(), ...row }); else list[i] = { ...list[i], ...row }; };
    if (a.action === 'saveProject') {
      if (mine.projects.some((p) => p.id !== a.id && p.name.toLowerCase() === a.name.toLowerCase())) return { status: 409, body: { code: 'NAME_TAKEN' } };
      put(mine.projects, { id: a.id, name: a.name });
    }
    if (a.action === 'saveBlock') {
      if (a.projectId && !mine.projects.some((p) => p.id === a.projectId)) return { status: 409, body: { code: 'PROJECT_GONE' } };
      assert.match(a.id, UUID); assert(a.title && a.content);
      put(mine.blocks, { id: a.id, title: a.title, content: a.content, projectId: a.projectId });
    }
    if (a.action === 'deleteProject') { mine.projects = mine.projects.filter((p) => p.id !== a.id); mine.blocks = mine.blocks.filter((b) => b.projectId !== a.id); }
    if (a.action === 'deleteBlock') mine.blocks = mine.blocks.filter((b) => b.id !== a.id);
    return { status: 200, body: { success: true } };
  };
  return c;
}
const B = (n, title, projectId = null, more = {}) => ({ id: uuid(n), title, content: `${title} text`, projectId, createdAt: `2026-01-0${n % 9 + 1}T00:00:00Z`, ...more });
const db = (contextBlocks) => ({ history: [], library: [], historyLimit: 50, contextBlocks });
const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };

/** Starts signed in as user_1 unless `who` is null. */
function start({ accounts, blocks, who = 'user_1', ...store } = {}) {
  const c = cloud(accounts);
  const b = boot({ store: { ...(blocks ? { promptDb: db(blocks) } : {}), ...(who ? { authSession: session(who) } : {}), ...store }, server: c.server });
  const settle = async () => { for (let i = 0; i < 3; i++) await tick(); };
  return {
    ...b, cloud: c, settle,
    state: async () => plain((await b.send('GET_CONTEXT', {})).state),
    refresh: async () => { await b.send('GET_CONTEXT', { refresh: 'always' }); await settle(); return plain((await b.send('GET_CONTEXT', {})).state); },
    ticks: async () => Object.fromEntries((await b.send('GET_CONTEXT', {})).state.blocks.map((x) => [x.title, x.active])),
    signIn: async (id) => { await b.local.set({ authSession: session(id), authExpired: false }); await settle(); },
    signOut: async () => { await b.local.remove(['authSession']); await settle(); },
    writes: () => b.calls.filter((x) => x.url.endsWith('/context') && x.body).map((x) => x.body)
  };
}

const tests = {
  async 'the saved copy is answered at once, and the refresh arrives through storage'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(1, 'Voice', ACME.id)] } }, blocks: [] });
    const first = await s.send('GET_CONTEXT', { refresh: 'always' });
    assert.strictEqual(first.ok, true);
    assert.strictEqual(first.state.blocks.length, 0);
    await s.settle();
    const state = await s.state();
    assert.deepStrictEqual([state.projects[0].name, state.blocks[0].title, state.signedIn, state.refreshFailed], ['Acme Co', 'Voice', true, false]);
    assert.strictEqual(s.store.promptDb.contextBlocks[0].projectId, ACME.id);
  },
  async 'a stale refresh waits a minute, and none is made without asking'() {
    const s = start({ blocks: [] });
    const reads = () => s.calls.filter((c) => c.url.endsWith('/context')).length;
    await s.send('GET_CONTEXT', {}); await s.settle(); assert.strictEqual(reads(), 0);
    await s.send('GET_CONTEXT', { refresh: 'stale' }); await s.settle(); assert.strictEqual(reads(), 1);
    await s.send('GET_CONTEXT', { refresh: 'stale' }); await s.settle(); assert.strictEqual(reads(), 1);
    s.store.contextMeta.checkedAt -= 61000;
    await s.send('GET_CONTEXT', { refresh: 'stale' }); await s.settle(); assert.strictEqual(reads(), 2);
  },
  async 'ticks survive a refresh'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(1, 'Voice', ACME.id), B(2, 'Shared'), B(3, 'New here', ACME.id), B(4, 'New shared')] } },
      blocks: [{ ...B(1, 'Voice', ACME.id), active: false }, { ...B(2, 'Shared'), active: true }] });
    await s.refresh();
    assert.deepStrictEqual(await s.ticks(), { Voice: false, Shared: true, 'New here': true, 'New shared': false });
  },
  async 'a failed answer and an incomplete answer remove nothing'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(2, 'Kept')] } }, blocks: [{ ...B(1, 'Only here'), active: true }, B(2, 'Kept')] });
    s.cloud.hook = () => ({ status: 503, body: {} });
    let state = await s.refresh();
    assert.strictEqual(state.blocks.length, 2); assert.strictEqual(state.refreshFailed, true);
    s.cloud.hook = () => ({ status: 200, body: { success: true } }); // not the shape we expect
    state = await s.refresh();
    assert.strictEqual(state.blocks.length, 2); assert.strictEqual(state.refreshFailed, true);
    s.cloud.hook = null; s.cloud.complete = false;
    state = await s.refresh();
    assert.strictEqual(state.blocks.length, 2); assert.strictEqual(state.refreshFailed, false);
  },
  async 'a block deleted on the dashboard is gone after a complete refresh and is not uploaded again'() {
    const s = start({ blocks: [{ ...B(1, 'Deleted elsewhere'), active: true }] });
    assert.strictEqual((await s.refresh()).blocks.length, 0);
    assert.strictEqual(s.writes().length, 0);
  },
  async 'a tick changed while a refresh is on its way is kept'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'Voice')] } }, blocks: [{ ...B(1, 'Voice'), active: false }] });
    let release; const gate = new Promise((r) => { release = r; });
    s.cloud.hook = () => gate;
    await s.send('GET_CONTEXT', { refresh: 'always' }); await tick();
    const res = await s.send('CONTEXT_SET_ACTIVE', { id: uuid(1), active: true }); // answers without waiting for the network
    assert.strictEqual(res.ok, true);
    release(); await s.settle();
    assert.deepStrictEqual(await s.ticks(), { Voice: true });
  },
  async 'two saves at once both survive, also next to a history write'() {
    const s = start({ blocks: [] });
    await Promise.all([
      s.send('CONTEXT_SAVE_BLOCK', { title: 'One', content: '1', projectId: null }),
      s.send('ADD_HISTORY', { text: 'hello', score: 1 }),
      s.send('CONTEXT_SAVE_BLOCK', { title: 'Two', content: '2', projectId: null })
    ]);
    assert.deepStrictEqual((await s.state()).blocks.map((b) => b.title), ['One', 'Two']);
    assert.strictEqual(s.store.promptDb.history.length, 1);
    assert.strictEqual(s.cloud.of('user_1').blocks.length, 2);
  },
  async 'a save that fails stores nothing and answers OFFLINE'() {
    const s = start({ blocks: [{ ...B(1, 'Voice'), active: true }] });
    s.cloud.hook = () => { throw new Error('offline'); };
    for (const payload of [{ title: 'New', content: 'x', projectId: null }, { id: uuid(1), title: 'Edited', content: 'x', projectId: null }]) {
      const res = await s.send('CONTEXT_SAVE_BLOCK', payload);
      assert.deepStrictEqual([res.ok, res.code, res.message], [false, 'OFFLINE', "Couldn't save. Check your connection and try again."]);
    }
    assert.strictEqual((await s.send('CONTEXT_SAVE_PROJECT', { name: 'Acme' })).code, 'OFFLINE');
    assert.strictEqual((await s.send('CONTEXT_DELETE_BLOCK', { id: uuid(1) })).code, 'OFFLINE');
    const state = await s.state();
    assert.deepStrictEqual([state.blocks.map((b) => b.title), state.projects], [['Voice'], []]);
  },
  async 'projects can be created, renamed and deleted with their blocks'() {
    const s = start({ blocks: [] });
    const made = await s.send('CONTEXT_SAVE_PROJECT', { name: '  Acme Co ' });
    const id = made.state.projects[0].id;
    assert.deepStrictEqual([made.state.projects[0].name, made.state.currentProjectId], ['Acme Co', id]);
    const taken = await s.send('CONTEXT_SAVE_PROJECT', { name: 'acme co' });
    assert.deepStrictEqual([taken.code, taken.message], ['NAME_TAKEN', 'You already have a project called acme co.']);
    assert.strictEqual((await s.send('CONTEXT_SAVE_PROJECT', { id, name: 'Acme Inc' })).state.projects[0].name, 'Acme Inc');
    await s.send('CONTEXT_SAVE_BLOCK', { title: 'In', content: 'x', projectId: id });
    await s.send('CONTEXT_SAVE_BLOCK', { title: 'Out', content: 'x', projectId: null });
    const gone = await s.send('CONTEXT_DELETE_PROJECT', { id });
    assert.deepStrictEqual([gone.state.projects.length, gone.state.currentProjectId, gone.state.blocks.map((b) => b.title)], [0, null, ['Out']]);
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Late', content: 'x', projectId: id });
    assert.deepStrictEqual([res.code, res.message], ['PROJECT_GONE', 'That project no longer exists. Choose another.']);
  },
  async 'a new block starts ticked in a project and unticked outside one; moving it does the same'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, blocks: [], projects: [ACME] });
    const save = async (p) => (await s.send('CONTEXT_SAVE_BLOCK', p)).state.blocks.find((b) => b.title === p.title);
    const inside = await save({ title: 'In', content: 'x', projectId: ACME.id });
    const outside = await save({ title: 'Out', content: 'x', projectId: null });
    assert.deepStrictEqual([inside.active, outside.active], [true, false]);
    assert.strictEqual((await save({ id: inside.id, title: 'In', content: 'x', projectId: null })).active, false);
    assert.strictEqual((await save({ id: outside.id, title: 'Out', content: 'x', projectId: ACME.id })).active, true);
    await s.send('CONTEXT_SET_ACTIVE', { id: outside.id, active: false });
    assert.strictEqual((await save({ id: outside.id, title: 'Out', content: 'edited', projectId: ACME.id })).active, false); // not moved
  },
  async 'a deleted current project becomes null, and an unknown one cannot be chosen'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, blocks: [], projects: [ACME] });
    assert.strictEqual((await s.send('CONTEXT_SET_PROJECT', { id: ACME.id })).state.currentProjectId, ACME.id);
    assert.strictEqual((await s.send('CONTEXT_SET_PROJECT', { id: uuid(55) })).code, 'PROJECT_GONE');
    s.cloud.of('user_1').projects = [];
    assert.strictEqual((await s.refresh()).currentProjectId, null);
  },
  async 'old ctx_ blocks take the server id and keep their tick; unmatched ones upload once with a UUID'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'Voice')] } }, lastUserId: 'user_1',
      blocks: [{ id: 'ctx_1', title: 'Voice', content: 'Voice text', active: true }, { id: 'ctx_2', title: 'Unsent', content: 'u', active: true }] });
    const state = await s.refresh();
    assert.deepStrictEqual(state.blocks.map((b) => [b.title, b.active]), [['Voice', true], ['Unsent', true]]);
    assert.strictEqual(state.blocks[0].id, uuid(1)); assert.match(state.blocks[1].id, UUID);
    assert.strictEqual(state.blocks[1].pending, undefined);
    await s.refresh();
    assert.deepStrictEqual(s.writes().map((w) => w.title), ['Unsent']);
  },
  async 'an old block can be edited before the first refresh without leaving a second copy'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'Voice')] } }, blocks: [{ id: 'ctx_1', title: 'Voice', content: 'Voice text', active: true }] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { id: 'ctx_1', title: 'Voice', content: 'edited', projectId: null });
    assert.strictEqual(res.ok, true);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => [b.id, b.content]), [[uuid(1), 'edited']]);
    assert.strictEqual((await s.state()).blocks.length, 1);
  },
  async 'untouched example blocks are dropped, not uploaded, and none are added to new installs'() {
    const examples = [{ id: 'ctx_react', title: 'React Stack', content: 'Using React 18, Tailwind, TypeScript.', active: true }, { id: 'ctx_tone', title: 'Brand Tone', content: 'Mine now', active: false }];
    const s = start({ blocks: examples });
    assert.deepStrictEqual((await s.refresh()).blocks.map((b) => b.content), ['Mine now']);
    assert.deepStrictEqual(s.writes().map((w) => w.content), ['Mine now']);
    assert.deepStrictEqual((await start({ blocks: examples, who: null }).state()).blocks.map((b) => b.content), ['Mine now']);
    assert.strictEqual((await start({ who: null }).send('GET_DATABASE')).contextBlocks.length, 0);
  },
  async 'a block made while signed out uploads after sign-in'() {
    const s = start({ who: null, blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Offline note', content: 'x', projectId: ACME.id });
    assert.deepStrictEqual([res.ok, res.state.signedIn, res.state.blocks[0].projectId, res.state.blocks[0].pending], [true, false, null, true]);
    assert.strictEqual((await s.send('CONTEXT_SAVE_PROJECT', { name: 'x' })).code, 'SIGNED_OUT');
    assert.strictEqual(s.calls.length, 0);
    await s.signIn('user_1');
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => b.title), ['Offline note']);
    assert.strictEqual((await s.state()).blocks[0].pending, undefined);
  },
  async 'a signed-out block can be edited and deleted'() {
    const s = start({ who: null, blocks: [] });
    const { id } = (await s.send('CONTEXT_SAVE_BLOCK', { title: 'Note', content: 'x', projectId: null })).state.blocks[0];
    assert.strictEqual((await s.send('CONTEXT_SAVE_BLOCK', { id, title: 'Note', content: 'y', projectId: null })).state.blocks[0].content, 'y');
    assert.strictEqual((await s.send('CONTEXT_DELETE_BLOCK', { id })).state.blocks.length, 0);
  },
  async 'after a dashboard sign-out, the next account sees and uploads nothing from the first'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(1, 'Saved', ACME.id)] } }, projects: [ACME], currentProjectId: ACME.id,
      blocks: [{ ...B(1, 'Saved', ACME.id), active: true }, { ...B(2, 'Unsaved'), active: true, pending: true }] });
    await s.state();
    await s.send('CLEAR_AUTH_SESSION'); await s.settle();
    const out = await s.state();
    assert.deepStrictEqual([out.blocks, out.projects, out.currentProjectId, out.signedIn], [[], [], null, false]);
    assert(!JSON.stringify(s.store.promptDb).includes('Unsaved'), 'pages read promptDb');
    await s.signIn('user_2');
    assert.strictEqual((await s.state()).blocks.length, 0);
    assert.strictEqual(s.cloud.of('user_2').blocks.length, 0);
    assert(!JSON.stringify(s.store).includes('Unsaved'));
  },
  async 'unsaved blocks come back and upload when the same account returns'() {
    const s = start({ blocks: [{ ...B(2, 'Unsaved'), active: true, pending: true }] });
    await s.state(); await s.signOut(); await s.signIn('user_1');
    assert.deepStrictEqual((await s.state()).blocks.map((b) => [b.title, b.active, b.pending]), [['Unsaved', true, undefined]]);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => b.title), ['Unsaved']);
  },
  async 'switching accounts without signing out drops the first account'() {
    const s = start({ projects: [ACME], blocks: [{ ...B(1, 'Saved', ACME.id) }, { ...B(2, 'Unsaved'), pending: true }] });
    await s.state(); await s.signIn('user_2');
    const state = await s.state();
    assert.deepStrictEqual([state.blocks, state.projects], [[], []]);
    assert.strictEqual(s.cloud.of('user_2').blocks.length, 0);
  },
  async 'blocks left by another account before the update are not adopted'() {
    const s = start({ who: 'user_2', lastUserId: 'user_1', blocks: [{ id: 'ctx_5', title: 'First user', content: 'x', active: true }] });
    assert.strictEqual((await s.refresh()).blocks.length, 0);
    assert.strictEqual(s.writes().length, 0);
  },
  async 'an answer that arrives after an account switch is dropped'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(1, 'Private', ACME.id)] } }, blocks: [] });
    let release; const gate = new Promise((r) => { release = r; });
    s.cloud.hook = () => gate;
    await s.send('GET_CONTEXT', { refresh: 'always' }); await tick();
    await s.signIn('user_2');
    s.cloud.hook = null; release(); await s.settle();
    const state = await s.state();
    assert.deepStrictEqual([state.blocks, state.projects], [[], []]);
  },
  async 'with an expired session a new block is kept for later'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, projects: [ACME], blocks: [], authSession: session('user_1', expired()) });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Later', content: 'x', projectId: ACME.id });
    assert.deepStrictEqual([res.ok, res.state.blocks[0].pending, res.state.blocks[0].projectId, res.state.signedIn], [true, true, ACME.id, false]);
    assert.strictEqual((await s.send('CONTEXT_DELETE_BLOCK', { id: res.state.blocks[0].id })).code, 'SIGNED_OUT');
    await s.signIn('user_1');
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => [b.title, b.projectId]), [['Later', ACME.id]]);
  },
  async 'a pending block whose project is gone uploads without one'() {
    const s = start({ blocks: [{ ...B(1, 'Orphan', ACME.id), active: true, pending: true }] });
    const state = await s.refresh();
    assert.deepStrictEqual(state.blocks.map((b) => [b.title, b.projectId, b.pending]), [['Orphan', null, undefined]]);
  },
  async 'flush reports whether everything was saved, and clear removes it all'() {
    const s = start({ blocks: [{ ...B(1, 'Unsaved'), pending: true }] });
    s.cloud.hook = () => { throw new Error('offline'); };
    assert.strictEqual((await s.send('CONTEXT_FLUSH')).ok, false);
    s.cloud.hook = null;
    assert.strictEqual((await s.send('CONTEXT_FLUSH')).ok, true);
    assert.strictEqual(s.cloud.of('user_1').blocks.length, 1);
    const writes = s.writes().length;
    await s.send('CONTEXT_FLUSH');
    assert.strictEqual(s.writes().length, writes); // only pending blocks are sent
    const cleared = await s.send('CONTEXT_CLEAR');
    assert.deepStrictEqual([cleared.state.blocks.length, cleared.state.projects.length], [0, 0]);
  },
  async 'SAVE_HISTORY_LIBRARY with an old copy leaves context blocks alone'() {
    const s = start({ blocks: [{ ...B(1, 'Voice'), active: true }] });
    const res = await s.send('SAVE_HISTORY_LIBRARY', { history: [{ text: 'h' }], library: [{ title: 'l', text: 't' }], contextBlocks: [] });
    assert.deepStrictEqual([res.promptDb.history.length, res.promptDb.library.length, res.promptDb.contextBlocks.length], [1, 1, 1]);
    assert.strictEqual(s.store.promptDb.contextBlocks[0].active, true);
  },
  async 'bad input is refused before it is sent'() {
    const s = start({ blocks: [] });
    assert.strictEqual((await s.send('CONTEXT_SAVE_BLOCK', { title: 'x', content: '  ', projectId: null })).ok, false);
    assert.match((await s.send('CONTEXT_SAVE_BLOCK', { title: 'x', content: 'y'.repeat(20001), projectId: null })).message, /20,000/);
    assert.strictEqual((await s.send('CONTEXT_SAVE_PROJECT', { name: ' ' })).ok, false);
    assert.strictEqual(s.calls.length, 0);
  }
};

// Each test has its own browser and server, so they run side by side
(async () => {
  const results = await Promise.all(Object.entries(tests).map(async ([name, run]) => {
    let timer; const limit = new Promise((_, no) => { timer = setTimeout(() => no(new Error('timed out')), 8000); });
    try { await Promise.race([run(), limit]); return [name]; }
    catch (e) { return [name, e.message]; }
    finally { clearTimeout(timer); }
  }));
  for (const [name, error] of results) console.log(error ? `FAIL ${name}\n     ${error.split('\n').slice(0, 14).join('\n     ')}` : `ok   ${name}`);
  const failed = results.filter(([, error]) => error).length;
  console.log(`${results.length - failed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})();
