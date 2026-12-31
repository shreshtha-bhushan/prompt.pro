import { describe, expect, it, vi } from 'vitest';
import { stage } from '../stage';

/** An animation that ends when we say so */
function clip() {
  let end = () => {};
  const finished = new Promise<void>((r) => { end = r; });
  const animation = { finished, finish: vi.fn(() => end()), cancel: vi.fn() };
  return { animation: animation as unknown as Animation, finish: animation.finish, start: vi.fn(() => animation as unknown as Animation), end };
}
const soon = () => new Promise((r) => { setTimeout(r, 0); });
const press = async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); await soon(); };

describe('stage', () => {
  it.each([['signature', 'spatial'], ['spatial', 'signature']] as const)('a %s movement ends before a %s one starts', async (first, second) => {
    const [a, b] = [clip(), clip()];
    stage.run(first, a.start);
    stage.run(second, b.start);
    await soon();
    expect([a.start.mock.calls.length, b.start.mock.calls.length]).toEqual([1, 0]);
    a.end(); await soon();
    expect(b.start).toHaveBeenCalledOnce();
    b.end(); await soon();
  });

  it('a second one of the same kind ends the first', async () => {
    const [a, b] = [clip(), clip()];
    stage.run('signature', a.start);
    stage.run('signature', b.start);
    expect(a.finish).toHaveBeenCalled();
    expect(b.start).toHaveBeenCalledOnce();
    b.end(); await soon();
  });

  it('a new press ends what is running, and what waited', async () => {
    const [a, b] = [clip(), clip()];
    stage.run('spatial', a.start);
    stage.run('signature', b.start);
    await press();
    expect(a.finish).toHaveBeenCalled();
    expect(b.start).toHaveBeenCalledOnce();
    expect(b.finish).toHaveBeenCalled();
  });

  it('goes on when there is nothing to play', async () => {
    const b = clip();
    stage.run('spatial', () => null);
    stage.run('signature', b.start);
    expect(b.start).toHaveBeenCalledOnce();
    b.end(); await soon();
  });
});
