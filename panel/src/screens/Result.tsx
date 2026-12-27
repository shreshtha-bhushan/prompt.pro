import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SITES, useChat, type SiteId } from '../lib/chat';
import { ask, type Answer, type Upgraded } from '../lib/chrome';
import { changes } from '../lib/diff';
import { ago, count } from '../lib/format';
import { prefersCalm } from '../lib/motion';
import { useDelete } from '../lib/remove';
import { STRATEGIES } from '../lib/settings';
import { isLimitReached, limitOf, suggestTitle } from '../lib/shared';
import { useStore } from '../lib/store';
import { useWrite } from '../lib/write';
import { Collapse } from '../ui/Collapse';
import { CopyButton } from '../ui/CopyButton';
import { Icon } from '../ui/icons';
import { Menu } from '../ui/Menu';
import { Segments } from '../ui/Segments';
import { StateButton, useAction } from '../ui/StateButton';
import { Page, usePage, useSheet } from '../ui/surfaces';
import { useToast } from '../ui/Toast';
import { LimitSheet, useOnce } from './parts';

/** Quick changes are sent as a directive below the text. That line is not something the user wrote. */
export const withoutDirective = (text: string) => text.replace(/\n\n\[Refinement Directive: [^\]]*\]$/, '');
/** What an upgrade is called in a list: the first line of the message it began with */
export function headline({ originalText, text }: Pick<Upgraded, 'originalText' | 'text'>) {
  const line = suggestTitle(withoutDirective(originalText || text));
  return line.charAt(0).toUpperCase() + line.slice(1);
}
export const siteName = (site: string | undefined) => SITES[site as SiteId] ?? (site && site !== 'unknown' ? site : '');
export const strategyName = (strategy: string | undefined) => STRATEGIES.find((s) => s.value === strategy)?.label ?? '';

type View = 'new' | 'diff' | 'old';
interface ViewProps {
  item: Upgraded;
  /** What is in the box now, when it can be edited */
  text?: string;
  onText?: (text: string) => void;
  /** A quick change is running */
  wait?: boolean;
  notes?: { title: string; content: string }[];
  /** Below the text while it can be changed */
  tools?: ReactNode;
  /** The score has just been found */
  fresh?: boolean;
  /** The main button. It gets the text that is shown. */
  main: (shown: string) => ReactNode;
}

/** An upgrade, just made or from History */
export function ResultView({ item, text = item.text, onText, wait, notes = [], tools, fresh, main }: ViewProps) {
  const [view, setView] = useState<View>('new');
  const page = usePage();
  const del = useDelete();
  const original = item.originalText && withoutDirective(item.originalText);
  const title = headline(item);
  const shown = view === 'old' && original ? original : text;
  const scored = item.score !== undefined && item.scoreBefore !== undefined;
  const facts = [siteName(item.site), strategyName(item.strategy), fresh ? '' : ago(item.timestamp)].filter(Boolean);
  const remove = useOnce(async () => { if (await del('upgrade', [{ id: item.id, title, text: item.text }], 'Deleted from history')) page.close(); });
  return (
    <Page title="Upgrade" actions={
      <Menu label="More" trigger={<button type="button" className="rd bare" aria-label="More"><Icon name="more" /></button>}
        items={[{ key: 'delete', title: 'Delete from history', icon: 'bin', danger: true, onPick: remove }]} />
    } foot={<>
      {main(shown)}
      <CopyButton text={shown} className="rd" icon />
      <SaveButton title={title} text={text} />
    </>}>
      <h1 className="title">{title}</h1>
      <p className="meta">{facts.join(' · ')}</p>
      {scored ? (
        <div className="jump"><span>{item.scoreBefore}</span><Icon name="next" size={18} /><b><Climb from={item.scoreBefore!} to={item.score!} run={!!fresh} /></b><small>prompt score</small></div>
      ) : <div style={{ height: 16 }} />}
      {original && <Segments label="Version" value={view} onChange={setView} options={[{ value: 'new', label: 'Upgraded' }, { value: 'diff', label: 'Changes' }, { value: 'old', label: 'Original' }]} />}
      {view === 'diff' && original ? <Changes before={original} after={text} />
        : view === 'new' && onText ? <Editor text={text} onText={onText} wait={!!wait} />
          : <div className="paper">{shown}</div>}
      {view === 'new' && tools}
      {notes.length > 0 && <Used notes={notes} />}
    </Page>
  );
}

