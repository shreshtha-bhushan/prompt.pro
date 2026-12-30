/**
 * Reading a project's rules and checking a reply against them. No page, no storage.
 *   node scripts/test-rule-check.js
 */
const assert = require('assert');
require('../shared/rule-check.js');
const { parse, format, how, check } = globalThis.PromptProRules;

const ok = (rule, reply) => check(rule, reply).ok;
const YOU = 'You check this one';
/** The pieces of the reply that `spots` cut out. */
const cut = (rule, reply) => check(rule, reply).spots.map((s) => reply.slice(s.from, s.to));

const tests = {
  'each kind of rule says how it is checked'() {
    for (const [rule, line] of [
      ['No more than 60 words', 'Counts the words in the reply'],
      ['Under 60 words.', 'Counts the words in the reply'],
      ['Max 60 words per reply', 'Counts the words in the reply'],
      ['At most 20 words a sentence', 'Counts the words in each sentence'],
      ['up to 80 words in each paragraph', 'Counts the words in each paragraph'],
      ['Never say “cheap” or “best”', 'Looks for “cheap” and “best”'],
      ['Never say "cheap", "best"', 'Looks for “cheap” and “best”'],
      ['Never say “a1”, “b2”, or “c3”', 'Looks for “a1”, “b2” and “c3”'],
      ['Don’t use the word „cheap“', 'Looks for “cheap”'],
      ["Don't use the words “cheap” and “best”!", 'Looks for “cheap” and “best”'],
      ['Avoid “cheap”', 'Looks for “cheap”'],
      ['Always mention “free visit”', 'Looks for “free visit”'],
      ['Mention "free visit"', 'Looks for “free visit”'],
      ['Mention “free visit” or “free call”', 'Looks for “free visit” or “free call”'],
      ['Mention “free visit” and “free call”', 'Looks for “free visit” and “free call”'],
      ['No emojis', 'Looks for emojis'],
      ['Never use emojis', 'Looks for emojis'],
      ['Don’t use any emoji.', 'Looks for emojis'],
      ['No exclamation marks', 'Looks for exclamation marks'],
      ['Avoid exclamation points', 'Looks for exclamation marks']
    ]) assert.strictEqual(how(rule), line, rule);
  },
  'a rule with a condition, or with anything left over, is for a person'() {
    for (const rule of [
      'Never start with “Sure”', 'Don’t use “best” more than once', 'Never say “best” unless it is a quote',
      'Always end with “free visit”', 'Always write “Harbor”, not “Harbour”', 'No more than 60 words or 5 sentences',
      'No more than 60 words in the title', 'No emojis in headings', 'Sound warm but not chatty',
      'Mention “a”, “b” and “c” or “d”', 'No more than 1,000 words', 'No emojis or exclamation marks', 'Never say “ ”', ''
    ]) {
      assert.strictEqual(how(rule), YOU, rule);
      assert.deepStrictEqual(check(rule, 'Sure! The best 🎉'), { ok: null, spots: [], say: '' }, rule);
    }
  },
  'words are found whole, in any case, with both kinds of apostrophe'() {
    assert.strictEqual(ok('Never say “best”', 'The bestselling kitchen'), true);
    assert.strictEqual(ok('Never say “best”', 'The BEST kitchen'), false);
    assert.strictEqual(ok('Never say “don\'t”', 'We don’t'), false);
    assert.strictEqual(ok('Never say “don’t”', "We don't"), false);
    assert.strictEqual(ok('Never say “C++”', 'We like C++ here'), false);
    assert.strictEqual(ok('Never say “été”', 'Un étéble'), true);
    assert.strictEqual(ok('Always mention “free visit”', 'Book a free\nvisit'), true);
    assert.strictEqual(ok('Never say “caf\u0065\u0301”', 'A caf\u00e9'), false);
  },
  'a comma or full stop inside the quotes is not part of the word'() {
    assert.strictEqual(how('Never say "cheap," or "best."'), 'Looks for “cheap” and “best”');
    assert.strictEqual(ok('Never say "cheap," or "best."', 'It is cheap here'), false);
  },
  'a word in a language without spaces is found inside a line'() {
    assert.strictEqual(ok('Always mention “天気”', '今日は良い天気です'), true);
    assert.strictEqual(ok('Never say “天気”', '今日は良い天気です'), false);
  },
  'words that must be there: all of them, or one of them'() {
    assert.strictEqual(check('Always mention “free visit”', 'Book a visit').say, 'Missing: “free visit”');
    assert.strictEqual(ok('Mention “a1” and “b2”', 'only a1'), false);
    assert.strictEqual(check('Mention “a1” and “b2”', 'only a1').say, 'Missing: “b2”');
    assert.strictEqual(ok('Mention “a1” or “b2”', 'only a1'), true);
    assert.strictEqual(check('Mention “a1” or “b2”', 'none').say, 'Missing: “a1” or “b2”');
  },
  'words are counted as a person counts them'() {
    assert.strictEqual(ok('No more than 3 words', "Don't stop now"), true);
    assert.strictEqual(ok('No more than 2 words', 'A well-known firm'), false);
    assert.strictEqual(ok('No more than 3 words', 'A well-known firm'), true);
    assert.strictEqual(ok('No more than 3 words', '- one two\n• three — 🎉'), true);
    assert.strictEqual(ok('No more than 3 words', 'one two—three four'), false);
    assert.strictEqual(check('No more than 3 words', 'one two three four').say, '4 words');
    assert.strictEqual(check('No more than 3 words', 'one').say, '1 word');
    assert.strictEqual(ok('Under 3 words', 'one two three'), false);
    assert.strictEqual(ok('Under 3 words', 'one two'), true);
    assert.strictEqual(ok('No more than 60 words', '今日は良い天気です'), null);
    assert.strictEqual(ok('No more than 60 words', 'สวัสดีครับ'), null);
  },
  'words in each sentence and in each paragraph'() {
    assert.strictEqual(ok('At most 3 words a sentence', 'One two three. Four five!\nSix seven eight'), true);
    assert.deepStrictEqual(check('At most 3 words a sentence', 'One. Two three four five.'), { ok: false, spots: [], say: '4 words in the longest sentence' });
    assert.strictEqual(ok('At most 3 words a sentence', 'It costs 3.50 today.'), false);
    assert.strictEqual(check('At most 4 words per paragraph', 'One two.\nThree four five.\n\nSix').say, '5 words in the longest paragraph');
  },
  'emojis, and signs that only look like them'() {
    assert.strictEqual(ok('No emojis', '© 2026 ™ #1 5* ↔'), true);
    for (const e of ['🎉', '🇩🇪', '1️⃣', '❤️', '👩‍💻']) {
      assert.strictEqual(ok('No emojis', `Hi ${e}`), false, e);
      assert.deepStrictEqual(cut('No emojis', `Hi ${e} there`), [e]);
    }
  },
  'exclamation marks, and code that has them'() {
    assert.strictEqual(ok('No exclamation marks', 'if (a != b) { x: 1 !important }'), true);
    assert.strictEqual(ok('No exclamation marks', 'Great!'), false);
    assert.strictEqual(ok('No exclamation marks', 'He said “Great!” twice'), false);
    assert.strictEqual(ok('No exclamation marks', 'Great!🎉'), false);
    assert.strictEqual(ok('No exclamation marks', 'What!?'), false);
  },
  'spots cut out exactly the found words, in the order of the reply'() {
    assert.deepStrictEqual(cut('Never say “cheap” or “best”', 'The Best, not cheap. best’s'), ['Best', 'cheap', 'best']);
    assert.deepStrictEqual(cut('Never say “free visit”', 'A 🎉 free \n visit'), ['free \n visit']);
    assert.deepStrictEqual(cut('No exclamation marks', 'Oh!! Yes!'), ['!!', '!']);
    assert.deepStrictEqual(cut('Never say “best” or “best kitchen”', 'the best kitchen'), ['best kitchen']);
    assert.deepStrictEqual(cut('Always mention “best”', 'the best'), []);
  },
  'rules are one per line'() {
    assert.deepStrictEqual(parse('- a\r\n\n• b\nc  '), ['a', 'b', 'c']);
    assert.deepStrictEqual(parse('* a\n-b\n-5 is too cold'), ['a', '-b', '-5 is too cold']);
    assert.deepStrictEqual(parse(undefined), []);
    assert.strictEqual(format(parse('a\n- b')), '- a\n- b');
    assert.deepStrictEqual(parse(format(['- keep the dash', 'b'])), ['keep the dash', 'b']);
  },
  'odd and long input is quick'() {
    const long = 'word ( ! 🎉 “ '.repeat(7200).slice(0, 100000);
    const from = performance.now();
    for (const rule of ['('.repeat(200), `Never say “${'('.repeat(180)}”`, `Never say ${'“a”, '.repeat(37)}`, `Never say “${'a '.repeat(85)}b”`]) { how(rule); check(rule, long); check(rule, 'a '.repeat(50000)); }
    for (const rule of ['No emojis', 'No exclamation marks', 'At most 3 words a sentence']) check(rule, long);
    const took = performance.now() - from;
    assert(took < 1000, `${took} ms for all`);
    const one = performance.now(); check('('.repeat(200), long); assert(performance.now() - one < 100);
  }
};

let failed = 0;
for (const [name, run] of Object.entries(tests)) {
  try { run(); console.log('ok   ' + name); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
console.log(`${Object.keys(tests).length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
