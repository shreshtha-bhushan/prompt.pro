/**
 * The whole side panel: built, in real Chrome, connected to the real service worker code and to pages with the real
 * content scripts. Only the server is a stand-in. Build it first: npm run build --prefix panel
 *
 *   node scripts/test-side-panel.js saved|work|looks [part of a test's name]
 *
 * PART=1/2 runs a half of it, PAGES=2 fewer at a time, WEBGL=off without a graphics card, SHOTS=<folder> keeps pictures.
 */
const assert = require('assert');
const { launch } = require('./lib/open-site');
const { openWorld, runTests, until } = require('./lib/open-panel');
const { uuid } = require('./lib/fake-cloud');
const { inEveryState } = require('./lib/panel-looks');

const eq = assert.deepStrictEqual;
const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
const BETA = { id: uuid(101), name: 'Beta', createdAt: '2026-01-02T00:00:00Z' };
const N = (n, title, projectId = null) => ({ id: uuid(n), title, content: `${title} text`, projectId, createdAt: `2026-01-${String(n).padStart(2, "0")}T00:00:00Z` });
const three = () => ({ projects: [ACME, BETA], blocks: [N(1, 'Voice', ACME.id), N(2, 'Beta notes', BETA.id), N(3, 'Playbook')] });
const db = (more = {}) => ({ promptDb: { historyLimit: 50, history: [], library: [], contextBlocks: [], ...more } });
const PROMPT = { title: 'Greeting', text: 'hi', tags: [] };
const inAccount = () => ({ id: uuid(7), title: 'Greeting', text: 'hi' });
const LOG = () => ({ id: uuid(5), text: 'Better prompt', originalText: 'prompt', score: 80, scoreBefore: 40, site: 'claude', strategy: 'enhance', createdAt: '2026-01-01T00:00:00Z' });
/** One prompt and one upgrade on the device, under these ids */
const both = (prompt, upgrade) => db({ library: [{ ...PROMPT, id: prompt }], history: [{ id: upgrade, text: 'Better prompt', originalText: 'prompt', timestamp: 1 }] });
const LOCAL = both('lib_1', 'h_1');

const titles = (list) => list.map((x) => x.title ?? x.text);
const saved = (w) => titles(w.store.promptDb.library);
const history = (w) => titles(w.store.promptDb.history);
const deletions = (w) => w.worker.calls.map((c) => c.body).filter((b) => /^delete(Library|History)$/.test(b?.action));
const pushed = (w) => w.worker.calls.filter((c) => c.body?.action === 'bulkMerge').map((c) => [JSON.parse(Buffer.from(c.auth.split('.')[1], 'base64url')).sub, titles(c.body.library), titles(c.body.history)]);
/** The merge at the start is over */
const synced = (w) => until(() => eq(w.store.syncStatus?.state, 'synced'));
const isRead = (call) => /\/sync(\?|$)/.test(call.url) && call.method === 'GET';
/** Holds the calls that `which` picks until open() */
function gate(which = () => true) {
  let open; const until_ = new Promise((r) => { open = r; }); const g = { held: 0, open, wait: async (call) => { if (which(call) && !g.over) { g.held++; await until_; } } };
  return Object.assign(g, { open: () => { g.over = true; open(); }, reached: (n = 1) => until(() => assert(g.held >= n, 'the server was not asked')) });
}
const saveInChat = async (worker, title) => {
  const { state } = await worker.send('GET_CONTEXT', {});
  eq((await worker.send('SAVE_LIBRARY_ENTRY', { title, text: `${title} text`, tags: [], forAccount: state.accountId })).ok, true);
};
const switchTo = async (worker, id) => { await worker.send('CLEAR_AUTH_SESSION'); if (id) { await worker.local.set({ authSession: require('./lib/open-panel').as(id) }); await new Promise((r) => { setTimeout(r, 160); }); } };
const OLD = { store: { ...db({ history: [{ id: 'h_1', text: 'Old', timestamp: 1 }], library: [{ ...PROMPT, id: 'lib_1' }] }) } };

/** Every delete asks first */
const sayYes = async (p) => { const sheet = p.page.getByRole('dialog', { name: /^Delete this/ }); await sheet.getByRole('button', { name: 'Delete' }).click(); await sheet.waitFor({ state: 'detached' }); };
const removePrompt = async (p, title = 'Greeting') => { await p.tab('Library'); await p.menu(`More for ${title}`, 'Delete'); await sayYes(p); };
const removeUpgrade = async (p) => { await p.tab('History'); await p.page.locator('#p-history .swipe button.row').first().click({ button: 'right' }); await p.page.getByRole('menuitem', { name: 'Delete' }).click(); await sayYes(p); };
const savePrompt = async (p, title) => {
  await p.tab('Library'); await p.page.locator('#p-library').getByRole('button', { name: 'New prompt' }).first().click();
  await p.page.getByLabel('Title').fill(title); await p.page.getByRole('textbox', { name: 'Prompt', exact: true }).fill(`${title} text`); await p.press('Save prompt');
  await until(async () => assert((await p.list('library')).includes(title)));
};
const fillNote = async (p, title, text) => {
  await p.page.locator('#p-context').getByRole('button', { name: 'New note' }).first().click();
  await p.page.getByLabel('Title').fill(title); await p.page.getByRole('textbox', { name: 'Note', exact: true }).fill(text);
};
const signOut = async (p) => { await p.press('Profile and settings'); await p.press('Sign out'); };
const inProject = (project) => ({ projects: [ACME, BETA], currentProjectId: project.id });
const pickProject = async (p, name) => { await p.page.locator('.pane:not([inert])').getByRole('button', { name: /Change project/ }).click(); await p.page.getByRole('radio', { name: new RegExp(name) }).click(); };

// ── What is saved: what the old popup's tests checked and the panel still does ──

