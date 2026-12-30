import { describe, expect, it } from 'vitest';
import worker from '../../../background/service-worker.js?raw';
import { LIMITS, fits } from '@ui/lib/fits';

const note = (title: string, size: number) => ({ id: title, title, content: 'x'.repeat(size) });

describe('fits', () => {
  it('has the same three limits as the service worker', () => {
    const read = (name: string) => Number(worker.match(new RegExp(`const ${name} = (\\d+)`))![1]);
    expect(LIMITS).toEqual({ notes: read('CONTEXT_MAX_BLOCKS'), each: read('CONTEXT_MAX_CHARS'), all: read('CONTEXT_MAX_TOTAL_CHARS') });
  });

  it('cuts a long note at 4,000 characters', () => {
    expect(fits([note('Brand', 5255)])).toEqual([{ title: 'Brand', used: 4000, size: 5255 }]);
  });

  it('stops at 12,000 in all, and at ten notes', () => {
    expect(fits([note('a', 4000), note('b', 4000), note('c', 3000), note('d', 2000)]).map((f) => f.used)).toEqual([4000, 4000, 3000, 1000]);
    expect(fits(Array.from({ length: 12 }, (_, i) => note(`${i}`, 10))).map((f) => f.used)).toEqual([...Array(10).fill(10), 0, 0]);
  });
});
