import { useEffect, useRef, type ReactNode } from 'react';
import { useLater } from '../lib/hooks';
import { byKeyboard, prefersCalm } from '../lib/motion';
import { Icon } from './icons';
import { arrowTo } from './roving';
import { useSheet } from './surfaces';

export interface Choice<T> { value: T; label: string; note?: ReactNode }

/**
 * One of a list, in a drawer. The tick moves to the new choice, and then the drawer closes. With the arrow keys the tick
 * moves and the drawer stays.
 */
export function Pick<T extends string | null>({ label, value, choices, onPick }: { label: string; value: T; choices: Choice<T>[]; onPick: (value: T) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const arrows = useRef(false);
  const chosen = useRef(false);
  const sheet = useSheet();
  const later = useLater();
  useEffect(() => box.current!.querySelector<HTMLElement>('[aria-checked=true]')?.focus({ preventScroll: true }), []);
  const move = arrowTo('[role=radio]');
  return (
    <div ref={box} className="grp pick" role="radiogroup" aria-label={label} onKeyDown={(e) => { arrows.current = true; move(e); arrows.current = false; }}>
      {choices.map((c) => (
        <button key={c.value ?? ''} type="button" className="row" role="radio" aria-checked={c.value === value} tabIndex={c.value === value ? 0 : -1} onClick={() => {
          if (chosen.current) return;
          if (c.value !== value) onPick(c.value);
          if (arrows.current) return;
          chosen.current = true;
          later(sheet.close, prefersCalm() || byKeyboard() ? 0 : 140);
        }}>
          <span className="tx"><b>{c.label}</b>{c.note && <small>{c.note}</small>}</span>
          <span className="tick"><Icon name="ok" size={18} /></span>
        </button>
      ))}
    </div>
  );
}
