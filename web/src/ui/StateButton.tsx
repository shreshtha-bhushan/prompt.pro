// Starts from beUI button-stateful (beui.dev, MIT), taken 27 December 2026
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Status, type State } from './Status';
import { Swap } from './Swap';

const BUSY_AFTER_MS = 150;
const ONCE_MS = 1500;

interface Props {
  state: State;
  /** What the button says when idle */
  children: string;
  words?: Partial<Record<Exclude<State, ''>, string>>;
  /** Turns back into the button it was after 1.5 seconds */
  once?: boolean;
  className?: string;
  /** In front of the words when idle, such as our star */
  icon?: ReactNode;
  after?: ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit';
  onClick?: (button: HTMLButtonElement) => void;
  /** With `once`: it is itself again */
  onSettled?: () => void;
}

/** One button says what is going on. An answer that comes quickly skips the ring. */
export function StateButton({ state, children, words, once, className = 'cta', icon, after, disabled, type = 'button', onClick, onSettled }: Props) {
  const [shown, setShown] = useState<State>(state === 'busy' ? '' : state);
  const settled = useRef(onSettled);
  settled.current = onSettled;
  useEffect(() => {
    if (state !== 'busy') { setShown(state); return; }
    const timer = setTimeout(() => setShown('busy'), BUSY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [state]);
  useEffect(() => {
    if (!once || (shown !== 'ok' && shown !== 'bad')) return;
    const timer = setTimeout(() => { setShown(''); settled.current?.(); }, ONCE_MS);
    return () => clearTimeout(timer);
  }, [once, shown]);
  const still = state === 'busy' || shown === 'ok';
  return (
    <button type={type} className={className} data-s={shown || undefined} aria-busy={shown === 'busy' || undefined} aria-disabled={still || undefined} disabled={disabled}
      onClick={(e) => { if (still) e.preventDefault(); else onClick?.(e.currentTarget); }}>
      <span className="slot"><Status state={shown || 'busy'} /></span>
      {!shown && icon}
      <Swap text={(shown && words?.[shown]) || children} />
      {after}
    </button>
  );
}

/** Runs something and follows it for a StateButton. `run` answers false when it went wrong. */
export function useAction<A extends unknown[]>(run: (...args: A) => Promise<boolean | void>) {
  const [state, setState] = useState<State>('');
  const here = useRef(true);
  const busy = useRef(false);
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const act = useCallback(async (...args: A) => {
    if (busy.current) return;
    busy.current = true;
    setState('busy');
    const ok = await latest.current(...args);
    busy.current = false;
    if (here.current) setState(ok === false ? 'bad' : 'ok');
  }, []);
  return [state, act, setState] as const;
}