function Changes({ before, after }: { before: string; after: string }) {
  return (
    <div className="paper">
      {changes(before, after).map(({ kind, text }, i) => {
        if (kind === 'same') return text;
        if (kind === 'removed') return <span key={i}><del>{text.trim()}</del>{i || text[0] === ' ' ? ' ' : ' '}</span>;
        // Colour on the words, not on empty lines
        return text.split(/(\s*\n\s*|\s+$)/).map((part, n) => (part.trim() ? <ins key={`${i}.${n}`}>{part}</ins> : part));
      })}
    </div>
  );
}

/** The browser owns its text while someone types; a new text from outside replaces it. */
function Editor({ text, onText, wait }: { text: string; onText: (text: string) => void; wait: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (el.current!.textContent !== text) el.current!.textContent = text; }, [text]);
  return <div ref={el} className={`paper${wait ? ' wait' : ''}`} contentEditable={wait ? 'false' : 'plaintext-only'} suppressContentEditableWarning role="textbox" aria-multiline="true"
    aria-label="Upgraded message, you can edit it" spellCheck={false} onInput={(e) => onText(e.currentTarget.textContent ?? '')} />;
}

/** The score counts up once, when it is new. */
function Climb({ from, to, run }: { from: number; to: number; run: boolean }) {
  const [now, setNow] = useState(run && !prefersCalm() ? from : to);
  const start = useRef(now);
  useEffect(() => {
    if (start.current === to) return setNow(to);
    const began = performance.now() + 160;
    const base = start.current;
    let frame = requestAnimationFrame(function step(t) {
      const k = Math.min(1, Math.max(0, (t - began) / 450));
      setNow(Math.round(base + (to - base) * (1 - (1 - k) ** 3)));
      if (k < 1) frame = requestAnimationFrame(step); else start.current = to;
    });
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return <><span aria-hidden="true">{now}</span><span className="sr">{to}</span></>;
}

function Used({ notes }: { notes: { title: string; content: string }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  return (
    <div className="grp" style={{ marginTop: 16 }} ref={box}>
      <button type="button" className="row" aria-expanded={open} aria-controls={id} onClick={() => {
        setOpen(!open);
        if (!open) setTimeout(() => box.current?.scrollIntoView({ block: 'nearest', behavior: prefersCalm() ? 'auto' : 'smooth' }), 290);
      }}>
        <span className="tx"><b>Used {count(notes.length, 'note')}</b></span><span className="ico turn"><Icon name="down" size={18} /></span>
      </button>
      <Collapse open={open} id={id}>
        {notes.map((n, i) => <div className="row" key={i}><span className="tx wrap"><b>{n.title}</b><small>{n.content.length > 180 ? `${n.content.slice(0, 180)}…` : n.content}</small></span></div>)}
      </Collapse>
    </div>
  );
}

function SaveButton({ title, text }: { title: string; text: string }) {
  const { library, plan, account } = useStore();
  const sheet = useSheet();
  const toast = useToast();
  const saved = library.some((p) => p.text === text);
  const save = useOnce(async () => {
    if (saved) return toast('Already in your Library');
    if (isLimitReached(plan.limits, 'savedPrompts', library.length)) return sheet.open(`All ${limitOf(plan.limits, 'savedPrompts')} prompts are used`, <LimitSheet kind="savedPrompts" />);
    const res = await ask<Answer>('SAVE_PROMPT', { title, text, tags: [], forAccount: account?.id ?? null });
    if (res.ok) toast('Saved to Library'); else toast(res.message ?? "Couldn't save. Try again.", undefined, 'bad');
  });
  return <button type="button" className="rd" aria-label={saved ? 'Saved to Library' : 'Save to Library'} onClick={save}><Icon name={saved ? 'saved' : 'save'} /></button>;
}

/** An upgrade from History. Its text goes into the chat that is open now. */
export function Result({ item }: { item: Upgraded }) {
  return <ResultView item={item} main={(shown) => <InsertButton text={shown} />} />;
}

/** Puts a text in the open chat, and says so. */
export function InsertButton({ text, className = 'cta', label, onInserted }: { text: string; className?: string; label?: string; onInserted?: () => void }) {
  const { site, state } = useChat();
  const write = useWrite();
  const toast = useToast();
  const [shown, , setShown] = useAction(async () => {});
  const run = useOnce(async () => {
    write.fill(text, `Insert in ${site ? SITES[site] : 'chat'}`, (filled) => {
      void write.insert(filled, (undo, name) => { setShown('ok'); toast(`Inserted in ${name}`, undo); onInserted?.(); });
    });
  });
  const ready = site !== null && state === 'ready';
  return (
    <StateButton once className={className} state={shown} onSettled={() => setShown('')} disabled={!ready} words={{ ok: 'Inserted' }} onClick={run}>
      {label ?? (ready ? `Insert in ${SITES[site]}` : 'Open a chat to insert')}
    </StateButton>
  );
}
