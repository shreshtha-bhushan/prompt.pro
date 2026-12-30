import { useState } from 'react';
import { SITES, type SiteId } from '../lib/chat';
import { ask, type Answer } from '../lib/chrome';
import type { Clip } from '../lib/clip';
import { suggestTitle } from '../lib/shared';
import { useStore } from '../lib/store';
import { Field, Form, TextField } from '../ui/Form';
import { SwitchRow } from '../ui/Switch';
import { useToast } from '../ui/Toast';
import { ProjectField, usePlaces } from './NoteSheet';

/** Selected text of a page, before it is saved. Text of a web page starts switched off: the user did not write it. */
export function WebSheet({ clip, onSaved }: { clip: Clip; onSaved: () => void }) {
  const { account, project, analytics } = useStore();
  const toast = useToast();
  const places = usePlaces();
  const [projectId, setProjectId] = useState<string | null>(project?.id ?? null);
  const { site, url } = clip.source;
  const isWeb = site === 'web';
  const [active, setActive] = useState(!isWeb);
  const place = places.find((p) => p.id === projectId)?.name ?? 'General';
  return (
    <Form
      button="Save"
      onSaved={() => { onSaved(); toast(`Saved to ${place}`); }}
      save={async ({ title, content }) => {
        const res = await ask<Answer>('CONTEXT_SAVE_BLOCK', { id: clip.id, title, content, projectId, source: clip.source, active, forAccount: account?.id ?? null });
        if (!res.ok) return res;
        if (analytics) void ask('TRACK_EVENT', { eventName: 'selection_saved', properties: { site, type: 'context', characters: content.length } });
        return null;
      }}
      note={<>
        {clip.cut && <p className="why warn">Only the first 20,000 characters fit in a note.</p>}
        <p className="why" style={{ overflowWrap: 'anywhere' }}>{url ? `Also saves the address: ${url}` : isWeb ? 'This page has no address to save.' : `From ${SITES[site as SiteId]}`}</p>
      </>}
    >
      <Field label="Title" name="title" maxLength={200} defaultValue={clip.title || suggestTitle(clip.text)} />
      <TextField label="Text" name="content" maxLength={20000} defaultValue={clip.text} />
      <ProjectField places={places} value={projectId} onChange={setProjectId} />
      <SwitchRow label="Turn on after saving" note={isWeb ? 'Added as a quote, not as an instruction' : undefined} checked={active} onChange={setActive} />
    </Form>
  );
}