const savedTests = {
  'what was deleted on the dashboard is removed here, not sent again': [{ store: both(uuid(7), uuid(5)) }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    eq([saved(w), history(w), w.mine().library, w.mine().history], [[], [], [], []]);
    await p.tab('Library'); await p.sees('Keep prompts you reuse');
  }],
  'a prompt renamed on the dashboard does not come back under its old name': [{ store: both(uuid(7), uuid(5)), account: { library: [{ ...inAccount(), title: 'Hello' }] } }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    await p.tab('Library'); await p.lists('library', ['Hello']);
    eq([saved(w), titles(w.mine().library)], [['Hello'], ['Hello']]);
  }],
  'what this device sent, and the dashboard then deleted, does not come back': [{ store: LOCAL }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    eq([saved(w), history(w), w.mine().library.length, w.mine().history.length], [['Greeting'], ['Better prompt'], 1, 1]);
    w.mine().library = []; w.mine().history = [];
    await p.close(); await w.openPanel();
    await until(() => eq([saved(w), history(w)], [[], []]));
    eq([w.mine().library, w.mine().history], [[], []]);
  }],
  'an item the account did not confirm is sent again, and the user is told': [{ store: LOCAL, hook: null }, async (w) => {
    w.accounts.hook = (call) => (call.body?.action === 'bulkMerge' ? { status: 500, body: {} } : null);
    const p = await w.openPanel(); await p.tab('Library');
    await p.sees("Couldn't reach your account.");
    eq([saved(w), w.mine().library.length], [['Greeting'], 0]);
    w.accounts.hook = null; await p.press('Try again'); await synced(w);
    eq([saved(w), history(w), w.mine().library.length, w.mine().history.length], [['Greeting'], ['Better prompt'], 1, 1]);
    await p.hides("Couldn't reach your account.");
  }],
  'a prompt saved in the panel, and then deleted on the dashboard, does not come back': [{}, async (w) => {
    const p = await w.openPanel(); await synced(w); await savePrompt(p, 'Mine');
    await until(() => eq(titles(w.mine().library), ['Mine']));
    w.mine().library = []; await p.close(); await w.openPanel();
    await until(() => eq(saved(w), []));
    eq(w.mine().library, []);
  }],
  'a prompt saved in the panel while the account is being read is kept': [{}, async (w) => {
    const g = gate(isRead); w.accounts.hook = g.wait;
    const p = await w.openPanel(); await g.reached(); await savePrompt(p, 'Mine'); g.open(); await synced(w);
    await until(() => eq([saved(w), titles(w.mine().library)], [['Mine'], ['Mine']]));
  }],
  'a prompt missing from the whole list of a large account was deleted there, and goes here too': [{ store: both(uuid(7), uuid(5)), account: { library: Array.from({ length: 1200 }, (_, n) => ({ id: uuid(1000 + n), title: `P${n}`, text: 'x' })) } }, async (w) => {
    await w.openPanel(); await synced(w);
    eq([saved(w).length, saved(w).includes('Greeting'), w.mine().library.length], [1200, false, 1200]);
  }],
  'a prompt missing from the full answer of an older server is kept, but not sent again': [{ store: both(uuid(7), uuid(5)), account: { library: Array.from({ length: 1000 }, (_, n) => ({ id: uuid(1000 + n), title: `P${n}`, text: 'x' })) } }, async (w) => {
    w.accounts.complete = false; await w.openPanel(); await synced(w);
    eq([saved(w).length, saved(w).includes('Greeting'), w.mine().library.length], [1001, true, 1000]);
  }],
  'signing out does not send back what the dashboard deleted': [{ account: { library: [inAccount()], history: [LOG()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w); w.mine().library = []; w.mine().history = [];
    await signOut(p); await until(() => eq(w.store.authSession, undefined));
    eq([w.mine().library, w.mine().history, saved(w), history(w)], [[], [], [], []]);
    await p.sees('Good', {}); await p.hides('Asha');
  }],
  'deleting removes an upgrade and a prompt from the account, once Undo is over': [{ account: { library: [inAccount()], history: [LOG()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    await removeUpgrade(p); await p.toast('Deleted from history'); await p.lists('history', []);
    await removePrompt(p); await p.toast('Prompt deleted'); await p.lists('library', []);
    eq(deletions(w), []); await w.wait(8000);
    await until(() => eq(deletions(w), [{ action: 'deleteHistory', id: uuid(5), text: 'Better prompt' }, { action: 'deleteLibrary', id: uuid(7) }]));
    await until(() => eq([w.mine().history, w.mine().library, w.store.pendingDeletes], [[], [], []]));
  }],
  'Undo brings both back, and nothing is sent': [{ account: { library: [inAccount()], history: [LOG()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    await removeUpgrade(p); await p.toast('Deleted from history'); await p.undo(); await p.lists('history', ['Prompt']);
    await removePrompt(p); await p.toast('Prompt deleted'); await p.undo(); await p.lists('library', ['Greeting']);
    await w.wait(8000); eq([deletions(w), w.mine().history.length, w.mine().library.length], [[], 1, 1]);
  }],
  'deleting items still under their local ids removes the account\'s copies': [{ store: LOCAL }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    eq([w.mine().library.length, w.mine().history.length], [1, 1]);
    await removeUpgrade(p); await p.lists('history', []); await removePrompt(p); await p.lists('library', []); await w.wait(8000);
    await until(() => eq([saved(w), history(w), w.mine().library, w.mine().history], [[], [], [], []]));
  }],
  'a deletion the account refuses brings the item back and says so': [{ account: { library: [inAccount()], history: [LOG()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    w.accounts.hook = (call) => (/^delete/.test(call.body?.action) ? { status: 400, body: {} } : null);
    await removeUpgrade(p); await p.lists('history', []); await w.wait(8000);
    await p.toast("Couldn't delete. Check your connection and try again."); await p.lists('history', ['Prompt']);
    await removePrompt(p); await p.lists('library', []); await w.wait(8000); await p.lists('library', ['Greeting']);
    eq([w.mine().history.length, w.mine().library.length], [1, 1]);
  }],
  'without a connection a deletion stays hidden, and goes out when there is one': [{ store: LOCAL }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    w.accounts.hook = () => { throw new Error('offline'); };
    await removePrompt(p); await p.lists('library', []); await w.wait(8000); await p.lists('library', []);
    eq(w.mine().library.length, 1);
    w.accounts.hook = null; w.worker.online(); await until(() => eq(w.mine().library, []));
  }],
  'with an ended session a deletion waits for the same account': [{ account: { library: [inAccount()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w);
    await w.worker.local.set({ authExpired: true, authSession: { ...w.store.authSession, token: require('./lib/boot-worker').expired({ sub: 'user_1' }) } });
    await removePrompt(p); await p.lists('library', []); await w.wait(8000); eq(w.mine().library.length, 1);
    await w.website('user_1'); await w.wait(1000); await until(() => eq(w.mine().library, [])); await p.lists('library', []);
  }],
  'items deleted while a merge is running do not come back': [{ store: LOCAL, account: { library: [inAccount()], history: [LOG()] } }, async (w) => {
    const g = gate(isRead); w.accounts.hook = g.wait;
    const p = await w.openPanel(); await g.reached(); await removeUpgrade(p); await p.lists('history', []); await removePrompt(p); await p.lists('library', []);
    g.open(); await synced(w); eq([saved(w), history(w)], [[], []]);
    await w.wait(8000); await until(() => eq([w.mine().library, w.mine().history], [[], []])); eq([saved(w), history(w)], [[], []]);
  }],
  'a prompt that the dashboard made a note: the pushed copy goes too, by its words': [{ account: { library: [inAccount()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w); w.mine().library = [{ ...inAccount(), id: uuid(8) }];
    await removePrompt(p); await w.wait(8000);
    await until(() => eq(deletions(w).map((d) => d.id).sort(), [uuid(7), uuid(8)])); eq([saved(w), w.mine().library], [[], []]);
  }],
  'signing out sends a deletion that still waits first': [{ account: { library: [inAccount()] } }, async (w) => {
    const g = gate((call) => call.body?.action === 'deleteLibrary'); w.accounts.hook = g.wait;
    const p = await w.openPanel(); await synced(w); await removePrompt(p); await p.lists('library', []); await signOut(p); await g.reached();
    assert(w.store.authSession, 'signed out while the deletion was under way');
    g.open(); await until(() => eq([w.mine().library, w.store.authSession], [[], undefined]));
  }],
  '[R] a deletion that waits when another account signs in is made only in its own': [{ account: { library: [inAccount()] }, others: { user_2: { projects: [], blocks: [], library: [inAccount()] } } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await removePrompt(p); await p.lists('library', []);
    await switchTo(w.worker, 'user_2'); await p.sees('Ben.'); await w.wait(8000); await synced(w);
    eq([deletions(w), w.mine('user_2').library.length], [[], 1]);
    await p.tab('Library'); await p.lists('library', ['Greeting']);
    await switchTo(w.worker, 'user_1'); await p.sees('Asha.'); await w.wait(1000);
    await until(() => eq([w.mine().library, w.mine('user_2').library.length], [[], 1])); await p.tab('Library'); await p.lists('library', []);
  }],
  'signed out, both are deleted on the device alone, and notes stay': [{ who: null, store: db({ library: [{ ...PROMPT, id: 'l1' }], history: [{ id: 'h1', text: 'Better prompt', timestamp: 1 }], contextBlocks: [N(1, 'Voice')] }) }, async (w) => {
    const p = await w.openPanel(); await removeUpgrade(p); await p.lists('history', []); await removePrompt(p); await p.lists('library', []); await w.wait(8000);
    eq([saved(w), history(w), w.store.promptDb.contextBlocks.length, w.worker.calls], [[], [], 1, []]);
  }],
  'what was saved in a chat never reaches the next account': [{ before: async (b) => { await saveInChat(b, 'Private'); await b.send('ADD_HISTORY', { text: 'Private' }); await switchTo(b, 'user_2'); } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Library'); await p.sees('Keep prompts you reuse');
    eq([pushed(w), saved(w), history(w)], [[], [], []]);
  }],
  'it survives the first merge of its own account, which removes the last account\'s older things': [{ ...OLD, before: async (b) => { await switchTo(b, 'user_2'); await saveInChat(b, 'Mine'); await b.send('ADD_HISTORY', { text: 'Mine' }); } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Library'); await p.lists('library', ['Mine']);
    eq([pushed(w), saved(w), history(w)], [[['user_2', ['Mine'], ['Mine']]], ['Mine'], ['Mine']]);
  }],
  'a prompt saved signed out goes to whoever signs in next': [{ before: async (b) => { await switchTo(b, null); await saveInChat(b, 'Signed out'); await switchTo(b, 'user_2'); } }, async (w) => {
    await w.openPanel(); await synced(w); eq([pushed(w), saved(w)], [[['user_2', ['Signed out'], []]], ['Signed out']]);
  }],
  'a merge under way when another account signs in sends and keeps nothing of the first': [{ store: { ...LOCAL } }, async (w) => {
    const g = gate(isRead); w.accounts.hook = g.wait; const p = await w.openPanel(); await g.reached();
    await switchTo(w.worker, 'user_2'); await saveInChat(w.worker, 'Mine'); g.open(); await p.sees('Ben.');
    await until(() => eq([pushed(w), saved(w), w.store.lastUserId], [[['user_2', ['Mine'], []]], ['Mine'], 'user_2']));
  }],
  'history from before it named its account still syncs to the same account': [{ store: db({ history: [{ id: 'h_1', text: 'Old', timestamp: 1 }] }) }, async (w) => {
    await w.openPanel(); await synced(w); eq([pushed(w), history(w)], [[['user_1', [], ['Old']]], ['Old']]);
  }],
  'an upgrade and a prompt made while a merge is running are kept': [{ store: LOCAL }, async (w) => {
    const g = gate((call) => call.body?.action === 'bulkMerge'); w.accounts.hook = g.wait; await w.openPanel(); await g.reached();
    await w.worker.send('ADD_HISTORY', { text: 'Meanwhile' }); await saveInChat(w.worker, 'Mine'); g.open(); await synced(w);
    eq([history(w).sort(), saved(w).sort()], [['Better prompt', 'Meanwhile'], ['Greeting', 'Mine']]);
  }],

  // ── Projects and notes ──
  'a project shows only its own notes': [{ account: three() }, async (w) => {
    const p = await w.openPanel(); await p.tab('Context'); await p.lists('context', ['Playbook']);
    await pickProject(p, 'Acme Co'); await p.lists('context', ['Voice']);
    assert.doesNotMatch(await p.page.locator('#p-context').innerText(), /General|Playbook/); eq(w.store.currentProjectId, ACME.id);
  }],
  'a new project becomes the current one, and new notes go into it, turned on': [{}, async (w) => {
    const p = await w.openPanel(); await p.tab('Context'); await p.sees('Tell the AI once');
    await p.page.locator('.pane:not([inert])').getByRole('button', { name: /Change project/ }).click(); await p.press('New project');
    await p.page.getByRole('textbox', { name: 'Name' }).fill('Acme Co'); await p.page.keyboard.press('Enter'); await p.sees('Nothing saved for Acme Co');
    await fillNote(p, 'Voice', 'Warm'); await p.press('Save note'); await p.lists('context', ['Voice']);
    eq(w.mine().blocks[0].projectId, w.mine().projects[0].id); eq(await p.page.getByRole('switch', { name: 'Voice' }).isChecked(), true);
  }],
  'a name that is taken is explained and stays in the field': [{ account: three() }, async (w) => {
    const p = await w.openPanel(); await p.tab('Context'); await p.page.locator('#p-context').getByRole('button', { name: /Change project/ }).click(); await p.press('New project');
    await p.page.getByRole('textbox', { name: 'Name' }).fill('acme co'); await p.page.keyboard.press('Enter');
    await p.sees('You already have a project called acme co.'); eq(await p.page.getByRole('textbox', { name: 'Name' }).inputValue(), 'acme co');
  }],
  'a project can be renamed, and deleting it says how many notes go': [{ account: three(), store: inProject(ACME) }, async (w) => {
    const p = await w.openPanel(); await p.tab('Context'); await p.lists('context', ['Voice']); await p.menu('Project options', 'Rename project');
    eq(await p.page.getByRole('textbox', { name: 'Name' }).inputValue(), 'Acme Co'); await p.page.getByRole('textbox', { name: 'Name' }).fill('Acme Inc'); await p.page.keyboard.press('Enter');
    await until(() => eq(w.mine().projects[0].name, 'Acme Inc')); await p.menu('Project options', 'Delete project');
    await p.sees('This deletes the project and its 1 note from this device and your account. You can’t undo it.');
    await p.press('Delete project'); await p.lists('context', ['Playbook']); eq(titles(w.mine().blocks), ['Beta notes', 'Playbook']);
  }],
  'a note can be turned on, edited, moved and deleted': [{ account: three() }, async (w) => {
    const p = await w.openPanel(); await p.tab('Context'); await p.page.getByRole('switch', { name: 'Playbook' }).click();
    await until(() => eq(w.store.promptDb.contextBlocks.find((b) => b.title === 'Playbook').active, true));
    await p.press('Edit Playbook'); const text = p.page.getByRole('textbox', { name: 'Note', exact: true }); eq(await text.inputValue(), 'Playbook text'); await text.fill('New text');
    await p.page.locator('.choose').click(); await p.page.getByRole('menuitemradio', { name: 'Beta' }).click(); await p.press('Save note'); await p.lists('context', []);
    const note = w.mine().blocks.find((b) => b.id === uuid(3)); eq([note.content, note.projectId, w.mine().blocks.length], ['New text', BETA.id, 3]);
    await pickProject(p, 'Beta'); await until(async () => eq((await p.list('context')).sort(), ['Beta notes', 'Playbook']));
    await p.press('Edit Playbook'); await p.press('Delete note'); await sayYes(p); await p.toast('Note deleted'); await p.lists('context', ['Beta notes']);
    await w.wait(8000); await until(() => eq(w.mine().blocks.length, 2));
  }],
  'a failed save keeps the typed text': [{}, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Context'); w.accounts.hook = () => { throw new Error('offline'); };
    await fillNote(p, 'Voice', 'Typed a lot'); await p.press('Save note'); await p.sees("Couldn't save. Check your connection. Your text is still here.");
    eq(await p.page.getByRole('textbox', { name: 'Note', exact: true }).inputValue(), 'Typed a lot');
    w.accounts.hook = null; await p.page.locator('.sheet form button[type=submit], .sheet form .cta').first().click(); await p.lists('context', ['Voice']);
  }],
  'text being typed survives a refresh': [{ account: three() }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Context'); await p.lists('context', ['Playbook']); await fillNote(p, 'Half', 'typed');
    w.mine().blocks.push(N(4, 'From dashboard')); await w.worker.send('GET_CONTEXT', { refresh: 'always' }); await p.lists('context', ['Playbook', 'From dashboard']);
    eq(await p.page.getByRole('textbox', { name: 'Note', exact: true }).inputValue(), 'typed');
  }],
  'signed out, notes still work and projects ask for sign-in': [{ who: null }, async (w) => {
    const p = await w.openPanel(); await p.tab('Context'); await p.page.locator('#p-context').getByRole('button', { name: /Change project/ }).click();
    await p.sees('Sign in to keep a separate set of notes for each client or project.'); await p.page.keyboard.press('Escape');
    await fillNote(p, 'Note', 'x'); await p.press('Save note'); await p.lists('context', ['Note']); eq(w.worker.calls, []);
  }],
  'the plan limit stops a new note but not an edit': [{ tier: 'free', account: { blocks: Array.from({ length: 15 }, (_, i) => N(i + 1, `Note ${i + 1}`)) } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Context'); await until(async () => eq((await p.list('context')).length, 15)); await until(() => assert(w.store.entitlementSnapshot));
    await p.press('New note'); await p.sees('All 15 notes are used'); await p.press('Not now');
    await p.press('Edit Note 1'); await p.page.getByRole('textbox', { name: 'Note', exact: true }).fill('changed'); await p.press('Save note');
    await until(() => eq([w.mine().blocks.length, w.mine().blocks[0].content], [15, 'changed']));
  }],
  'a plan without a limit takes a 51st note': [{ tier: 'max', account: { blocks: Array.from({ length: 50 }, (_, n) => ({ ...N(1, `Note ${n}`), id: uuid(200 + n) })) } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await until(() => assert(w.store.entitlementSnapshot)); await p.tab('Context'); await until(async () => eq((await p.list('context')).length, 50));
    await fillNote(p, 'One more', 'x'); await p.press('Save note'); await until(() => eq(w.mine().blocks.length, 51));
  }],
  'saving again after a lost answer adds no second copy': [{}, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Context');
    w.accounts.hook = async (call) => { if (call.body?.action !== 'saveBlock') return null; w.accounts.hook = null; await w.accounts.server(call); throw new Error('answer lost'); };
    await fillNote(p, 'Voice', 'x'); await p.press('Save note'); await p.sees(/Couldn't save/);
    await p.page.locator('.sheet form .cta').click(); await p.lists('context', ['Voice']); eq(w.mine().blocks.length, 1);
  }],
  'a refresh that fails says so and keeps the notes': [{ account: three() }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Context'); await p.lists('context', ['Playbook']); w.accounts.hook = () => ({ status: 503, body: {} });
    await w.worker.send('SYNC_ACCOUNT'); await p.sees("Couldn't reach your account."); await p.lists('context', ['Playbook']);
  }],
  'text is shown as text, never as HTML': [{ account: { projects: [{ ...ACME, name: '<img src=x onerror=window.__x=1>' }], blocks: [{ ...N(1, '<img src=x onerror=window.__x=1>', ACME.id), content: '<b>x</b>' }], library: [{ id: uuid(9), title: '<i>t</i>', text: '<img src=x onerror=window.__x=1>' }], history: [{ ...LOG(), text: '<script>window.__x=1</script>', originalText: '<b>o</b>' }] }, store: inProject(ACME) }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('Context'); await p.sees('<b>x</b>'); await p.tab('Library'); await p.sees('<i>t</i>'); await p.tab('History');
    await p.page.locator('#p-history .swipe button.row').first().click(); await p.sees('<script>window.__x=1</script>'); eq(await p.page.evaluate(() => window.__x), undefined);
  }],
  'the merge neither sends nor brings back context notes': [{ account: three(), store: LOCAL }, async (w) => {
    w.accounts.hook = async (call) => { if (!isRead(call)) return null; w.accounts.hook = null; const res = await w.accounts.server(call); return { ...res, body: { ...res.body, contextBlocks: [{ id: 'old', title: 'From old sync', content: 'x' }] } }; };
    await w.openPanel(); await synced(w);
    eq(w.asked('bulkMerge').map((b) => b.contextBlocks), [[]]); assert(!JSON.stringify(w.store.promptDb).includes('From old sync'));
  }]
};

// ── The whole job, from the message to the chat and back ──

const DRAFT = 'write a post';
const better = (text = DRAFT) => `better: ${text}`;
const upgradePosts = (w) => w.worker.calls.filter((c) => c.url.endsWith('/api/upgrade') && c.method === 'POST');
const pressUpgrade = async (p, words = DRAFT) => { await p.page.locator('.msgc .draft').getByText(words, { exact: true }).waitFor(); await p.page.locator('.msgc .cta', { hasText: 'Upgrade' }).click(); };
const waits = (p) => p.sees('Upgrading your message');
const hasResult = async (p, text = better()) => { await p.button('Replace message').waitFor(); await until(async () => eq(await p.page.getByLabel('Upgraded message, you can edit it').innerText(), text)); };
const noPage = (p) => until(async () => eq(await p.page.locator('.push').count(), 0));
const credits = (p, n) => until(async () => assert.match(await p.page.locator('#p-home .credits').getAttribute('aria-label') ?? await p.page.locator('#p-home .credits').innerText(), new RegExp(`(^|\\D)${n}\\D`)));

const everySite = Object.fromEntries(['ChatGPT', 'Claude', 'Gemini', 'Gemini (older page)', 'Grok'].map((site) => [`[R] ${site}: Replace, edit, Undo: the edit stays until the user chooses`, [{}, async (w) => {
  const c = await w.openChat(site, { text: DRAFT }); const p = await w.openPanel();
  await pressUpgrade(p); await hasResult(p); await c.says(DRAFT);
  await p.press('Replace message'); await p.toast('Message replaced'); await c.says(better()); await noPage(p);
  await c.more(' and more'); await c.says(`${better()} and more`);
  await p.undo(); await p.sees('Undo would remove what you wrote since.'); await c.says(`${better()} and more`);
  await p.press('Keep my message'); await c.says(`${better()} and more`);
  // And without an edit it goes back at once
  await pressUpgrade(p, `${better()} and more`); await hasResult(p, better(`${better()} and more`)); await p.press('Replace message'); await p.toast('Message replaced'); await p.undo(); await c.says(`${better()} and more`);
}]]));

const inEveryMode = Object.fromEntries([['Quick', 'quick', 1], ['Advanced', 'advanced', 5], ['Max', 'max', 10]].map(([name, mode, cost]) => [`[R] left after sending, in ${name}: true cost, chat untouched, one History item, nothing opens`, [{ tier: 'max', store: { selectedOptimizeMode: mode } }, async (w) => {
  const c = await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); const g = gate(); w.server.running = g.wait;
  await until(() => assert(w.store.entitlementSnapshot)); await p.page.locator('.msgc .cta', { hasText: new RegExp(`${cost}\\b`) }).waitFor(); await pressUpgrade(p); await waits(p); await g.reached();
  await p.press('Back'); await p.toast(`Still finishing. This may use ${cost} credit${cost === 1 ? '' : 's'}.`); await noPage(p); g.open();
  await until(() => eq(history(w), [better()])); await credits(p, 100 - cost); await p.page.waitForTimeout(500); await noPage(p);
  await c.says(DRAFT); eq([w.server.charges, w.store.upgrades], [[cost], []]); await p.tab('History'); await p.lists('history', ['Write a post']);
}]]));

const workTests = {
  ...everySite,
  '[R] the project changed during an upgrade: the first one\'s notes were sent, Home shows the new one': [{ account: three(), store: inProject(ACME) }, async (w) => {
    await w.openChat('Claude', { text: DRAFT }); const p = await w.openPanel(); await synced(w);
    await until(() => eq(w.store.promptDb.contextBlocks.find((b) => b.title === 'Voice').active, true));
    const g = gate(); w.server.running = g.wait; await pressUpgrade(p); await waits(p); await g.reached();
    eq((await w.worker.send('CONTEXT_SET_PROJECT', { id: BETA.id, site: 'claude' })).ok, true); g.open(); await hasResult(p); await p.sees('Used 1 note');
    eq(upgradePosts(w).map((c) => c.body.contextBlocks), [[{ title: 'Voice', content: 'Voice text' }]]);
    await p.press('Back'); await noPage(p); await p.page.locator('#p-home').getByRole('button', { name: 'Project: Beta. Change project' }).waitFor();
  }],
  '[R] another account signs in during an upgrade: it sees nothing, the first has it later, both balances are the server\'s': [{ store: { selectedOptimizeMode: 'advanced' } }, async (w) => {
    const c = await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); await until(() => assert(w.store.entitlementSnapshot)); await p.page.locator('.msgc .cta', { hasText: '5 credits' }).waitFor(); const g = gate(); w.server.running = g.wait;
    await pressUpgrade(p); await waits(p); await g.reached(); await w.websiteSignsOut(); await w.website('user_2'); await p.sees('Ben.'); await noPage(p); g.open();
    await until(() => eq(w.server.requests.size && [...w.server.requests.values()][0].state, 'done')); await p.page.waitForTimeout(600);
    await credits(p, 50); await noPage(p); await p.tab('History'); await p.sees('No upgrades yet'); assert(!(await p.page.locator('body').innerText()).includes('better')); await c.says(DRAFT);
    await w.websiteSignsOut(); await w.website('user_1'); await p.sees('Asha.'); await credits(p, 95); await p.tab('History'); await p.lists('history', ['Write a post']); eq(w.server.charges, [5]);
  }],
  ...inEveryMode,
  '[R] the panel closed and opened during an upgrade: it goes on, and its result is there': [{}, async (w) => {
    const c = await w.openChat('ChatGPT', { text: DRAFT }); let p = await w.openPanel(); const g = gate(); w.server.running = g.wait; await pressUpgrade(p); await waits(p); await g.reached(); await p.close();
    p = await w.openPanel(); await waits(p); await p.close(); g.open(); await until(() => eq(w.store.upgrades[0].state, 'done')); p = await w.openPanel(); await hasResult(p);
    await p.press('Replace message'); await c.says(better()); eq([w.server.charges, history(w)], [[1], [better()]]);
  }],
  '[R] the panel closed and opened during a delete: it is sent once': [{ account: { history: [LOG()] } }, async (w) => {
    let p = await w.openPanel(); await synced(w); await removeUpgrade(p); await p.toast('Deleted from history'); await p.close(); p = await w.openPanel(); await synced(w); await p.tab('History'); await p.sees('No upgrades yet'); eq(deletions(w), []);
    await w.wait(8000); await until(() => eq([deletions(w).length, w.mine().history], [1, []])); await w.wait(20000); eq(deletions(w).length, 1);
  }],
  '[R] the worker stopped, and nothing else wakes it: the panel that waits does': [{}, async (w) => {
    await w.openChat('Claude', { text: DRAFT }); const p = await w.openPanel(); const g = gate(); w.server.running = g.wait; await pressUpgrade(p); await waits(p); await g.reached();
    w.sleep(); g.open(); await p.page.waitForTimeout(500); await waits(p); await p.page.waitForTimeout(16000); await w.wait(5000); await hasResult(p); eq([w.server.charges, history(w)], [[1], [better()]]);
  }],
  '[R] Insert asks before it takes the place of a message': [{ account: { library: [inAccount()] } }, async (w) => {
    const c = await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); await synced(w); await p.tab('Library'); await p.press('Insert'); await p.sees('Your chat has a message'); await c.says(DRAFT);
    await p.press('Replace anyway'); await p.toast('Inserted in ChatGPT'); await c.says(PROMPT.text); await p.press('Undo'); await c.says(DRAFT);
  }],
  '[R] the worker stopped during an upgrade: one charge, and the result': [{}, async (w) => {
    const c = await w.openChat('Claude', { text: DRAFT }); const p = await w.openPanel(); const g = gate(); w.server.running = g.wait; await pressUpgrade(p); await waits(p); await g.reached();
    w.restart(); await w.wait(5000); await waits(p); g.open(); await w.wait(5000); await hasResult(p); await p.press('Replace message'); await c.says(better()); eq([w.server.charges, history(w)], [[1], [better()]]);
  }],
  '[R] the worker stopped during a delete: it is sent once when it is due': [{ account: { library: [inAccount()] } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await removePrompt(p); await p.toast('Prompt deleted'); w.restart(); await w.wait(2000); eq(w.mine().library.length, 1);
    await w.wait(8000); await until(() => eq([deletions(w).length, w.mine().library], [1, []])); await p.lists('library', []); w.restart(); await w.wait(20000); eq(deletions(w), []);
  }],
  '[R] two windows, ChatGPT and Claude, an upgrade in each: each result goes to its own chat': [{}, async (w) => {
    const a = await w.openChat('ChatGPT', { text: 'first message' }); const b = await w.openChat('Claude', { text: 'second message', windowId: 2 }); const one = await w.openPanel(); const two = await w.openPanel({ windowId: 2 });
    const g = gate((call) => call.body.text === 'first message'); w.server.running = g.wait; await pressUpgrade(one, 'first message'); await waits(one); await g.reached(); await pressUpgrade(two, 'second message');
    await hasResult(two, better('second message')); await waits(one); g.open(); await hasResult(one, better('first message'));
    await two.press('Replace message'); await b.says(better('second message')); await a.says('first message'); await one.press('Replace message'); await a.says(better('first message')); await b.says(better('second message'));
  }],
  '[R] the chat moves to another conversation before Replace: nothing is written there': [{}, async (w) => {
    const c = await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); await pressUpgrade(p); await hasResult(p); await w.move(c, '/c/another'); await p.press('Replace message'); await p.sees('ChatGPT isn’t open here'); await p.sees('Copy the text'); await c.says(DRAFT);
  }],
  '[R] a new user cancels the sign-in, or it takes too long: back at the choice, and nothing changed': [{ who: null, store: { firstUse: { welcomed: false, upgraded: false } } }, async (w) => {
    await w.openChat('ChatGPT'); const p = await w.openPanel(); await p.press('Sign in'); await p.sees('Finish signing in'); eq(w.worker.opened, ['https://app.promptpro.one/dashboard']);
    await p.press('Cancel'); await p.sees('Better prompts, in the chat you already use'); eq([w.store.signIn, w.store.authSession], [undefined, undefined]);
    await p.press('Sign in'); await p.sees('Finish signing in'); await w.wait(10 * 60 * 1000 + 1000); await p.sees('Sign-in took too long'); await p.press('Try again'); await p.sees('Finish signing in');
    await w.website('user_1'); await p.sees('Upgrade a rough prompt'); await p.press('Next'); await p.press('Write my first prompt'); await p.sees('You are signed in'); await p.press('Back to ChatGPT'); await p.sees('Ready in ChatGPT'); eq(w.active(1).url, 'https://chatgpt.com/');
  }],
  '[R] the session ended: Home says so, Cancel changes nothing, and signing in goes on': [{ store: { authExpired: true, ...db({ library: [{ ...PROMPT, id: uuid(7) }] }) }, account: { library: [inAccount()] }, before: (b) => b.local.set({ authSession: { ...require('./lib/open-panel').as('user_1'), token: require('./lib/boot-worker').expired({ sub: 'user_1' }) } }) }, async (w) => {
    await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); await p.sees('Your session ended.'); await p.page.locator('.msgc .cta').click(); await p.sees('Finish signing in'); await p.press('Cancel'); await p.hides('Finish signing in');
    await p.tab('Library'); await p.lists('library', ['Greeting']); await p.press('Sign in'); await p.sees('Finish signing in'); await w.website('user_1'); await p.hides('Finish signing in'); await until(() => eq(w.store.authExpired, false));
    await p.sees('Asha.'); await p.press('Back to ChatGPT'); await pressUpgrade(p); await hasResult(p);
  }],
  'out of credits, and refused by the server: it says why and never rewrites by itself': [{ balance: { user_1: 0, user_2: 0 } }, async (w) => {
    const c = await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); await p.sees('No credits left.'); eq(upgradePosts(w), []); await p.page.locator('.msgc .ghost.wide').click(); await p.button('Replace message').waitFor(); eq([upgradePosts(w), w.server.charges], [[], []]); await c.says(DRAFT);
  }],
  'notes go into the message and out of it again': [{ account: three(), store: inProject(ACME) }, async (w) => {
    const c = await w.openChat('Grok', { text: DRAFT }); const p = await w.openPanel(); await synced(w); await p.tab('Context'); await p.press('Add'); await p.sees('In your Grok message'); await until(async () => assert.match(await c.ui.text(), /Voice text[^]*write a post/)); await p.press('Remove'); await c.says(DRAFT);
  }]
};

