'use client';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/ui/icons';
import { AccountMenu, Face } from './AccountMenu';
import { useRoom, useShortcut, useSidebar } from './frame';

interface Props {
  /** Without one the page has its own heading */
  title?: string;
  count?: ReactNode;
  /** Buttons at the right. Put related ones into one `Tools`. */
  actions?: ReactNode;
  /** Shown only while the list and the item take turns and an item is open */
  back?: () => void;
}

/** The top of a page: its name, and what can be done with all of it. The page scrolls beneath. */
export function Toolbar({ title, count, actions, back }: Props) {
  const { open, toggle } = useSidebar();
  const { phone } = useRoom();
  const shortcut = useShortcut();
  return (
    <header className={`tool${title ? '' : ' bare'}`}>
      {!open && !phone && <div className="gl"><button type="button" className="ib" data-side="show" aria-label="Show sidebar" title={`Show sidebar (${shortcut('\\')})`} onClick={toggle}><Icon name="bar" size={18} /></button></div>}
      {back && <button type="button" className="rd bare turn" aria-label="Back to the list" onClick={back}><Icon name="back" /></button>}
      <div className="tt">{title && <h1>{title}</h1>}{count && <small>{count}</small>}</div>
      {actions}
      {phone && <AccountMenu rest trigger={<button type="button" className="rd bare" aria-label="Account"><Face /></button>} />}
    </header>
  );
}

/** Related round buttons on one piece of glass */
export const Tools = ({ children }: { children: ReactNode }) => <div className="gl">{children}</div>;
/** With `data-own` it belongs to the open item, and goes while only the list is shown. */
export function Tool({ icon, label, onClick, pressed, ...rest }: { icon: IconName; label: string; onClick?: () => void; pressed?: boolean; 'data-own'?: boolean }) {
  return <button type="button" className={icon === 'bin' ? 'ib bin' : 'ib'} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick} {...rest}><Icon name={icon} size={18} /></button>;
}
