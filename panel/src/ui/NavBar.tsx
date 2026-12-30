import type { CSSProperties } from 'react';
import { Icon } from './icons';
import { arrowTo } from './roving';

export const TABS = { home: 'Home', history: 'History', library: 'Library', context: 'Context' } as const;
export type Tab = keyof typeof TABS;
const ALL = Object.entries(TABS) as [Tab, string][];

/** The bar at the bottom. The chosen icon opens into its name, on a light pill that slides there. */
export function NavBar({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const face = (key: Tab, name: string) => <><Icon name={key} /><span>{name}</span></>;
  return (
    <nav className="nav" role="tablist" aria-label="Sections" style={{ '--i': ALL.findIndex(([key]) => key === tab) } as CSSProperties} onKeyDown={arrowTo('[role=tab]')}>
      {ALL.map(([key, name]) => (
        <button key={key} type="button" role="tab" id={`t-${key}`} title={name} aria-selected={key === tab} aria-controls={key === tab ? `p-${key}` : undefined}
          tabIndex={key === tab ? 0 : -1} className={`tb${key === tab ? ' on' : ''}`} onClick={() => onTab(key)}>{face(key, name)}</button>
      ))}
      <i />
      {/* The same icons in black, seen only where the pill is */}
      <div className="dk" aria-hidden="true">{ALL.map(([key, name]) => <div key={key} className={`tb${key === tab ? ' on' : ''}`}>{face(key, name)}</div>)}</div>
    </nav>
  );
}
