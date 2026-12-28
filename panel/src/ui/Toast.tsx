import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { focusBack } from './focus';
import { Icon } from './icons';
import { Status } from './Status';

export type ToastKind = 'ok' | 'bad' | 'plain';
type Say = (text: string, undo?: () => void, kind?: ToastKind) => void;
interface Message { text: string; undo?: () => void; kind: ToastKind; id: number }

const Context = createContext<Say>(() => {});
/** Above the bottom bar, or lower down on a page without one */
const Place = createContext<(low: boolean) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const [shown, setShown] = useState(false);
  const [low, setLow] = useState(false);
  const [held, setHeld] = useState(false);
  const count = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const back = useRef(() => {});
  /** The button that has the focus is about to go */
  const leave = () => { if (box.current?.contains(document.activeElement)) back.current(); };

  const say = useCallback<Say>((text, undo, kind = 'ok') => {
    leave();
    setMessage({ text, undo, kind, id: ++count.current });
    setShown(true);
    setHeld(false);
  }, []);

  // It waits while someone points at it or is on its button
  useEffect(() => {
    if (!shown || held || !message) return;
    const timer = setTimeout(() => setShown(false), message.undo ? 6000 : 2200);
    return () => clearTimeout(timer);
  }, [shown, held, message]);

  return (
    <Context value={say}>
      <Place value={setLow}>{children}</Place>
      <div
        ref={box}
        role="status"
        className={`toast${shown ? '' : ' gone'}${low ? ' low' : ''}`}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={(e) => { setHeld(true); back.current = focusBack(e.relatedTarget as HTMLElement | null); }}
        onBlur={() => setHeld(false)}
      >
        {message && <Words key={message.id} message={message} shown={shown} onUndo={() => { leave(); setShown(false); message.undo?.(); }} />}
      </div>
    </Context>
  );
}

function Words({ message: { text, undo, kind }, shown, onUndo }: { message: Message; shown: boolean; onUndo: () => void }) {
  return <>
    {!undo && kind === 'ok' && <Icon name="ok" size={17} />}
    {!undo && kind === 'bad' && <Status state="bad" />}
    <span>{text}</span>
    {undo && shown && <button type="button" onClick={onUndo}>Undo</button>}
  </>;
}

export const useToast = () => useContext(Context);

/** Moves the toast down while a page without a bottom bar is open. */
export function useLowToast(low: boolean) {
  const place = useContext(Place);
  useEffect(() => { place(low); return () => place(false); }, [place, low]);
}
