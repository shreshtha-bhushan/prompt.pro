/**
 * Finding the last reply, or the selected text, on the four sites (content/last-reply.js): the real content
 * scripts in real Chrome, on invented chats.
 *   node scripts/test-last-reply.js [part of a test's name]
 */
const assert = require('assert');
const { launch, openSite } = require('./lib/open-site');
const { boot } = require('./lib/boot-worker');
const { connectWorker } = require('./lib/open-site');
const { SITES, withChat, REPLY, lines, WRITING, unanswered } = require('./lib/open-chat');

const read = (p, site) => p.page.evaluate((id) => PromptProReply.read(id), site.toLowerCase());
/** Selects from the start of one element to the end of another */
const select = (p, from, to = from) => p.page.evaluate(([a, b]) => {
  const all = (s) => [...document.querySelectorAll(s)].at(-1);
  const range = document.createRange(); range.setStartBefore(all(a)); range.setEndAfter(all(b));
  getSelection().removeAllRanges(); getSelection().addRange(range);
}, [from, to]);

const everywhere = {
  'the last of two replies, line by line, without buttons, sources and thinking': async (p, site) => {
    const res = await read(p, site);
    assert.strictEqual(res.from, 'reply');
    assert.deepStrictEqual(lines(res.text), REPLY);
    assert(res.text.startsWith('Sure! Here is a shorter version:\n\nWe measure'), res.text);
    assert(res.text.includes('Plan the visit\nDraw the kitchen'), res.text);
    assert(res.text.includes('npm run build\nnpm test'), res.text);
  },
  'selected text wins, and the button inside it is not text': async (p, site) => {
    await select(p, '#talk p:last-of-type');
    assert.deepStrictEqual(await read(p, site), { ok: true, text: 'Book a free visit.', from: 'selection' });
    await select(p, '#talk ul', '#talk p:last-of-type');
    assert.deepStrictEqual(lines((await read(p, site)).text), REPLY.slice(2));
    await p.page.evaluate(() => { const t = [...document.querySelectorAll('#talk li')].at(-1).firstChild; getSelection().setBaseAndExtent(t, 5, t, 16); });
    assert.strictEqual((await read(p, site)).text, 'the kitchen');
  },
  'an image of an emoji is its emoji, in a selection too': async (p, site) => {
    await p.page.evaluate(() => { const el = [...document.querySelectorAll('#talk img')].at(-1).parentElement; getSelection().selectAllChildren(el); });
    assert.strictEqual((await read(p, site)).text, REPLY[1]);
  },
  'a short selection, one in the message box, and one in our panels do not count': async (p, site) => {
    await p.page.evaluate(() => { const t = [...document.querySelectorAll('#talk li')].at(-1).firstChild; getSelection().setBaseAndExtent(t, 0, t, 4); });
    assert.strictEqual((await read(p, site)).from, 'reply');
    await p.type('These are my own words, not the reply');
    await p.page.keyboard.press('Control+A');
    assert.strictEqual((await read(p, site)).from, 'reply');
    await p.page.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<div class="promptpro-container" id="ours">Words in a panel of ours</div>'); getSelection().selectAllChildren(document.querySelector('#ours')); });
    assert.strictEqual((await read(p, site)).from, 'reply');
  },
  'a reply being written is not judged, but selected text is': async (p, site) => {
    await p.page.evaluate(WRITING[site]);
    assert.deepStrictEqual(await read(p, site), { ok: false, code: 'WRITING' });
    await select(p, '#talk p:last-of-type');
    assert.strictEqual((await read(p, site)).from, 'selection');
  },
  'no answer yet is NO_REPLY, never the reply before it': async (p, site) => {
    await p.page.evaluate(unanswered);
    assert.deepStrictEqual(await read(p, site), { ok: false, code: 'NO_REPLY' });
  },
  'an empty chat and a page we do not know are NO_REPLY': async (p, site) => {
    const NONE = { ok: false, code: 'NO_REPLY' };
    await p.page.evaluate(() => { const talk = document.querySelector('#talk'); talk.innerHTML = talk.innerHTML.replace(/(user-message|user-query|message-author-role="user|items-end|id="response)/g, 'x$1'); });
    assert.deepStrictEqual(await read(p, site), NONE);
    await p.page.evaluate(() => document.querySelector('#talk').replaceChildren());
    assert.deepStrictEqual(await read(p, site), NONE);
    assert.deepStrictEqual(await p.page.evaluate(() => PromptProReply.read('other')), NONE);
  },
  'nothing in the page changes': async (p, site) => {
    const before = await p.page.evaluate(() => document.querySelector('#talk').innerHTML);
    await read(p, site); await select(p, '#talk p:last-of-type'); await read(p, site);
    assert.strictEqual(await p.page.evaluate(() => document.querySelector('#talk').innerHTML), before);
  }
};

(async () => {
  const source = require('fs').readFileSync(require('path').join(__dirname, '../content/last-reply.js'), 'utf8');
  const browser = await launch();
  const only = process.argv[2]; let passed = 0; let failed = 0;
  const say = (name, error) => { if (error) { failed++; console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 20).join('\n     ')}`); } else { passed++; console.log(`ok   ${name}`); } };
  try { assert.doesNotMatch(source, /addEventListener|Observer|setInterval|setTimeout|chrome\.|fetch/); say('it only looks when it is asked'); } catch (e) { say('it only looks when it is asked', e); }
  const jobs = SITES.flatMap((site) => Object.entries(everywhere).map(([name, run]) => [`${site}: ${name}`, site, run])).filter(([name]) => !only || name.includes(only));
  const work = async () => {
    for (let job; (job = jobs.shift());) {
      const [name, site, run] = job; let p;
      try {
        p = await openSite(browser, site, { change: withChat(site), connect: connectWorker(boot({ store: {} })) });
        await run(p, site);
        assert.deepStrictEqual(p.errors, []);
        say(name);
      } catch (e) { say(name, e); } finally { await p?.close(); }
    }
  };
  await Promise.all([work(), work(), work()]);
  console.log(`${passed} passed, ${failed} failed`);
  await require('./lib/finish')(browser, failed ? 1 : 0);
})();
