import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { prefersCalm } from '../lib/motion';
import type { Lamp } from './shader';

const REST_MS = 20_000;
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel'];

interface Props {
  place: 'home' | 'upgrade' | 'welcome';
  gone?: boolean;
  /** The screen it belongs to can be used. The star comes after that. */
  ready?: boolean;
  /** False while something covers it */
  active?: boolean;
}

/**
 * The dashboard's star. It is a still picture, and the panel does its whole job with it. The moving one is loaded later,
 * and runs only where it can be seen: a side panel stays open for hours.
 */
export function Star({ place, gone, ready = true, active = true }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const [lamp, setLamp] = useState<Lamp | null>(null);
  const [wanted, setWanted] = useState(false);
  const calm = useSyncExternalStore(followCalm, prefersCalm);
  const hidden = useSyncExternalStore(followHidden, () => document.hidden);
  const seen = useSeen(box);
  const resting = useRest(place !== 'upgrade');
  if (ready && active && !calm && !wanted) setWanted(true);

  useEffect(() => {
    if (!wanted) return;
    let over = false;
    let mine: Lamp | undefined;
    const end = () => { over = true; mine?.end(); mine = undefined; setLamp(null); };
    const start = async () => {
      try {
        if (over) return;
        const { light } = await import('./shader');
        if (over) return;
        const lit = await light(live.current!, place, end);
        if (over) return lit.end();
        setLamp((mine = lit));
      } catch { /* the still picture stays */ }
    };
    // Someone waits for an upgrade already, and at the start of the panel everything else comes first
    if (place === 'upgrade') void start(); else requestIdleCallback(() => void start(), { timeout: 2000 });
    return end;
  }, [wanted, place]);

  const run = active && !gone && !calm && !hidden && seen && !resting;
  useEffect(() => lamp?.run(run), [lamp, run]);

  return <div ref={box} className={`heat ${place}${gone ? ' gone' : ''}`} aria-hidden="true"><div /><div className="live" ref={live} /></div>;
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