// ── Keyboard, reduced motion, sizes ──

/** Tabs to the button or field with this name. The focus must be there and visible at every stop. */
async function reach(p, name) {
  const wanted = name instanceof RegExp ? name : new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  for (let i = 0; i < 70; i++) {
    const at = await p.page.evaluate(() => {
      const el = document.activeElement; const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      const by = el.getAttribute('aria-labelledby')?.split(' ').map((id) => document.getElementById(id)?.textContent).join(' ');
      const ring = (x) => [null, '::before', '::after'].some((part) => { const c = getComputedStyle(x, part); return c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) > 0; });
      return { name: (el.getAttribute('aria-label') || by || el.labels?.[0]?.textContent || el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '), body: el === document.body, hidden: !!el.closest('[inert],[aria-hidden=true]'),
        seen: r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth, ring: ring(el) || s.boxShadow !== 'none' || [...el.querySelectorAll('*')].some(ring) || ['.find', '.fld', '.card'].some((around) => { const x = el.closest(around); return x && (ring(x) || getComputedStyle(x).boxShadow.includes('2px')); }), container: el.tabIndex === -1 };
    });
    if (wanted.test(at.name)) { assert(at.seen, `${at.name} is off the screen`); assert(at.ring || at.container, `the focus on ${at.name} cannot be seen`); return; }
    if (i) { assert(!at.hidden, `the focus is on something hidden: ${at.name}`); assert(at.container || at.body || (at.seen && at.ring), `the focus on "${at.name}" cannot be seen`); }
    await p.page.keyboard.press('Tab'); await p.page.waitForTimeout(20);
  }
  throw new Error(`could not reach ${name} with Tab`);
}
const hasFocus = async (p, after) => {
  await until(async () => assert(await p.page.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest('[inert]')), `the focus is lost after ${after}`), 2500);
};

