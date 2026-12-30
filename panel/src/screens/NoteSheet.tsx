import { useMemo, useRef, useState } from 'react';
import { SITES, siteOf, type SiteId } from '../lib/chat';
import { ask, type Answer, type Block } from '../lib/chrome';
import { shortDate } from '../lib/format';
import { useDelete } from '../lib/remove';
import { isLimitReached, limitOf } from '../lib/shared';
import { useStore } from '../lib/store';
import { Field, Form, TextField } from '../ui/Form';
import { Icon } from '../ui/icons';
import { Menu } from '../ui/Menu';
import { useSheet } from '../ui/surfaces';
import { Swap } from '../ui/Swap';
import { useToast } from '../ui/Toast';
import { LimitSheet, useOnce } from './parts';

/** A new note, or one to edit */
export function NoteSheet({ note }: { note?: Block }) {
  const { account, projects, project } = useStore();
  const sheet = useSheet();
  const del = useDelete();
  // One id for every try, so that a second one can't save it twice
  const id = useMemo(() => note?.id ?? crypto.randomUUID(), [note]);
  const [projectId, setProjectId] = useState<string | null>(note ? note.projectId ?? null : project?.id ?? null);
  const [title, setTitle] = useState(note?.title);
  const [content, setContent] = useState(note?.content);
  const places = [...projects.map((p) => ({ id: p.id as string | null, name: p.name })), { id: null, name: 'General' }];
  const name = places.find((p) => p.id === projectId)?.name ?? 'General';
  const unsaved = !!note && (title !== note.title || content !== note.content || projectId !== (note.projectId ?? null));
  const remove = useOnce(async () => {
    if (await del('note', [{ id: note!.id, title: note!.title, text: note!.content }], 'Note deleted')) sheet.close();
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
        <button type="button" className="ghost wide next red" onClick={remove}>Delete note</button>
      </>}
    >
      <Field label="Title" name="title" maxLength={200} placeholder="Brand voice" defaultValue={note?.title} onChange={(e) => setTitle(e.target.value)} />
      <TextField label="Note" name="content" maxLength={20000} placeholder="Short sentences. No jargon." defaultValue={note?.content} onChange={(e) => setContent(e.target.value)} />
      {projects.length > 0 && (
        <div className="fld">
          <span id="note-in">Project</span>
          <Menu wide by=".fld" label="Project" items={places.map((p) => ({
            key: p.id ?? '', title: p.name, checked: p.id === projectId, onPick: () => setProjectId(p.id)
          }))} trigger={
            <button type="button" className="choose" aria-labelledby="note-in note-name"><span id="note-name"><Swap text={name} /></span><Icon name="updown" size={16} /></button>
          } />
        </div>
      )}
    </Form>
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

/** Where a note was saved. Only an address of one of the four chats can be opened. */
function From({ note: { source, createdAt } }: { note: Block }) {
  const site = SITES[source!.site as SiteId];
  if (!site) return null;
  const url = siteOf(source!.url ?? '') === source!.site ? source!.url! : null;
  return (
    <p className="why">
      Saved from {site}{createdAt && `, ${shortDate(createdAt)}`}. {url && <button type="button" className="link" onClick={() => { void chrome.tabs.create({ url }); }}>Open the chat</button>}
    </p>
  );
}
