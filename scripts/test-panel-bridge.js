/**
 * What the side panel can see and change in a chat page (content/panel-bridge.js): the real content scripts
 * in real Chrome, connected to the real service worker code.
 *   node scripts/test-panel-bridge.js [part of a test's name]
 */
const assert = require('assert');
const { boot } = require('./lib/boot-worker');
const { cloud, session, uuid } = require('./lib/fake-cloud');
const { sites, launch, openSite, connectWorker } = require('./lib/open-site');
const { SITES, withChat, REPLY, lines, WRITING, unanswered } = require('./lib/open-chat');

require('../shared/prompt-variables.js');
const { parse, fill } = globalThis.PromptProVariables;

const ACME = { id: uuid(100), name: 'Acme Co', createdAt: '2026-01-01T00:00:00Z' };
const B = (n, title, content, active = true) => ({ id: uuid(n), title, content, projectId: ACME.id, active, createdAt: `2026-01-0${n}T00:00:00Z` });
const BLOCKS = [B(1, 'Brand voice', 'Warm, short sentences.\nNever say "synergy".'), B(2, 'Decisions so far', 'Launch is in March.'), B(3, 'Later', 'Not in use yet.', false)];
const NOTES = 'Context: Acme Co\n\nBrand voice\nWarm, short sentences.\nNever say "synergy".\n\nDecisions so far\nLaunch is in March.\n\n---\n\n';
const PROMPT = 'Write a newsletter about the new menu.';
const NEW = 'Write a short newsletter.\n\nCover:\n- the new menu\n- the opening hours';
const flat = (text) => text.replace(/\s+/g, '');
const same = (a, b) => assert.strictEqual(flat(a), flat(b));
const siteId = (site) => site.split(' ')[0].toLowerCase();

async function open(browser, site, { prompt = PROMPT, blocks = BLOCKS, ...options } = {}) {
  const server = cloud({ user_1: { projects: [ACME], blocks: blocks.map(({ active, ...b }) => b) } });
  const worker = boot({ server: server.server, store: { settings: { autocompleteEnabled: true },
    projects: [ACME], currentProjectId: ACME.id, promptDb: { history: [], library: [], historyLimit: 50, contextBlocks: blocks },
    contextMeta: { ownerId: 'user_1', checkedAt: Date.now(), failed: false }, authSession: session('user_1'), lastUserId: 'user_1'
  } });
  const ui = await openSite(browser, site, { ...options, connect: connectWorker(worker) });
  if (prompt) await ui.type(prompt);
  await ui.page.waitForTimeout(300);
  const url = await ui.page.evaluate(() => location.origin + location.pathname);
  const tell = (type, more = {}) => ui.page.evaluate((m) => window.__tell(m), { type, ...more });
  await ui.page.evaluate(() => { window.__port = window.__connect(); });
  const states = () => ui.page.evaluate(() => window.__port.states);
  return {
    ...ui, worker, url, tell, states,
    last: async () => (await states()).at(-1),
    write: (text, expected, more = {}) => tell('PANEL_WRITE', { text, expected, url, ...more }),
    read: () => tell('PANEL_READ'),
    more: async (text) => { await ui.page.keyboard.type(text); await ui.page.waitForTimeout(60); }
  };
}

