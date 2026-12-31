import { useEffect, useRef, type ReactNode } from 'react';
import { ask } from '../lib/chrome';
import { SITES, useChat } from '../lib/chat';
import { count } from '@ui/lib/format';
import { around, checkRule, useRules, type Checked, type Rule } from '../lib/rules';
import { useStore } from '../lib/store';
import { bare, useWrite, type Place } from '../lib/write';
import { Icon, type IconName } from '@ui/icons';
import { usePage, useSheet } from '@ui/surfaces';
import { useToast } from '@ui/Toast';
import { useOnce } from './parts';

interface Reply { text: string; from: 'reply' | 'selection'; url: string }
type Result = Rule & Checked;

/** What the AI is asked. For selected text it needs the text, for its last reply it does not. */
export function fixRequest(broken: string[], selection: string | null): string {
  const rules = broken.map((rule) => `- ${rule}`).join('\n');
  return selection === null ? `Rewrite your last reply. Keep these rules:\n${rules}` : `Rewrite the text below. Keep these rules:\n${rules}\n\n${selection}`;
}

function titleOf(results: Result[]) {
  const broken = results.filter((r) => r.ok === false).length;
  if (broken) return `${broken} of ${count(results.length, 'rule')} broken`;
  if (results.every((r) => r.ok)) return 'All rules kept';
  if (results.some((r) => r.ok)) return 'No broken rules found';
  return results.length === 1 ? 'You check this one' : 'You check these';
}

const PROBLEMS: Record<string, [title: string, text: string]> = {
  NO_REPLY: ['No reply found', 'Select the text you want to check, then press Check again.'],
  WRITING: ["The reply isn't finished", 'Wait until it is done, then check again.'],
  NOT_AT_END: ['The last reply is further down', 'Scroll to the end of the chat, then check again.']
};

/** Reads the reply when the button is pressed, and never before. It stays in this panel. */
export function CheckButton() {
  const rules = useRules().rules.filter((rule) => rule.on);
  const { project, analytics } = useStore();
  const chat = useChat();
  const page = usePage();
  const sheet = useSheet();
  const toast = useToast();
  const latest = { rules, analytics, projectId: project?.id, chat, page };
  const now = useRef<typeof latest | null>(latest);
  useEffect(() => { now.current = latest; });
  useEffect(() => () => { now.current = null; }, []);

  const check = useOnce(async () => {
    const then = now.current;
    if (!then || then.chat.tabId === null) return;
    const { tabId, site, send } = then.chat;
    const reply = await send<Reply>('PANEL_READ_REPLY');
    // Another tab, project or account by now, or the page was left: the answer is not about what is on the screen
    if (!now.current?.page.isOpen || now.current.chat.tabId !== tabId || now.current.projectId !== then.projectId) return;
    if (!reply.ok) {
      const problem = PROBLEMS[reply.code];
      if (!problem) return toast("Couldn't reach the chat. Reload the page and try again.", undefined, 'bad');
      return sheet.open(problem[0], <While><p className="soft">{problem[1]}</p><button type="button" className="cta wide" onClick={check}>Check again</button></While>);
    }
    const results = now.current.rules.map((rule) => ({ ...rule, ...checkRule(rule.text, reply.text) }));
    if (!results.length) return;
    if (now.current.analytics) {
      const of = (ok: boolean | null) => results.filter((r) => r.ok === ok).length;
      void ask('TRACK_EVENT', { eventName: 'rules_checked', properties: { site, from: reply.from, rules: results.length, broken: of(false), unchecked: of(null) } });
    }
    sheet.open(titleOf(results), <While><Results results={results} reply={reply} place={{ tabId, url: reply.url, site }} /></While>);
  });

  const why = !rules.length ? 'Turn on a rule to check' : !chat.site ? 'Open a chat to check' : chat.state === 'reload' ? `${SITES[chat.site]} needs a reload` : '';
  return <button type="button" className="cta" disabled={!!why || chat.state !== 'ready'} onClick={check}>{why || 'Check the last reply'}</button>;
}

/** Closes the drawer when another chat comes in front. Another project closes it with the page. */
export function While({ children }: { children: ReactNode }) {
  const { tabId, url } = useChat();
  const sheet = useSheet();
  const first = useRef({ tabId, url: bare(url) });
  const moved = tabId !== first.current.tabId || bare(url) !== first.current.url;
  useEffect(() => { if (moved) sheet.close(); }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps -- once
  return children;
}

const SAID: Record<'true' | 'false' | 'null', [IconName, string, string]> = {
  true: ['ok', 'Kept', 'good'], false: ['x', 'Broken', 'red'], null: ['person', 'Not checked', 'ico']
};

function Results({ results, reply, place }: { results: Result[]; reply: Reply; place: Place }) {
  const { send } = useChat();
  const write = useWrite();
  const sheet = useSheet();
  const page = usePage();
  const toast = useToast();
  const broken = results.filter((r) => r.ok === false).map((r) => r.text);
  const fix = useOnce(async () => {
    const box = await send<{ text: string }>('PANEL_READ', {}, place.tabId ?? undefined);
    if (!box.ok) return toast("Couldn't reach the chat. Reload the page and try again.", undefined, 'bad');
    const request = fixRequest(broken, reply.from === 'selection' ? reply.text : null);
    await write.addAbove({ place, text: request, expected: box.text }, (written) => {
      sheet.close();
      page.close();
      toast('Request added to your message', write.undo(place, written));
    });
  });
  return <>
    {reply.from === 'selection' && <p className="soft" style={{ marginBottom: 12 }}>Checked the text you selected</p>}
    <div className="grp">
      {results.map((r) => {
        const [icon, said, color] = SAID[`${r.ok}`];
        return (
          <div className="row" key={`${r.at} ${r.text}`}>
            <span className={color} role="img" aria-label={said}><Icon name={icon} size={18} /></span>
            <span className="tx wrap long"><b>{r.text}</b><Why result={r} text={reply.text} /></span>
          </div>
        );
      })}
    </div>
    {broken.length > 0
      ? <button type="button" className="cta wide" onClick={fix}>Ask for a fix</button>
      : <button type="button" className="cta wide" onClick={sheet.close}>Done</button>}
  </>;
}

function Why({ result: { ok, say, spots, how }, text }: { result: Result; text: string }) {
  if (ok === null) return <small>You check this one</small>;
  if (!spots.length) return say ? <small>{say}</small> : ok ? null : <small>{how}</small>;
  const { before, found, after } = around(text, spots[0]);
  return <small>{before}<mark className="hit">{found}</mark>{after}{spots.length > 1 && ` and ${count(spots.length - 1, 'more place')}`}</small>;
}
