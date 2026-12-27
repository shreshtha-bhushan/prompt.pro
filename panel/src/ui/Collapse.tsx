// Starts from beUI collapsible (beui.dev, MIT), taken 27 December 2026
import type { ReactNode } from 'react';

/** Content that folds away. Folded, it can't be reached with Tab. */
export function Collapse({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  return <div className={`fold${open ? ' open' : ''}`} id={id}><div inert={!open}>{children}</div></div>;
}
