import { describe, expect, it } from 'vitest';
import server from '../../../web/src/lib/engine/types.ts?raw';
import { LIMITS, fits } from './fits';

const note = (title: string, size: number) => ({ title, content: 'x'.repeat(size) });
const sizes = (read: ReturnType<typeof fits>) => read.map((f) => f.used);

describe('fits', () => {
  it('asks for no more than the server takes', () => {
    for (const limit of Object.values(LIMITS)) expect(server.replace(/[_,]/g, '')).toMatch(new RegExp(`\\b${limit}\\b`));
  });
  it('cuts a long note at 4,000 characters', () => {
    expect(fits('', [note('Brand', 5255)])).toMatchObject([{ title: 'Brand', used: 4000, size: 5255 }]);
  });
  it('stops at 12,000 in all, and at ten notes', () => {
    expect(sizes(fits('', [note('a', 4000), note('b', 4000), note('c', 3000), note('d', 2000)]))).toEqual([4000, 4000, 3000, 1000]);
    expect(sizes(fits('', Array.from({ length: 12 }, (_, i) => note(`${i}`, 10))))).toEqual([...Array(10).fill(10), 0, 0]);
  });
});
