'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { listShows } from './List';

interface Props {
  list: ReactNode;
  item: ReactNode;
  inspector?: ReactNode;
  /** Something is chosen in the list. Without room for both, it takes the list's place. */
  open: boolean;
  onBack: () => void;
  /** The names of the two, for screen readers */
  names?: [string, string];
}

/** A list, the item chosen in it, and beside them what belongs to it. Escape in the item leads back to the list. */
export function Split({ list, item, inspector, open, onBack, names = ['List', 'Item'] }: Props) {
  const pane = useRef<HTMLElement>(null);
  const was = useRef(open);
  // With too little room one takes the place of the other, and the focus goes along
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    if (!open) pane.current!.parentElement!.querySelector<HTMLElement>('.list [aria-current]')?.focus();
    else if (!listShows()) pane.current!.focus();
  }, [open]);
  return (
    <div className={`split${open ? ' open' : ''}`}>
      <section className="pn list" aria-label={names[0]}>{list}</section>
      <section ref={pane} tabIndex={-1} className="pn item" aria-label={names[1]} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as Element).matches('input,textarea')) onBack(); }}>{item}</section>
      {inspector}
    </div>
  );
}