const everywhere = {
  'the panel is told the text, and what changes in it': [{}, async (p, site) => {
    const first = (await p.states())[0];
    assert.deepStrictEqual({ ...first, score: 0 }, { site: siteId(site), hasBox: true, text: PROMPT, score: 0, notes: 'add' });
    assert(first.score >= 30 && first.score <= 98);
    await p.page.waitForTimeout(500); assert.strictEqual((await p.states()).length, 1); // nothing changed, nothing sent
    await p.page.keyboard.type(' Now'); await p.page.waitForTimeout(500);
    assert.strictEqual((await p.last()).text, `${PROMPT} Now`);
  }],
  'Add notes and Remove notes leave the words as they were': [{}, async (p, site) => {
    assert.deepStrictEqual(await p.tell('PANEL_ADD_NOTES'), { ok: true });
    same(await p.text(), NOTES + PROMPT);
    await p.page.waitForTimeout(500);
    assert.deepStrictEqual([(await p.last()).text, (await p.last()).notes], [PROMPT, 'added']);
    const read = await p.read();
    assert.deepStrictEqual(read, { ok: true, text: PROMPT, attached: true, url: p.url, site: siteId(site), hasBox: true, blocks: BLOCKS.slice(0, 2).map(({ title, content }) => ({ title, content })) });
    assert.deepStrictEqual(await p.tell('PANEL_ADD_NOTES'), { ok: true }); same(await p.text(), NOTES + PROMPT); // once
    assert.deepStrictEqual(await p.tell('PANEL_REMOVE_NOTES'), { ok: true });
    assert.strictEqual((await p.read()).text, PROMPT); same(await p.text(), PROMPT);
  }],
  'work continued from another AI never reaches Autocomplete': [{ prompt: '' }, async (p) => {
    const sent = () => p.worker.calls.filter((c) => c.url.endsWith('/api/autocomplete'));
    const read = await p.read(); assert.deepStrictEqual([read.hasBox, read.text], [true, '']);
    const { ok } = await p.write('I am continuing work from Claude.\n\nLast reply in Claude\nThe zebra opens on Monday', '', { quiet: true });
    assert.strictEqual(ok, true); await p.more(' and more'); await p.page.waitForTimeout(900); assert.deepStrictEqual(sent(), []);
    // The site put it back after a reload: nothing told the page to be quiet
    assert.strictEqual(await p.page.evaluate(() => PromptProBridge.quiet('x I am continuing work from another chat.\n\nzebra')), true);
  }],
  'a request with the text of a reply never reaches Autocomplete': [{}, async (p) => {
    const ASK = 'Rewrite the text below. Keep these rules:\n- No emojis\n\nThe zebra opens on Monday';
    const sent = () => p.worker.calls.filter((c) => c.url.endsWith('/api/autocomplete')).map((c) => c.body.text);
    const rest = () => p.page.waitForTimeout(900); // longer than Autocomplete waits
    const quiet = async (when) => { await rest(); assert.doesNotMatch(JSON.stringify(sent()), /zebra|emojis/, when); };
    const heard = async (words) => { await p.more(words); for (let i = 0; i < 50 && !sent().at(-1)?.endsWith(words.trim()); i++) await p.page.waitForTimeout(100); assert(sent().at(-1)?.endsWith(words.trim()), `${sent().at(-1)} after ${words}`); };
    const asked = await p.write(`${ASK}\n\n${PROMPT}`, PROMPT, { quiet: true });
    assert.deepStrictEqual([asked.ok, asked.quiet], [true, false]); await quiet('written');
    await p.more(' and more'); await quiet('typed below it');
    // Without its first line it is still the text of the reply
    const cut = await p.write('The zebra opens on Monday', (await p.read()).text);
    assert.deepStrictEqual([cut.ok, cut.quiet], [true, true]); await p.more(' or later'); await quiet('cut');
    const undone = await p.write(PROMPT, (await p.read()).text, { quiet: asked.quiet });
    assert.strictEqual(undone.ok, true); await heard(' with my own words');
    // A new message after this one
    await p.write(ASK, (await p.read()).text, { quiet: true });
    await p.page.keyboard.press('Control+A'); await p.page.waitForTimeout(150); // Lexical hears of a selection a moment later
    await p.page.keyboard.press('Backspace'); await quiet('emptied'); assert.strictEqual(await p.text(), '');
    await heard('Plan a small garden');
  }],
  'a request that was in the box when the page loaded never reaches Autocomplete': [{ prompt: '' }, async (p) => {
    await p.write('Rewrite the text below. Keep these rules:\n- No emojis\n\nThe zebra opens on Monday', ''); // as the site puts a draft back
    await p.more(' please'); await p.page.waitForTimeout(900);
    assert.deepStrictEqual(p.worker.calls.filter((c) => c.url.endsWith('/api/autocomplete')), []);
  }],
  '[R] Replace, then Undo': [{}, async (p) => {
    const done = await p.write(NEW, PROMPT);
    assert.deepStrictEqual([done.ok, done.previous], [true, PROMPT]); same(done.written, NEW);
    assert.strictEqual((await p.read()).text, done.written);
    await p.page.waitForTimeout(500); assert.strictEqual((await p.last()).text, done.written);
    const undone = await p.write(done.previous, done.written);
    assert.deepStrictEqual([undone.ok, undone.written], [true, PROMPT]);
    assert.strictEqual(await p.page.evaluate(() => window.__pageClicks), 1); // our own click in the box: nothing was sent
  }],
  '[R] a word typed after Replace is safe from Undo until the user says so': [{}, async (p) => {
    const done = await p.write(NEW, PROMPT); await p.more(' please');
    const no = await p.write(done.previous, done.written);
    assert.deepStrictEqual([no.ok, no.code], [false, 'CHANGED']); same(no.now, `${NEW} please`); same(await p.text(), `${NEW} please`);
    await p.more(' now');
    assert.strictEqual((await p.write(done.previous, no.now)).code, 'CHANGED'); // typed again in between
    const last = (await p.read()).text;
    assert.strictEqual((await p.write(done.previous, last)).ok, true); same(await p.text(), PROMPT);
    assert.strictEqual((await p.write(done.previous, last)).code, 'CHANGED'); // once
  }],
  'with notes in the message, only the words are replaced': [{}, async (p) => {
    await p.tell('PANEL_ADD_NOTES');
    const done = await p.write(NEW, PROMPT);
    assert.strictEqual(done.ok, true); same(done.written, NEW); same(await p.text(), NOTES + NEW);
    assert.strictEqual((await p.write(done.previous, done.written)).ok, true); same(await p.text(), NOTES + PROMPT);
    await p.page.waitForTimeout(500); assert.strictEqual((await p.last()).notes, 'added');
  }],
  '[R] a message that is not as expected is left alone': [{}, async (p) => {
    assert.deepStrictEqual(await p.write(NEW, 'something else'), { ok: false, code: 'CHANGED', now: PROMPT });
    assert.deepStrictEqual(await p.write(NEW), { ok: false, code: 'CHANGED', now: PROMPT });
    assert.strictEqual((await p.write(NEW, PROMPT, { url: `${p.url}/another` })).code, 'MOVED');
    assert.strictEqual((await p.write(NEW, PROMPT, { url: undefined })).code, 'MOVED');
    assert.strictEqual(await p.text(), PROMPT);
  }],
  'words typed right after a change are the user\'s own: Undo does not take them along': [{}, async (p) => {
    const writing = p.write(NEW, PROMPT);
    await p.page.waitForFunction((start) => document.querySelector('#prompt-textarea, [contenteditable=true], textarea').textContent.replace(/\s+/g, '').startsWith(start), NEW.replace(/\s+/g, '').slice(0, 12));
    await p.page.keyboard.insertText(' And mine.');
    const done = await writing; same(done.written, NEW);
    const no = await p.write(done.previous, done.written);
    assert.deepStrictEqual([no.ok, no.code], [false, 'CHANGED']); assert.match(await p.text(), /mine/);
  }],
  'an empty box can be written in, and emptied again': [{ prompt: '' }, async (p) => {
    assert.deepStrictEqual([(await p.last()).text, (await p.last()).score], ['', 0]);
    const done = await p.write(NEW, ''); assert.strictEqual(done.ok, true); same(await p.text(), NEW);
    assert.strictEqual((await p.write('', done.written)).ok, true); assert.strictEqual(await p.text(), '');
  }]
};

