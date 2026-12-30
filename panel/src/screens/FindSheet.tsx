import { useEffect, useRef, useState } from 'react';
import { useChat } from '../lib/chat';
import { ask, type Block } from '../lib/chrome';
import { excerpt, rank, type Found } from '../lib/fits';
import { count } from '../lib/format';
import { useStore } from '../lib/store';
import { Icon } from '../ui/icons';
import { useSheet } from '../ui/surfaces';
import { useToast } from '../ui/Toast';
import { While } from './CheckSheet';

/** With fewer notes, the list itself is quicker */
const FROM = 8;

/** Finds the notes of this project that share words with the message. No AI. */
export function FindNotes({ notes }: { notes: Block[] }) {
  const { project } = useStore();
  const { page, state } = useChat();
  const sheet = useSheet();
  if (!project || notes.length < FROM || state !== 'ready') return null;
  const text = page?.text.trim() ?? '';
  return (
    <button type="button" className="ghost wide find-notes" disabled={!text} onClick={() => sheet.open('Notes for this message', <While><FindSheet found={rank(text, notes)} place={project.name} /></While>)}>
      <Icon name="find" size={18} />Find notes for this message
    </button>
  );
}

function FindSheet({ found, place }: { found: Found[]; place: string }) {
  const { blocks, project, analytics } = useStore();
  const { site } = useChat();
  const sheet = useSheet();
  const toast = useToast();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const home = useRef(project?.id);
  useEffect(() => { if (project?.id !== home.current) sheet.close(); }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- once
  const off = new Set(blocks.filter((b) => !b.active).map((b) => b.id)); // as it is now: another device may have changed one
  const ids = found.map((f) => f.note.id).filter((id) => chosen.has(id) && off.has(id));

  const turn = async (list: string[], active: boolean) => {
    const done = await Promise.all(list.map((id) => ask('CONTEXT_SET_ACTIVE', { id, active })));
    return done.filter((d) => d.ok).length;
  };
  const save = async () => {
    sheet.close();
    if (analytics) void ask('TRACK_EVENT', { eventName: 'notes_found', properties: { site, shown: found.length, turned_on: ids.length } });
    if (await turn(ids, true) < ids.length) return toast("Couldn't turn on every note. Try again.", undefined, 'bad');
    toast(`${count(ids.length, 'note')} turned on`, () => { void turn(ids, false); });
  };

  if (!found.length) return <>
    <p className="soft">No note in {place} shares a word with your message. You can still turn notes on yourself.</p>
    <button type="button" className="cta wide" onClick={sheet.close}>Done</button>
  </>;
  return <>
    <p className="soft">Found by matching words, in {place} only.</p>
    <div className="grp found">
      {found.map(({ note, hits }) => {
        const isOn = !off.has(note.id);
        return (
          <button key={note.id} type="button" className="row" role="checkbox" aria-checked={isOn || chosen.has(note.id)} aria-disabled={isOn || undefined} onClick={() => !isOn && setChosen((s) => { const n = new Set(s); if (!n.delete(note.id)) n.add(note.id); return n; })}>
            <span className="tx long wrap"><b><Marked text={note.title} hits={hits} size={200} /></b><small>{isOn && 'Already on. '}<Marked text={note.content} hits={hits} /></small></span>
            <span className="box"><Icon name="ok" size={14} /></span>
          </button>
        );
      })}
    </div>
    <button type="button" className="cta wide" disabled={!ids.length} onClick={() => { void save(); }}>{ids.length ? `Turn on ${count(ids.length, 'note')}` : 'Choose notes'}</button>
  </>;
}

const Marked = ({ text, hits, size }: { text: string; hits: string[]; size?: number }) => excerpt(text, hits, size).map(([part, isMatch], i) => (isMatch ? <mark key={i}>{part}</mark> : part));
