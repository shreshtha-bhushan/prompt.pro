import { useEffect, useRef, useState } from 'react';
import { SITES, useChat, type SiteId } from '../lib/chat';
import { ask } from '../lib/chrome';
import { count, listed } from '@ui/lib/format';
import { handOver, packText } from '../lib/handover';
import { formatRules, useRules } from '../lib/rules';
import { blocksInUse } from '../lib/shared';
import { useStore } from '../lib/store';
import { CopyButton } from '@ui/CopyButton';
import { TextField } from '@ui/Form';
import { Segments } from '@ui/Segments';
import { StateButton } from '@ui/StateButton';
import { Page, usePage, useSheet } from '@ui/surfaces';
import { Switch, SwitchRow } from '@ui/Switch';
import { useToast } from '@ui/Toast';

interface Reply { text: string; from: 'reply' | 'selection' }
/** What is not a reply says why there is none */
type Read = Reply | 'reading' | 'NO_REPLY' | 'WRITING' | 'NOT_AT_END' | 'NO_CHAT' | 'FAILED';
const WHY: Record<Exclude<Read, Reply>, string> = {
  reading: 'Reading it',
  NO_REPLY: 'No reply found. Select its text in the chat, then read again.',
  WRITING: "The reply isn't finished. Read it again when it is.",
  NOT_AT_END: 'Scroll to the end of the chat, then read again.',
  NO_CHAT: 'Open the chat first to take its last reply along.',
  FAILED: "Couldn't reach the chat. Reload the page and try again."
};
const ALL = Object.keys(SITES) as SiteId[];

/** "Voice, Dates, Prices and 5 more" */
const firstOf = (titles: string[]) => listed(titles.length > 4 ? [...titles.slice(0, 3), `${titles.length - 3} more`] : titles);