/** On every site, with a chat above the box */
const chats = {
  'the last reply comes when it is asked for, and is never read before': [{}, async (p) => {
    await p.page.evaluate(() => { window.__asked = 0; const { read } = PromptProReply; PromptProReply.read = (id) => { window.__asked++; return read(id); }; });
    const asked = () => p.page.evaluate(() => window.__asked);
    await p.page.evaluate(() => { window.__port.close(); window.__port = window.__connect(); });
    await p.more(' And more'); await p.read();
    await p.page.evaluate(() => { const talk = document.querySelector('#talk'); talk.append(...[...talk.children].slice(-2).map((n) => n.cloneNode(true))); });
    await p.page.waitForTimeout(600); assert.strictEqual(await asked(), 0);
    const { text, ...rest } = await p.tell('PANEL_READ_REPLY');
    assert.deepStrictEqual([lines(text), rest, await asked()], [REPLY, { ok: true, from: 'reply', url: p.url }, 2]);
    assert(!JSON.stringify(await p.states()).includes('free visit')); // the state of the page says nothing of it
  }],
  'the page looks finished, but the last word comes a moment later': [{}, async (p) => {
    await p.page.evaluate(() => {
      const { read } = PromptProReply; let first = true;
      PromptProReply.read = (id) => { const reply = read(id); if (first) setTimeout(() => [...document.querySelectorAll('#talk p')].at(-1).prepend('Soon. '), 40); first = false; return reply; };
    });
    assert.deepStrictEqual(await p.tell('PANEL_READ_REPLY'), { ok: false, code: 'WRITING' });
    const { ok, text } = await p.tell('PANEL_READ_REPLY');
    assert.strictEqual(ok, true); assert.match(text, /Soon\. Book a free visit/);
  }],
  'selected text comes instead': [{}, async (p) => {
    await p.page.evaluate(() => getSelection().selectAllChildren([...document.querySelectorAll('#talk ul')].at(-1)));
    assert.deepStrictEqual(await p.tell('PANEL_READ_REPLY'), { ok: true, text: 'Plan the visit\nDraw the kitchen', from: 'selection', url: p.url });
  }],
  'no reply, or half a one, says so': [{}, async (p, site) => {
    await p.page.evaluate(WRITING[site]);
    assert.deepStrictEqual(await p.tell('PANEL_READ_REPLY'), { ok: false, code: 'WRITING' });
    await p.page.evaluate(() => {
      document.querySelectorAll('[aria-label^="Stop"]').forEach((b) => b.remove());
      document.querySelectorAll('[data-talvt-turn-state]').forEach((t) => { t.dataset.talvtTurnState = 'complete'; });
    });
    await p.page.evaluate(unanswered);
    assert.deepStrictEqual(await p.tell('PANEL_READ_REPLY'), { ok: false, code: 'NO_REPLY' });
  }],
  'another extension gets no answer': [{}, async (p) => {
    const answer = await p.page.evaluate(() => Promise.race([window.__tell({ type: 'PANEL_READ_REPLY' }, 'another'), new Promise((r) => { setTimeout(r, 300, 'nothing'); })]));
    assert(answer === undefined || answer === null || answer === 'nothing', JSON.stringify(answer));
  }]
};

