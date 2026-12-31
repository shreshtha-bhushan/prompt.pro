import { changes } from './lib/diff';

/** What was added and taken out, in the text as it is now */
export function Changes({ before, after }: { before: string; after: string }) {
  return (
    <div className="paper">
      {changes(before, after).map(({ kind, text }, i) => {
        if (kind === 'same') return text;
        if (kind === 'removed') return <span key={i}><del>{text.trim()}</del> </span>;
        // Colour on the words, not on empty lines
        return text.split(/(\s*\n\s*|\s+$)/).map((part, n) => (part.trim() ? <ins key={`${i}.${n}`}>{part}</ins> : part));
      })}
    </div>
  );
}