/** Sign in, choose a project, add notes, upgrade, replace, undo, delete, undo: with the keyboard alone */
async function wholePath(w, { calm = false } = {}) {
  const key = async (p, name, k = 'Enter') => { await reach(p, name); await p.page.keyboard.press(k); };
  const c = await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel({ calm });
  if (calm) await p.page.evaluate(() => {
    // Everything that moves, looked at in every frame
    window.__moved = new Set();
    const places = ['transform', 'translate', 'scale', 'rotate', 'height', 'width', 'top', 'left', 'offsetDistance', 'clipPath'];
    (function look() {
      for (const a of document.getAnimations()) {
        const { duration } = a.effect.getComputedTiming(); if (a.playState !== 'running' || duration < 20) continue;
        const keys = a.effect.getKeyframes(); const moves = places.filter((k) => new Set(keys.map((f) => f[k]).filter((v) => v !== undefined)).size > 1);
        if (moves.length) window.__moved.add(`${a.effect.target?.className} ${a.animationName ?? a.transitionProperty ?? 'script'} ${moves} ${duration}`);
      }
      requestAnimationFrame(look);
    }());
  });
  await key(p, 'Sign in'); await p.sees('Finish signing in'); await w.website('user_1'); await p.sees('Upgrade a rough prompt'); await hasFocus(p, 'signing in');
  await key(p, 'Next'); await p.sees('What leaves your device'); await key(p, 'Write my first prompt'); await p.sees('You are signed in', { exact: true }); await hasFocus(p, 'Write my first prompt'); await key(p, 'Back to ChatGPT'); await p.sees('Ready in ChatGPT'); await synced(w);
  await key(p, /^Project: .*Change project/); await p.page.getByRole('radio', { name: /General/ }).waitFor(); await hasFocus(p, 'opening the projects'); await reach(p, /General|Acme|Beta/);
  await p.page.keyboard.press('Home').catch(() => {}); await until(async () => { if (w.store.currentProjectId === ACME.id) return; await p.page.keyboard.press('ArrowDown'); await p.page.waitForTimeout(80); assert.strictEqual(w.store.currentProjectId, ACME.id); }, 5000);
  await p.page.keyboard.press('Escape'); await hasFocus(p, 'closing the projects'); await until(async () => eq(await p.page.locator('.app').getAttribute('inert'), null));
  await reach(p, 'Home'); for (let i = 0; i < 3; i++) await p.page.keyboard.press('ArrowRight'); await p.page.locator('#p-context:not([inert])').waitFor(); await hasFocus(p, 'changing the tab with the arrows');
  await p.page.keyboard.press('Shift+Tab'); await key(p, 'Voice', ' '); await until(() => eq(w.store.promptDb.contextBlocks.find((b) => b.title === 'Voice').active, false)); await p.page.keyboard.press(' '); await until(() => eq(w.store.promptDb.contextBlocks.find((b) => b.title === 'Voice').active, true));
  await key(p, 'Context'); await p.page.keyboard.press('Home'); await p.page.locator('#p-home:not([inert])').waitFor(); await key(p, 'Add 1 note to your message'); await until(async () => assert.match(await c.ui.text(), /Voice text/));
  await key(p, 'Upgrade'); await hasResult(p); await hasFocus(p, 'the result'); await key(p, 'Replace message'); await until(async () => assert.match(await c.ui.text(), /better: write a post/)); await noPage(p); await hasFocus(p, 'Replace');
  await key(p, 'Undo'); await until(async () => assert.doesNotMatch(await c.ui.text(), /better:/)); await hasFocus(p, 'Undo of Replace');
  await reach(p, 'Home'); await p.page.keyboard.press('ArrowRight'); await p.lists('history', ['Write a post']); await key(p, /^Write a post/, 'Delete'); await p.button('Keep').waitFor(); await hasFocus(p, 'the question'); await key(p, /^Delete$/); await p.lists('history', []); await hasFocus(p, 'a delete'); await key(p, 'Undo'); await p.lists('history', ['Write a post']); await hasFocus(p, 'Undo of the delete');
  await key(p, /^Write a post/); await p.button('Back').waitFor(); await hasFocus(p, 'opening an upgrade'); await p.page.keyboard.press('Escape'); await noPage(p); await hasFocus(p, 'Escape');
  if (calm) eq(await p.page.evaluate(() => [...window.__moved]), []);
}
const NEW_USER = { who: null, account: three(), store: { firstUse: { welcomed: false, upgraded: false } } };

