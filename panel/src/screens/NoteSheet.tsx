import { useId, useMemo, useRef, useState } from 'react';
import { SITES, siteOf, type SiteId } from '../lib/chat';
import { ask, type Answer, type Block } from '../lib/chrome';
import { shortDate } from '@ui/lib/format';
import { useAskDelete, useDelete } from '../lib/remove';
import { hostOf, isLimitReached, limitOf } from '../lib/shared';
import { useStore } from '../lib/store';
import { Field, Form, TextField } from '@ui/Form';
import { Icon } from '@ui/icons';
import { Menu } from '@ui/Menu';
import { useSheet } from '@ui/surfaces';
import { Swap } from '@ui/Swap';
import { useToast } from '@ui/Toast';
import { LimitSheet, useOnce } from './parts';

/** A new note, or one to edit */
export function NoteSheet({ note }: { note?: Block }) {
  const { account, project } = useStore();
  const sheet = useSheet();
  const del = useDelete();
  const sure = useAskDelete();
  // One id for every try, so that a second one can't save it twice
  const id = useMemo(() => note?.id ?? crypto.randomUUID(), [note]);
  const [projectId, setProjectId] = useState<string | null>(note ? note.projectId ?? null : project?.id ?? null);
  const [title, setTitle] = useState(note?.title);
  const [content, setContent] = useState(note?.content);
  const places = usePlaces();
  const unsaved = !!note && (title !== note.title || content !== note.content || projectId !== (note.projectId ?? null));
  // Its yes closes the drawer
  const remove = useOnce(async () => {
    if (await sure('note', note!.title, places.find((p) => p.id === (note!.projectId ?? null))?.name)) await del('note', [{ id: note!.id, title: note!.title, text: note!.content }], 'Note deleted');
  });
  return (
    <Form
      focus={!note}
      button="Save note"
      onSaved={sheet.close}
      save={async ({ title, content }) => {
        const res = await ask<Answer>('CONTEXT_SAVE_BLOCK', { id, title, content, projectId, ...(note ? {} : { active: true }), forAccount: account?.id ?? null });
        return res.ok ? null : res;
      }}
      note={note?.source && <From note={note} />}
      after={note && <>
        <CopyTo note={note} places={places.filter((p) => p.id !== (note.projectId ?? null))} disabled={unsaved} />
        <button type="button" className="ghost wide next red" onClick={remove}><Icon name="bin" size={18} />Delete note</button>
      </>}
    >
      <Field label="Title" name="title" maxLength={200} placeholder="Brand voice" defaultValue={note?.title} onChange={(e) => setTitle(e.target.value)} />
      <TextField label="Note" name="content" maxLength={20000} placeholder="Short sentences. No jargon." defaultValue={note?.content} onChange={(e) => setContent(e.target.value)} />
      <ProjectField places={places} value={projectId} onChange={setProjectId} />
    </Form>
  );
}

export interface PlaceOf { id: string | null; name: string }
/** Every project, and General */
export function usePlaces(): PlaceOf[] {
  const { projects } = useStore();
  return [...projects.map((p) => ({ id: p.id as string | null, name: p.name })), { id: null, name: 'General' }];
}

/** Where a note belongs. Not shown while General is the only place. */
export function ProjectField({ places, value, onChange }: { places: PlaceOf[]; value: string | null; onChange: (id: string | null) => void }) {
  const label = useId();
  if (places.length < 2) return null;
  return (
    <div className="fld">
      <span id={`${label}in`}>Project</span>
      <Menu wide by=".fld" label="Project" items={places.map((p) => ({ key: p.id ?? '', title: p.name, checked: p.id === value, onPick: () => onChange(p.id) }))} trigger={
        <button type="button" className="choose" aria-labelledby={`${label}in ${label}name`}><span id={`${label}name`}><Swap text={places.find((p) => p.id === value)?.name ?? 'General'} /></span><Icon name="updown" size={16} /></button>
      } />
    </div>
  );
}

/** A second note with the same words in another project. It starts switched off, and from then on each has its own words. */
function CopyTo({ note, places, disabled }: { note: Block; places: { id: string | null; name: string }[]; disabled: boolean }) {
  const { account, plan, blocks } = useStore();
  const sheet = useSheet();
  const toast = useToast();
  const busy = useRef(false);
  if (!places.length) return null;
  const copy = async (to: { id: string | null; name: string }) => {
    if (busy.current) return;
    if (isLimitReached(plan.limits, 'contextBlocks', blocks.length)) return sheet.open(`All ${limitOf(plan.limits, 'contextBlocks')} notes are used`, <LimitSheet kind="contextBlocks" />);
    busy.current = true;
    const id = crypto.randomUUID();
    const res = await ask<Answer>('CONTEXT_SAVE_BLOCK', { id, title: note.title, content: note.content, projectId: to.id, source: note.source ?? null, active: false, forAccount: account?.id ?? null });
    busy.current = false;
    if (!res.ok) return toast(res.code === 'OFFLINE' ? "Couldn't copy. Check your connection and try again." : res.message ?? "Couldn't copy. Try again.", undefined, 'bad');
    sheet.close();
    toast(`Copied to ${to.name}`, async () => {
      if (!(await ask('CONTEXT_DELETE_BLOCK', { id })).ok) toast(`Couldn't undo. Delete the copy in ${to.name}.`, undefined, 'bad');
    });
  };
  return (
    <Menu wide label="Copy to project" items={places.map((p) => ({ key: p.id ?? '', title: p.name, onPick: () => { void copy(p); } }))}
      trigger={<button type="button" className="ghost wide next" disabled={disabled}>Copy to project</button>} />
  );
}

/** Where a note was saved. A chat's link opens only when it is one of the four chats, a page's only when it is a web address. */
function From({ note: { source, createdAt } }: { note: Block }) {
  const isWeb = source!.site === 'web';
  const site = isWeb ? hostOf(source!.url) ?? 'a web page' : SITES[source!.site as SiteId];
  if (!site) return null;
  const url = (isWeb ? /^https?:\/\//.test(source!.url ?? '') : siteOf(source!.url ?? '') === source!.site) ? source!.url! : null;
  return (
    <p className="why">
      Saved from {site}{createdAt && `, ${shortDate(createdAt)}`}. {url && <button type="button" className="link" onClick={() => { void chrome.tabs.create({ url }); }}>{isWeb ? 'Open the page' : 'Open the chat'}</button>}
    </p>
  );
}
