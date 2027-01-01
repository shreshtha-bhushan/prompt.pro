/**
 * Settings from the website, one at a time and confirmed: the real content/auth-sync.js beside the real service worker.
 *   node scripts/test-settings-sync.js
 */
const assert = require('assert'); const fs = require('fs'); const path = require('path'); const vm = require('vm');
const { boot } = require('./lib/boot-worker');

const SITE = 'http://localhost:3000';
/** A page of the website with the extension's script in it */
function open(settings, { breaks = {} } = {}) {
  const worker = boot({ server: async () => ({ status: 200, body: {} }), store: settings === undefined ? {} : { settings } });
  Object.assign(worker.local, breaks);
  const listeners = []; const heard = [];
  const window = {
    location: { origin: SITE }, addEventListener: (_t, l) => listeners.push(l),
    postMessage: (data, to) => { heard.push({ data, to }); }
  };
  const chrome = {
    storage: { local: worker.local },
    runtime: { sendMessage: (m, cb) => { const p = breaks.gone ? null : worker.send(m.type, m.payload); if (!p) throw new Error('Extension context invalidated.'); if (cb) p.then(cb); return p; } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../content/auth-sync.js'), 'utf8'), { window, chrome, console: { log() {}, warn() {} } });
  const hello = heard.splice(0).map((h) => h.data);
  const say = (data, from = {}) => listeners.forEach((l) => l({ source: window, origin: SITE, data, ...from }));
  const later = () => new Promise((r) => { setTimeout(r, 60); });
  return { worker, hello, say, later, heard, stored: () => worker.store.settings, answers: () => heard.map((h) => h.data) };
}
const set = (id, key, value) => ({ type: 'PROMPTPRO_SET_SETTING', id, key, value });

const tests = {
  'it says that it is there, so that a page which asked too early asks again': () => {
    assert.deepStrictEqual(JSON.parse(JSON.stringify(open({}).hello)), [{ type: 'PROMPTPRO_READY' }]);
  },
  'one change leaves what was chosen in the panel': async () => {
    const p = open({ defaultStrategy: 'concise', defaultTone: 'casual', sites: { claude: { defaultTone: 'direct' } }, showScoreBadge: false });
    p.say(set('a', 'defaultTone', 'formal')); await p.later();
    assert.deepStrictEqual(p.stored(), { defaultStrategy: 'concise', defaultTone: 'formal', sites: { claude: { defaultTone: 'direct' } }, showScoreBadge: false });
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.heard)), [{ data: { type: 'PROMPTPRO_SETTING_SAVED', id: 'a', ok: true }, to: SITE }]);
  },
  'the page hears what is really set, with what the panel shows where nothing is stored': async () => {
    const p = open({ defaultStrategy: 'concise', noFluff: false, authToken: 'secret' });
    p.say({ type: 'PROMPTPRO_GET_SETTINGS', id: 'g' }); await p.later();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(p.answers())), [{ type: 'PROMPTPRO_SETTINGS', id: 'g', settings: { enabled: true, defaultStrategy: 'concise', defaultTone: null, lowTokenEnabled: false, noFluff: false, siteMemory: true, autocompleteEnabled: false } }]);
    const empty = open(undefined);
    empty.say({ type: 'PROMPTPRO_GET_SETTINGS', id: 'g' }); await empty.later();
    assert.strictEqual(empty.answers()[0].settings.defaultStrategy, 'enhance');
  },
  'five quick changes end with the last, and no two undo each other': async () => {
    const p = open({});
    for (const [i, tone] of ['casual', 'formal', 'direct', 'creative', 'technical'].entries()) p.say(set(`t${i}`, 'defaultTone', tone));
    p.say(set('n', 'noFluff', false)); p.say(set('l', 'lowTokenEnabled', true)); await p.later(); await p.later();
    assert.deepStrictEqual(p.stored(), { defaultTone: 'technical', noFluff: false, lowTokenEnabled: true });
    assert.strictEqual(p.answers().filter((a) => a.ok).length, 7);
  },
  'an unknown name or a wrong value is refused and changes nothing': async () => {
    const p = open({ enabled: true });
    const wrong = [['sites', {}], ['enabled', 'yes'], ['defaultStrategy', 'evil'], ['defaultTone', 7], ['defaultTone', '<b>'], ['__proto__', true], ['constructor', true], ['toString', true]];
    for (const [key, value] of wrong) p.say(set('x', key, value));
    await p.later();
    assert.deepStrictEqual(p.stored(), { enabled: true });
    assert.deepStrictEqual(p.answers().map((a) => a.ok), wrong.map(() => false));
  },
  'a message from elsewhere is ignored': async () => {
    const p = open({});
    p.say(set('a', 'enabled', false), { source: {} }); p.say(set('a', 'enabled', false), { origin: 'https://evil.example' }); p.say({ ...set('a', 'enabled', false), id: undefined }); p.say(null);
    await p.later();
    assert.deepStrictEqual([p.stored(), p.heard], [{}, []]);
  },
  'what was not stored is not confirmed': async () => {
    const full = open({}, { breaks: { set: async (values) => { if (values.settings) throw new Error('QUOTA_BYTES'); } } });
    full.say(set('a', 'enabled', false)); await full.later();
    assert.deepStrictEqual(full.answers().map((a) => a.ok), [false]);
    const gone = open({}, { breaks: { gone: true } }); // the extension was updated while the page was open
    gone.say(set('a', 'enabled', false)); await gone.later();
    assert.deepStrictEqual(gone.answers().map((a) => a.ok), [false]);
  },
  'the website of today still sends all seven at once': async () => {
    const p = open({ showScoreBadge: false });
    p.say({ type: 'PROMPTPRO_UPDATE_SETTINGS', payload: { enabled: false, defaultStrategy: 'concise', defaultTone: 'none', lowTokenEnabled: true, noFluff: true, siteMemory: false, autocompleteEnabled: false } }); await p.later();
    assert.deepStrictEqual(p.stored(), { showScoreBadge: false, enabled: false, defaultStrategy: 'concise', defaultTone: null, lowTokenEnabled: true, noFluff: true, siteMemory: false, autocompleteEnabled: false });
  },
  'the panel and the page change different ones at the same moment': async () => {
    const p = open({});
    p.say(set('a', 'noFluff', false)); void p.worker.send('UPDATE_SETTINGS', { siteMemory: false }); await p.later();
    assert.deepStrictEqual(p.stored(), { noFluff: false, siteMemory: false });
  }
};

(async () => {
  let bad = 0;
  for (const [name, run] of Object.entries(tests)) {
    try { await run(); console.log(`✓ ${name}`); } catch (e) { bad++; console.log(`✗ ${name}\n  ${e.message}`); }
  }
  console.log(bad ? `${bad} failed` : `${Object.keys(tests).length} passed`);
  process.exitCode = bad ? 1 : 0;
})();
