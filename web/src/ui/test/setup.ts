import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';

/** jsdom has neither. Tests that look at movement read `moves`. */
export const moves: { el: Element; ms: number }[] = [];

beforeEach(() => {
  if (typeof document === 'undefined') return; // a test of the server
  moves.length = 0;
  document.documentElement.removeAttribute('data-keys');
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('requestIdleCallback', () => 0); // the moving star is never loaded
  Element.prototype.animate = function animate(_frames, options) {
    moves.push({ el: this, ms: Number(typeof options === 'object' ? options.duration : options) });
    return { finished: Promise.resolve(), cancel() {}, finish() {} } as unknown as Animation;
  };
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.scrollIntoView = () => {};
  // jsdom has no showModal. What browsers do: focus goes to the first field, Escape closes, and focus goes back.
  HTMLDialogElement.prototype.showModal = function showModal() {
    const from = document.activeElement as HTMLElement | null;
    this.open = true;
    (this.querySelector<HTMLElement>('[autofocus]') ?? this.querySelector<HTMLElement>('input,button'))?.focus();
    this.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) this.close(); });
    this.addEventListener('close', () => from?.focus(), { once: true });
  };
  HTMLDialogElement.prototype.close = function close() { if (this.open) { this.open = false; this.dispatchEvent(new Event('close')); } };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