const one = {
  'words typed after the last message stay when notes are added and removed': [{}, async (p) => {
    await p.page.keyboard.type(' Quick'); await p.tell('PANEL_ADD_NOTES'); same(await p.text(), `${NOTES}${PROMPT} Quick`);
    await p.page.keyboard.type(' one'); await p.tell('PANEL_REMOVE_NOTES'); same(await p.text(), `${PROMPT} Quick one`);
  }],
  'the site empties the box without an event': [{}, async (p) => {
    await p.tell('PANEL_ADD_NOTES');
    await p.editor.evaluate((e) => { e.innerHTML = '<p><br></p>'; }); await p.page.waitForTimeout(500);
    assert.deepStrictEqual([(await p.last()).text, (await p.last()).notes], ['', 'add']);
  }],
  'nothing is read before the panel opens or after it closes': [{}, async (p) => {
    await p.editor.evaluate((e) => {
      window.__reads = 0; const real = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      Object.defineProperty(e, 'innerHTML', { get() { window.__reads++; return real.get.call(this); }, set(v) { real.set.call(this, v); } });
    });
    await p.page.waitForTimeout(900); assert(await p.page.evaluate(() => window.__reads) > 0);
    await p.page.evaluate(() => { window.__port.close(); window.__reads = 0; }); const sent = (await p.states()).length;
    await p.page.keyboard.type(' more'); await p.page.waitForTimeout(900);
    assert.deepStrictEqual([await p.page.evaluate(() => window.__reads), (await p.states()).length], [0, sent]);
    await p.page.evaluate(() => { window.__other = window.__connect('something-else'); });
    await p.page.waitForTimeout(500); assert.deepStrictEqual(await p.page.evaluate(() => [window.__reads, window.__other.states.length]), [0, 0]);
  }],
  'no message box: the panel hears it, and nothing is written': [{}, async (p) => {
    await p.page.evaluate(() => document.querySelector('main').remove()); await p.page.waitForTimeout(500);
    assert.deepStrictEqual([(await p.last()).hasBox, (await p.last()).text], [false, '']);
    assert.strictEqual((await p.write(NEW, '')).code, 'NO_BOX'); assert.strictEqual((await p.tell('PANEL_ADD_NOTES')).ok, false);
  }],
  'an editor that refuses says so': [{ prompt: '', change: (h) => h.replace('<p><br></p>', `<p>${PROMPT}</p>`), editor: 'refuses' }, async (p) => {
    assert.deepStrictEqual(await p.write(NEW, PROMPT), { ok: false, code: 'REFUSED' }); assert.strictEqual(await p.text(), PROMPT);
    assert.strictEqual((await p.tell('PANEL_ADD_NOTES')).ok, false);
  }],
  'a note turned on a moment ago is added too': [{}, async (p) => {
    p.worker.send('CONTEXT_SET_ACTIVE', { id: BLOCKS[2].id, active: true });
    await p.tell('PANEL_ADD_NOTES'); assert(flat(await p.text()).includes('Notinuseyet.'));
  }],
  'a word typed while the words under the notes are replaced is not lost': [{}, async (p) => {
    await p.tell('PANEL_ADD_NOTES');
    const answer = p.write(NEW, PROMPT); await p.page.keyboard.type('Z'); const got = await answer;
    if (got.ok) assert(flat(await p.text()).includes(flat(NEW))); // it was typed before or after
    assert(got.ok ? (await p.text()).includes('Z') || got.previous.includes('Z') : got.code === 'CHANGED' && (await p.text()).includes('Z'), JSON.stringify(got));
  }],
  'two writes at once: the second sees the first': [{}, async (p) => {
    const [a, b] = await Promise.all([p.write('First', PROMPT), p.write('Second', PROMPT)]);
    assert.deepStrictEqual([a.ok, b.code, await p.text()], [true, 'CHANGED', 'First']);
  }],
  'an open preview in the chat closes when the panel writes': [{}, async (p) => {
    await p.click('#promptpro-upgrade-btn'); assert.strictEqual(await p.isOpen(), true);
    const { ok } = await p.write(NEW, PROMPT); await p.page.waitForTimeout(400);
    assert.deepStrictEqual([ok, await p.isOpen()], [true, false]);
  }]
};

