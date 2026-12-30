import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons';

interface Props { title: ReactNode; note?: ReactNode; value?: ReactNode; icon?: IconName; wrap?: boolean; red?: boolean; onClick?: () => void; end?: ReactNode; label?: string }

/** One line of a group. With `onClick` it is a button. */
export function Row({ title, note, value, icon, wrap, red, onClick, end, label }: Props) {
  const inside = <>
    {icon && <span className="ico"><Icon name={icon} /></span>}
    <span className={`tx${wrap ? ' wrap' : ''}${red ? ' red' : ''}`}><b>{title}</b>{note && <small>{note}</small>}</span>
    {value !== undefined && <span className="val">{value}</span>}
    {end ?? (onClick && <span className="ico"><Icon name="next" size={18} /></span>)}
  </>;
  return onClick ? <button type="button" className="row" aria-label={label} onClick={onClick}>{inside}</button> : <div className="row">{inside}</div>;
}
