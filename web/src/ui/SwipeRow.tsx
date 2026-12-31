// Starts from beUI swipeable-list (beui.dev, MIT), taken 27 December 2026
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { DRAWER, byKeyboard, move, prefersCalm } from './lib/motion';
import { sound } from './lib/sound';
import { ENDS, isHandover, listen } from './gesture';

type Run = () => unknown;
interface Side { label: string; run: Run }
/** With `ask` nothing goes before it answers true. `pageKey`: the page has its own Delete key. */
interface Away extends Side { ask?: () => Promise<boolean>; pageKey?: boolean }
interface Props {
  id: string;
  /** Behind the row on the left: put it in the chat */
  left?: Side;
  /** Behind the row on the right: delete it. When `run` answers false, the row comes back. */
  right?: Away;
  /** Right-click, or the menu key */
  onMenu?: (from: HTMLElement, at: { x: number; y: number }, keys: boolean, remove: () => void) => void;
  children: ReactNode;
}

const ROOM = 84;
/** Past this part of its width, letting go does the action. */
const FAR = 0.55;

/** The one row that is open. Opening another, or scrolling, closes it. */
let current: { el: HTMLElement; close: () => void } | null = null;

/**
 * A row that slides aside, as in Mail. The row and the action behind it are two rounded pieces, and the bin's lid and the
 * arrow follow the finger, not a clock. Works with a finger, the mouse and two fingers on a touchpad.
 */
