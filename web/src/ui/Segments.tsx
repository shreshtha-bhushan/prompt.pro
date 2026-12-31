import { type CSSProperties, type ReactNode } from 'react';
import { arrowTo } from './roving';

export interface Option<T extends string> { value: T; label: string; note?: string; emoji?: string }

/** One of a few, side by side */
export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Option<T>[]; onChange: (value: T) => void }) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const tall = options.some((o) => o.emoji);
  return (
    <div className={`seg${tall ? ' tall' : ''}`} role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': at } as CSSProperties} onKeyDown={arrowTo('[role=radio]')}>
      {options.map((o, i) => (
        <button key={o.value} type="button" role="radio" aria-checked={i === at} tabIndex={i === at ? 0 : -1} onClick={() => o.value !== value && onChange(o.value)}>
          {o.emoji && <Emoji>{o.emoji}</Emoji>}
          <span>{o.label}</span>
          {o.note && <small>{o.note}</small>}
        </button>
      ))}
    </div>
  );
}

export const Emoji = ({ children }: { children: ReactNode }) => <span className="emo" aria-hidden="true">{children}</span>;
