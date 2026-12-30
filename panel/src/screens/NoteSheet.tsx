import { useMemo, useState } from 'react';
import { SITES, siteOf, type SiteId } from '../lib/chat';
import { ask, type Answer, type Block } from '../lib/chrome';
import { shortDate } from '../lib/format';
import { useDelete } from '../lib/remove';
import { useStore } from '../lib/store';
import { Field, Form, TextField } from '../ui/Form';
import { Icon } from '../ui/icons';
import { Menu } from '../ui/Menu';
import { useSheet } from '../ui/surfaces';
import { Swap } from '../ui/Swap';
import { useOnce } from './parts';

/** A new note, or one to edit */
export function NoteSheet({ note }: { note?: Block }) {
  const { account, projects, project } = useStore();
  const sheet = useSheet();
  const del = useDelete();
  // One id for every try, so that a second one can't save it twice
  const id = useMemo(() => note?.id ?? crypto.randomUUID(), [note]);
  const [projectId, setProjectId] = useState<string | null>(note ? note.projectId ?? null : project?.id ?? null);
  const name = projects.find((p) => p.id === projectId)?.name ?? 'General';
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
      after={note && <button type="button" className="ghost wide next red" onClick={remove}>Delete note</button>}
    >
      <Field label="Title" name="title" maxLength={200} placeholder="Brand voice" defaultValue={note?.title} />
      <TextField label="Note" name="content" maxLength={20000} placeholder="Short sentences. No jargon." defaultValue={note?.content} />
      {projects.length > 0 && (
        <div className="fld">
          <span id="note-in">Project</span>
          <Menu wide by=".fld" label="Project" items={[...projects.map((p) => ({ id: p.id as string | null, name: p.name })), { id: null, name: 'General' }].map((p) => ({
            key: p.id ?? '', title: p.name, checked: p.id === projectId, onPick: () => setProjectId(p.id)
          }))} trigger={
            <button type="button" className="choose" aria-labelledby="note-in note-name"><span id="note-name"><Swap text={name} /></span><Icon name="updown" size={16} /></button>
          } />
        </div>
      )}
    </Form>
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
