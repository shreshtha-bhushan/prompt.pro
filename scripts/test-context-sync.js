/**
 * Projects and context blocks in the real service worker, against a fake browser and server.
 *   node scripts/test-context-sync.js
 */
const assert = require('assert');
const { boot, jwt, expired, tick } = require('./lib/boot-worker');
const { cloud, session, uuid, UUID } = require('./lib/fake-cloud');

const isContext = (call) => new URL(call.url).pathname.endsWith('/context');
const plain = (v) => JSON.parse(JSON.stringify(v));

const B = (n, title, projectId = null, more = {}) => ({ id: uuid(n), title, content: `${title} text`, projectId, createdAt: `2026-01-0${n % 9 + 1}T00:00:00Z`, ...more });
const db = (contextBlocks) => ({ history: [], library: [], historyLimit: 50, contextBlocks });
const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
const BETA = { id: uuid(101), name: 'Beta', createdAt: '2026-01-02T00:00:00Z' };
const RULES = { id: uuid(300), title: 'Rules', content: '- No more than 60 words', projectId: ACME.id, kind: 'rules' };
const SOURCE = { site: 'claude', url: 'https://claude.ai/chat/abc' };

/** Starts signed in as user_1 unless `who` is null. */
function start({ accounts, blocks, who = 'user_1', cookie = null, refresh, ...store } = {}) {
  const c = cloud(accounts);
  const b = boot({ store: { ...(blocks ? { promptDb: db(blocks) } : {}), ...(who ? { authSession: session(who) } : {}), ...store }, server: c.server, cookie, refresh });
  const settle = async () => { for (let i = 0; i < 3; i++) await tick(); };
  return {
    ...b, cloud: c, settle,
    state: async () => plain((await b.send('GET_CONTEXT', {})).state),
    refresh: async () => { await b.send('GET_CONTEXT', { refresh: 'always' }); await settle(); return plain((await b.send('GET_CONTEXT', {})).state); },
    ticks: async () => Object.fromEntries((await b.send('GET_CONTEXT', {})).state.blocks.map((x) => [x.title, x.active])),
    signIn: async (id) => { await b.local.set({ authSession: session(id), authExpired: false }); await settle(); },
    signOut: async () => { await b.local.remove(['authSession']); await settle(); },
    writes: () => b.calls.filter((x) => isContext(x) && x.body).map((x) => x.body)
  };
}

