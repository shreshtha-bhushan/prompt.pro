import { useState } from 'react';
import { SITES, useChat } from '../lib/chat';
import { ask, type Block } from '../lib/chrome';
import { arrangeTexts } from '../lib/arrange';
import { fits, LIMITS, type Fit } from '../lib/fits';
import { SOURCES, TEXT_SORTS, USES, type Source, type TextSort, type Use } from '@ui/lib/arrange';
import { count } from '@ui/lib/format';
import { useSoon } from '@ui/lib/hooks';
import { useAskDelete, useDelete } from '../lib/remove';
import { blocksInUse, formatAttachment, hostOf, isLimitReached, limitOf, tally, visibleBlocks } from '../lib/shared';
import { useStore } from '../lib/store';
import { Icon } from '@ui/icons';
import { Menu, useMenu } from '@ui/Menu';
import { PullToSync } from '@ui/PullToSync';
import { usePage, useSheet } from '@ui/surfaces';
import { Swap } from '@ui/Swap';
import { Ticker } from '@ui/Ticker';
import { SwipeRow } from '@ui/SwipeRow';
import { Switch } from '@ui/Switch';
import { Continue } from './Continue';
import { FindNotes } from './FindSheet';
import { useNotes } from './notes';
import { NoteSheet } from './NoteSheet';
import { Bones, Empty, LimitSheet, syncAccount, Tell } from './parts';
import { RulesRow } from './Rules';
import { Sorting } from './Sorting';
import { DeleteProject, ProjectForm, ProjectSheet } from './ProjectSheet';

export function Context() {
  const { loading, account, expired, project, blocks, plan } = useStore();
  const sheet = useSheet();
  const page = usePage();
  const place = project?.name ?? 'General';
  const own = visibleBlocks(blocks, project?.id ?? null);
  const notes = own.filter((b) => b.kind !== 'rules');
  const rules = account && project && <RulesRow />;
  const add = () => (isLimitReached(plan.limits, 'contextBlocks', blocks.length)
    ? sheet.open(`All ${limitOf(plan.limits, 'contextBlocks')} notes are used`, <LimitSheet kind="contextBlocks" />)
    : sheet.open('New note', <NoteSheet />));
  return <>
    <PullToSync enabled={!!account && !expired} run={syncAccount} />
    <div className="big">
      <button type="button" className="proj" aria-haspopup="dialog" aria-label={`Project: ${place}. Change project`} onClick={() => sheet.open('Projects', <ProjectSheet />)}><span>{place}</span><Icon name="updown" size={18} /></button>
      {project && <Menu label="Project options" trigger={<button type="button" className="rd" aria-label="Project options"><Icon name="more" /></button>} items={[
        { key: 'continue', title: 'Continue in another AI', icon: 'out', onPick: () => page.open(<Continue />) },
        { key: 'rename', title: 'Rename project', icon: 'pen', onPick: () => sheet.open('Rename project', <ProjectForm project={project} />) },
        { key: 'delete', title: 'Delete project', icon: 'bin', danger: true, onPick: () => sheet.open(`Delete ${project.name}?`, <DeleteProject project={project} />) }
      ]} />}
      <button type="button" className="rd" aria-label="New note" onClick={add}><Icon name="plus" /></button>
    </div>
    {loading ? <Bones rows={3} /> : <>
      <Tell />
      {!own.length ? (
        <>
          <Empty icon="context" title={project ? `Nothing saved for ${place}` : 'Tell the AI once'} action="New note" onAction={add}>Save facts such as your audience or tech stack, then add them to any chat.</Empty>
          {rules}
        </>
      ) : <>
        <Where own={own} />
        {rules}
        <FindNotes notes={notes} />
        <Notes key={project?.id ?? ''} notes={notes} />
      </>}
    </>}
  </>;
}

/** An AI reads the notes from the oldest on, whatever is chosen here. */
function Notes({ notes }: { notes: Block[] }) {
  const [sort, setSort] = useState<TextSort>('old');
  const [use, setUse] = useState<Use>('');
  const [source, setSource] = useState<Source>('');
  if (!notes.length) return null;
  const shown = arrangeTexts(notes, sort, 'old').filter((n) => (!use || !!n.active === (use === 'on')) && (!source || (n.source?.site === 'web') === (source === 'web')));
  return <>
    {notes.length > 1 && <Sorting sort={{ value: sort, start: 'old', options: TEXT_SORTS, onPick: setSort }} filters={[
      { name: 'On or off', value: use, every: 'On and off', options: USES, onPick: (value) => setUse(value as Use) },
      ...(source || notes.some((n) => n.source?.site === 'web') ? [{ name: 'Source', value: source, every: 'Every source', options: SOURCES, onPick: (value: string) => setSource(value as Source) }] : [])
    ]}><h2 className="day">Notes</h2></Sorting>}
    {shown.length ? <div className="grp">{shown.map((note) => <Note key={note.id} note={note} />)}</div>
      : <Empty icon="find" title="No matches" action="Clear" onAction={() => { setUse(''); setSource(''); }}>No note fits these filters.</Empty>}
  </>;
}

