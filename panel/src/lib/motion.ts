/** Movement: when there is any, how long it takes, and its curves. See "Motion" in the design. */
export const OUT = 'cubic-bezier(.23,1,.32,1)';
export const DRAWER = 'cubic-bezier(.32,.72,0,1)';
export const FEEDBACK_MS = 160;
export const SPATIAL_MS = 260;

export const prefersCalm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
/** The last thing someone did was press a key. A change made with the keyboard happens at once. */
export const byKeyboard = () => document.documentElement.hasAttribute('data-keys');

/** Plays a movement, or nothing at all under reduced motion and for the keyboard. */
export function move(el: Element | null, frames: Keyframe[], ms: number, easing = OUT): Animation | null {
  return !el || prefersCalm() || byKeyboard() ? null : el.animate(frames, { duration: ms, easing });
}

const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta']);
/** Marks the page while the keyboard is in use. styles.css and `move` read it. */
export function followKeyboard() {
  const root = document.documentElement;
  const key = (e: KeyboardEvent) => { if (!MODIFIERS.has(e.key)) root.setAttribute('data-keys', ''); };
  const pointer = () => root.removeAttribute('data-keys');
  addEventListener('keydown', key, true);
  addEventListener('pointerdown', pointer, true);
  addEventListener('wheel', pointer, { capture: true, passive: true });
  return () => { removeEventListener('keydown', key, true); removeEventListener('pointerdown', pointer, true); removeEventListener('wheel', pointer, { capture: true }); };
}
