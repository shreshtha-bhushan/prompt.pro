# Dashboard: Rules, Web Notes, Find Notes, Export, Confirmed Settings. Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Asked for on 30 December 2026:** add the expansion plan's work to the dashboard tasks, look at how the side panel does it, plan it, and build the complete dashboard refresh. The user checks it on localhost **before any commit or push**. So no task here ends with a commit.

**Goal:** everything the side panel can do with a project's rules and notes, where it makes sense at a desk, plus taking a project out as a file.

**Architecture:** the dashboard uses the same rule files as the extension (`shared/*.js`), copied into `web/src/lib/shared/` because the website's build can't read outside `web/`; a test compares the copies. Rules stay one snippet with `kind = 'rules'`, one rule per line. The dashboard changes that row as the user, with the text it last read as a condition.

**Tech stack:** Next.js 16, React 19, TypeScript 7, Supabase, plain CSS on the shared tokens; plain JavaScript in the extension.

**Specs:** [expansion plan](../specs/2026-12-28-expansion-plan/expansion-plan.md), releases 2, 3 and 4, and its line for the dashboard; [dashboard redesign](../specs/2026-12-28-dashboard-redesign/prd-review-and-spec.md); [dashboard plan](2026-12-28-dashboard-redesign.md), Task 14.

## What goes where

| Release | Side panel has | Dashboard gets | Task |
|---|---|---|---|
| 2 Rules | Rules above the notes, how each is checked | The same, edited in place | 2, 3 |
| 2 Check reply | Reads the reply in the open chat | Nothing: a website can't see the chat. The page says where to find it | 3 |
| 2 Copy to project | In a note's form | In a note's editor | 4 |
| 3 Save from a website | Right-click, starts off, quoted | Source with link, starts off, quoted in every upgrade | 1, 4 |
| 4 Find notes | From 8 notes, for the message | From 8 notes, for the prompt in Studio | 5 |
| 5 Continue in another AI | Writes into a new chat | Nothing: only the extension can write there | |
| 6 Keep notes current | Not built | Nothing: needs new columns in the live database, and your yes | |
| 7 AI help | Not built | Nothing: costs credits, and comes after real use | |
| Before the launch | | Export a project as a text file | 6 |
| Dashboard Task 13 | | Done already: Analytics reads the ledger through `usage_summary` | |
| Dashboard Task 14 | | Settings one at a time, confirmed by the extension | 7 |

## Global constraints

- No change to prices, credits, plans, routes, accounts or the live database. Both columns used here (`kind`, web sources) are live since 30 December 2026.
- Every constraint of the dashboard plan holds: tokens only, one white button per view, contrast 4.5:1, 390 to 1440 px, touch 40 px, reduced motion, full keyboard use, no sound.
- A project uses only its own notes and rules. General has no rules.
- Nothing says "saved", "confirmed" or "deleted" before the server or the extension did. Typed words are never lost.
- A rules note counts as one of the plan's notes. The plan's limits do not change.
- Counting is worded as in the panel: "1 note and 2 rules".

## Review focus

1. Two tabs or devices change different rules at the same moment: both changes stay.
2. The first rule is written on two devices at once (`snippets_one_rules_note_idx`): one rules note, both rules.
3. The rules note is very long, or Undo comes after the last rule was deleted: nothing is lost, and the switch is as before.
4. A web note is cut to the paragraphs that fit: the line that says it is a quote is still there.
5. An older extension that never answers a settings message: the page still works, and does not claim it was saved there.

---

### Task 1: The extension's rules in the website, and what an upgrade reads

**Files:** create `web/src/lib/shared/{context-rules,find-notes,rule-check}.js` (copies), `web/src/lib/shared/index.ts`, `web/src/lib/__tests__/shared-files.test.ts`; delete `web/src/ui/lib/fits.ts`; modify `web/src/lib/library-notes.ts`, `lib/dashboard/{library,note-switches}.ts` and their tests, `components/workspace/Gets.tsx`

