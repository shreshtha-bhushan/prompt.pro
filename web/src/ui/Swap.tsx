// Starts from beUI action-swap-cascade (beui.dev, MIT), taken 27 December 2026
import { useLayoutEffect, useRef, useState } from 'react';
import { OUT, byKeyboard, prefersCalm } from './lib/motion';

const letters = (text: string) => [...text].map((c, i, all) => {
  const el = document.createElement('i');
  el.style.setProperty('--n', (i / all.length).toFixed(2));
  el.textContent = c === ' ' ? '\u00a0' : c;
  return el;
});

/** A label whose letters roll over one after another. Long or short, it is done in 200 ms, and then it is plain text. */
export function Swap({ text }: { text: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const old = useRef<string | null>(null);
  const [first] = useState(text); // for the server, and never changed by React after that
  useLayoutEffect(() => {
    const span = el.current!;
    const was = old.current;
    old.current = text;
    if (was === text) return;
    const width = span.offsetWidth;
    if (was === null || !width || prefersCalm() || byKeyboard()) { span.textContent = text; return; }
    const part = (name: string, children: (Node | string)[], hidden = true) => {
      const s = document.createElement('span');
      s.className = name;
      if (hidden) s.ariaHidden = 'true';
      s.append(...children);
      return s;
    };
    span.replaceChildren(part('sr', [text], false), part('cin', letters(text)), part('cout', letters(was)));
    span.animate([{ width: `${width}px` }, { width: `${span.offsetWidth}px` }], { duration: 200, easing: OUT });
    const done = setTimeout(() => { span.textContent = text; }, 240);
    return () => clearTimeout(done);
  }, [text]);
  return <span ref={el} data-swap="">{first}</span>;
}