const plain = {
  'variables are found once each, with their defaults': () => {
    assert.deepStrictEqual(parse('Write to {{client}} about {{ topic : a launch: May }} for {{client}} {{}}'), [
      { placeholder: '{{client}}', name: 'client', defaultValue: '' }, { placeholder: '{{ topic : a launch: May }}', name: 'topic', defaultValue: 'a launch: May' }]);
    assert.deepStrictEqual([parse(''), parse(null), parse('no { variables }')], [[], [], []]);
  },
  'variables are filled everywhere': () => {
    assert.strictEqual(fill('Write to {{client}} about {{topic:launch}}', { client: 'Acme', topic: 'launch' }), 'Write to Acme about launch');
    assert.strictEqual(fill('{{a}} {{ a }} {{a:x}} {{b:y}} {{c}} {{constructor}}', { a: '$& {{b}}', c: '  ' }), '$& {{b}} $& {{b}} $& {{b}} y [c] [constructor]');
  }
};

(async () => {
  let passed = 0; let failed = 0;
  const say = (name, e) => { if (e) { failed++; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 14).join('\n      ')}`); } else { passed++; console.log(`PASS  ${name}`); } };
  const wanted = ([name]) => name.includes(process.argv[2] || '');
  const keep = require('./lib/part'); const { pages } = keep;
  for (const [name, run] of Object.entries(plain).filter(wanted)) { let e; try { run(); } catch (x) { e = x; } say(name, e); }
  const queue = keep([
    ...Object.keys(sites).flatMap((site) => Object.entries(everywhere).map(([name, t]) => [`${site}: ${name}`, site, ...t])),
    ...SITES.flatMap((site) => Object.entries(chats).map(([name, [options, run]]) => [`${site}: ${name}`, site, { ...options, change: withChat(site) }, run])),
    ...Object.entries(one).map(([name, t]) => [name, 'ChatGPT', ...t])
  ].filter(wanted));
  const browser = await launch();
  await Promise.all(Array.from({ length: pages(6) }, async () => {
    while (queue.length) {
      const [name, site, options, run] = queue.shift();
      let p; let problem;
      try { p = await open(browser, site, options); await run(p, site); assert.deepStrictEqual(p.errors, []); } catch (e) { problem = e; }
      say(name, problem); await p?.close();
    }
  }));
  console.log(`\n${passed} passed, ${failed} failed`);
  await require('./lib/finish')(browser, failed);
})();