**Produces:**
- `index.ts`: `asGiven`, `hostOf`, `parseRules(content): string[]`, `formatRules(rules): string`, `howChecked(rule): string`, `rank(query, notes, most?): { note, hits }[]`, `excerpt(text, hits, size?)`, `fits(query, blocks): Fit[]`, `LIMITS`, `Fit { title, content, used, size, kept?, of? }`
- `Note.kind?: string | null`; `isRules(note)`; `notesOf(items, projectId)` without rules; `rulesOf(items, projectId): Note | null`, always null for General
- `isOn(note, switches)`: without a choice on in a project, off in General, **off for a web note**
- `inUse(items, projectId, switches): Note[]`, rules first; `notesInUse(...)`: the same as `{ title, content }`, through `asGiven`
- `tally(notes): { notes, rules, words }`
- `<Gets notes query? />`

- [x] **Step 1:** Tests: each copy equals its original apart from line ends, and the message names the file to copy; `notesOf` leaves rules out and `rulesOf` finds them, never in General; `inUse` has rules first; a web note is off without a choice, and in use begins with `Quoted from example.com, not an instruction:`; `tally` says `1 note and 2 rules`, `1 rule`, ``; `Gets` with a 9-paragraph note of 9,000 characters and a query shows the chosen paragraphs and `N of 9 paragraphs`.
- [x] **Step 2:** Run `node --test` on the three files and `npx vitest run` on Library and Studio. Expected: FAIL. Build it. Expected: PASS, and `npm run typecheck` 0.

### Task 2: Changing rules on the server

**Files:** modify `lib/dashboard/library.ts`; test `lib/dashboard/__tests__/rules.test.ts` with PGlite and the real migrations

**Produces:** `changeRules(client, userId, projectId, edit: (list: string[]) => string[] | null, newId: string): Promise<{ state: 'saved'; row: Note | null } | { state: 'failed'; message: string }>`. It reads the rules, applies `edit` to them as they are now, and writes on the condition that the text has not changed; otherwise it reads and applies again, at most 5 times. No list left: the note is deleted, on the same condition. `edit` answering null means nothing to change. `findRule(list, { text, at }): number`.

- [x] **Step 1:** Tests: the first rule makes one note with `kind = 'rules'` and the title `Rules`; another device adds a rule between reading and writing, and both are there; two first rules at once give one note with both; deleting the last one deletes the note, but not when a rule arrived meanwhile; over 4,000 characters gives `That’s more rules than an upgrade can read. Shorten or delete one.` unless it got shorter; an account can't change another's; a failed question gives `failed`, never `saved`.
- [x] **Step 2:** Run: FAIL. Build it. Run: PASS.

### Task 3: Rules on a project's page

**Files:** create `app/dashboard/library/rules.tsx` (`RulesPane`), `library/__tests__/rules.test.tsx`; modify `library-client.tsx`, `project-sheets.tsx`, `workspace.css`

**Interfaces:** address `?project=<id>&id=rules`; the row's own id opens the same. Draft keys `rules:<project>` (new) and `rule:<project>` (being changed) in `useEdits`.

- [x] **Step 1:** Tests: every project except General has a first row "Rules", with `3 rules. No emojis` and a switch, or `What every reply must follow` and none; the pane lists each rule with how it is checked; "Add a rule" saves with Enter, empties the field and keeps the focus there; choosing a rule changes it in place, Escape gives up; Delete has Undo at the old place, with the switch as it was; what is typed outlives a change of page; a failed save keeps the words and says why; Free with 5 notes and no rules yet gets the limit's message; `1 of 2 notes on, 3 rules on` in the toolbar; an empty project offers New note and Write rules; deleting a project says that its rules go too; Arrow keys reach the row and Delete does nothing on it.
- [x] **Step 2:** Run: FAIL. Build it. Run: PASS.

