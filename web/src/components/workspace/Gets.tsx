import { fits, LIMITS, type Fit, type Given } from '@/lib/shared';
import { count } from '@/ui/lib/format';

const number = (n: number) => n.toLocaleString('en');
const SHADES = [1, 0.62, 0.4, 0.26];
const says = ({ used, size, kept, of }: Fit, i: number) =>
  used === size ? number(size) : !used ? (i >= LIMITS.notes ? `Not read: only ${LIMITS.notes} fit` : 'Not read: no room left') : kept ? `${kept} of ${count(of!, 'paragraph')}` : `First ${number(used)} of ${number(size)}`;

/** What an upgrade in Studio reads of what is on, word for word, and how much room is left. The meter is the panel's. `query`: the prompt, which decides about the paragraphs of a long note. */
export function Gets({ notes, query = '' }: { notes: Given[]; query?: string }) {
  if (!notes.length) return <p className="soft">Nothing yet. Turn on a note and it shows here, word for word.</p>;
  const read = fits(query, notes);
  const sum = read.reduce((n, f) => n + f.used, 0);
  const cut = read.some((f) => f.used < f.size);
  return <>
    <div className="paper gets" tabIndex={0} role="group" aria-label="The text of the notes">{read.map((f) => (f.used ? `${f.title}\n${f.content}` : '')).filter(Boolean).join('\n\n')}</div>
    <section className="fits" aria-label="How much of it is read">
      <div className="hd">
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
          <circle cx="13" cy="13" r="10" stroke="var(--lit)" />
          <circle cx="13" cy="13" r="10" pathLength="1" stroke={cut ? 'var(--warn)' : 'var(--ink)'} strokeDasharray={`${Math.max(0.02, sum / LIMITS.all)} 1`} />
        </svg>
        <span className="tx wrap"><b>{number(sum)} of {number(LIMITS.all)} characters</b><small>The most an upgrade reads</small></span>
      </div>
      <div className="bar4" aria-hidden="true">{read.map((f, i) => <i key={i} style={{ width: `${(f.used / LIMITS.all) * 100}%`, opacity: SHADES[i % 4] }} />)}</div>
      <ul>
        {read.map((f, i) => <li key={i}><i style={{ opacity: SHADES[i % 4] }} aria-hidden="true" /><span>{f.title}</span><small>{says(f, i)}</small></li>)}
      </ul>
      {cut && <p className="why warn">Not everything is read. {query ? 'Long notes give the paragraphs that suit your prompt.' : 'Shorten a note, or turn one off.'}</p>}
    </section>
  </>;
}
