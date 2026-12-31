// Starts from beUI number-ticker (beui.dev, MIT), taken 28 December 2026
import type { CSSProperties } from 'react';

/** A number whose digits roll to their new value. Only the ones that change move: they are counted from the right. */
export function Ticker({ value }: { value: number }) {
  const text = value.toLocaleString('en');
  return (
    <span className="roll">
      <span className="sr">{text}</span>
      <span aria-hidden="true">
        {[...text].map((c, i) => (/\d/.test(c) ? <i key={text.length - i} style={{ '--d': c } as CSSProperties} /> : <b key={text.length - i} data-c={c} />))}
      </span>
    </span>
  );
}
