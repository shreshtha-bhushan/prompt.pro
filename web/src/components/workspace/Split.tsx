'use client';
import type { ReactNode } from 'react';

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
  return (
    <div className={`split${open ? ' open' : ''}`}>
      <section className="pn list" aria-label={names[0]}>{list}</section>
      <section className="pn item" aria-label={names[1]} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as Element).matches('input,textarea')) onBack(); }}>{item}</section>
      {inspector}
    </div>
  );
}
