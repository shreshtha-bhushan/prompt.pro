import type { CSSProperties, MouseEvent } from 'react';
import { Icon } from './icons';
import { arrowTo } from './roving';

export const TABS = { home: 'Home', history: 'History', library: 'Library', context: 'Context' } as const;
export type Tab = keyof typeof TABS;
const ALL = Object.entries(TABS) as [Tab, string][];

interface Props {
  /** None of them: a page that is not in the bar */
  tab: Tab | null;
  onTab?: (tab: Tab) => void;
  /** The address of each page. The bar is a list of links then, and `onTab` may open one without loading the page anew. */
  links?: Record<Tab, string>;
}
const plain = (e: MouseEvent) => !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** The bar at the bottom. The chosen icon opens into its name, on a light pill that slides there. */
export function NavBar({ tab, onTab, links }: Props) {
  const face = (key: Tab, name: string) => <><Icon name={key} /><span>{name}</span></>;
  return (
    <nav className="nav" role={links ? undefined : 'tablist'} aria-label="Sections" style={{ '--i': ALL.findIndex(([key]) => key === tab) } as CSSProperties} onKeyDown={links ? undefined : arrowTo('[role=tab]')}>
      {ALL.map(([key, name]) => (links
        ? <a key={key} href={links[key]} title={name} aria-current={key === tab ? 'page' : undefined} className={`tb${key === tab ? ' on' : ''}`}
            onClick={(e) => { if (onTab && plain(e)) { e.preventDefault(); onTab(key); } }}>{face(key, name)}</a>
        : <button key={key} type="button" role="tab" id={`t-${key}`} title={name} aria-selected={key === tab} aria-controls={key === tab ? `p-${key}` : undefined}
            tabIndex={key === tab ? 0 : -1} className={`tb${key === tab ? ' on' : ''}`} onClick={() => onTab?.(key)}>{face(key, name)}</button>
      ))}
      <i hidden={tab === null} />
      {/* The same icons in black, seen only where the pill is. Without a pill they are not there. */}
      {tab && <div className="dk" aria-hidden="true">{ALL.map(([key, name]) => <div key={key} className={`tb${key === tab ? ' on' : ''}`}>{face(key, name)}</div>)}</div>}
    </nav>
  );
}
