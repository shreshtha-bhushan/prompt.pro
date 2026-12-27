import type { KeyboardEvent } from 'react';

/** Arrow keys, Home and End move through a group and choose, as in a native radio group or tab list. */
export const arrowTo = (selector: string) => (e: KeyboardEvent<HTMLElement>) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>(selector)];
  const at = all.indexOf(document.activeElement as HTMLElement);
  const n = all.length;
  const to = { ArrowRight: (at + 1) % n, ArrowDown: (at + 1) % n, ArrowLeft: (at - 1 + n) % n, ArrowUp: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
  if (at < 0 || to === undefined) return;
  e.preventDefault();
  all[to].focus({ preventScroll: true });
  all[to].click();
};
