// Starts from beUI pull-to-refresh (beui.dev, MIT), taken 27 December 2026
import { useLayoutEffect, useRef } from 'react';
import { sound } from './lib/sound';
import { ENDS, isHandover, listen } from './gesture';
import { Mark } from './icons';
import { Status } from './Status';
import { useToast } from './Toast';

const MARK = 64;
const HELD = 52;

/**
 * Pull the list down to sync it. Our star fills on the way and turns while it works. A finger, a touchpad or the mouse can
 * do it, a mouse wheel cannot. Goes first inside a `.pane` or `.pn`. `run` answers whether everything is up to date.
 */
export function PullToSync({ enabled, run }: { enabled: boolean; run: () => Promise<boolean> }) {
  const el = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const now = useRef({ enabled, run, toast });
  now.current = { enabled, run, toast };

  useLayoutEffect(() => {
    const box = el.current!;
    const pane = box.closest<HTMLElement>('.pane,.pn')!;
    const { on, stop } = listen(pane);
    let g: { touch?: boolean; id?: number; x: number; y: number; on?: boolean } | null = null;
    let pulling = false;
    let busy = false;
    let gone = false;
    let y = 0;
    let sum = 0;
    let lastWheel = -1000;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const set = (d: number) => {
      y = 120 * (1 - Math.exp(-Math.max(0, d) / 120));
      if (y >= MARK && !box.classList.contains('ready')) sound.play('tick');
      box.classList.toggle('ready', y >= MARK);
      pane.style.setProperty('--y', `${y}px`);
      pane.style.setProperty('--p', String(Math.min(1, y / MARK)));
    };
    const start = () => { pulling = true; pane.classList.add('pull', 'drag'); };
    const rest = (to: number) => {
      pane.classList.remove('drag');
      pane.style.setProperty('--y', `${to}px`);
      if (to) return;
      pulling = false;
      box.classList.remove('ready');
      pane.style.setProperty('--p', '0');
    };
    const drop = async () => {
      if (!pulling || busy) return;
      if (y < MARK) { rest(0); return; }
      busy = true;
      rest(HELD);
      box.dataset.s = 'busy';
      const ok = await now.current.run();
      if (gone) return;
      box.dataset.s = ok ? 'ok' : '';
      if (!ok) now.current.toast("Couldn't sync. Check your connection.", undefined, 'bad');
      setTimeout(() => {
        busy = false;
        rest(0);
        setTimeout(() => { if (!busy) box.dataset.s = ''; }, 300);
      }, ok ? 620 : 0);
    };
    const free = () => now.current.enabled && !busy && pane.scrollTop <= 0;
    const taken = () => !!pane.querySelector('.swipe.drag'); // a row goes sideways

    on<PointerEvent>('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && !e.button && free() && !(e.target as Element).closest('input,textarea,[role=switch],.sact')) g = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    on<PointerEvent>('pointermove', (e) => {
      if (!g || g.touch || e.pointerId !== g.id) return;
      const dy = e.clientY - g.y;
      if (!g.on) {
        if (Math.abs(e.clientX - g.x) > 8 || dy < -4 || taken()) { g = null; return; }
        if (dy < 10) return;
        g.on = true;
        g.y += 10;
        pane.setPointerCapture(e.pointerId);
        start();
      }
      set(e.clientY - g.y);
    });
    for (const type of ENDS) on<PointerEvent>(type, (e) => {
      if (!g || g.touch || e.pointerId !== g.id || isHandover(e, pane)) return;
      const dragged = g.on;
      g = null;
      if (dragged) void drop();
    });
    on<TouchEvent>('touchstart', (e) => { g = e.touches.length === 1 && free() ? { touch: true, x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
    on<TouchEvent>('touchmove', (e) => {
      if (!g?.touch) return;
      const dx = e.touches[0].clientX - g.x;
      const dy = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (dy < 0 || Math.abs(dx) > dy || taken()) { if (Math.abs(dx) + Math.abs(dy) > 6) g = null; return; }
        g.on = true;
        start();
      }
      e.preventDefault();
      set(dy);
    }, { passive: false });
    for (const type of ['touchend', 'touchcancel']) on(type, () => {
      if (!g?.touch) return;
      const dragged = g.on;
      g = null;
      if (dragged) void drop();
    });
    // A touchpad sends many small steps. A mouse wheel sends few large ones, and people roll it to the top all the time.
    on<WheelEvent>('wheel', (e) => {
      const fresh = e.timeStamp - lastWheel > 160;
      lastWheel = e.timeStamp;
      if (g || e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (!sum && (!fresh || e.deltaY >= 0 || e.deltaY <= -60 || !free())) return;
      sum = Math.max(0, sum - e.deltaY * 0.7);
      if (!pulling && sum) start();
      set(sum);
      clearTimeout(timer);
      timer = setTimeout(() => { sum = 0; void drop(); }, 120);
    }, { passive: true });

    return () => { gone = true; stop(); clearTimeout(timer); };
  }, []);

  return <div ref={el} className="ptr" aria-hidden="true"><Mark size={26} /><Mark size={26} className="lit" /><Status state="ok" size={26} /></div>;
}
