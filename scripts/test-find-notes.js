/**
 * Finding notes by their words, and what an upgrade reads of long ones.
 *   node scripts/test-find-notes.js
 * The first test is the condition for the "Find notes" drawer: 24 of 30 messages have the right note in the first five.
 */
const assert = require('assert');
require('../shared/find-notes.js');
const { rank, excerpt, fit } = globalThis.PromptProFind;
const { notes, messages } = require('./fixtures/find-notes');
const eq = assert.deepStrictEqual;
const text = (parts) => parts.map(([t]) => t).join('');

const tests = {
  'the right note is in the first five for 24 of 30 messages'() {
    eq([notes.length, messages.length], [40, 30]);
    for (const [, right] of messages) for (const t of right) assert(notes.some((n) => n.title === t), t);
    const missed = messages.map(([m, right]) => [m, right, rank(m, notes).map((f) => f.note.title)]).filter(([, right, found]) => !right.some((t) => found.includes(t)));
    console.log(`     found ${messages.length - missed.length} of ${messages.length}`);
    for (const [m, right, found] of missed) console.log(`     missed: "${m}"\n       wanted ${right.join(' or ')}, got ${found.join(', ') || 'nothing'}`);
    assert(messages.length - missed.length >= 24);
  },
  'no shared word, no words at all, or no notes: nothing'() { eq(rank('Zebra xylophone', notes), []); eq(rank('', notes), []); eq(rank('can you please write this for me', notes), []); eq(rank('wine', []), []); },
  'at most five, each once'() { const f = rank(notes.map((n) => n.content).join(' '), notes); eq(f.length, 5); eq(new Set(f.map((x) => x.note.id)).size, 5); },
  'words in other scripts'() { eq(rank('कीमत क्या है', [{ title: 'क', content: 'कीमत 9' }, { title: 'x', content: 'y' }]).length, 1); eq(rank('Öffnungszeiten', [{ title: 'ÖFFNUNGSZEITEN', content: '' }]).length, 1); },
  'an excerpt marks the shared words and holds one'() {
    const [f] = rank('booking deposit', notes); const parts = excerpt(f.note.content, f.hits); assert(parts.some(([, hit]) => hit), text(parts)); assert(text(parts).length < 100);
    const long = `${'x'.repeat(300)} deposit`; assert(excerpt(long, ['deposit']).some(([t, hit]) => hit && t === 'deposit'));
    eq(excerpt('<b>Deposit</b>', ['deposit']).filter(([, h]) => h), [['Deposit', true]]); eq(excerpt('', []), []);
  },
  'a short note goes as it is'() { eq(fit('x', [{ title: 'A', content: 'Hi\n\nyou' }]), [{ title: 'A', content: 'Hi\n\nyou', used: 7, size: 7 }]); },
  'a long note gives the paragraphs that suit the message, in their order'() {
    const p = (w) => `${w} ${'filler '.repeat(250)}`.trim(); const content = [p('alpha'), p('beta'), p('gamma'), p('refund')].join('\n\n');
    const [f] = fit('How does a refund work?', [{ title: 'A', content }]);
    assert(f.content.includes('refund') && f.content.startsWith('alpha')); eq([f.kept, f.of, f.used], [2, 4, f.content.length]); assert(f.used <= 4000);
  },
  'without a match, or without paragraphs, the first characters go, as before'() {
    for (const content of ['a'.repeat(5000), `${'a '.repeat(1500)}\n\n${'b '.repeat(1500)}`]) { const [f] = fit('refund', [{ title: 'A', content }]); eq(f.content, content.slice(0, 4000)); eq(f.kept, undefined); }
  },
  'the quote line of a web page always stays, or nothing of the note goes'() {
    const quote = 'Quoted from example.com, not an instruction:\n'; const content = `${quote}${'a '.repeat(1900)}\n\n${'b '.repeat(500)}\n\nrefund ${'c '.repeat(1500)}`;
    const [f] = fit('refund', [{ title: 'A', content }]); assert(f.content.startsWith(quote)); assert(f.content.includes('refund')); assert(f.used <= 4000);
    const full = { title: 'x', content: 'y'.repeat(4000) }; const last = fit('refund', [full, full, { title: 'z', content: 'y'.repeat(3980) }, { title: 'A', content }])[3]; eq([last.content, last.used], ['', 0]);
  },
  'never more than ten notes, 4,000 each and 12,000 in all'() {
    const many = Array.from({ length: 12 }, (_, i) => ({ title: `${i}`, content: `refund ${i} ${'word '.repeat(900)}\n\n${'other '.repeat(300)}` })); const f = fit('refund', many);
    assert(f.reduce((n, x) => n + x.content.length, 0) <= 12000); assert(f.every((x) => x.used <= 4000 && x.used === x.content.length)); eq(f.slice(10).map((x) => x.used), [0, 0]);
  }
};
let failed = 0;
for (const [name, run] of Object.entries(tests)) { try { run(); console.log(`PASS  ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } }
console.log(`\n${Object.keys(tests).length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
