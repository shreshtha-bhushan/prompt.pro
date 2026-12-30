const test = require('node:test'), a = require('node:assert/strict'), L = require('./logic.js');
const k = (r) => L.read(r).kind;
test('reads rules, and leaves conditions to the person', () => {
  for (const [r, want] of [['No more than 60 words', 'words'], ['Under 60 words.', 'words'], ['At most 20 words a sentence', 'words'], ['No more than 60 words in the title', 'you'], ['Never say “cheap” or “best”', 'never'], ['No emojis', 'emoji'], ['No exclamation marks', 'bang'], ['Always mention "free visit"', 'always'], ['Sound warm but not chatty', 'you'], ['Never say “best” unless it is a quote', 'you'], ['Always write “Harbor”, not “Harbour”', 'you'], ['No emojis in headings', 'you']]) a.equal(k(r), want, r);
  a.equal(L.read('Under 60 words').most, 59);
});
test('checks replies', () => {
  a.equal(L.check('Never say “best”', 'The bestselling kitchen').ok, true);
  a.equal(L.check('Never say “best”', 'The BEST kitchen').ok, false);
  a.equal(L.check('Never say “C++”', 'We like C++ here').ok, false);
  a.equal(L.check('No emojis', '© 2026, 5 rooms #1').ok, true);
  a.equal(L.check('No emojis', 'Hi 🎉').ok, false);
  a.equal(L.check('No more than 3 words', "Don't stop now").ok, true);
  a.equal(L.check('No more than 3 words', 'one two three four').ok, false);
  a.equal(L.check('Always mention “free visit” or “free call”', 'Book a free  call').ok, true);
  a.equal(L.check('Always mention “free visit”', 'Book a visit').ok, false);
  a.equal(L.check('Sound warm', 'x').ok, null);
});
const N = [{ t: 'Drawing deadline', b: 'Drawings for the Millers are due on 7 March.' }, { t: 'Changes to a drawing', b: 'Two changes are free. Each one after that is 150 euros.' }, { t: 'Opening hours', b: 'Monday to Friday, 9 to 17.' }, { t: 'Materials', b: 'Oak, ash and linoleum. No high gloss.' }];
test('finds notes', () => {
  a.deepEqual(L.rank('tell the Millers what another change to their drawing costs', N).slice(0, 2).map((x) => x.n.t).sort(), ['Changes to a drawing', 'Drawing deadline']);
  a.equal(L.rank('tell the Millers what another change to their drawing costs', N).some((x) => x.hits.includes('another')), false);
  a.equal(L.excerpt('The oak worktop is oiled once a year by most owners', ['oak'], 20).map((x) => x[0]).join(''), 'The oak worktop is …');
  a.deepEqual(L.rank('hello there', N), []); a.deepEqual(L.rank('', N), []); a.deepEqual(L.rank('oak', []), []);
});
test('keeps the fitting paragraphs, in order, within the room', () => {
  const p = L.passages('oak price', 'About us.\n\nOak is popular.\n\nHours.\n\nThe price is fixed.', 60); a.equal(p.text, 'Oak is popular.\n\nThe price is fixed.'); a.equal(L.passages('zebra', 'a\n\nb', 9), null);
});
test('sees a changed fact as alike, another topic not', () => { a.ok(L.alike(N[0].b, 'Drawings for the Millers are now due on 14 March.') > 0.6); a.ok(L.alike(N[0].b, N[1].b) < 0.6); });
