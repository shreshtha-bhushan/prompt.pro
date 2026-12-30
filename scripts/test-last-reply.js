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
    await p.page.evaluate(() => { const talk = document.querySelector('#talk'); talk.innerHTML = talk.innerHTML.replace(/(user-message|user-query|conversation-role="user)/g, 'x$1'); });
    assert.deepStrictEqual(await read(p, site), NONE);
    await p.page.evaluate(() => document.querySelector('#talk').replaceChildren());
    assert.deepStrictEqual(await read(p, site), NONE);
    assert.deepStrictEqual(await p.page.evaluate(() => PromptProReply.read('other')), NONE);
  },
  'a chat that the page keeps hidden is not read, wherever it stands': async (p, site) => {
    for (const where of ['beforebegin', 'afterend']) await p.page.evaluate(hiddenChat, where);
    assert.deepStrictEqual(lines((await read(p, site)).text), REPLY);
    await p.page.evaluate(() => document.querySelector('#talk').replaceChildren());
    assert.deepStrictEqual(await read(p, site), { ok: false, code: 'NO_REPLY' });
  },
  'nothing in the page changes': async (p, site) => {
    const before = await p.page.evaluate(() => document.querySelector('#talk').innerHTML);
    await read(p, site); await select(p, '#talk p:last-of-type'); await read(p, site);
    assert.strictEqual(await p.page.evaluate(() => document.querySelector('#talk').innerHTML), before);
  }
};

/** After a change of chat, ChatGPT keeps the chat before it in the page, not displayed */
const hiddenChat = (where) => {
  const talk = document.querySelector('#talk'); const old = document.createElement('div'); old.style.display = 'none';
  old.append(...talk.cloneNode(true).childNodes);
  old.querySelectorAll('p').forEach((e) => { e.textContent = 'Words of another chat.'; });
  talk.insertAdjacentElement(where, old);
};
const noMarker = async (p, site) => {
  await p.page.evaluate(() => document.querySelectorAll('#talk *').forEach((e) => { delete e.dataset.talvtTurnState; delete e.dataset.turnStatus; }));
  assert.deepStrictEqual(await read(p, site), { ok: false, code: 'NO_REPLY' });
};
const BOX = '<div data-testid="chatgpt-writing-block"><header><button aria-label="Save as Page"><span>Untitled</span></button></header><div contenteditable="true" role="textbox"><p>Dear customer, your kitchen is ready.</p><ul><li><p>Bring the plan</p></li></ul></div></div>';
const addBox = (p) => p.page.evaluate((html) => { [...document.querySelectorAll('[data-dil-response]')].at(-1).insertAdjacentHTML('beforeend', html); }, BOX);

/** Gemini writes the numbers of a list as text, and puts paragraphs in the cells of a table */
const cell = (tag, ...texts) => `<${tag}><div>${texts.map((t) => `<p><span>${t}</span></p>`).join('')}</div></${tag}>`;
const step = (number, html) => `<li style="display:grid"><div data-hide-from-message-actions="" style="display:flex"><span>${number}.</span></div><div style="display:flex"><div><p><span>${html}</span></p></div></div></li>`;
const LIST_AND_TABLE = `<ol style="display:grid">${step(1, '<b>Size:</b> Measure the room.')}${step(2, 'Choose the oven.')}</ol>
<table><thead><tr>${cell('th', 'Zone')}${cell('th', 'Main use')}</tr></thead>
<tbody><tr>${cell('td', 'Prep area')}${cell('td', 'Next to the sink', 'Keep it clear')}</tr><tr>${cell('td', 'Stove')}${cell('td', 'Pans')}</tr></tbody></table>`;

/** What only one site does */
const alone = {
  ChatGPT: {
    'a page that does not say whether the reply is finished is NO_REPLY': noMarker,
    'it says "complete", but words are still appearing': async (p, site) => {
      await p.page.evaluate(() => [...document.querySelectorAll('[data-response-body] p')].at(-1).setAttribute('data-d-streaming-reveal', ''));
      assert.deepStrictEqual(await read(p, site), { ok: false, code: 'WRITING' });
    },
    'it says "complete", but the place for the words is still empty': async (p, site) => {
      await p.page.evaluate(() => [...document.querySelectorAll('[data-dil-response]')].at(-1).replaceChildren());
      assert.deepStrictEqual(await read(p, site), { ok: false, code: 'WRITING' });
      await p.page.evaluate(() => [...document.querySelectorAll('[data-dil-response]')].at(-1).insertAdjacentHTML('beforeend', '<img alt="A kitchen" src="data:,">'));
      assert.deepStrictEqual(await read(p, site), { ok: false, code: 'NO_REPLY' }); // a picture has no words
    },
    'the marks it puts around a letter are not text, its subject is': async (p, site) => {
      const show = (text) => p.page.evaluate((t) => { const el = document.createElement('div'); el.style.whiteSpace = 'pre-wrap'; el.textContent = t; [...document.querySelectorAll('[data-dil-response]')].at(-1).replaceChildren(el); }, text);
      await show(':::writing{variant="standard" id="10001"}\nYour kitchen is ready.\n\nBring the plan.\n:::');
      assert.strictEqual((await read(p, site)).text, 'Your kitchen is ready.\n\nBring the plan.');
      await show('Here it is:\n:::writing{variant="email" id="10002" subject="Your visit"}\nHi,\n\nBring the plan.\n:::');
      assert.strictEqual((await read(p, site)).text, 'Here it is:\nYour visit\nHi,\n\nBring the plan.');
      await select(p, '[data-dil-response]');
      assert.strictEqual((await read(p, site)).text, 'Here it is:\nYour visit\nHi,\n\nBring the plan.');
    },
    'the language above a block of code is not text': async (p, site) => {
      await p.page.evaluate((html) => [...document.querySelectorAll('[data-response-body]')].at(-1).insertAdjacentHTML('beforeend', html),
        '<div data-code-block=""><div contenteditable="false"><div>Python</div><div role="group"><button>Copy</button></div></div><div><pre><code><span>print(1)</span>\n<span>print(2)</span></code></pre></div></div>');
      assert.deepStrictEqual(lines((await read(p, site)).text), [...REPLY, 'print(1)', 'print(2)']);
    },
    'scrolled up, with the last turn out of the page, the reply before it is not taken for the last': async (p, site) => {
      await p.page.evaluate(() => { document.querySelector('#talk').lastElementChild.remove(); document.querySelector('[data-list]').setAttribute('data-virtualized-turns-below', ''); });
      assert.deepStrictEqual(await read(p, site), { ok: false, code: 'NOT_AT_END' });
      await select(p, '#talk p:last-of-type');
      assert.strictEqual((await read(p, site)).text, 'The first answer is about something else.');
    },
    'a hidden chat that was scrolled up does not count': async (p, site) => {
      await p.page.evaluate(hiddenChat, 'beforebegin');
      await p.page.evaluate(() => document.querySelector('#talk').previousElementSibling.setAttribute('data-virtualized-turns-below', 'true'));
      assert.deepStrictEqual(lines((await read(p, site)).text), REPLY);
    },
    'the words of a writing box belong to the reply, its buttons do not': async (p, site) => {
      await addBox(p);
      assert.deepStrictEqual(lines((await read(p, site)).text), [...REPLY, 'Dear customer, your kitchen is ready.', 'Bring the plan']);
    },
    'a writing box that the page has not filled yet is not judged': async (p, site) => {
      await addBox(p);
      for (const change of [(e) => e.replaceChildren(), (e) => e.remove()]) {
        await p.page.$eval('[data-testid="chatgpt-writing-block"] [contenteditable]', change);
        assert.deepStrictEqual(await read(p, site), { ok: false, code: 'WRITING' });
      }
    },
    'text selected in a writing box is checked, but gets no Save bar': async (p, site) => {
      await addBox(p);
      await select(p, '[data-testid="chatgpt-writing-block"] [contenteditable] > p');
      assert.deepStrictEqual(await read(p, site), { ok: true, text: 'Dear customer, your kitchen is ready.', from: 'selection' });
      assert.strictEqual(await p.page.evaluate(() => PromptProReply.chatRange()), null);
    }
  },
  Gemini: {
    'a page that does not say whether the reply is finished is NO_REPLY': noMarker,
    'it says "settled", but words are still appearing': async (p, site) => {
      for (const where of ['[data-test-id="model-response"]', '[data-model-response-turn-id]']) {
        await p.page.evaluate((s) => [...document.querySelectorAll(s)].at(-1).setAttribute('aria-busy', 'true'), where);
        assert.deepStrictEqual(await read(p, site), { ok: false, code: 'WRITING' }, where);
        await p.page.evaluate((s) => [...document.querySelectorAll(s)].at(-1).setAttribute('aria-busy', 'false'), where);
        assert.strictEqual((await read(p, site)).from, 'reply', where);
      }
    },
    'the numbers of a list are left out, and a row of a table is one line': async (p, site) => {
      await p.page.evaluate((html) => [...document.querySelectorAll('[data-model-response-turn-id]')].at(-1).insertAdjacentHTML('beforeend', html), LIST_AND_TABLE);
      assert.deepStrictEqual(lines((await read(p, site)).text).slice(REPLY.length), ['Size: Measure the room.', 'Choose the oven.', 'Zone Main use', 'Prep area Next to the sink Keep it clear', 'Stove Pans']);
    }
  },
  Grok: {
    'the Stop button is gone, but words are still appearing': async (p, site) => {
      await p.page.evaluate(() => [...document.querySelectorAll('[data-response-markdown] li')].at(-1).insertAdjacentHTML('beforeend', '<span data-sd-animate="">!</span>'));
      assert.deepStrictEqual(await read(p, site), { ok: false, code: 'WRITING' });
    }
  }
};

(async () => {
  const source = require('fs').readFileSync(require('path').join(__dirname, '../content/last-reply.js'), 'utf8');
  const browser = await launch();
  const only = process.argv[2]; let passed = 0; let failed = 0;
  const say = (name, error) => { if (error) { failed++; console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 20).join('\n     ')}`); } else { passed++; console.log(`ok   ${name}`); } };
  try { assert.doesNotMatch(source, /addEventListener|Observer|setInterval|setTimeout|chrome\.|fetch/); say('it only looks when it is asked'); } catch (e) { say('it only looks when it is asked', e); }
  const jobs = SITES.flatMap((site) => Object.entries({ ...everywhere, ...alone[site] }).map(([name, run]) => [`${site}: ${name}`, site, run])).filter(([name]) => !only || name.includes(only));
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
