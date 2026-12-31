'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, useSyncExternalStore, type ComponentProps, type RefObject } from 'react';
import { prefersCalm } from './lib/motion';
import type { LiveLogo, Painter } from './logo-shader-live';
import { LOOKS, type LogoLook, type LogoSettings } from './logo-shader-settings';

const REST_MS = 20_000;
/** Its start holds the graphics card, and with it every other drawing, for a moment. So it waits until nobody has pressed anything for this long. */
const QUIET_MS = 1000;
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel'];

/** With any setting of the shader: `<LogoShader look="door" noise={0.5} />` */
interface Props extends Partial<LogoSettings> {
  look: LogoLook;
  gone?: boolean;
  /** The screen it belongs to can be used. The logo comes after that. */
  ready?: boolean;
  /** False while something covers it */
  active?: boolean;
}

/**
 * Our logo in light: the one shader of the website and the side panel. Each place has a row of settings in
 * logo-shader-settings.ts. It is a still picture (its place says which, in CSS), and everything works with that one.
 * The moving one is loaded later, and runs only where it can be seen.
 */
export function LogoShader({ look, gone, ready = true, active = true, ...changes }: Props) {
  const all = JSON.stringify({ ...LOOKS[look], ...changes });
  const settings = useMemo(() => JSON.parse(all) as LogoSettings, [all]);
  const { after } = settings;
  const box = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState<{ Logo: ComponentType<ComponentProps<typeof LiveLogo>>; by: Painter } | null>(null);
  const lost = useCallback(() => setLive(null), []);
  const [wanted, setWanted] = useState(false);
  const calm = useSyncExternalStore(followCalm, prefersCalm, () => true);
  const hidden = useSyncExternalStore(followHidden, () => document.hidden, () => false);
  const seen = useSeen(box);
  const resting = useRest(settings.rests);
  if (ready && active && !calm && !wanted) setWanted(true);

  useEffect(() => {
    if (!wanted) return;
    let over = false;
    const start = async () => {
      try {
        if (over) return;
        const { LiveLogo, prepare } = await import('./logo-shader-live');
        const by = await prepare();
        if (!over) setLive({ Logo: LiveLogo, by });
      } catch { /* the still picture stays */ }
    };
    const end = () => { over = true; setLive(null); };
    if (!after) { void start(); return end; }
    // Safari has no requestIdleCallback
    const stop = whenQuiet(after, () => { if ('requestIdleCallback' in window) requestIdleCallback(() => void start(), { timeout: 2000 }); else void start(); });
    return () => { stop(); end(); };
  }, [wanted, after]);

  const run = active && !gone && !calm && !hidden && seen && !resting;

  return <div ref={box} className={`logo-shader ${look}${gone ? ' gone' : ''}${live?.by === 'processor' ? ' soft' : ''}`} aria-hidden="true"><div /><div className="live">{live && <live.Logo settings={settings} by={live.by} run={run} onLost={lost} />}</div></div>;
}

function whenQuiet(after: number, run: () => void) {
  let due = Date.now() + after;
  let timer = setTimeout(look, after);
  const busy = () => { due = Math.max(due, Date.now() + QUIET_MS); };
  const presses = ACTIVITY.filter((type) => type !== 'pointermove');
  const stop = () => { clearTimeout(timer); for (const type of presses) document.removeEventListener(type, busy); };
  function look() {
    const left = due - Date.now();
    if (left > 0) timer = setTimeout(look, left); else { stop(); run(); }
  }
  for (const type of presses) document.addEventListener(type, busy, { passive: true });
  return stop;
}
function followCalm(tell: () => void) {
  const media = matchMedia('(prefers-reduced-motion:reduce)');
  media.addEventListener('change', tell);
  return () => media.removeEventListener('change', tell);
}
function followHidden(tell: () => void) {
  document.addEventListener('visibilitychange', tell);
  return () => document.removeEventListener('visibilitychange', tell);
}

/** Not scrolled away */
function useSeen(el: RefObject<Element | null>) {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const watch = new IntersectionObserver((all) => setSeen(all.at(-1)!.isIntersecting));
    watch.observe(el.current!);
    return () => watch.disconnect();
  }, [el]);
  return seen;
}

/** Nobody has done anything here for a while */
function useRest(enabled: boolean) {
  const [resting, setResting] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let timer = setTimeout(() => setResting(true), REST_MS);
    const active = () => {
      clearTimeout(timer);
      timer = setTimeout(() => setResting(true), REST_MS);
      setResting(false);
    };
    for (const type of ACTIVITY) document.addEventListener(type, active, { passive: true });
    return () => { clearTimeout(timer); for (const type of ACTIVITY) document.removeEventListener(type, active); };
  }, [enabled]);
  return resting;
}