export function SwipeRow({ id, left, right, onMenu, children }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const now = useRef({ left, right, onMenu });
  now.current = { left, right, onMenu };

  useLayoutEffect(() => {
    const row = el.current!;
    const sides = row.querySelector<HTMLElement>('.sides')!;
    const { on, stop } = listen(row);
    let x = 0;
    let moved = false;
    let g: { id: number; x: number; y: number; from: number; lx: number; lt: number; v: number; on?: boolean } | null = null;
    let wheel: ReturnType<typeof setTimeout> | undefined;
    sides.toggleAttribute('inert', true);

    const side = (at: number) => (at > 0 ? now.current.left : now.current.right);
    const set = (to: number) => {
      x = to;
      if (to) row.classList.toggle('left', to > 0);
      row.style.setProperty('--sx', `${to}px`);
    };
    const rest = (to: number) => {
      row.classList.remove('drag', 'armed');
      row.classList.toggle('out', !!to);
      set(to);
      sides.toggleAttribute('inert', !to);
      if (to) {
        if (current?.el !== row) current?.close();
        current = { el: row, close: () => rest(0) };
      } else if (current?.el === row) current = null;
    };

    const send = async () => {
      now.current.left!.run();
      if (!prefersCalm() && !byKeyboard()) {
        row.classList.add('sent');
        await new Promise((r) => { setTimeout(r, 180); });
        row.classList.remove('sent');
      }
      rest(0);
    };
    /** The store takes the row away. Until then it stays folded. */
    const remove = async () => {
      const { ask } = now.current.right!;
      if (ask) {
        rest(-ROOM);
        if (!(await ask())) { rest(0); return; }
      }
      row.classList.remove('drag');
      row.classList.add('out', 'armed', 'gone');
      if (current?.el === row) current = null;
      set(-row.clientWidth);
      const height = `${row.offsetHeight}px`;
      const fold = move(row, [{ height }, { height, offset: 0.4 }, { height: '0px' }], 320, DRAWER);
      await fold?.finished.catch(() => {});
      row.style.height = '0px';
      if ((await now.current.right!.run()) === false && row.isConnected) {
        row.style.height = '';
        row.classList.remove('gone');
        rest(0);
      }
    };
    /** Without the movement. The focus goes to the row after it, or to the tab. */
    const leave = async () => {
      const { ask } = now.current.right ?? {};
      if (ask && !(await ask())) return;
      const next = [row.nextElementSibling, row.previousElementSibling].find((r) => r?.classList.contains('swipe'));
      const to = next?.querySelector<HTMLElement>('button.row,.row button') ?? document.querySelector<HTMLElement>('.nav :is([aria-selected=true],[aria-current=page])');
      now.current.right?.run();
      to?.focus();
    };
    const run = (at: number) => { if (at > 0) void send(); else void remove(); };

    on<PointerEvent>('pointerdown', (e) => {
      moved = false;
      if (current && current.el !== row) current.close();
      if (e.button || (e.target as Element).closest('[role=switch]')) return;
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, from: x, lx: e.clientX, lt: e.timeStamp, v: 0 };
    });
    on<PointerEvent>('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x;
      const dy = e.clientY - g.y;
      if (!g.on) {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { g = null; return; } // that is scrolling
        if (Math.abs(dx) < 8) return;
        g.on = moved = true;
        g.x += Math.sign(dx) * 8;
        row.setPointerCapture(e.pointerId);
        row.classList.add('drag', 'out');
      }
      let to = g.from + e.clientX - g.x;
      const ms = e.timeStamp - g.lt;
      if (ms > 0) { g.v = (e.clientX - g.lx) / ms; g.lx = e.clientX; g.lt = e.timeStamp; }
      if (!side(to)) to *= 0.06;
      set(to);
      const armed = Math.abs(to) > row.clientWidth * FAR;
      if (armed !== row.classList.contains('armed')) sound.play('tick', armed ? 1.1 : 0.85);
      row.classList.toggle('armed', armed);
    });
    const drop = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.id || isHandover(e, row)) return;
      const { on: dragged, from, v, lt } = g;
      g = null;
      if (!dragged) return;
      setTimeout(() => { moved = false; }, 50); // the click that a mouse still sends has come by then
      const far = Math.abs(x);
      const way = e.timeStamp - lt > 80 ? 0 : v * Math.sign(x);
      if (e.type === 'pointerup' && row.classList.contains('armed')) { run(x); return; }
      const stay = side(x) && (from ? far > ROOM * 0.72 && way > -0.32 : far > ROOM * 0.46 || (way > 0.72 && far > 14));
      rest(stay ? Math.sign(x) * ROOM : 0);
    };
    for (const type of ENDS) on(type, drop);

    on<WheelEvent>('wheel', (e) => {
      if (g || e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (current && current.el !== row) current.close();
      row.classList.add('drag', 'out');
      set(Math.min(now.current.left ? ROOM : 0, Math.max(now.current.right ? -ROOM : 0, x - e.deltaX)));
      clearTimeout(wheel);
      wheel = setTimeout(() => rest(Math.abs(x) > ROOM * 0.46 ? Math.sign(x) * ROOM : 0), 110);
    }, { passive: false });
    on<MouseEvent>('click', (e) => {
      const action = (e.target as Element).closest('.sact');
      if (action && !moved) { e.stopPropagation(); run(action.classList.contains('l') ? 1 : -1); return; }
      if (!moved && !x) return;
      e.stopPropagation();
      e.preventDefault();
      if (!moved) rest(0);
      moved = false;
    }, { capture: true });
    on<MouseEvent>('contextmenu', (e) => {
      if (!now.current.onMenu) return;
      e.preventDefault();
      const button = row.querySelector<HTMLElement>('button.row,.row button')!;
      const keys = e.button !== 2;
      const r = button.getBoundingClientRect();
      now.current.onMenu(button, keys ? { x: r.left + 24, y: r.bottom - 8 } : { x: e.clientX, y: e.clientY }, keys, leave);
    });
    on<KeyboardEvent>('keydown', (e) => {
      if (e.key !== 'Delete' || !now.current.right || now.current.right.pageKey) return;
      e.preventDefault();
      void leave();
    });
    const pane = row.closest('.pane,.pn');
    const scrolled = () => { if (current?.el === row) rest(0); };
    pane?.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      stop();
      clearTimeout(wheel);
      pane?.removeEventListener('scroll', scrolled);
      if (current?.el === row) current = null;
    };
  }, []);

  return (
    <div ref={el} className="swipe" data-id={id} data-l={left ? '' : undefined} data-r={right ? '' : undefined}>
      <div className="sides">
        {left && <button type="button" className="sact l"><Arrow /><span>{left.label}</span></button>}
        {right && <button type="button" className="sact r"><Bin /><span>{right.label}</span></button>}
      </div>
      {children}
    </div>
  );
}

const Bin = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path className="lid" d="M4 6.5h16M9 6.5V4h6v2.5" />
    <path d="M6.5 6.5 7.5 20h9l1-13.500M10.500 11v5M13.500 11v5" />
  </svg>
);
const Arrow = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <g className="arrow"><path className="shaft" pathLength="1" d="M7.5 16.5 17 7" /><path className="tip" d="M9.5 7H17v7.5" /></g>
  </svg>
);
