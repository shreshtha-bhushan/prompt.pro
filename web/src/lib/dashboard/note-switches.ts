/** Which notes Studio uses. The choice stays in this browser; the extension has its own. */
import { count } from "../../ui/lib/format.ts";
import type { Note } from "../library-notes.ts";
import { asGiven, formatRules, parseRules, type Given } from "../shared/index.ts";
import { keep } from "./kept.ts";
import { isRules, notesOf, rulesOf } from "./library.ts";

export type Switches = Record<string, boolean>;
export const switchStore = keep<Switches>("note_switches", "localStorage", {});
export const readSwitches = (userId: string): Switches => switchStore.read(userId);
export const setSwitch = (userId: string, noteId: string, on: boolean) => switchStore.write(userId, { ...switchStore.read(userId), [noteId]: on });

/** Without a choice a note is on in its project and off in General. Text of a web page is off: it is not the user's own. */
export const isOn = (note: Pick<Note, "id" | "project_id" | "source_site">, switches: Switches) => switches[note.id] ?? (!!note.project_id && note.source_site !== "web");

/** One rule of a project's rules, by its words. A rule is on until it is switched off. */
const ruleKey = (noteId: string, rule: string) => `${noteId} ${rule}`;
export const isRuleOn = (noteId: string, rule: string, switches: Switches) => switches[ruleKey(noteId, rule)] ?? true;
export const setRuleSwitch = (userId: string, noteId: string, rule: string, on: boolean) => setSwitch(userId, ruleKey(noteId, rule), on);
const rulesOn = (note: Note, switches: Switches) => parseRules(note.content ?? "").filter((rule) => isRuleOn(note.id, rule, switches));
/** “3 rules on”, “2 of 3 rules on” or “3 rules off” */
export function rulesTold(note: Note, switches: Switches): string {
  const all = parseRules(note.content ?? "").length;
  const on = isOn(note, switches) ? rulesOn(note, switches).length : 0;
  return !on ? `${count(all, "rule")} off` : on < all ? `${on} of ${count(all, "rule")} on` : `${count(all, "rule")} on`;
}

/** What is on in one place: its rules first, then the notes, the oldest first. */
export const inUse = (items: Note[], projectId: string | null, switches: Switches): Note[] =>
  [rulesOf(items, projectId), ...notesOf(items, projectId)].filter((note): note is Note => !!note && isOn(note, switches))
    .map((note) => (isRules(note) ? { ...note, content: formatRules(rulesOn(note, switches)) } : note)).filter((note) => !isRules(note) || note.content);
/** As an AI gets it */
const given = (note: Note): Given => {
  const { title, content } = asGiven({ title: note.title ?? "", content: note.content ?? "", source: note.source_site ? { site: note.source_site, url: note.source_url ?? null } : null });
  return { title, content };
};
export const notesInUse = (items: Note[], projectId: string | null, switches: Switches): Given[] => inUse(items, projectId, switches).map(given);

/** How many notes and rules these are, and that in words: "1 note and 2 rules", as the side panel says it. Empty for none. */
export function tally(items: Note[]): { notes: number; rules: number; words: string } {
  const notes = items.filter((item) => !isRules(item)).length;
  const rules = items.filter(isRules).reduce((n, item) => n + parseRules(item.content ?? "").length, 0);
  return { notes, rules, words: [notes && count(notes, "note"), rules && count(rules, "rule")].filter(Boolean).join(" and ") };
}
