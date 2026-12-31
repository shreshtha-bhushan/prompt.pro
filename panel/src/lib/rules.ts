import { useMemo, useRef } from 'react';
import '../../../shared/rule-check.js';
import { ask, type Answer, type Block, type Refusal } from './chrome';
import { LIMITS } from './fits';
import { useSoon } from '@ui/lib/hooks';
import { useStore } from './store';

/** `ok` is null when only a person can tell. See shared/rule-check.js */
export interface Checked { ok: boolean | null; spots: { from: number; to: number }[]; say: string }
interface RuleCheck {
  parse: (content: string) => string[];
  format: (rules: string[]) => string;
  how: (rule: string) => string;
  check: (rule: string, reply: string) => Checked;
}
export const { parse: parseRules, format: formatRules, how: howChecked, check: checkRule } = (globalThis as unknown as { PromptProRules: RuleCheck }).PromptProRules;

export const LONGEST_RULE = 200;
/** `on`: whether this device uses it, while the switch of all rules is on */
export interface Rule { text: string; how: string; at: number; on: boolean }
export type Saved = { ok: true } | Refusal;
type State = Answer<{ state: { accountId: string | null; blocks: Block[] } }>;

const rulesOf = (blocks: Block[], projectId: string | null) => blocks.find((b) => b.kind === 'rules' && b.projectId === projectId) ?? null;
/** Where a rule is now. The list may have changed on another device since it was on the screen. */
const find = (list: string[], { text, at }: Pick<Rule, 'text' | 'at'>) => (list[at] === text ? at : list.indexOf(text));

/** The rules of the project on screen. They are one note, marked with kind 'rules', with one rule per line. */
export function useRules() {
  const { account, project, blocks } = useStore();
  const accountId = account?.id ?? null;
  const projectId = project?.id ?? null;
  const note = projectId ? rulesOf(blocks, projectId) : null;
  const content = note?.content ?? '';
  const off = note?.off;
  const rules = useMemo<Rule[]>(() => parseRules(content).map((text, at) => ({ text, how: howChecked(text), at, on: !off?.includes(text) })), [content, off]);
  const [on, setOn] = useSoon(!!note?.active, note?.id);
  // One id for every try, so that a second one can't make a second note
  const newId = useRef(crypto.randomUUID());

  /** Changes the rules as they are now, not as they were on the screen. Null from `edit` means there is nothing to change. */
  async function save(edit: (list: string[]) => string[] | null, active = true, switched?: (off: string[]) => string[]): Promise<Saved> {
    const now = await ask<State>('GET_CONTEXT', { refresh: 'now' }); // another device may have changed them
    if (!now.ok) return now;
    if (now.state.accountId !== accountId) return { ok: false, code: 'ACCOUNT_CHANGED', message: "You've switched accounts. Open the rules again." };
    const old = rulesOf(now.state.blocks, projectId);
    const list = edit(parseRules(old?.content ?? ''));
    if (!list) return { ok: true };
    const next = formatRules(list);
    if (!next) return old ? ask<Answer>('CONTEXT_DELETE_BLOCK', { id: old.id }) : { ok: true };
    if (next.length > LIMITS.each && next.length > (old?.content.length ?? 0)) return { ok: false, code: 'TOO_LONG', message: "That's more rules than an upgrade can read. Shorten or delete one." };
    const without = switched?.(old?.off ?? []) ?? [];
    return ask<Answer>('CONTEXT_SAVE_BLOCK', {
      id: old?.id ?? newId.current, title: old?.title ?? 'Rules', content: next, projectId, ...(old ? {} : { kind: 'rules', active }), ...(switched && (without.length || old?.off?.length) && { off: without }), forAccount: accountId
    });
  }
  /** One line, without the dash a list starts with */
  const clean = (text: string) => parseRules(text.replace(/\s+/g, ' '))[0];
  const NO_WORDS: Refusal = { ok: false, code: 'INVALID', message: 'Write the rule in words.' };

  return {
    note, rules, on,
    add: async (text: string): Promise<Saved> => {
      const rule = clean(text);
      return rule ? save((list) => [...list, rule], true, (off) => off.filter((words) => words !== rule)) : NO_WORDS; // a new one is on
    },
    change: async (was: Rule, text: string): Promise<Saved> => {
      const rule = clean(text);
      return rule ? save((list) => { const at = find(list, was); return at < 0 ? [...list, rule] : list.with(at, rule); }, true, (off) => [...off.filter((words) => words !== was.text && words !== rule), ...(was.on ? [] : [rule])]) : NO_WORDS;
    },
    remove: (was: Rule): Promise<Saved> => save((list) => { const at = find(list, was); return at < 0 ? null : list.toSpliced(at, 1); }),
    /** Puts a deleted rule back at its place among the rules there are now */
    restore: ({ text, at, on: was }: Rule): Promise<Saved> => save((list) => list.toSpliced(at, 0, text), on, (off) => [...off.filter((words) => words !== text), ...(was ? [] : [text])]),
    setRule: (rule: string, on: boolean) => { if (note) void ask('CONTEXT_SET_RULE', { id: note.id, rule, on }); },
    setOn: (active: boolean) => {
      if (!note) return;
      setOn(active);
      void ask('CONTEXT_SET_ACTIVE', { id: note.id, active });
    }
  };
}

const NEAR = 22;
const LONGEST_WORD = 30;

/** A found word with the words beside it, cut at spaces */
export function around(text: string, { from, to }: { from: number; to: number }) {
  const flat = (part: string) => part.replace(/\s+/g, ' ');
  // Where a word is very long, or the language has no spaces, it is cut inside the word
  const back = text.slice(Math.max(0, from - NEAR - LONGEST_WORD), from);
  const start = from <= NEAR ? 0 : from - back.length + Math.max(0, back.slice(0, -NEAR).search(/\s\S*$/) + 1);
  const ahead = text.slice(to + NEAR, to + NEAR + LONGEST_WORD);
  const space = ahead.search(/\s/);
  const end = to + NEAR >= text.length ? text.length : to + NEAR + (space < 0 ? ahead.length : space);
  return {
    before: (start > 0 ? '… ' : '') + flat(text.slice(start, from)).replace(/^[\uDC00-\uDFFF]/, ''),
    found: flat(text.slice(from, to)),
    after: flat(text.slice(to, end)).replace(/[\uD800-\uDBFF]$/, '') + (end < text.length ? ' …' : '')
  };
}
