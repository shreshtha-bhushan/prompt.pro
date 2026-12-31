import type { KeyboardEvent } from 'react';

const CAN = 'button,input,textarea,a[href],[contenteditable="plaintext-only"],[tabindex]';
const usable = (el: HTMLElement) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[inert],[hidden]');

/** Remembers `from`, or what has the focus now. The function it gives puts the focus back there, or on the open tab. */
export function focusBack(from = document.activeElement as HTMLElement | null) {
  return () => {
    const there = from?.isConnected && from !== document.body && !from.closest('[inert]') ? from : document.querySelector<HTMLElement>('.nav :is([aria-selected=true],[aria-current=page])');
    there?.focus({ preventScroll: true });
  };
}

/** Tab goes round inside `box`. */
export function keepTabInside(e: KeyboardEvent, box: HTMLElement) {
  if (e.key !== 'Tab') return;
  const all = [...box.querySelectorAll<HTMLElement>(CAN)].filter(usable);
  if (!all.length) return e.preventDefault();
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = e.shiftKey ? (at <= 0 ? all.at(-1) : null) : at === all.length - 1 ? all[0] : at < 0 ? all[0] : null;
  if (next) { e.preventDefault(); next.focus(); }
}
