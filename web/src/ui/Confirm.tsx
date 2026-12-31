'use client';
import { useCallback, useEffect, useRef } from 'react';
import { Icon } from './icons';
import { useSheet } from './surfaces';

export interface Question {
  title: string;
  /** What goes, and whether it can come back */
  says: string;
  /** The button that keeps it */
  keep?: string;
  /** The button that deletes it */
  act?: string;
}

/**
 * Asks before something is deleted. Answers yes once the window has closed and the focus is back where it was. Asked from
 * an open drawer it lies on top, and Keep goes back to that one, with what someone typed in it.
 */
export function useConfirm() {
  const sheet = useSheet();
  const latest = useRef(sheet);
  useEffect(() => { latest.current = sheet; });
  return useCallback((question: Question) => new Promise<boolean>((answer) => {
    const { isOpen, open, push } = latest.current;
    const from = isOpen ? document.activeElement as HTMLElement : undefined;
    (isOpen ? push : open)(question.title, <Ask {...question} from={from} onAnswer={answer} />);
  }), []);
}

/** `from`: what was pressed in the drawer below */
function Ask({ says, keep = 'Keep', act = 'Delete', from, onAnswer }: Question & { from?: HTMLElement; onAnswer: (yes: boolean) => void }) {
  const { isOpen, close, back } = useSheet();
  const yes = useRef(false);
  const there = useRef(false);
  const stay = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!isOpen) onAnswer(yes.current); }, [isOpen, onAnswer]);
  // Another window took its place, or it went back to the one below
  useEffect(() => {
    there.current = true;
    if (from) stay.current!.focus({ preventScroll: true });
    return () => {
      there.current = false;
      setTimeout(() => {
        if (there.current) return;
        onAnswer(false);
        if (!yes.current && from?.isConnected && !from.closest('[inert],[hidden]')) from.focus({ preventScroll: true });
      });
    };
  }, [from, onAnswer]);
  return <>
    <p className="soft">{says}</p>
    <div className="two">
      <button ref={stay} type="button" className="ghost" onClick={from ? back : close}>{keep}</button>
      <button type="button" className="ghost red" onClick={() => { yes.current = true; close(); }}><Icon name="bin" size={18} /><span>{act}</span></button>
    </div>
  </>;
}
