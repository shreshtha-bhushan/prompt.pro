import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moves } from '../test/setup';
import { flyStar } from '../fly';

const setKeys = () => document.documentElement.setAttribute('data-keys', '');
function button() {
  document.body.innerHTML = '<div class="pp"><button><span class="go"><svg></svg></span>Insert</button></div>';
  const b = document.querySelector('button')!;
  b.querySelector('.go')!.getBoundingClientRect = () => ({ left: 100, top: 200, width: 17, height: 17 }) as DOMRect;
  return b;
}
beforeEach(() => { document.body.innerHTML = ''; });

describe('flyStar', () => {
  it('a star leaves the button towards the chat, in 400 to 800 ms, and is gone after it', async () => {
    const b = button();
    const away = flyStar(b);
    expect(document.querySelectorAll('.pp > .comet[aria-hidden=true] svg')).toHaveLength(1);
    expect(moves).toHaveLength(1);
    expect(moves[0].ms).toBeGreaterThanOrEqual(400);
    expect(moves[0].ms).toBeLessThanOrEqual(800);
    await away;
    expect(document.querySelector('.comet')).toBeNull();
    expect(b.querySelector<HTMLElement>('.go')!.style.opacity).toBe('');
  });

  it.each([
    ['reduced motion', () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }))],
    ['the keyboard', setKeys],
    ['a button without a star', () => document.querySelector('.go')!.remove()]
  ])('with %s it is over at once', async (_name, make) => {
    const b = button();
    make();
    await flyStar(b);
    expect(moves).toHaveLength(0);
    expect(document.querySelector('.comet')).toBeNull();
  });
});
