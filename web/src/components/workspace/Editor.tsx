'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Draft } from '@/lib/dashboard/edits';
import { blanksIn, type Kind, type Saved } from '@/lib/dashboard/library';
import type { Note } from '@/lib/library-notes';
import { count } from '@/ui/lib/format';
import { StateButton, useAction } from '@/ui/StateButton';

interface Props {
  kind: Kind;
  /** As it is saved. Null while it is new, or when it was deleted elsewhere. */
  row: Note | null;
  isNew: boolean;
  draft: Draft | null;
  onDraft: (draft: Draft | null) => void;
  /** Saves these words and looks after the list. Answers how it went. */
  onSave: (draft: Draft) => Promise<Saved>;
  /** Saves them as a new one */
  onSaveNew: (draft: Draft) => Promise<Saved>;
  onCancel: () => void;
  /** In front of the number of characters */
  about: ReactNode;
  /** Below the text */
  hint?: ReactNode;
  /** The buttons while nothing waits to be saved */
  children?: ReactNode;
}

const flat = (text: string) => text.replace(/\r\n?/g, '\n'); // a text field has no other line ends

/** A title and a text. What is typed is kept until it is saved or given up, whatever happens to the saved one meanwhile. */
export function Editor({ kind, row, isNew, draft, onDraft, onSave, onSaveNew, onCancel, about, hint, children }: Props) {
  const form = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState<Exclude<Saved, { state: 'saved' }> | null>(null);
  const old = { title: row?.title ?? '', content: flat(row?.content ?? '') };
  const { title, content } = draft ?? old;
  const gone = !isNew && !row;
  const dirty = !!draft || isNew;
  const name = kind === 'note' ? 'note' : 'prompt';
  const ready = !!title.trim() && !!content.trim();

  const [state, run] = useAction(async (words: Draft, how: Props['onSave']) => {
    setProblem(null);
    const answer = await how({ ...words, title: words.title.trim(), content: words.content.trim() });
    if (answer.state === 'saved') return;
    setProblem(answer);
    return false;
  });
  const save = (words: Draft) => { if (words.title.trim() && words.content.trim()) void run(words, gone ? onSaveNew : onSave); };

  // The button that was pressed is gone after saving
  const was = useRef(dirty);
  useEffect(() => {
    if (was.current && !dirty && document.activeElement === document.body) form.current!.querySelector('textarea')!.focus({ preventScroll: true });
    was.current = dirty;
  }, [dirty]);

  const type = (change: { title?: string; content?: string }) => {
    const next = { title, content, base: draft?.base ?? row?.content ?? '', ...change };
    onDraft((isNew ? !next.title && !next.content : row && next.title === old.title && next.content === old.content) ? null : next);
  };
  const words = draft ?? { title, content, base: '' };
  const clash = problem?.state === 'changed' && draft && { draft, row: problem.row };
  const blanks = kind === 'prompt' ? blanksIn(content) : [];

  return (
    <form ref={form} className="ed in" onSubmit={(e) => { e.preventDefault(); if (dirty) save(words); }}>
      <input name="title" aria-label="Title" placeholder={kind === 'note' ? 'Title, such as Brand voice' : 'Title'} maxLength={200} autoComplete="off" autoFocus={isNew} value={title} onChange={(e) => type({ title: e.target.value })} />
      <p className="meta">{about} · {count(content.length, 'character')}</p>
      <textarea className="write" name="content" aria-label={kind === 'note' ? 'Note' : 'Prompt'} maxLength={20_000} value={content} onChange={(e) => type({ content: e.target.value })}
        placeholder={kind === 'note' ? 'Short sentences. No jargon.' : 'Write the prompt. Put words to fill in between {{ and }}.'} />
      {blanks.length > 0 && <p className="blanks">To fill in each time:{blanks.map((b) => <span key={b}> <em className="blank">{b}</em></span>)}</p>}
      {hint}
      <div className="foot"><div>
        {gone && <div className="tell" role="alert"><span>This was deleted somewhere else. Your words are still here.</span></div>}
        {clash && <div className="tell" role="alert"><span>This changed somewhere else while you were writing. Which one stays?</span></div>}
        {problem?.state === 'failed' && <div className="tell" role="alert"><span>{problem.message} Your words are still here.</span></div>}
        {clash ? <>
          <button type="button" className="cta" onClick={() => { const mine = { ...clash.draft, base: clash.row.content ?? '' }; onDraft(mine); save(mine); }}>Keep mine</button>
          <button type="button" className="ghost" onClick={() => { setProblem(null); onDraft(null); }}>Use the newer one</button>
        </> : dirty ? <>
          <StateButton type="submit" className="cta" state={state === 'ok' ? '' : state} disabled={!ready} words={{ busy: 'Saving', bad: 'Try again' }}>{gone ? 'Save as new' : `Save ${name}`}</StateButton>
          <button type="button" className="ghost" onClick={() => { setProblem(null); onCancel(); }}>Cancel</button>
        </> : children}
      </div></div>
    </form>
  );
}
