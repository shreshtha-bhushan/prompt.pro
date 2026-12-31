'use client';
import { useCallback, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Sheet } from '@/ui/Sheet';
import { useRoom } from './frame';

/** A pane starts open. A sheet covers the page, so it waits until someone asks for it. */
export function useInspector() {
  const { pane } = useRoom();
  const [asPane, setAsPane] = useState(true);
  const [asSheet, setAsSheet] = useState(false);
  const toggle = useCallback(() => (pane ? setAsPane : setAsSheet)((on) => !on), [pane]);
  return { open: pane ? asPane : asSheet, toggle };
}

/** What belongs to the item: a pane where there is room for it, otherwise a sheet. */
export function Inspector({ label, open, onToggle, children }: { label: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const { pane, phone } = useRoom();
  if (pane) return open ? <aside className="pn insp" aria-label={label}>{children}</aside> : null;
  return createPortal(<Sheet title={label} open={open} onClose={onToggle} place={phone ? 'bottom' : 'center'}>{children}</Sheet>, document.querySelector('.pp')!);
}
