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
      ['Must not be over 60 words', 'Counts the words in the reply'],
      ['must not be more than 60 words', 'Counts the words in the reply'],
      ['Not over 60 words', 'Counts the words in the reply'],
      ['Never more than 60 words', 'Counts the words in the reply'],
      ['Keep it under 60 words', 'Counts the words in the reply'],
      ['Replies must be under 60 words.', 'Counts the words in the reply'],
      ['The reply should not exceed 60 words', 'Counts the words in the reply'],
      ['Don’t write more than 60 words', 'Counts the words in the reply'],
      ['60 words max', 'Counts the words in the reply'],
      ['60 words or less', 'Counts the words in the reply'],
      ['Never say cheap', 'Looks for “cheap”'],
      ['Don’t use the word cheap', 'Looks for “cheap”'],
      ['Never use the words cheap', 'Looks for “cheap”'],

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
      'Name must be Acme', 'Never say cheap or best', 'Never say no', 'Never say anything', 'Always mention Acme', 'Never mention it', 'Never say anything negative', 'Don’t use jargon', 'No jargon', 'Avoid cheap', 'Never write code', 'Always include sources', 'Always mention prices', 'Never use abbreviations',
      'Must be over 60 words', 'Not under 60 words', '60 words', 'Must not be under 60 words',
      'Mention “a”, “b” and “c” or “d”', 'No more than 1,000 words', 'No emojis or exclamation marks', 'Never say “ ”', ''
    ]) {
      assert.strictEqual(how(rule), YOU, rule);
      assert.deepStrictEqual(check(rule, 'Sure! The best 🎉'), { ok: null, spots: [], say: '' }, rule);
    }
  },
  'the new ways to say it are checked as the others'() {
    const text = 'one two three four';
    for (const rule of ['Must not be over 4 words', 'Keep it under 5 words', 'The reply must not exceed 4 words', '4 words max', '4 words or fewer']) assert.strictEqual(ok(rule, text), true, rule);
    for (const rule of ['Must not be over 3 words', 'Keep it under 4 words', 'The reply must not exceed 3 words', '3 words max', '3 words or fewer']) assert.strictEqual(ok(rule, text), false, rule);
    assert.strictEqual(ok('Never say cheap', 'A cheap plan'), false);
    assert.strictEqual(ok('Never say cheap', 'A cheaper plan'), true);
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
    assert.strictEqual(check('Always mention “free visit”', 'Book your visit').say, 'Missing: “free visit”');
    assert.strictEqual(ok('Mention “a1” and “b2”', 'it is a1'), false);
    assert.strictEqual(check('Mention “a1” and “b2”', 'it is a1').say, 'Missing: “b2”');
    assert.strictEqual(ok('Mention “a1” or “b2”', 'only a1'), true);
    assert.strictEqual(check('Mention “a1” or “b2”', 'it has none').say, 'Missing: “a1” or “b2”');
  },
  'a reply in another language may say it in that language: a person checks what is missing'() {
    const rule = 'Always mention “free visit”';
    for (const reply of [
      'Le damos la bienvenida. Mida la cocina y venga con el plano. Empiece con una visita gratuita, sin prisa.',
      'Reserve su visita gratuita hoy',
      'Mesurez la cuisine et venez avec le plan. La première visite est gratuite, sans obligation.',
      'Messen Sie die Küche aus und bringen Sie den Plan mit. Der erste Besuch ist kostenlos.',
      'Meet de keuken op en neem het plan mee. Het eerste bezoek is gratis en we helpen u verder.',
      'To jest nasza kuchnia. Pierwsza wizyta jest bezpłatna, a potem to my mierzymy.',
      'Studioul are multe idei. Prima vizită este gratuită și nu are obligații.',
      'Mål dit køkken op, og tag planen med. Det første besøg er gratis for alle.',
      'रसोई को मापें और योजना साथ लाएँ। पहली मुलाक़ात मुफ़्त है।',
      'Измерьте кухню и возьмите план с собой. Первый визит бесплатный.',
      'Kitchen & Co, the studio: mida la cocina, traiga el plano y elija los colores con calma antes de su visita gratuita, sin prisa.'
    ]) assert.strictEqual(ok(rule, reply), null, reply);
    assert.strictEqual(ok(rule, 'Mida la cocina y pida su free visit hoy.'), true);
    assert.strictEqual(ok('Mention “oak” or “pine”', 'Elija roble para la cocina y mida las paredes.'), null);
  },
  'in English, what is missing is missing'() {
    for (const reply of [
      'Come to our studio and see the new kitchens. We are open on Saturday.',
      'Measure the walls, the windows and the doors. Bring the plan to our studio.',
      'Thank you for your message. Your kitchen is ready.',
      'Laminate lasts well because price often reflects looks more than strength. Its life depends on careful fitting, sealed edges and good habits.'
    ]) assert.strictEqual(check('Always mention “free visit”', reply).say, 'Missing: “free visit”', reply);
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
    assert.strictEqual(check('At most 4 words per paragraph', 'One\n\nTwo three four five six').say, '5 words in the longest paragraph');
    // A list, or lines under each other: one paragraph or many
    assert.strictEqual(ok('At most 4 words per paragraph', 'One two.\nThree four five.\n\nSix'), null);
    assert.strictEqual(ok('At most 5 words per paragraph', 'One two.\nThree four five.\n\nSix'), true);
    assert.strictEqual(ok('At most 4 words per paragraph', 'One\nTwo three four five six'), false);
  },
  'emojis, and signs that only look like them'() {
    assert.strictEqual(ok('No emojis', '© 2026 ™ #1 5* ↔'), true);
    for (const e of ['🎉', '🇩🇪', '1️⃣', '❤️', '👩‍💻']) {
      assert.strictEqual(ok('No emojis', `Hi ${e}`), false, e);
      assert.deepStrictEqual(cut('No emojis', `Hi ${e} there`), [e]);
    }
  },
  'a sign is found beside a letter or a number'() {
    for (const [sign, reply] of [['€', 'It costs €50 today'], ['₹', '₹500'], ['%', 'Up 5% now'], ['°C', 'At 25°C'], ['—', 'A plan—simple—works'], [';', 'One; two']]) {
      assert.strictEqual(ok(`Always mention “${sign}”`, reply), true, sign);
      assert.strictEqual(ok(`Never use “${sign}”`, reply), false, sign);
    }
  },
  'where a word may or may not be meant, a person checks'() {
    for (const [word, reply] of [
      ['US', 'Contact us today'], ['IT', 'We fix it fast'], ['Javascript', 'We use JavaScript'], ['us', 'Across the US'],
      ['I', 'a sealant, i.e. silicone'], ['can', "You can't lose"], ['won', 'It won’t'], ['t', "Don't"], ['free', 'A sugar-free cake'],
      ['$50', 'It is $50,000'], ['$5', 'Only $5.99'], ['50', 'It is 1,50'], ['cheap', 'See cheap.com'], ['&', 'Our Q&A'], ['-', 'A well-known firm']
    ]) {
      assert.deepStrictEqual(check(`Never say “${word}”`, reply), { ok: null, spots: [], say: '' }, word);
      assert.strictEqual(ok(`Always mention “${word}”`, reply), null, word);
    }
    // One that is surely meant decides
    assert.deepStrictEqual(cut('Never say “US”', 'Ask us about the US'), ['US']);
    assert.strictEqual(ok('Always mention “US”', 'Ask us about the US'), true);
    assert.strictEqual(ok('Mention “US” and “Oslo”', 'Ask us for it'), false);
    assert.strictEqual(check('Mention “US” and “Oslo”', 'Ask us for it').say, 'Missing: “Oslo”');
    assert.strictEqual(ok('Mention “US” or “Oslo”', 'Ask us'), null);
    assert.strictEqual(ok('Never say “best”', "They call it 'best'. Really."), false);
  },
  'a hyphen that keeps a word on one line is a hyphen'() {
    assert.strictEqual(ok('Always mention “10-year warranty”', 'A 10\u2011year warranty'), true);
    assert.strictEqual(ok('Never say “e-mail”', 'Send an e\u2010mail'), false);
  },
  'a place to fill in is for a person'() {
    for (const word of ['Dear [name]', 'Hi {name}', 'Hi <name>', 'Thanks for …', 'Thanks for ... today']) assert.strictEqual(how(`Always mention “${word}”`), YOU, word);
  },
  'which word to use is not a word that every reply needs'() {
    for (const rule of ['Write “colour”', 'Say “guests”', 'Use “e-mail”']) assert.strictEqual(how(rule), YOU, rule);
    for (const rule of ['Always say “guests”', 'Must use “guests”', 'Always write “guests”']) {
      assert.strictEqual(ok(rule, 'We open at nine'), null, rule);
      assert.strictEqual(ok(rule, 'Our guests'), true, rule);
    }
    assert.strictEqual(ok('Include “guests”', 'We open the doors at nine'), false);
  },
  'sentences end in other ways too'() {
    assert.strictEqual(ok('At most 4 words a sentence', 'हम कल आएंगे। आप घर रहें। ठीक है।'), true);
    assert.strictEqual(ok('At most 3 words a sentence', 'هل أنت هنا؟ نعم أنا هنا.'), true);
    assert.strictEqual(ok('At most 3 words a sentence', 'We are open.[1] Come and see. 🎉 It is free'), true);
    assert.strictEqual(ok('At most 4 words a sentence', 'We love our work 🎉 Come and see us 🎉'), null);
    assert.strictEqual(ok('At most 3 words a sentence', 'We love our work 🎉 Come'), false);
  },
  'exclamation marks, and code that has them'() {
    assert.strictEqual(ok('No exclamation marks', '5! = 120'), null);
    assert.strictEqual(ok('No exclamation marks', 'call foo(bar!) here'), null);
    assert.strictEqual(ok('No exclamation marks', 'We won (great!) in 2026!'), false);
    assert.strictEqual(ok('No exclamation marks', 'if (a != b) { x: 1 !important }'), true);
    assert.strictEqual(ok('No exclamation marks', 'Great!'), false);
    assert.strictEqual(ok('No exclamation marks', 'He said “Great!” twice'), false);
    assert.strictEqual(ok('No exclamation marks', 'Great!🎉'), false);
    assert.strictEqual(ok('No exclamation marks', 'What!?'), false);
  },
  'spots cut out exactly the found words, in the order of the reply'() {
    assert.deepStrictEqual(cut('Never say “cheap” or “best”', 'The Best, not cheap. best’s'), ['Best', 'cheap']);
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