/** How many notes are on, and whether they are in the message */
function Where({ own }: { own: Block[] }) {
  const { project } = useStore();
  const { site, page, state } = useChat();
  const sheet = useSheet();
  const notes = useNotes();
  const used = blocksInUse(own, project?.id ?? null);
  const n = used.length;
  const on = tally(used);
  const all = tally(own);
  const name = site && SITES[site];
  const [says, does, run]: [string, string?, (() => void)?] =
    !name || state !== 'ready' ? ['Open a supported chat to add them']
      : page?.notes === 'update' && !n ? [`Still in your ${name} message`, 'Remove', notes.remove]
        : page?.notes === 'added' ? [`In your ${name} message`, 'Remove', notes.remove]
          : page?.notes === 'update' ? ['Your message has older notes', 'Update', notes.add]
            : n ? ['Not in your message yet', 'Add', notes.add] : [all.notes ? 'Turn on a note to add it' : 'Turn on the rules to add them'];
  const read = fits(page?.text ?? '', used);
  const cut = tooLong(read);
  return <>
    <div className="grp stat">
      <button type="button" className="tx wrap" disabled={!n} aria-label="See what gets added" onClick={() => sheet.open(`What ${name ?? 'the AI'} gets`, <Preview used={used} read={read} />)}>
        <b>{all.notes > 0 && <><Ticker value={on.notes} /> of {count(all.notes, 'note')} on</>}{all.notes > 0 && on.rules > 0 && ', '}{on.rules > 0 ? `${count(on.rules, 'rule')} on` : !all.notes && 'Rules off'}{n > 0 && <span className="more"><Icon name="next" size={14} /></span>}</b>
        <small>{page?.notes === 'added' && n > 0 && <span className="yes"><Icon name="ok" size={15} /></span>}{says}</small>
      </button>
      {does && <button type="button" className={`${does === 'Remove' ? 'ghost' : 'cta'} sm`} onClick={run}><Swap text={does} /></button>}
    </div>
    {cut && <p className="why warn" style={{ marginBottom: 12 }}>{cut}</p>}
  </>;
}

function tooLong(read: Fit[]) {
  const cut = read.filter((f) => f.used < f.size);
  if (!cut.length) return '';
  const what = cut.every((f) => !f.used) ? 'none of the text' : cut.every((f) => f.kept) ? 'the paragraphs that fit your message' : cut.some((f) => f.kept) ? 'a part of the text' : `the first ${LIMITS.each.toLocaleString('en')} characters`;
  return `${count(cut.length, 'note')} ${cut.length === 1 ? 'is' : 'are'} too long for an upgrade, so it uses ${what}.`;
}

function Note({ note }: { note: Block }) {
  const sheet = useSheet();
  const menu = useMenu();
  const { project } = useStore();
  const del = useDelete();
  const sure = useAskDelete();
  const [on, setOn] = useSoon(!!note.active);
  const edit = () => sheet.open('Edit note', <NoteSheet note={note} />);
  const remove = () => del('note', [{ id: note.id, title: note.title, text: note.content }], 'Note deleted');
  return (
    <SwipeRow id={note.id} right={{ label: 'Delete', ask: () => sure('note', note.title, project?.name), run: remove }} onMenu={(from, at, keys, gone) => menu(from, [
      { key: 'edit', title: 'Edit', icon: 'pen', onPick: edit },
      { key: 'delete', title: 'Delete', icon: 'bin', danger: true, line: true, onPick: gone }
    ], { label: 'Actions', at, keys })}>
      <div className="row note">
        <button type="button" aria-label={`Edit ${note.title}`} onClick={edit}><span className="tx"><b>{note.title}</b><small>{note.source?.site === 'web' && `From ${hostOf(note.source.url) ?? 'a web page'}. `}{note.content}</small></span></button>
        <Switch label={note.title} checked={on} onChange={(active) => { setOn(active); void ask('CONTEXT_SET_ACTIVE', { id: note.id, active }); }} />
      </div>
    </SwipeRow>
  );
}

/** The exact text the chat gets, and how much of it an upgrade reads */
function Preview({ used, read }: { used: Block[]; read: Fit[] }) {
  const { project } = useStore();
  const { page, state } = useChat();
  const sheet = useSheet();
  const notes = useNotes();
  return <>
    <p className="soft">This goes above your message. You can still edit it there.</p>
    <div className="paper in-sheet" tabIndex={0}>{formatAttachment(used.some((b) => b.projectId) ? project?.name ?? null : null, used).trimEnd()}</div>
    <Reads read={read} />
    {state === 'ready' && page?.notes !== 'added' && <button type="button" className="cta wide" onClick={() => { sheet.close(); void notes.add(); }}>Add to my message</button>}
  </>;
}

const SHADES = [1, 0.62, 0.4, 0.26];
/** Starts from beUI context-meter (beui.dev, MIT), taken 27 December 2026. With the real limits of an upgrade. */
function Reads({ read }: { read: Fit[] }) {
  const sum = read.reduce((n, f) => n + f.used, 0);
  const cut = read.some((f) => f.used < f.size);
  const number = (n: number) => n.toLocaleString('en');
  return (
    <section className="fits" aria-label="What an upgrade reads">
      <div className="hd">
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" style={{ strokeWidth: 3 }}>
          <circle cx="13" cy="13" r="10" stroke="#ffffff24" />
          <circle cx="13" cy="13" r="10" pathLength="1" stroke={cut ? 'var(--warn)' : 'var(--ink)'} strokeDasharray={`${Math.max(0.02, sum / LIMITS.all)} 1`} />
        </svg>
        <span className="tx wrap"><b>{number(sum)} of {number(LIMITS.all)} characters</b><small>The most an upgrade reads from notes</small></span>
      </div>
      <div className="bar4" aria-hidden="true">{read.map((f, i) => <i key={i} style={{ width: `${(f.used / LIMITS.all) * 100}%`, opacity: SHADES[i % 4] }} />)}</div>
      <ul>
        {read.map((f, i) => (
          <li key={i}>
            <i style={{ opacity: SHADES[i % 4] }} aria-hidden="true" />
            <span>{f.title}</span>
            <small>{f.used && f.kept ? `${f.kept} of ${count(f.of!, 'paragraph')}` : <>{!f.used ? 'Left out, ' : f.used < f.size ? `First ${number(f.used)} of ` : ''}{number(f.size)}</>}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