/** Kept for its own account for 30 days, and in no other place */
const waitsFor = (s, id, words) => {
  const { parkedAccounts, ...rest } = s.store;
  assert(!JSON.stringify(rest).includes(words)); assert.deepStrictEqual(parkedAccounts.filter((p) => JSON.stringify(p).includes(words)).map((p) => p.ownerId), [id]);
};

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
    const reads = () => s.calls.filter(isContext).length;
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
  async 'a rule that is switched off stays off on this device, through a refresh and a save, and is never sent'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [{ ...RULES, content: '- a\n- b' }] } }, projects: [ACME], blocks: [] });
    await s.refresh();
    const off = async () => (await s.state()).blocks.find((b) => b.id === RULES.id).off;
    assert.strictEqual((await s.send('CONTEXT_SET_RULE', { id: RULES.id, rule: 'a', on: false })).ok, true);
    await s.send('CONTEXT_SET_RULE', { id: RULES.id, rule: 'a', on: false }); // twice is once
    assert.deepStrictEqual(await off(), ['a']);
    await s.refresh(); assert.deepStrictEqual(await off(), ['a']);
    await s.send('CONTEXT_SAVE_BLOCK', { id: RULES.id, title: 'Rules', content: '- a\n- b\n- c', projectId: ACME.id }); assert.deepStrictEqual(await off(), ['a']);
    await s.send('CONTEXT_SAVE_BLOCK', { id: RULES.id, title: 'Rules', content: '- a2\n- b\n- c', projectId: ACME.id, off: ['a2'] }); assert.deepStrictEqual(await off(), ['a2']);
    await s.send('CONTEXT_SET_RULE', { id: RULES.id, rule: 'a2', on: true }); assert.deepStrictEqual(await off(), []);
    await s.send('CONTEXT_SAVE_BLOCK', { id: RULES.id, title: 'Rules', content: '- a2', projectId: ACME.id, off: [] }); assert.strictEqual(await off(), undefined);
    assert(!s.writes().some((w) => 'off' in w));
  },
  async 'every note of a large account arrives, and one deleted elsewhere goes'() {
    const many = Array.from({ length: 1200 }, (_, i) => B(i + 1, `N${i + 1}`));
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: many } }, blocks: [B(5000, 'Deleted elsewhere')] });
    const { blocks, projects } = await s.refresh();
    assert.deepStrictEqual([blocks.length, blocks.some((b) => b.title === 'Deleted elsewhere'), projects.length], [1200, false, 1]);
  },
  async 'a note that the plan has no room for is refused with the reason, and one made signed out waits on the device'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'One')], most: { notes: 1 } } }, blocks: [B(1, 'One'), { ...B(2, 'Waits'), pending: true }] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Two', content: 'x' });
    assert.deepStrictEqual([res.ok, res.code, res.message], [false, 'PLAN_LIMIT', 'Your plan has no room for another note. Delete one, or get a larger plan.']);
    const { blocks } = await s.refresh();
    assert.deepStrictEqual(blocks.map((b) => [b.title, !!b.pending]), [['One', false], ['Waits', true]]);
    assert.strictEqual((await s.send('CONTEXT_SAVE_BLOCK', { id: uuid(1), title: 'One', content: 'changed' })).ok, true);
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
    waitsFor(s, 'user_1', 'Unsaved');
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
  async 'an old block saved while signed out before the update comes back with the same account'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'Voice')] } }, who: null, lastUserId: 'user_1',
      blocks: [{ id: 'ctx_1', title: 'Voice', content: 'Voice text', active: true }, { id: 'ctx_2', title: 'Unsent', content: 'u', active: true }, { id: 'ctx_react', title: 'React Stack', content: 'Using React 18, Tailwind, TypeScript.', active: true }] });
    assert.deepStrictEqual((await s.state()).blocks, []);
    await s.signIn('user_1');
    assert.deepStrictEqual((await s.state()).blocks.map((b) => [b.title, b.active]), [['Voice', true], ['Unsent', true]]);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => b.title), ['Voice', 'Unsent']);
  },
  async 'an old block survives a failed refresh and a sign-out'() {
    const s = start({ lastUserId: 'user_1', blocks: [{ id: 'ctx_2', title: 'Unsent', content: 'u', active: true }] });
    s.cloud.hook = () => ({ status: 503, body: {} });
    await s.refresh(); await s.signOut(); await s.state();
    s.cloud.hook = null; await s.signIn('user_1');
    assert.deepStrictEqual((await s.state()).blocks.map((b) => b.title), ['Unsent']);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => b.title), ['Unsent']);
  },
  async 'parked old blocks never reach another account'() {
    const s = start({ who: null, lastUserId: 'user_1', blocks: [{ id: 'ctx_2', title: 'Unsent', content: 'u', active: true }] });
    await s.state(); await s.signIn('user_2');
    assert.deepStrictEqual([(await s.state()).blocks, s.cloud.of('user_2').blocks], [[], []]);
    waitsFor(s, 'user_1', 'Unsent');
  },
  async 'an old block edited with an expired session replaces the server copy later'() {
    for (const content of ['edited', 'Voice text']) {
      const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'Voice')] } }, authSession: session('user_1', expired()), blocks: [{ id: 'ctx_1', title: 'Voice', content: 'Voice text', active: true }] });
      await s.send('CONTEXT_SAVE_BLOCK', { id: 'ctx_1', title: 'Voice', content: 'first edit', projectId: null });
      await s.send('CONTEXT_SAVE_BLOCK', { id: 'ctx_1', title: 'Voice', content, projectId: null });
      await s.signIn('user_1'); await s.refresh();
      assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => [b.id, b.content]), [[uuid(1), content]]);
      assert.deepStrictEqual((await s.state()).blocks.map((b) => [b.id, b.content, b.pending]), [[uuid(1), content, undefined]]);
    }
  },
  async 'after an account switch the new account gets its own refresh'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [] }, user_2: { projects: [ACME], blocks: [] } }, blocks: [] });
    let release; const gate = new Promise((r) => { release = r; });
    s.cloud.hook = async (call) => { if (JSON.parse(Buffer.from(call.auth.split('.')[1], 'base64url')).sub === 'user_1') await gate; };
    await s.send('GET_CONTEXT', { refresh: 'always' });
    await s.signIn('user_2'); release(); await s.settle();
    assert.deepStrictEqual((await s.state()).projects.map((p) => p.name), ['Acme Co']);
  },
  async 'when the server does not answer, only one waiting block is tried'() {
    const s = start({ blocks: [1, 2, 3].map((n) => ({ ...B(n, `Note ${n}`), pending: true })) });
    s.cloud.hook = () => { throw new Error('offline'); };
    await s.refresh();
    assert.strictEqual(s.writes().length, 1);
    assert.strictEqual((await s.state()).blocks.filter((b) => b.pending).length, 3);
  },
  async 'a refused save says why'() {
    const s = start({ blocks: [] });
    s.cloud.hook = () => ({ status: 429, body: {} });
    assert.strictEqual((await s.send('CONTEXT_SAVE_BLOCK', { title: 'x', content: 'x' })).message, 'Too many changes at once. Try again in a minute.');
    s.cloud.hook = () => ({ status: 400, body: {} });
    assert.strictEqual((await s.send('CONTEXT_SAVE_BLOCK', { title: 'x', content: 'x' })).message, "PromptPro couldn't accept this. Shorten it and try again.");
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
  async 'a save refused after an account switch is never resent as the new account'() {
    const cookie = jwt({ sub: 'user_2', sid: 'sess_2' });
    const s = start({ blocks: [], cookie });
    let refused = false;
    s.cloud.hook = async (call) => {
      if (refused || call.body?.action !== 'saveBlock') return null;
      refused = true;
      await s.local.set({ authSession: session('user_2', cookie), authExpired: false });
      return { status: 401, body: {} };
    };
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Private', content: 'x', projectId: null });
    await s.settle();
    assert.strictEqual(res.ok, false);
    assert.strictEqual(s.cloud.of('user_2').blocks.length, 0);
    assert.strictEqual(s.store.authExpired, false); // user_2 is still signed in
    assert(!JSON.stringify(s.store.promptDb).includes('Private'));
  },
  async 'a token renewed for one account is not used for another'() {
    let release; const gate = new Promise((r) => { release = r; });
    const s = start({ blocks: [], authSession: session('user_1', expired()), refresh: { userId: 'user_1', sessionId: 'sess_1', apiBase: session().apiBase, refreshToken: 'r1' } });
    s.cloud.hook = async (call) => {
      if (!call.url.endsWith('/api/extension/token')) return null;
      await gate; return { status: call.body.refreshToken === 'r1' ? 401 : 503, body: {} };
    };
    const saving = s.send('CONTEXT_SAVE_BLOCK', { title: 'Private', content: 'x', projectId: null });
    await tick();
    await s.local.set({ authSession: session('user_2', expired({ sub: 'user_2' })), authExpired: false });
    s.db.set('current', { userId: 'user_2', sessionId: 'sess_2', apiBase: session().apiBase, refreshToken: 'r2' });
    release(); await saving; await s.settle();
    assert.strictEqual(s.cloud.of('user_2').blocks.length, 0);
    assert.strictEqual(s.db.get('current')?.refreshToken, 'r2'); // the refusal was about user_1's
  },
  async 'a refresh, a save and a sign-out at the same time leave nothing behind'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(1, 'Saved', ACME.id)] } }, blocks: [] });
    s.cloud.hook = async () => { await tick(); return null; };
    s.send('GET_CONTEXT', { refresh: 'always' });
    const saving = s.send('CONTEXT_SAVE_BLOCK', { title: 'Private', content: 'x', projectId: null });
    await tick(); await s.send('CLEAR_AUTH_SESSION');
    await saving; await s.settle();
    const state = await s.state();
    assert.deepStrictEqual([state.blocks, state.projects], [[], []]);
    await s.signIn('user_2');
    assert.deepStrictEqual([(await s.state()).blocks, s.cloud.of('user_2').blocks], [[], []]);
  },
  async 'a save whose answer was lost can be repeated without a second copy'() {
    const s = start({ blocks: [] });
    const lose = async (payload, type) => {
      s.cloud.hook = async (call) => { s.cloud.hook = null; await s.cloud.server(call); throw new Error('answer lost'); };
      assert.strictEqual((await s.send(type, payload)).code, 'OFFLINE');
      const again = await s.send(type, payload); assert.strictEqual(again.ok, true, again.message);
      return again.state;
    };
    const project = await lose({ id: uuid(7), name: 'Acme' }, 'CONTEXT_SAVE_PROJECT');
    assert.deepStrictEqual([project.projects.length, project.currentProjectId], [1, uuid(7)]);
    const block = await lose({ id: uuid(8), title: 'Voice', content: 'x', projectId: uuid(7) }, 'CONTEXT_SAVE_BLOCK');
    assert.deepStrictEqual(block.blocks.map((b) => [b.id, b.active]), [[uuid(8), true]]);
    assert.strictEqual(s.cloud.of('user_1').blocks.length, 1);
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
    assert.deepStrictEqual(state.blocks.map((b) => [b.title, b.projectId, b.pending, b.active]), [['Orphan', null, undefined, false]]); // else it would be in use in every project
  },
  async 'signing out sends the blocks that are not saved, only those, and then removes them all'() {
    const s = start({ blocks: [{ ...B(1, 'Unsaved'), pending: true }, B(2, 'Saved')] });
    s.cloud.hook = () => { throw new Error('offline'); };
    assert.strictEqual((await s.send('SIGN_OUT')).code, 'UNSAVED');
    assert.strictEqual(s.store.promptDb.contextBlocks.length, 2);
    s.cloud.hook = null;
    assert.strictEqual((await s.send('SIGN_OUT')).ok, true);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => b.title), ['Unsaved']);
    assert.deepStrictEqual([s.store.promptDb.contextBlocks, s.store.projects], [[], []]);
  },
  async 'context events carry no names, titles or text'() {
    const s = start({ blocks: [] });
    const id = uuid(7);
    await s.send('CONTEXT_SAVE_PROJECT', { id, name: 'SECRETNAME' });
    await s.send('CONTEXT_SAVE_PROJECT', { id, name: 'SECRETNAME two' }); // a new name is not a new project
    await s.send('CONTEXT_SAVE_BLOCK', { title: 'SECRETTITLE', content: 'SECRETTEXT', projectId: id });
    await s.send('CONTEXT_SET_PROJECT', { id: null, site: 'panel' });
    await s.send('CONTEXT_SET_PROJECT', { id, site: 'panel' });
    await s.send('CONTEXT_SET_PROJECT', { id: uuid(99), site: 'panel' }); // no such project
    await s.settle();
    const sent = s.events.filter((e) => /^(project|context)_/.test(e.event));
    assert.deepStrictEqual(sent.map((e) => [e.event, e.properties.site]), [['project_created', undefined], ['project_selected', 'panel']]);
    assert.doesNotMatch(JSON.stringify(s.events), /SECRET/);
  },
  async 'no context events are sent once analytics is switched off'() {
    const s = start({ blocks: [], pp_analytics_opt_out: true });
    await s.send('CONTEXT_SAVE_PROJECT', { id: uuid(7), name: 'Acme' });
    await s.send('CONTEXT_SET_PROJECT', { id: uuid(7), site: 'panel' });
    await s.settle();
    assert.strictEqual(s.events.length, 0);
  },
  async 'a saved block carries its source to the server and back'() {
    const s = start({ blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'From chat', content: 'x', projectId: null, source: SOURCE });
    assert.deepStrictEqual(plain(res.state.blocks[0].source), SOURCE);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks[0].source, SOURCE);
    delete s.store.promptDb; // another device
    assert.deepStrictEqual((await s.refresh()).blocks[0].source, SOURCE);
  },
  async 'editing a block keeps its source'() {
    const s = start({ accounts: { user_1: { projects: [], blocks: [B(1, 'Voice', null, { source: SOURCE })] } }, blocks: [B(1, 'Voice', null, { source: SOURCE })] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { id: uuid(1), title: 'Voice', content: 'edited', projectId: null });
    assert.deepStrictEqual(plain(res.state.blocks[0].source), SOURCE);
    assert.deepStrictEqual(s.writes()[0].source, SOURCE); // so that one deleted elsewhere keeps it when saved again
  },
  async 'a block saved signed out keeps its source and tick after it uploads'() {
    const s = start({ who: null, blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Note', content: 'x', projectId: null, source: SOURCE, active: true, forAccount: null });
    assert.deepStrictEqual([res.ok, res.state.accountId, res.state.blocks[0].active], [true, null, true]);
    await s.signIn('user_1');
    assert.deepStrictEqual(s.cloud.of('user_1').blocks[0].source, SOURCE);
    const [block] = (await s.refresh()).blocks;
    assert.deepStrictEqual([block.source, block.active, block.pending], [SOURCE, true, undefined]);
  },
  async 'a block left pending by an ended session keeps its source and stays unticked after it uploads'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, projects: [ACME], blocks: [], authSession: session('user_1', expired()) });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Later', content: 'x', projectId: ACME.id, source: SOURCE, active: false, forAccount: 'user_1' });
    assert.deepStrictEqual([res.ok, res.state.blocks[0].pending], [true, true]);
    await s.signIn('user_1');
    assert.deepStrictEqual(s.cloud.of('user_1').blocks[0].source, SOURCE);
    const [block] = (await s.refresh()).blocks;
    assert.deepStrictEqual([block.source, block.active, block.pending, block.projectId], [SOURCE, false, undefined, ACME.id]);
  },
  async 'active: false saves an unticked block in a project, and it stays unticked after a refresh'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, blocks: [], projects: [ACME] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'In', content: 'x', projectId: ACME.id, active: false });
    assert.strictEqual(res.state.blocks[0].active, false);
    await s.refresh();
    assert.deepStrictEqual(await s.ticks(), { In: false });
  },
  async 'active: true saves a ticked block in General'() {
    const s = start({ blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Out', content: 'x', projectId: null, active: true });
    assert.strictEqual(res.state.blocks[0].active, true);
    await s.refresh();
    assert.deepStrictEqual(await s.ticks(), { Out: true });
  },
  async 'without active, the tick follows the project as before'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, blocks: [], projects: [ACME] });
    await s.send('CONTEXT_SAVE_BLOCK', { title: 'In', content: 'x', projectId: ACME.id });
    await s.send('CONTEXT_SAVE_BLOCK', { title: 'Out', content: 'x', projectId: null });
    assert.deepStrictEqual(await s.ticks(), { In: true, Out: false });
  },
  async 'saving again after a lost answer leaves one block, with the newer text'() {
    const s = start({ blocks: [] });
    const payload = { id: uuid(8), title: 'Voice', content: 'first', projectId: null, source: SOURCE, active: true, forAccount: 'user_1' };
    s.cloud.hook = async (call) => { s.cloud.hook = null; await s.cloud.server(call); throw new Error('answer lost'); };
    assert.strictEqual((await s.send('CONTEXT_SAVE_BLOCK', payload)).code, 'OFFLINE');
    const res = await s.send('CONTEXT_SAVE_BLOCK', { ...payload, content: 'newer' });
    assert.deepStrictEqual(res.state.blocks.map((b) => [b.content, b.active]), [['newer', true]]);
    assert.deepStrictEqual(s.cloud.of('user_1').blocks.map((b) => [b.content, b.source]), [['newer', SOURCE]]);
  },
  async 'a save that is out while another account signs in is stored in neither device copy nor the new account'() {
    const s = start({ blocks: [] });
    let release; const gate = new Promise((r) => { release = r; });
    s.cloud.hook = (call) => (call.body?.action === 'saveBlock' ? gate : null);
    const saving = s.send('CONTEXT_SAVE_BLOCK', { title: 'Private', content: 'x', projectId: null, source: SOURCE, forAccount: 'user_1' });
    await tick(); await s.signIn('user_2'); release();
    assert.strictEqual((await saving).code, 'ACCOUNT_CHANGED');
    await s.settle();
    assert.deepStrictEqual([(await s.state()).blocks, s.cloud.of('user_2').blocks], [[], []]);
    assert(!JSON.stringify(s.store).includes('Private'));
  },
  async 'a save made for one account is refused with ACCOUNT_CHANGED once another is signed in, or none is'() {
    for (const [who, forAccount] of [['user_2', 'user_1'], [null, 'user_1'], ['user_2', null]]) {
      const s = start({ who, blocks: [] });
      const res = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Private', content: 'x', projectId: null, forAccount });
      assert.deepStrictEqual([res.ok, res.code, res.message], [false, 'ACCOUNT_CHANGED', "You've switched accounts. Select the text again to save it."]);
      assert.strictEqual(s.writes().length, 0);
      assert(!JSON.stringify(s.store).includes('Private'));
    }
    const s = start({ blocks: [] });
    assert.strictEqual((await s.state()).accountId, 'user_1');
    // Asked for while another change is still on its way: the check belongs to the save's own turn
    let release; const gate = new Promise((r) => { release = r; });
    s.cloud.hook = () => gate;
    const first = s.send('CONTEXT_SAVE_BLOCK', { title: 'First', content: 'x', projectId: null });
    const second = s.send('CONTEXT_SAVE_BLOCK', { title: 'Private', content: 'x', projectId: null, forAccount: 'user_1' });
    await tick(); await s.signIn('user_2'); s.cloud.hook = null; release();
    await first;
    assert.strictEqual((await second).code, 'ACCOUNT_CHANGED');
    await s.settle();
    assert.strictEqual(s.cloud.of('user_2').blocks.length, 0);
  },
  async 'a prompt made for one account is refused with ACCOUNT_CHANGED once another is signed in, or none is'() {
    for (const [who, forAccount] of [['user_2', 'user_1'], [null, 'user_1'], ['user_2', null]]) {
      const s = start({ who, blocks: [] });
      const res = await s.send('SAVE_LIBRARY_ENTRY', { title: 'Private', text: 'x', tags: [], forAccount });
      assert.deepStrictEqual([res.ok, res.code, res.message], [false, 'ACCOUNT_CHANGED', "You've switched accounts. Select the text again to save it."]);
      assert(!JSON.stringify(s.store).includes('Private'));
    }
    // The account changes while the save waits for its turn: the check belongs to the save's own job
    const s = start({ blocks: [] });
    s.send('CONTEXT_SET_ACTIVE', { id: uuid(1), active: true });
    const saving = s.send('SAVE_LIBRARY_ENTRY', { title: 'Private', text: 'x', tags: [], forAccount: 'user_1' });
    s.store.authSession = session('user_2');
    assert.strictEqual((await saving).code, 'ACCOUNT_CHANGED');
  },
  async 'a saved prompt goes when another account signs in, and stays for its own'() {
    const s = start({ blocks: [] });
    const titles = () => s.store.promptDb.library.map((l) => l.title);
    await s.send('SAVE_LIBRARY_ENTRY', { title: 'Mine', text: 'x', tags: [], forAccount: 'user_1' });
    await s.signOut(); await s.signIn('user_1');
    assert.deepStrictEqual(titles(), ['Mine']);
    await s.signOut(); await s.signIn('user_2');
    assert.deepStrictEqual(titles(), []);
  },
  async 'a prompt saved signed out belongs to the next account, and to no later one'() {
    const s = start({ who: null, blocks: [] });
    const res = await s.send('SAVE_LIBRARY_ENTRY', { title: 'Note', text: 'x', tags: [], forAccount: null });
    assert.strictEqual(res.promptDb.library[0].owner, null);
    await s.signIn('user_1');
    assert.deepStrictEqual(s.store.promptDb.library.map((l) => [l.title, l.owner]), [['Note', 'user_1']]);
    await s.signOut(); await s.signIn('user_2');
    assert.deepStrictEqual(s.store.promptDb.library, []);
  },
  async 'prompts from before they named their account are left alone, and one can be saved without naming it'() {
    const s = start({ promptDb: { ...db([]), library: [{ id: 'lib_1', title: 'Old', text: 'x', tags: [] }] } });
    const res = await s.send('SAVE_LIBRARY_ENTRY', { title: 'New', text: 'x', tags: [] });
    assert.deepStrictEqual(plain(res.promptDb.library.map((l) => [l.title, l.owner ?? null])), [['New', 'user_1'], ['Old', null]]);
    assert(!('owner' in s.store.promptDb.library[1]));
    await s.signIn('user_2');
    assert.deepStrictEqual(s.store.promptDb.library.map((l) => l.title), ['Old']);
  },
  async 'an upgrade in the history goes when another account signs in, and stays for its own'() {
    const s = start({ blocks: [] });
    const texts = () => s.store.promptDb.history.map((h) => h.text);
    await s.send('ADD_HISTORY', { text: 'Private' });
    await s.signOut(); await s.signIn('user_1');
    assert.deepStrictEqual(texts(), ['Private']);
    await s.signOut(); await s.signIn('user_2');
    assert.deepStrictEqual(texts(), []);
  },
  async 'an upgrade made signed out belongs to the next account, and to no later one'() {
    const s = start({ who: null, blocks: [] });
    await s.send('ADD_HISTORY', { text: 'Note' });
    assert.strictEqual(s.store.promptDb.history[0].owner, null);
    await s.signIn('user_1');
    assert.deepStrictEqual(s.store.promptDb.history.map((h) => [h.text, h.owner]), [['Note', 'user_1']]);
    await s.signOut(); await s.signIn('user_2');
    assert.deepStrictEqual(s.store.promptDb.history, []);
  },
  async 'history from before it named its account is left alone'() {
    const s = start({ promptDb: { ...db([]), history: [{ id: 'h_1', text: 'Old' }] } });
    await s.send('ADD_HISTORY', { text: 'New' });
    assert.deepStrictEqual(s.store.promptDb.history.map((h) => [h.text, h.owner]), [['New', 'user_1'], ['Old', undefined]]);
    await s.signIn('user_2');
    assert.deepStrictEqual(s.store.promptDb.history.map((h) => h.text), ['Old']);
  },
  async 'the same upgrade twice in a row is one history item, but not for two accounts'() {
    const s = start({ blocks: [] });
    await s.send('ADD_HISTORY', { text: 'Same' }); await s.send('ADD_HISTORY', { text: 'Same' });
    assert.strictEqual(s.store.promptDb.history.length, 1);
    await s.signOut(); await s.send('ADD_HISTORY', { text: 'Same' }); await s.signIn('user_2');
    assert.deepStrictEqual(s.store.promptDb.history.map((h) => [h.text, h.owner]), [['Same', 'user_2']]);
  },
  async 'an upgrade made for one account is not stored for another'() {
    const s = start({ who: 'user_2', blocks: [] });
    await s.send('ADD_HISTORY', { text: 'Private', forAccount: 'user_1' });
    assert(!JSON.stringify(s.store).includes('Private'));
  },
  async 'a rules note is stored and sent with its mark, switched on, and an edit keeps it'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, projects: [ACME], blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { ...RULES, forAccount: 'user_1' });
    assert.deepStrictEqual([res.ok, res.state.blocks[0].kind, res.state.blocks[0].active, s.writes()[0].kind], [true, 'rules', true, 'rules']);
    const edited = await s.send('CONTEXT_SAVE_BLOCK', { id: RULES.id, title: 'Rules', content: '- a\n- b', projectId: ACME.id });
    assert.deepStrictEqual([edited.state.blocks[0].kind, edited.state.blocks[0].content], ['rules', '- a\n- b']);
    assert.strictEqual((await s.refresh()).blocks[0].kind, 'rules');
    const note = await s.send('CONTEXT_SAVE_BLOCK', { title: 'Voice', content: 'x', projectId: ACME.id });
    assert.strictEqual(note.state.blocks.find((b) => b.title === 'Voice').kind, null);
    assert(!('kind' in s.writes().at(-1)));
  },
  async 'rules need a project and an account'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, projects: [ACME], blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', { ...RULES, projectId: null });
    assert.deepStrictEqual([res.code, s.calls.length, (await s.state()).blocks], ['INVALID', 0, []]);
    const out = start({ who: null, blocks: [] });
    assert.deepStrictEqual([(await out.send('CONTEXT_SAVE_BLOCK', RULES)).code, (await out.state()).blocks], ['SIGNED_OUT', []]);
  },
  async 'a rules note moved to another project is a normal note, here and in the account'() {
    const s = start({ accounts: { user_1: { projects: [ACME, BETA], blocks: [B(7, 'Rules', BETA.id, { kind: 'rules' })] } }, projects: [ACME, BETA], blocks: [B(7, 'Rules', BETA.id, { kind: 'rules', active: true })] });
    await s.send('CONTEXT_SAVE_BLOCK', RULES);
    const res = await s.send('CONTEXT_SAVE_BLOCK', { id: RULES.id, title: 'Rules', content: RULES.content, projectId: BETA.id });
    const kinds = (blocks) => blocks.map((b) => [b.id, b.projectId, b.kind]).sort();
    const want = [[uuid(7), BETA.id, 'rules'], [RULES.id, BETA.id, null]];
    assert.deepStrictEqual(kinds(plain(res.state.blocks)), want);
    assert.deepStrictEqual(kinds((await s.refresh()).blocks), want);
  },
  async 'rules made on another device first: nothing is added, and theirs appear'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(7, 'Rules', ACME.id, { kind: 'rules' })] } }, projects: [ACME], blocks: [] });
    const res = await s.send('CONTEXT_SAVE_BLOCK', RULES);
    assert.deepStrictEqual([res.ok, res.code, res.message], [false, 'RULES_EXIST', 'Rules were added on another device. Check them, then save yours again.']);
    await s.settle();
    assert.deepStrictEqual((await s.state()).blocks.map((b) => [b.id, b.kind, b.active]), [[uuid(7), 'rules', true]]);
  },
  async 'before a change to the rules the account is asked, and an old copy is never answered'() {
    const old = B(7, 'Rules', ACME.id, { kind: 'rules' }); const newer = { ...old, content: '- one\n- from A' };
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [newer] } }, projects: [ACME], blocks: [{ ...old, active: true }] });
    const now = () => s.send('GET_CONTEXT', { refresh: 'now' });
    assert.deepStrictEqual((await now()).state.blocks.map((b) => [b.content, b.active]), [[newer.content, true]]);
    s.cloud.hook = () => { throw new Error('offline'); };
    assert.deepStrictEqual(plain(await now()), { ok: false, code: 'OFFLINE', message: "Couldn't save. Check your connection and try again." });
    const over = start({ accounts: { user_1: { projects: [ACME], blocks: [newer] } }, projects: [ACME], blocks: [{ ...old, active: true }], authSession: session('user_1', expired()) });
    assert.deepStrictEqual([(await over.send('GET_CONTEXT', { refresh: 'now' })).code], ['SIGNED_OUT']);
  },
  async 'a change made elsewhere while a refresh is under way is seen too'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [B(7, 'Rules', ACME.id, { kind: 'rules' })] } }, projects: [ACME], blocks: [] });
    let go; let first = true;
    s.cloud.hook = async (call) => {
      if (call.body || !first) return;
      first = false;
      const then = structuredClone(s.cloud.of('user_1'));
      await new Promise((r) => { go = r; });
      return { status: 200, body: { ...then, complete: true } };
    };
    await s.send('GET_CONTEXT', { refresh: 'always' }); await s.settle();
    s.cloud.of('user_1').blocks[0].content = '- from A';
    const answer = s.send('GET_CONTEXT', { refresh: 'now' }); await s.settle(); go();
    assert.strictEqual((await answer).state.blocks[0].content, '- from A');
  },
  async 'rules made while the session had ended go up after signing in'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, projects: [ACME], blocks: [], authSession: session('user_1', expired()) });
    const res = await s.send('CONTEXT_SAVE_BLOCK', RULES);
    assert.deepStrictEqual([res.ok, res.state.blocks[0].pending, res.state.blocks[0].kind], [true, true, 'rules']);
    await s.signIn('user_1');
    assert.deepStrictEqual((await s.refresh()).blocks.map((b) => [b.kind, b.pending]), [['rules', undefined]]);
    assert.strictEqual(s.cloud.of('user_1').blocks[0].kind, 'rules');
  },
  async 'waiting rules keep their words when the project has rules by then, or is gone'() {
    const waiting = () => ({ ...B(1, 'Rules', ACME.id), ...RULES, active: true, pending: true });
    const taken = start({ accounts: { user_1: { projects: [ACME], blocks: [B(7, 'Rules', ACME.id, { kind: 'rules' })] } }, projects: [ACME], blocks: [waiting()] });
    const both = (await taken.refresh()).blocks.map((b) => [b.id, b.content, b.kind, b.projectId, b.active]).sort();
    assert.deepStrictEqual(both, [[uuid(7), 'Rules text', 'rules', ACME.id, true], [RULES.id, RULES.content, null, ACME.id, true]]);
    const gone = start({ accounts: { user_1: { projects: [], blocks: [] } }, projects: [ACME], blocks: [waiting()] });
    assert.deepStrictEqual((await gone.refresh()).blocks.map((b) => [b.content, b.kind, b.projectId, b.active]), [[RULES.content, null, null, false]]);
  },
  async 'waiting rules of one account are never shown to or sent by another'() {
    const s = start({ accounts: { user_1: { projects: [ACME], blocks: [] } }, projects: [ACME], blocks: [], authSession: session('user_1', expired()) });
    await s.send('CONTEXT_SAVE_BLOCK', RULES);
    await s.signIn('user_2');
    assert.deepStrictEqual((await s.refresh()).blocks, []);
    assert(!JSON.stringify([s.writes(), s.cloud.of('user_2')]).includes('60 words'));
    waitsFor(s, 'user_1', '60 words');
    await s.signIn('user_1');
    assert.deepStrictEqual((await s.refresh()).blocks.map((b) => [b.content, b.kind]), [[RULES.content, 'rules']]);
  },
  async 'Upgrade sends no source'() {
    const s = start({ blocks: [] });
    s.cloud.hook = (call) => (call.url.endsWith('/api/upgrade') ? { status: 500, body: {} } : null);
    await s.send('UPGRADE_PROMPT', { text: 'write a launch plan', contextBlocks: [{ ...B(1, 'Voice'), source: SOURCE }] });
    const call = s.calls.find((c) => c.url.endsWith('/api/upgrade'));
    assert.deepStrictEqual(call.body.contextBlocks, [{ title: 'Voice', content: 'Voice text' }]);
    assert.doesNotMatch(JSON.stringify(call.body), /claude\.ai/);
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
