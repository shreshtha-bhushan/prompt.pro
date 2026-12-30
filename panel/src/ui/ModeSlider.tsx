// Starts from beUI range-slider and range-slider-fluid (beui.dev, MIT), taken 27 December 2026
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { Mode } from '../lib/chrome';
import { clamp, count } from '../lib/format';
import { MODES, MODE_KEYS } from '../lib/modes';
import { move } from '../lib/motion';
import { sound } from '../lib/sound';
import { ENDS, isHandover, listen } from './gesture';

interface Props {
  value: Mode;
  /** The highest mode the plan has */
  last: Mode;
  onChange: (mode: Mode) => void;
  /** Someone let go on a mode the plan does not have. */
  onLocked: (mode: Mode) => void;
  /** Someone pressed a key towards it. */
  onHint: (mode: Mode) => void;
  /** The mode under the finger, before it is chosen */
  onShow?: (mode: Mode) => void;
}

const END = MODE_KEYS.length - 1;

/**
 * Press or drag anywhere on the track, arrow keys, and light that uncovers the track. The knob follows the finger, lets go
 * to the nearest stop, carries that stop's emoji, and pulls back from a mode the plan does not have.
 */
export function ModeSlider(props: Props) {
  const { value, last } = props;
  const el = useRef<HTMLDivElement>(null);
  const face = useRef<HTMLSpanElement>(null);
  const now = useRef(props);
  now.current = props;
  const sync = useRef(() => {});

  useLayoutEffect(() => {
    const track = el.current!;
    const { on, stop } = listen(track);
    let g: { id: number; x: number; i: number; v: number; lx: number; lt: number; on?: boolean; from: number; at: number } | null = null;
    let waits: ReturnType<typeof setTimeout>[] = [];
    let seen = -1;
    let chosen = MODE_KEYS.indexOf(now.current.value);

    const lastStop = () => MODE_KEYS.indexOf(now.current.last);
    const top = () => lastStop() / END;
    const travel = () => track.clientWidth - track.clientHeight;
    const near = (x: number) => clamp(Math.round(x * END), 0, END);
    const put = (x: number) => track.style.setProperty('--x', String(x));
    const read = () => { const x = parseFloat(getComputedStyle(track).getPropertyValue('--x')); return Number.isNaN(x) ? chosen / END : x; };
    const give = (over: number, most: number) => most * (1 - Math.exp(-over / (most * 1.6)));

    const look = (i: number) => {
      if (i === seen) return;
      const first = seen < 0;
      seen = i;
      face.current!.textContent = i > lastStop() ? '🔒' : MODES[MODE_KEYS[i]].emoji;
      if (first) return;
      now.current.onShow?.(MODE_KEYS[i]);
      sound.play('tick', 0.85 + (0.35 * i) / END);
      move(face.current, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 160);
    };
    const choose = (i: number) => {
      look(i);
      if (i > lastStop() || i === chosen) return;
      chosen = i;
      now.current.onChange(MODE_KEYS[i]);
    };
    const settle = () => { waits.forEach(clearTimeout); waits = []; look(chosen); put(chosen / END); };
    sync.current = () => {
      if (g || waits.length) return;
      chosen = MODE_KEYS.indexOf(now.current.value);
      settle();
    };

    on<PointerEvent>('pointerdown', (e) => {
      if (e.button || g) return;
      const r = track.getBoundingClientRect();
      const x = (e.clientX - r.left - r.height / 2) / (r.width - r.height);
      const onKnob = Math.abs(x - chosen / END) * travel() < r.height / 2;
      settle();
      g = { id: e.pointerId, x: e.clientX, i: onKnob ? chosen : near(x), v: 0, lx: e.clientX, lt: e.timeStamp, from: 0, at: x };
      track.setPointerCapture(e.pointerId);
      track.focus({ preventScroll: true });
      track.classList.remove('key');
      track.classList.add('held');
      if (!onKnob) { choose(g.i); put(g.i > lastStop() ? top() + 0.05 : g.i / END); }
    });
    on<PointerEvent>('pointermove', (e) => {
      if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x;
      if (!g.on) {
        if (Math.abs(dx) < 4) return;
        g.on = true;
        g.from = read();
        track.classList.add('drag');
      }
      const x = g.from + dx / travel();
      const over = x - top();
      const ms = e.timeStamp - g.lt;
      if (ms > 0) { g.v = (e.clientX - g.lx) / ms; g.lx = e.clientX; g.lt = e.timeStamp; }
      put(over > 0 ? top() + give(over, lastStop() < END ? 0.2 : 0.025) : x < 0 ? -give(-x, 0.025) : x);
      g.at = x;
      g.i = near(x);
      choose(g.i);
    });
    const drop = (e: PointerEvent) => {
      if (!g || e.pointerId !== g.id || isHandover(e, track)) return;
      let { i } = g;
      const flicked = g.on && i <= lastStop() && e.timeStamp - g.lt < 60 && Math.abs(g.v) > 0.5;
      if (flicked) i = clamp(g.v > 0 ? Math.ceil(g.at * END) : Math.floor(g.at * END), 0, lastStop());
      g = null;
      track.classList.remove('held', 'drag');
      if (i <= lastStop()) { choose(i); settle(); return; }
      settle();
      if (e.type === 'pointerup') now.current.onLocked(MODE_KEYS[i]);
    };
    for (const type of ENDS) on(type, drop);

    on<KeyboardEvent>('keydown', (e) => {
      const by = { ArrowRight: 1, ArrowUp: 1, PageUp: 1, ArrowLeft: -1, ArrowDown: -1, PageDown: -1, Home: -END, End: END }[e.key];
      if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      track.classList.add('key');
      settle();
      const i = clamp(chosen + by, 0, e.key === 'End' ? lastStop() : END);
      if (i <= lastStop()) { choose(i); settle(); return; }
      look(i);
      put(top() + 0.04);
      now.current.onHint(MODE_KEYS[i]);
      waits = [setTimeout(() => put(top()), 110), setTimeout(settle, 1600)];
    });
    on('focus', () => track.classList.toggle('key', !g && track.matches(':focus-visible')));
    on('blur', () => { track.classList.remove('key'); if (waits.length) settle(); });
    settle();
    return () => { stop(); waits.forEach(clearTimeout); };
  }, []);

  useEffect(() => sync.current(), [value, last]);

  const at = MODE_KEYS.indexOf(value);
  const lastAt = MODE_KEYS.indexOf(last);
  return (
    <div ref={el} className="track" role="slider" tabIndex={0} aria-label="AI mode" aria-valuemin={0} aria-valuemax={END} aria-valuenow={at}
      aria-valuetext={`${MODES[value].name}, ${count(MODES[value].cost, 'credit')}`}>
      <div className="stops" aria-hidden="true">
        {MODE_KEYS.map((key, i) => <span key={key} className={i > lastAt ? 'off' : undefined}>{MODES[key].emoji}{i > lastAt && <small>🔒</small>}</span>)}
      </div>
      <div className="fill" aria-hidden="true"><div className="stops">{MODE_KEYS.map((key) => <span key={key}>{MODES[key].emoji}</span>)}</div></div>
      <span className="knob" aria-hidden="true"><span ref={face} /></span>
    </div>
  );
}