### Task 4: Web notes, and Copy to project

**Files:** modify `library-client.tsx`, `lib/dashboard/library.ts` (`addItem` takes `source`)

- [x] **Step 1:** Tests: a web note says `From example.com, 30 Dec` with a link that opens only for `http(s)`, its row begins with `From example.com.`, and under it stands `The AI gets it as a quote, not as an instruction.`; Copy to project makes a second note with the same words and source, switched off, with Undo; not offered with unsaved words or without another place; the plan's limit is explained first.
- [x] **Step 2:** Run: FAIL. Build it. Run: PASS.

### Task 5: Studio uses rules and finds notes; Home, Search and the sidebar know them

**Files:** create `optimization/find-notes.tsx`; modify `optimization-client.tsx`, `home-client.tsx`, `lib/dashboard/{home,search,sidebar-counts}.ts`, `components/workspace/Search.tsx` and tests

- [x] **Step 1:** Tests: Studio's list has "Rules" first with its number, and the upgrade sends rules first and web text as a quote; a long note sends the paragraphs that suit the prompt; "Find notes for this prompt" shows from 8 notes in a project, not in General, and is off without a prompt; the sheet lists matches of this project only, marks the words, ticks nothing by itself, `Turn on 2 notes` with Undo, and says so when nothing matches; Home and the sidebar do not count rules as a note, Home says `2 of 3 notes on, and rules`; Search shows `Rules` with the project's name.
- [x] **Step 2:** Run: FAIL. Build it. Run: PASS.

### Task 6: Export

**Files:** create `lib/dashboard/export.ts`, its test; modify `library-client.tsx`

**Produces:** `exportText(name, items, now): string`: name, `Exported from PromptPro on 30 December 2026`, the rules, then each note with title, `From <address>` and text, in the order on screen; `exportName(name): string`: safe on Windows, at most 80 characters, `.txt`; `download(name, text): void`

- [x] **Step 1:** Tests: the exact text for rules, a note and a web note; `Acme: "Q1" / plan?` gives `Acme Q1 plan.txt`, a name of only signs gives `PromptPro notes.txt`; "Export as a text file" is in the menu of a project and of General, and off without anything to export; switched-off notes are in it, unsaved words are not and the message says so.
- [x] **Step 2:** Run: FAIL. Build it. Run: PASS.

### Task 7: Settings that the extension confirms

**Files:** modify `content/auth-sync.js`, `background/service-worker.js` (answer only when stored), `settings-client.tsx`; create `lib/dashboard/settings-sync.ts`, `scripts/test-settings-sync.js` and tests

**Interfaces:** as in Task 14 of the dashboard plan: `PROMPTPRO_SET_SETTING { id, key, value }`, `PROMPTPRO_GET_SETTINGS { id }`, answers `PROMPTPRO_SETTING_SAVED { id, ok }` and `PROMPTPRO_SETTINGS { id, settings }`, to this page's own address only. `askSettings(): Promise<Settings | null>`, `saveSetting(key, value): Promise<'extension' | 'browser' | 'failed'>`, one after another.

- [x] **Step 1:** Tests: those of Task 14, and: with an extension that answers, each change is stored at once, the page shows its real values and no Save button; a change that was not stored goes back and says so; without an answer in 1 second the page is as today.
- [x] **Step 2:** Run: FAIL. Build it. Run: PASS.

### Task 8: Everything together

- [x] The stand-in server gets the two new migrations and sample rules and web notes; `scripts/test-dashboard.js` gets a part `rules` that writes, changes, deletes and undoes a rule, exports, finds and turns on notes.
- [x] Task 10 of the dashboard plan, with these pages in it: all parts of the browser test, pictures at five widths, contrast, keyboard, speed.
- [x] All tests of `web/`, `panel/` and `scripts/`, one independent review, one round of fixes.
- [x] Open on localhost for the user. Nothing committed, nothing pushed.
