import { describe, expect, it } from 'vitest';
import { changes } from '../diff';

const words = (text: string) => text.split(/\s+/).filter(Boolean).join(' ');
const join = (parts: ReturnType<typeof changes>, ...kinds: string[]) => parts.filter((p) => kinds.includes(p.kind)).map((p) => p.text).join('');
const both = (before: string, after: string) => {
  const parts = changes(before, after);
  expect(join(parts, 'same', 'added')).toBe(after);
  expect(words(join(parts, 'same', 'removed'))).toBe(words(before));
  return parts;
};

describe('changes', () => {
  it('finds the words that were added and removed', () => {
    expect(both('write a short post', 'write a long post now')).toEqual([
      { kind: 'same', text: 'write a ' }, { kind: 'removed', text: 'short ' }, { kind: 'added', text: 'long ' }, { kind: 'same', text: 'post ' }, { kind: 'added', text: 'now' }
    ]);
  });
  it.each([
    ['', ''], ['', 'one two'], ['one two', ''], ['same text', 'same text'], ['a b\nc', 'a\n\nb c'], ['one two three', 'one'], ['one', 'zero one'],
    ['fix this', 'Fix this.\n\nThen:\n• one\n• two'], ['a b c d e', 'e d c b a'], ['  led by spaces ', 'led  by'], ['emoji 👩‍🚀 here', 'emoji 👩‍🚀 there']
  ])('%j to %j', (before, after) => { both(before, after); });
  it('is quick with a long text', () => {
    const long = Array.from({ length: 1500 }, (_, i) => `w${(i * 7919) % 401}`);
    const other = long.map((w, i) => (i % 5 ? w : `x${i}`));
    // The quickest of three: one run also measures whatever else the computer is doing
    const took = [1, 2, 3].map(() => { const start = performance.now(); both(long.join(' '), other.join(' ')); return performance.now() - start; });
    expect(Math.min(...took)).toBeLessThan(300);
  });
});