/** Takes the project, the next step and the last reply to a new chat in another AI. No AI, no summary: what is on this page is what goes. */
export function Continue() {
  const { account, project, blocks, analytics } = useStore();
  const chat = useChat();
  const page = usePage();
  const sheet = useSheet();
  const toast = useToast();
  // The chat it was opened from. The new one comes in front while this page is open.
  const [{ from, tabId, send, draft }] = useState(() => ({ from: chat.state === 'ready' ? chat.site : null, tabId: chat.tabId, send: chat.send, draft: chat.page?.text ?? '' }));
  const [made] = useState({ project, account: account?.id });
  const here = project?.id === made.project?.id && account?.id === made.account;
  const others = ALL.filter((site) => site !== from);

  const [next, setNext] = useState(draft);
  const [to, setTo] = useState<SiteId>(others[0]);
  const [read, setRead] = useState<Read>(from ? 'reading' : 'NO_CHAT');
  const [take, setTake] = useState({ rules: true, notes: true, reply: true });
  const { rules: all, on } = useRules();
  const rules = all.filter((rule) => rule.on);
  const notes = blocksInUse(blocks, project?.id ?? null).filter((b) => b.kind !== 'rules');
  const reply = typeof read === 'object' ? read : null;
  const withRules = take.rules && on && rules.length > 0;
  const withNotes = take.notes && notes.length > 0;
  const withReply = take.reply && !!reply;
  const text = packText({ from, next, rules: withRules ? formatRules(rules.map((rule) => rule.text)) : '', notes: withNotes ? notes : [], reply: withReply ? reply : null });

  /** Only on a press: the one that opened this page, or "Read again" */
  const readReply = async () => {
    setRead('reading');
    const answer = await send<Reply>('PANEL_READ_REPLY', {}, tabId ?? undefined);
    setRead(answer.ok ? { text: answer.text, from: answer.from } : answer.code in WHY ? answer.code as Read : 'FAILED');
  };
  const asked = useRef(false);
  useEffect(() => {
    if (!from || asked.current) return;
    asked.current = true;
    void readReply();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the press that opened this page

  // Leaving the page, or another project or account, stops it before anything is written
  const [state, setState] = useState<'' | 'busy'>('');
  const stop = useRef<AbortController | null>(null);
  const opened = useRef<{ to: SiteId; tabId: number } | null>(null);
  useEffect(() => { if (!page.isOpen) stop.current?.abort(); }, [page.isOpen]);
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => {
    if (here) return;
    stop.current?.abort();
    sheet.close();
    page.close();
  }, [here]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when it changes

  const open = async () => {
    if (stop.current && !stop.current.signal.aborted) return;
    const mine = (stop.current = new AbortController());
    setState('busy');
    const before = opened.current?.to === to ? opened.current.tabId : undefined;
    const done = await handOver({ to, text, stop: mine.signal, tabId: before });
    if (mine.signal.aborted) return;
    stop.current = null;
    setState('');
    if (done.ok) {
      if (analytics) void ask('TRACK_EVENT', { eventName: 'continued', properties: { site: from, to, rules: withRules ? rules.length : 0, notes: withNotes ? notes.length : 0, reply: withReply } });
      page.close();
      return toast(`Ready in ${SITES[to]}. You send it.`);
    }
    if (done.code === 'STOPPED') return;
    if (done.code === 'CLOSED') return toast(`The ${SITES[to]} tab was closed.`, undefined, 'bad');
    opened.current = done.tabId === undefined ? null : { to, tabId: done.tabId };
    const [title, why] = {
      DRAFT: [`${SITES[to]} has a draft`, 'Nothing was changed there. Copy the text and paste it where you want it.'],
      NO_BOX: [`${SITES[to]} has no message box yet`, 'You may need to sign in there first. Then try again, or copy the text.'],
      REFUSED: [`Couldn't add the text in ${SITES[to]}`, 'Copy the text and paste it into the message box.']
    }[done.code];
    sheet.open(title, <>
      <p className="soft">{why}</p>
      <CopyButton text={text} label="Copy the text" className="cta wide" />
      <button type="button" className="ghost wide next" onClick={() => { sheet.close(); again.current(); }}>Try again</button>
    </>);
  };
  const again = useRef(open);
  useEffect(() => { again.current = open; });

  const name = from && SITES[from];
  const replyName = reply?.from === 'selection' ? `Selected text in ${name}` : name ? `Last reply in ${name}` : 'Last reply';
  return (
    <Page title="Continue in another AI" foot={here && <>
      <StateButton className="cta" state={state} words={{ busy: `Opening ${SITES[to]}` }} onClick={() => { void open(); }}>{`Open in ${SITES[to]}`}</StateButton>
      <CopyButton text={text} label="Copy the text" className="rd" icon />
    </>}>
      <h1 className="title">{made.project?.name}</h1>
      {here && <>
        <div className="grp"><TextField label="Next step" required={false} rows={3} maxLength={10000} placeholder={`What should ${SITES[to]} do next?`} value={next} onChange={(e) => setNext(e.target.value)} /></div>
        <h2 className="lab">Take along</h2>
        <div className="grp">
          {on && rules.length > 0 && <SwitchRow label="Rules" note={count(rules.length, 'rule')} checked={take.rules} onChange={(rules) => setTake((t) => ({ ...t, rules }))} />}
          {notes.length > 0
            ? <SwitchRow label={count(notes.length, 'note')} note={firstOf(notes.map((n) => n.title))} checked={take.notes} onChange={(notes) => setTake((t) => ({ ...t, notes }))} />
            : <div className="row"><span className="tx wrap"><b>Notes</b><small>No notes are on in this project</small></span></div>}
          {reply ? (
            <div className="row note">
              <button type="button" aria-label={`Edit ${replyName.replace(/^./, (c) => c.toLowerCase())}`} onClick={() => sheet.open(replyName, <EditReply text={reply.text} onSave={(words) => { setRead({ ...reply, text: words }); sheet.close(); }} />)}>
                <span className="tx"><b>{replyName}</b><small>{reply.text.replace(/\s+/g, ' ').slice(0, 200)}</small></span>
              </button>
              <Switch label={replyName} checked={take.reply} onChange={(reply) => setTake((t) => ({ ...t, reply }))} />
            </div>
          ) : (
            <div className="row">
              <span className="tx wrap"><b>{replyName}</b><small role="status">{WHY[read as keyof typeof WHY]}</small></span>
              {read !== 'reading' && read !== 'NO_CHAT' && <button type="button" className="ghost sm" onClick={() => { void readReply(); }}>Read again</button>}
            </div>
          )}
        </div>
        <p className="why">Files, the rest of the chat and what {name ?? 'the first AI'} remembers stay behind.</p>
        <h2 className="lab">Open in</h2>
        <Segments label="Open in" value={to} options={others.map((site) => ({ value: site, label: SITES[site] }))} onChange={(site) => { if (!state) setTo(site); }} />
        <h2 className="lab">What {SITES[to]} gets</h2>
        <div className="paper" tabIndex={0} role="region" aria-label={`What ${SITES[to]} gets`}>{text}</div>
      </>}
    </Page>
  );
}

/** Changes only what is taken along. The chat stays as it is. */
function EditReply({ text, onSave }: { text: string; onSave: (text: string) => void }) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { form.current!.querySelector('textarea')!.focus({ preventScroll: true }); }, []);
  return (
    <form ref={form} onSubmit={(e) => { e.preventDefault(); onSave(String(new FormData(e.currentTarget).get('text')).trim()); }}>
      <div className="grp"><TextField label="Text" name="text" rows={8} defaultValue={text} /></div>
      <button type="submit" className="cta wide">Use this text</button>
    </form>
  );
}
