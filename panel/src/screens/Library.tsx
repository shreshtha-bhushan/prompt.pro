import { Fragment, useRef, useState } from 'react';
import { useChat } from '../lib/chat';
import { ask, type Answer, type Prompt } from '../lib/chrome';
import { arrangeTexts } from '../lib/arrange';
import { useAskDelete, useDelete } from '../lib/remove';
import { blanksIn, isLimitReached, limitOf, LONGEST_PROMPT } from '../lib/shared';
import { useStore } from '../lib/store';
import { CopyButton } from '@ui/CopyButton';
import { Find } from '@ui/Find';
import { Field, Form, TextField } from '@ui/Form';
import { Icon } from '@ui/icons';
import { TEXT_SORTS, type TextSort } from '@ui/lib/arrange';
import { Menu } from '@ui/Menu';
import { PullToSync } from '@ui/PullToSync';
import { Page, usePage, useSheet } from '@ui/surfaces';
import { Bones, Empty, LimitSheet, syncAccount, Tell, useOnce } from './parts';
import { InsertButton } from './Result';
import { Sorting } from './Sorting';

export function Library() {
  const { loading, account, expired, library, plan } = useStore();
  const { site, state } = useChat();
  const sheet = useSheet();
  const [search, setSearch] = useState('');
  const find = useRef<HTMLInputElement>(null);
  const word = search.trim().toLowerCase();
  const [sort, setSort] = useState<TextSort>('new');
  const list = arrangeTexts(library, sort, 'new').filter((p) => `${p.title}\n${p.text}\n${(p.tags ?? []).join('\n')}`.toLowerCase().includes(word));
  const add = () => (isLimitReached(plan.limits, 'savedPrompts', library.length)
    ? sheet.open(`All ${limitOf(plan.limits, 'savedPrompts')} prompts are used`, <LimitSheet kind="savedPrompts" />)
    : sheet.open('New prompt', <NewPrompt />));
  const field = <Find ref={find} label="Search prompts" value={search} onChange={setSearch} />;
  return <>
    <PullToSync enabled={!!account && !expired} run={syncAccount} />
    <div className="big"><h1>Library</h1><button type="button" className="rd" aria-label="New prompt" onClick={add}><Icon name="plus" /></button></div>
    {loading ? <Bones rows={3} /> : !library.length ? (
      <Empty icon="library" title="Keep prompts you reuse" action="New prompt" onAction={add}>Save one here, then insert it in any supported chat.</Empty>
    ) : <>
      {library.length > 1 ? <Sorting sort={{ value: sort, start: 'new', options: TEXT_SORTS, onPick: setSort }}>{field}</Sorting> : field}
      {!list.length ? (
        <Empty icon="find" title="No matches" action="Clear search" onAction={() => { setSearch(''); find.current!.focus(); }}>No saved prompt has “{search.trim()}”.</Empty>
      ) : <>
        <Tell />
        <div style={{ height: 16 }} />
        {!(site && state === 'ready') && <p className="why" style={{ margin: '0 0 12px' }}>Open a supported chat to insert a prompt. You can still copy it.</p>}
        {list.map((p) => <Card key={p.id} prompt={p} />)}
      </>}
    </>}
  </>;
}

function Card({ prompt }: { prompt: Prompt }) {
  const page = usePage();
  return (
    <article className="card" aria-label={prompt.title}>
      <h3><button type="button" onClick={() => page.open(<PromptPage prompt={prompt} />)}>{prompt.title}</button></h3>
      <p><Blanks text={prompt.text} /></p>
      <div className="acts">
        <InsertButton text={prompt.text} className="ghost sm" label="Insert" />
        <CopyButton text={prompt.text} />
        <More prompt={prompt} size={18} label={`More for ${prompt.title}`} />
      </div>
    </article>
  );
}

function PromptPage({ prompt }: { prompt: Prompt }) {
  const page = usePage();
  return (
    <Page title="Prompt" actions={<More prompt={prompt} label="More" onDeleted={page.close} />} foot={<>
      <InsertButton text={prompt.text} />
      <CopyButton text={prompt.text} className="rd" icon />
    </>}>
      <h1 className="title">{prompt.title}</h1>
      <div className="paper"><Blanks text={prompt.text} /></div>
    </Page>
  );
}

function More({ prompt, label, size, onDeleted }: { prompt: Prompt; label: string; size?: number; onDeleted?: () => void }) {
  const del = useDelete();
  const sure = useAskDelete();
  const remove = useOnce(async () => { if (await sure('prompt', prompt.title) && await del('prompt', [{ id: prompt.id, title: prompt.title, text: prompt.text }], 'Prompt deleted')) onDeleted?.(); });
  return <Menu label="Actions" trigger={<button type="button" className="rd bare" aria-label={label}><Icon name="more" size={size} /></button>}
    items={[{ key: 'delete', title: 'Delete', icon: 'bin', danger: true, onPick: remove }]} />;
}

function NewPrompt() {
  const { account } = useStore();
  const sheet = useSheet();
  return (
    <Form focus button="Save prompt" onSaved={sheet.close} note={<p className="why">Put a word in {'{{double braces}}'} to be asked for it each time.</p>} save={async ({ title, text }) => {
      const res = await ask<Answer>('SAVE_PROMPT', { title, text, tags: [], forAccount: account?.id ?? null });
      return res.ok ? null : res;
    }}>
      <Field label="Title" name="title" maxLength={120} placeholder="Meeting summary" />
      <TextField label="Prompt" name="text" maxLength={LONGEST_PROMPT} style={{ height: 168 }} placeholder="Write a newsletter for {{client}} about {{topic}}." />
    </Form>
  );
}

/** The text with its {{blanks}} drawn as what they are */
function Blanks({ text }: { text: string }) {
  return text.split(/(\{\{[^{}]*\}\})/).map((part, i) => {
    const [blank] = i % 2 ? blanksIn(part) : [];
    return blank ? <em className="blank" key={i}>{blank.name}</em> : <Fragment key={i}>{part}</Fragment>;
  });
}