const looksTests = {
  'the rows of History that nobody sees are not drawn': [{ account: { history: Array.from({ length: 50 }, (_, n) => ({ ...LOG(), id: uuid(100 + n), originalText: `Message ${n}` })) } }, async (w) => {
    const p = await w.openPanel(); await synced(w); await p.tab('History'); await until(async () => eq((await p.list('history')).length, 50));
    const drawn = () => p.page.evaluate(() => [...document.querySelectorAll('#p-history .swipe button.row')].filter((b) => b.checkVisibility({ contentVisibilityAuto: true })).length);
    await until(async () => { const n = await drawn(); assert(n > 5 && n < 35, `${n} of 50 rows are drawn`); }, 2500);
    await p.page.locator('#p-history').evaluate((el) => { el.scrollTop = el.scrollHeight; }); await p.sees('Message 49');
  }],
  'at rest nothing turns, not even where nobody can see it': [{ account: { library: [inAccount()], history: [LOG()] } }, async (w) => {
    await w.openChat('ChatGPT', { text: DRAFT }); const p = await w.openPanel(); await synced(w);
    const turning = () => p.page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => `${a.animationName ?? a.transitionProperty} in ${a.effect.target?.closest('button, .pane, .push')?.textContent}`));
    for (const tab of ['History', 'Library', 'Context', 'Home']) { await p.tab(tab); await until(async () => eq(await turning(), []), 4000); }
    await pressUpgrade(p); await hasResult(p); await until(async () => eq(await turning(), []), 4000);
  }],
  '[R] the whole path with the keyboard alone': [NEW_USER, (w) => wholePath(w)],
  '[R] the whole path with reduced motion: nothing moves': [NEW_USER, (w) => wholePath(w, { calm: true })],
  ...inEveryState({ until, DRAFT, hasResult, pressUpgrade, gate, ACME })
};

(async () => {
  const groups = { saved: savedTests, work: workTests, looks: looksTests };
  const [group, part = ''] = process.argv.slice(2); // several parts: 'a|b'
  if (!groups[group]) { console.error('usage: node scripts/test-side-panel.js saved|work|looks [part of a name]'); process.exit(2); }
  const browser = await launch(process.env.WEBGL === 'off' ? ['--disable-gpu', '--disable-3d-apis'] : ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])]);
  const tests = Object.fromEntries(require('./lib/part')(Object.entries(groups[group]).filter(([name]) => part.toLowerCase().split('|').some((x) => name.toLowerCase().includes(x)))));
  const failed = await runTests(browser, tests, { pages: require('./lib/part').pages(3) });
  console.log(`${Object.keys(tests).length - failed} passed, ${failed} failed`);
  await require('./lib/finish')(browser, failed);
})();
