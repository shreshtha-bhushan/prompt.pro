// Starts from beUI text-reveal and chromatic-text-reveal (beui.dev, MIT), taken 28 December 2026
import { Fragment, useEffect, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { byKeyboard, prefersCalm } from './lib/motion';

const WORD_MS = 60;
const RISE_MS = 300;

const never = () => () => {};

/** Words that rise into place one after another, the first time only. After that it is plain text. `from` words came before. */
export function Reveal({ text, from = 0 }: { text: string; from?: number }) {
  const [first] = useState(text);
  // What the server has drawn is on the screen already: it does not come again
  const drawn = useSyncExternalStore(never, () => false, () => true);
  const [over, setOver] = useState(() => drawn || prefersCalm() || byKeyboard());
  const words = first.split(' ');
  if (text !== first && !over) setOver(true);
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), RISE_MS + (from + words.length) * WORD_MS);
    return () => clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once
  if (over) return text;
  return <>
    <span className="sr">{text}</span>
    <span aria-hidden="true">{words.map((word, i) => <Fragment key={i}>{i > 0 && ' '}<span className="rise" style={{ '--n': from + i } as CSSProperties}>{word}</span></Fragment>)}</span>
  </>;
}
