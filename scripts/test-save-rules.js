/**
 * The title, chat link and plan limit of text saved from a chat.
 *   node scripts/test-save-rules.js
 */
const assert = require('assert'); const fs = require('fs'); const path = require('path');
require('../shared/save-rules.js');
const { suggestTitle, chatUrl, sourceOf, isLimitReached, limitOf } = globalThis.PromptProSaveRules;

/** The pattern the server checks, read from its own file */
const api = fs.readFileSync(path.join(__dirname, '../web/src/lib/validations/api.ts'), 'utf8');
const SERVER = new RegExp(api.match(/\.regex\(\/(\^https:.*\$)\//)[1]);

const WEB = new RegExp(api.match(/sourceUrl\.regex\(\/(.*)\/, "source url must be a web/)[1]);
/** What a page's address becomes */
const PAGES = [
  ['https://example.com/pricing?token=1#a', 'web', 'https://example.com/pricing'],
  ['https://asha:secret@example.com/a', 'web', 'https://example.com/a'],
  ['http://localhost:3000/', 'web', 'http://localhost:3000/'],
  ['https://medium.com/@asha/post', 'web', 'https://medium.com/@asha/post'],
  ['https://example.com/a b', 'web', 'https://example.com/a%20b'],
  [`https://example.com/${'a'.repeat(500)}`, 'web', 'https://example.com/'],
  [`https://${'a'.repeat(500)}.example/`, 'web', null],
  ['file:///C:/Users/asha/private.html', 'web', null], ['chrome-extension://abc/page.html', 'web', null], ['about:blank', 'web', null], ['', 'web', null], [undefined, 'web', null],
  ['https://claude.ai/chat/abc?x=1', 'claude', 'https://claude.ai/chat/abc'], ['https://claude.ai/new', 'claude', null],
  ['https://chatgpt.com.evil.example/c/abc', 'web', 'https://chatgpt.com.evil.example/c/abc'], ['http://chatgpt.com/c/abc', 'web', 'http://chatgpt.com/c/abc'],
];
for (const [href, site, url] of PAGES) {
  assert.deepStrictEqual(sourceOf(href), { site, url }, href);
  if (url) assert((site === 'web' ? WEB : SERVER).test(url) && url.length <= 500, `the server refuses ${url}`);
}

const LINKS = [
  ['chatgpt', 'https://chatgpt.com/c/abc?model=x#y', 'https://chatgpt.com/c/abc'],
  ['chatgpt', 'https://chatgpt.com/g/g-p-1/c/abc', 'https://chatgpt.com/g/g-p-1/c/abc'],
  ['chatgpt', 'https://chat.openai.com/c/abc', 'https://chat.openai.com/c/abc'],
  ['chatgpt', 'https://chatgpt.com/?temporary-chat=true', null],
  ['chatgpt', 'https://chatgpt.com/g/g-p-1/project', null],
  ['claude', 'https://claude.ai/chat/abc', 'https://claude.ai/chat/abc'],
  ['claude', 'https://claude.ai/new', null],
  ['gemini', 'https://gemini.google.com/app/abc', 'https://gemini.google.com/app/abc'],
  ['gemini', 'https://gemini.google.com/u/1/app/abc', 'https://gemini.google.com/u/1/app/abc'],
  ['gemini', 'https://gemini.google.com/gem/g1/abc', 'https://gemini.google.com/gem/g1/abc'],
  ['gemini', 'https://gemini.google.com/app', null],
  ['gemini', 'https://gemini.google.com/gem/g1', null],
  ['grok', 'https://grok.com/c/abc?rid=1', 'https://grok.com/c/abc'],
  ['grok', 'https://grok.com/', null],
  ['grok', 'https://grok.com/project/p1?chat=abc', null], // its address needs the part after ?
  // The server refuses these
  ['chatgpt', `https://chatgpt.com/c/${'a'.repeat(500)}`, null],
  ['chatgpt', `https://chatgpt.com/c/${'a'.repeat(478)}`, `https://chatgpt.com/c/${'a'.repeat(478)}`], // 500 characters
  ['chatgpt', `https://chatgpt.com/c/${'a'.repeat(479)}`, null],
  ['chatgpt', 'https://evil.example/c/abc', null],
  ['chatgpt', 'https://chatgpt.com.evil.example/c/abc', null],
  ['chatgpt', 'https://chatgpt.com:8443/c/abc', null],
  ['chatgpt', 'http://chatgpt.com/c/abc', null],
  ['claude', 'https://chatgpt.com/chat/abc', null], // another site's address
  ['other', 'https://chatgpt.com/c/abc', null],
  ['chatgpt', 'not a link', null],
];

const tests = {
  'only a specific chat has a link, without the part after ? or #'() {
    for (const [site, href, wanted] of LINKS) assert.strictEqual(chatUrl(site, href), wanted, `${site} ${href.slice(0, 60)}`);
  },
  'the server accepts every link'() {
    const links = LINKS.map(([site, href]) => chatUrl(site, href)).filter(Boolean);
    assert(links.length >= 9);
    for (const link of links) assert(SERVER.test(link) && link.length <= 500, link);
  },
  'the title is the first line with text, at most 60 characters'() {
    assert.strictEqual(suggestTitle('\n  Launch is in March.\nNo discounts.'), 'Launch is in March.');
    assert.strictEqual(suggestTitle('x'.repeat(80)).length, 60);
    assert.strictEqual(suggestTitle(' \n '), '');
    assert.strictEqual(suggestTitle(`${'x'.repeat(59)}😀 more`), 'x'.repeat(59)); // never half an emoji
  },
  'a plan limit counts, "unlimited" does not, and no plan data means Free'() {
    assert.strictEqual(isLimitReached({ contextBlocks: 5 }, 'contextBlocks', 5), true);
    assert.strictEqual(isLimitReached({ contextBlocks: 50 }, 'contextBlocks', 49), false);
    assert.strictEqual(isLimitReached({ contextBlocks: 'unlimited' }, 'contextBlocks', 900), false);
    assert.strictEqual(isLimitReached(undefined, 'contextBlocks', 15), true);
    assert.strictEqual(isLimitReached(undefined, 'savedPrompts', 24), false);
    assert.strictEqual(isLimitReached(undefined, 'savedPrompts', 25), true);
    assert.deepStrictEqual([limitOf(undefined, 'savedPrompts'), limitOf({ contextBlocks: 50 }, 'contextBlocks')], [25, 50]);
  },
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); }
}
console.log(`\n${Object.keys(tests).length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
