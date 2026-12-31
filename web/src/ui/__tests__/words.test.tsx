import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { moves } from '../test/setup';
import { Reveal } from '../Reveal';
import { Swap } from '../Swap';
import { Ticker } from '../Ticker';

const reduced = () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
/** What a screen reader gets */
const heard = (el: Element) => { const copy = el.cloneNode(true) as Element; for (const x of copy.querySelectorAll('[aria-hidden=true]')) x.remove(); return copy.textContent; };
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80); });

describe('Ticker', () => {
  it('is heard as the whole value, once, and rolls only the digits that change', () => {
    const { container, rerender } = render(<Ticker value={1842} />);
    expect(heard(container)).toBe('1,842');
    const digits = () => [...container.querySelectorAll<HTMLElement>('i')];
    const before = digits();
    rerender(<Ticker value={1837} />);
    expect(heard(container)).toBe('1,837');
    expect(digits()).toEqual(before); // the same elements, so they can roll
    expect(digits().map((d) => d.style.getPropertyValue('--d'))).toEqual(['1', '8', '3', '7']);
  });
  it('ends on the last of three quick values, with the ones over the ones', () => {
    const { container, rerender } = render(<Ticker value={1000} />);
    const ones = [...container.querySelectorAll('i')].at(-1);
    for (const n of [995, 5, 342]) rerender(<Ticker value={n} />);
    expect(heard(container)).toBe('342');
    expect([...container.querySelectorAll('i')].at(-1)).toBe(ones);
  });
});

describe('Swap', () => {
  it('is heard as the whole value, once, and ends on the last of three quick values', () => {
    const { container, rerender } = render(<Swap text="Quick" />);
    for (const text of ['Advanced', 'Max', 'Quick, Advanced and Max']) { rerender(<Swap text={text} />); expect(heard(container)).toBe(text); }
    act(() => { vi.advanceTimersByTime(300); });
    expect(container.textContent).toBe('Quick, Advanced and Max');
    expect(container.querySelector('i')).toBeNull();
  });
  it.each(['Quit', 'A value of forty letters, no more or less'])('is done within 200 ms: %s', (text) => {
    const { container, rerender } = render(<Swap text="Before" />);
    rerender(<Swap text={text} />);
    for (const i of container.querySelectorAll<HTMLElement>('.cin i')) expect(Number(i.style.getPropertyValue('--n')) * 70 + 130).toBeLessThanOrEqual(200);
    expect(moves.map((m) => m.ms)).toEqual([200]);
  });
  it('changes at once with reduced motion, and for the keyboard', () => {
    reduced();
    const { container, rerender } = render(<Swap text="Quick" />);
    rerender(<Swap text="Max" />);
    expect([container.querySelector('i'), moves.length, container.textContent]).toEqual([null, 0, 'Max']);
  });
});

describe('Reveal', () => {
  it('words rise one after another, once; it is heard once', () => {
    const { container, rerender } = render(<h1><Reveal text="Good evening, Asha." /></h1>);
    expect(container.querySelectorAll('.rise')).toHaveLength(3);
    expect(screen.getByRole('heading')).toHaveAccessibleName('Good evening, Asha.');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(container.querySelector('.rise')).toBeNull();
    rerender(<h1><Reveal text="Good night, Asha." /></h1>);
    expect(container.querySelector('.rise')).toBeNull();
    expect(container.textContent).toBe('Good night, Asha.');
  });
  it('a change while it rises shows the new words at once', () => {
    const { container, rerender } = render(<Reveal text="Good evening." />);
    rerender(<Reveal text="Good night." />);
    expect([container.textContent, container.querySelector('.rise')]).toEqual(['Good night.', null]);
  });
  it('stands still with reduced motion', () => {
    reduced();
    const { container } = render(<Reveal text="Good evening." />);
    expect(container.querySelector('.rise')).toBeNull();
  });
});
