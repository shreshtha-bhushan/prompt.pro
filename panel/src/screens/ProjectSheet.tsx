import { useMemo, useState } from 'react';
import { ask, type Answer, type Project } from '../lib/chrome';
import { useChat } from '../lib/chat';
import { count } from '../lib/format';
import { useGo } from '../lib/go';
import { useLater, useSoon } from '../lib/hooks';
import { visibleBlocks } from '../lib/shared';
import { useStore } from '../lib/store';
import { Field, Form } from '../ui/Form';
import { Icon } from '../ui/icons';
import { Pick } from '../ui/Pick';
import { StateButton, useAction } from '../ui/StateButton';
import { useSheet } from '../ui/surfaces';
import { useToast } from '../ui/Toast';

/** Choose a project, or make one. */
export function ProjectSheet() {
  const { account, projects, project, blocks } = useStore();
  const { site } = useChat();
  const { signIn } = useGo();
  const sheet = useSheet();
  const toast = useToast();
  const [now, setNow] = useSoon(project?.id ?? null);
  if (!account) return <>
    <p className="soft">Sign in to keep a separate set of notes for each client or project.</p>
    <button type="button" className="cta wide" onClick={() => { sheet.close(); signIn(); }}>Sign in</button>
  </>;
  const all: { id: string | null; name: string }[] = [...projects, { id: null, name: 'General' }];
  return <>
    <Pick label="Projects" value={now} choices={all.map(({ id, name }) => ({ value: id, label: name, note: count(visibleBlocks(blocks, id).length, 'note') }))} onPick={async (id) => {
      setNow(id);
      const res = await ask<Answer>('CONTEXT_SET_PROJECT', { id, site });
      if (!res.ok) toast(res.message ?? "Couldn't change the project.", undefined, 'bad');
    }} />
    <button type="button" className="ghost wide" style={{ marginTop: 12 }} onClick={() => sheet.push('New project', <ProjectForm />)}><Icon name="plus" size={18} />New project</button>
  </>;
}

export function ProjectForm({ project }: { project?: Project }) {
  const sheet = useSheet();
  // One id for every try, so that a second one can't make a second project
  const id = useMemo(() => project?.id ?? crypto.randomUUID(), [project]);
  return (
    <Form focus button={project ? 'Save name' : 'Create project'} onSaved={sheet.close} save={async ({ name }) => {
      const res = await ask<Answer>('CONTEXT_SAVE_PROJECT', { id, name });
      return res.ok ? null : res;
    }}>
      <Field label="Name" name="name" maxLength={60} placeholder="Acme website" defaultValue={project?.name} />
    </Form>
  );
}

/** The server deletes a project with its notes at once, so there is a question in place of Undo. */
export function DeleteProject({ project }: { project: Project }) {
  const { blocks } = useStore();
  const [notes] = useState(() => visibleBlocks(blocks, project.id).length);
  const sheet = useSheet();
  const toast = useToast();
  const later = useLater();
  const [state, run] = useAction(async () => {
    const res = await ask<Answer>('CONTEXT_DELETE_PROJECT', { id: project.id });
    if (!res.ok) { toast("Couldn't delete. Check your connection and try again.", undefined, 'bad'); return false; }
    later(sheet.close, 0);
    toast(`${project.name} deleted`);
  });
  return <>
    <p className="soft">This deletes the project{notes > 0 && ` and its ${count(notes, 'note')}`} from this device and your account. You can’t undo it.</p>
    <StateButton className="cta wide" state={state === 'bad' ? '' : state} words={{ busy: 'Deleting', ok: 'Deleted' }} onClick={run}>Delete project</StateButton>
    <button type="button" className="ghost wide next" onClick={sheet.close}>Keep project</button>
  </>;
}
