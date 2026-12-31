import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { SITES, type SiteId } from '../lib/chat';
import { ask, type Answer, type Upgraded } from '../lib/chrome';
import { changes } from '@ui/lib/diff';
import { ago, count } from '@ui/lib/format';
import { move, prefersCalm } from '@ui/lib/motion';
import { useAskDelete, useDelete } from '../lib/remove';
import { STRATEGIES } from '@ui/lib/strategies';
import { isLimitReached, limitOf, suggestTitle } from '../lib/shared';
import { sound } from '@ui/lib/sound';
import { useStore } from '../lib/store';
import { useInsert } from '../lib/write';
import { Collapse } from '@ui/Collapse';
import { flyStar } from '@ui/fly';
import { stage } from '@ui/stage';
import { CopyButton } from '@ui/CopyButton';
import { Icon, Mark } from '@ui/icons';
import { Menu } from '@ui/Menu';
import { Segments } from '@ui/Segments';
import { StateButton } from '@ui/StateButton';
import type { State } from '@ui/Status';
import { Page, usePage, useSheet } from '@ui/surfaces';
import { useToast } from '@ui/Toast';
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
  const sure = useAskDelete();
  const original = item.originalText && withoutDirective(item.originalText);
  const title = headline(item);
  const shown = view === 'old' && original ? original : text;
  const scored = item.score !== undefined && item.scoreBefore !== undefined;
  const facts = [siteName(item.site), strategyName(item.strategy), fresh ? '' : ago(item.timestamp)].filter(Boolean);
  const remove = useOnce(async () => { if (await sure('upgrade', title) && await del('upgrade', [{ id: item.id, title, text: item.text }], 'Deleted from history')) page.close(); });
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
  return <div ref={el} className={`paper${wait ? ' wait' : ''}`} contentEditable={wait ? 'false' : 'plaintext-only'} suppressContentEditableWarning tabIndex={0} role="textbox" aria-multiline="true"
    aria-label="Upgraded message, you can edit it" spellCheck={false} onInput={(e) => onText(e.currentTarget.textContent ?? '')} />;
}

const CLIMB_MS = 600;
/** The score counts up once, when it is new. The animation is only its clock. */
function Climb({ from, to, run }: { from: number; to: number; run: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  const [now, setNow] = useState(run ? from : to);
  const start = useRef(now);
  useEffect(() => {
    const base = start.current;
    if (base === to) return setNow(to);
    let frame = 0;
    let clock: Animation | null = null;
    const end = () => { cancelAnimationFrame(frame); start.current = to; setNow(to); };
    stage.run('signature', () => {
      clock = move(el.current, [{ opacity: 1 }, { opacity: 1 }], CLIMB_MS);
      if (!clock) { end(); return null; }
      const time = clock;
      time.finished.then(end, () => {});
      frame = requestAnimationFrame(function step() {
        const k = Math.max(0, (Number(time.currentTime ?? 0) / CLIMB_MS - 0.25) / 0.75); // the star goes out first
        setNow(Math.round(base + (to - base) * (1 - (1 - Math.min(1, k)) ** 3)));
        frame = requestAnimationFrame(step);
      });
      return clock;
    });
    return () => { cancelAnimationFrame(frame); clock?.cancel(); };
  }, [to]);
  return <><span ref={el} aria-hidden="true">{now}</span><span className="sr">{to}</span></>;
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
  const del = useDelete();
  const saved = library.filter((p) => p.text === text);
  const save = useOnce(async () => {
    if (saved.length) return void await del('prompt', saved.map(({ id, title: name, text: words }) => ({ id, title: name, text: words })), 'Removed from Library');
    if (isLimitReached(plan.limits, 'savedPrompts', library.length)) return sheet.open(`All ${limitOf(plan.limits, 'savedPrompts')} prompts are used`, <LimitSheet kind="savedPrompts" />);
    const res = await ask<Answer>('SAVE_PROMPT', { title, text, tags: [], forAccount: account?.id ?? null });
    if (res.ok) toast('Saved to Library'); else toast(res.message ?? "Couldn't save. Try again.", undefined, 'bad');
  });
  return <button type="button" className="rd" aria-label="Save to Library" aria-pressed={saved.length > 0} onClick={save}><Icon name={saved.length ? 'saved' : 'save'} /></button>;
}

/** An upgrade from History. Its text goes into the chat that is open now. */
export function Result({ item }: { item: Upgraded }) {
  return <ResultView item={item} main={(shown) => <InsertButton text={shown} />} />;
}

/** Long enough to read the button before the message with Undo comes */
const READ_MS = 420;
/** Puts a text in the open chat, and says so. */
export function InsertButton({ text, className = 'cta', label }: { text: string; className?: string; label?: string }) {
  const { ready, button, insert } = useInsert();
  const [state, setState] = useState<State>('');
  const send = (from: HTMLElement) => insert(text, async () => {
    await flyStar(from);
    setState('ok');
    sound.play('done');
    await new Promise((r) => { setTimeout(r, READ_MS); });
  });
  return (
    <StateButton once className={className} state={state} onSettled={() => setState('')} disabled={!ready} words={{ ok: 'Inserted' }}
      icon={ready && <span className="go" aria-hidden="true"><Mark size={label ? 15 : 17} /></span>} onClick={send}>
      {label ?? button}
    </StateButton>
  );
}
