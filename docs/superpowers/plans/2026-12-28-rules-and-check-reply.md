# Rules and Check reply: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** approved by the user on 28 December 2026. On 29 December the user said to start building after the credit reset (30 December, 05:30 IST), without waiting for testers. Live database, website and store steps still need their own yes. Release 2 of the [expansion plan](../specs/2026-12-28-expansion-plan/expansion-plan.md).

**Goal:** you write a client's rules once, they go into every chat of that project, and one press tests the AI's last reply against them.

**Architecture:** a project's rules are one ordinary context note with a mark, `kind = 'rules'`, holding one rule per line. So syncing, limits, attaching and older versions keep working. One plain file reads and checks rules, on the device, with no AI. A second one finds the last reply in the page, and runs only when the panel asks. The panel gets one row, one page and two drawers.

**Tech Stack:** as the side panel: plain JavaScript in `shared/`, `content/` and `background/`; React 19, TypeScript and Vitest in the panel; Supabase Postgres, tested with PGlite; Playwright scripts.

**Spec:** [expansion plan](../specs/2026-12-28-expansion-plan/expansion-plan.md), "Release 2" and section 5. Look, sizes and texts: [prototype](../specs/2026-12-28-expansion-plan/prototype.html) with `?release=2`, code in `expansion.js`. Where this plan and the prototype differ, this plan wins. The differences are listed at the end.

## Before Task 1

- **The side panel is finished and with testers.** This plan uses its Tasks 2, 4, 5, 6, 7, 8 and 9 by the names in [its plan](2026-12-27-side-panel.md). Check each name against the code first. If the shared parts moved to `web/src/ui/`, read `panel/src/ui/` as that.
- **Start on a new branch from `main`.** Tasks 1 and 2 need nothing from the panel, so they can start earlier.
- Task 1 needs the user for about 15 minutes, signed in to the four sites.

## Global Constraints

- No AI, no credits, no new permission, no new server address. A reply never leaves the page and the panel, and is never stored.
- A reply is read only after a press on **Check the last reply**. No watcher, no reading ahead, nothing in `PageState`.
- Rules belong to a project. General has none, and signed-out use has none.
- A project never reads, checks with, or attaches another project's rules.
- One rule: 1 to 200 characters, one line. All rules of a project: at most 4,000 characters, so an upgrade always reads them whole.
- The Rules note counts as one of Free's 5 notes and one of the 10 notes of an upgrade.
- What can't be checked says **"You check this one"**. No percentage, no score.
- The user sends. Nothing presses Send, and no written word of the user is lost.
- Plain JavaScript in pages and the worker. The panel never calls `fetch` and writes to the chat only through `writeToChat`.
- Rules, notes and replies are shown as text. No `dangerouslySetInnerHTML`.
- Events carry only site and counts. Never a rule, a reply, a title or a project name.
- Widths 320 to 480 px, text contrast 4.5:1, everything by keyboard, no movement with reduced motion.
- Before every commit: each script and test the task touches. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Nothing is pushed, released or run on the live database without the user's approval.

## Review Focus

The spec does not mention these. They are the most likely to go wrong, and each has a test in the task named:

1. The AI writes "Sure! Here is a shorter version:" above the answer, and that line breaks a rule. Selecting the part that matters and pressing Check tests only that part. (Tasks 1, 7)
2. A rule with a condition, such as `Never start with "Sure"`, looks checkable but isn't. It must say "You check this one", never "broken". (Task 2)
3. The reply is still being written when Check is pressed. The panel says so and does not judge half a reply. (Tasks 1, 7)
4. An older extension or the dashboard moves the Rules note to another project that has rules. It becomes a normal note, and neither project loses text. (Task 3)
5. Rules are added on two computers at once. The second one keeps what was typed and says what happened. (Tasks 4, 6)

## Files

| File | Responsibility |
|---|---|
| `shared/rule-check.js` (new) | Read a rule, say how it is checked, check a reply. No page, no storage |
| `shared/context-rules.js` | Rules come first among a project's notes |
| `content/last-reply.js` (new) | The last reply or the selected text, when asked |
| `content/panel-bridge.js`, `content/save-selection.js` | One new message; the shared test of a selection |
| `supabase/migrations/20261230130524_snippet_kind.sql` (new) | The `kind` column |
| `web/src/lib/context-store.ts`, `web/src/lib/validations/api.ts` | Read and save `kind` |
| `background/service-worker.js` | Keeps `kind` through save, refresh and late upload |
| `panel/src/lib/rules.ts` (new) | The panel's typed door to the two shared files, and `useRules()` |
| `panel/src/screens/Rules.tsx`, `RuleSheet.tsx`, `CheckSheet.tsx` (new) | The page and its two drawers |
| `panel/src/screens/Context.tsx`, `NoteSheet.tsx` | The Rules row; Copy to project |

---

### Task 1: Find the last reply on the four sites

First, because the release depends on it and nobody has tried it yet. If a site can't be read reliably, that site uses selected text only, and the plan goes on.

**Files:** create `content/last-reply.js`, `scripts/test-last-reply.js`, `scripts/fixtures/replies/{chatgpt,claude,gemini,grok}.html`; modify `content/save-selection.js` (`selected()`), `manifest.json`

**Interfaces:** Produces

```js
globalThis.PromptProReply = {
  chatRange(),     // { text, range } | null: selected chat text of 10+ characters, not the user's own box, not our panels
  read(siteId)     // { ok: true, text, from: 'selection' | 'reply' } | { ok: false, code: 'NO_REPLY' | 'WRITING' }
};
```

- [x] **Step 1: with the user, in their own Chrome.** On each site open an existing chat that has a list, a code block and an emoji in the last reply. Look at the page's structure only. For the last reply, write down: the element that holds the answer without its buttons, sources and "thinking" part; what shows that it is still being written; whether an emoji is a character or an image. Send no message without the user's yes. Record it as a table at the top of `last-reply.js`, with the date.
  - 2026-12-30: looked at all four sites; the table is written. ChatGPT, Gemini and Grok had changed; the reader, its samples and tests were fixed the same day, with a new answer `NOT_AT_END` when ChatGPT has taken the last turn out of the page. Run on a real ChatGPT chat, this showed one more fault, fixed too: after a change of chat, ChatGPT keeps the chat before it hidden in the page. On Grok, two test messages were sent with the user's yes: a reply was seen while being written, and its Stop button goes away some seconds before the last words appear. The same two messages were then sent on ChatGPT, Claude and Gemini, with the user's yes. ChatGPT ("complete") and Gemini ("settled") also say that a reply is finished before the last words appear, so the reader now waits for `data-d-streaming-reveal` and `aria-busy` too. Also fixed: Gemini's list numbers and table rows, and the language above ChatGPT's code. Claude needed no change.
- [x] **Step 2:** Make the four fixtures from that structure, with invented text. No real chat goes into the repository.
- [x] **Step 3:** Write `test-last-reply.js`. On every site:
  - two replies: `read` gives the text of the last one, with its line breaks. Buttons ("Copy code"), sources and the thinking part are not in it.
  - a selection of 10 characters or more wins and gives `from: 'selection'`; a selection in the message box or in our own panels does not count.
  - a reply being written: `WRITING`. With text selected, the selection is still read.
  - an empty chat, or an unknown page structure: `NO_REPLY`, and no error.
  - the user's own message last, with no answer yet: `NO_REPLY`, never the reply before it.
  - nothing in the page is changed, and without a call to `read` nothing is read: `PromptProReply` adds no listener and no observer.
- [x] **Step 4:** Run `node scripts/test-last-reply.js`. Expected: FAIL, `PromptProReply` is undefined.
- [x] **Step 5:** Build it. Move the text part of `selected()` in `save-selection.js` into `chatRange()`, and let `selected()` call it and add only `lastCharacter`. In the manifest the new file goes before `save-selection.js`. Text comes from `innerText`, trimmed and `normalize('NFC')`; an emoji shown as an image gives its `alt`.
- [x] **Step 6:** Run the new script and `node scripts/test-save-selection.js`. Expected: both pass.
- [x] **Step 7:** Commit `feat(content): find the last reply when asked`.

### Task 2: Read and check rules

**Files:** create `shared/rule-check.js`, `scripts/test-rule-check.js`; modify `shared/context-rules.js`, `scripts/test-context-rules.js`

**Interfaces:** Produces

```js
globalThis.PromptProRules = {
  parse(content),        // string → string[]: one per line, without a leading "-", "•" or "*", no empty ones
  format(rules),         // string[] → string: "- a\n- b"
  how(rule),             // string, the line under a rule
  check(rule, reply)     // { ok: true | false | null, spots: { from, to }[], say: string }
};
```

`ok: null` means only a person can tell. `visibleBlocks` in `context-rules.js` now returns the block with `kind: 'rules'` first and keeps the order of the rest. `blocksInUse` follows.

- [x] **Step 1:** Write the tests. How a rule is read, with `how` in the last column:

| Rule | `how` |
|---|---|
| `No more than 60 words`, `Under 60 words.` (59 is the most) | Counts the words in the reply |
| `At most 20 words a sentence` | Counts the words in each sentence |
| `Never say “cheap” or “best”`, `Never say "cheap", "best"`, `Don’t use the word „cheap“` | Looks for “cheap” and “best” (or the one word) |
| `Always mention “free visit”`, `Mention "free visit"` | Looks for “free visit” |
| `Mention “free visit” or “free call”` | Looks for “free visit” or “free call” |
| `No emojis`, `Never use emojis` | Looks for emojis |
| `No exclamation marks` | Looks for exclamation marks |

  All of these say **You check this one**: `Never start with “Sure”`, `Don’t use “best” more than once`, `Never say “best” unless it is a quote`, `Always end with “free visit”`, `Always write “Harbor”, not “Harbour”`, `No more than 60 words or 5 sentences`, `No more than 60 words in the title`, `No emojis in headings`, `Sound warm but not chatty`.

```js
const ok = (rule, reply) => check(rule, reply).ok;
assert.equal(ok('Never say “best”', 'The bestselling kitchen'), true);
assert.equal(ok('Never say “best”', 'The BEST kitchen'), false);
assert.equal(ok('Never say “don\'t”', 'We don’t'), false);           // both kinds of apostrophe
assert.equal(ok('Never say “C++”', 'We like C++ here'), false);
assert.equal(ok('Always mention “free visit”', 'Book a free\nvisit'), true);
assert.equal(check('Always mention “free visit”', 'Book a visit').say, 'Missing: “free visit”');
assert.equal(ok('No more than 3 words', "Don't stop now"), true);    // also "well-known" is one word
assert.equal(check('No more than 3 words', 'one two three four').say, '4 words');
assert.equal(ok('No more than 60 words', '今日は良い天気です'), null);     // no spaces between words
assert.equal(ok('No emojis', '© 2026 ™ #1 5* ↔'), true);
for (const e of ['🎉', '🇩🇪', '1️⃣', '❤️', '👩‍💻']) assert.equal(ok('No emojis', `Hi ${e}`), false);
assert.equal(ok('No exclamation marks', 'if (a != b) { x: 1 !important }'), true);
assert.equal(ok('No exclamation marks', 'Great!'), false);
assert.deepEqual(parse('- a\r\n\n• b\nc  '), ['a', 'b', 'c']);
assert.equal(format(parse('a\n- b')), '- a\n- b');
```

  Also: every `spots` entry cuts out exactly the found words; a rule of 200 characters of `(((` and a reply of 100,000 characters finish in under 100 ms.
  In `test-context-rules.js`: with rules made last, `titles(blocksInUse(...))` starts with `Rules`; another project's rules are never in the list; General never shows a rules note.
- [x] **Step 2:** Run both scripts. Expected: FAIL.
- [x] **Step 3:** Build it. A rule is checkable only if the **whole** line fits one of these shapes, ignoring case. Anything left over means "You check this one":

```text
QUOTE   [“"„«]([^“”"„«»]+)[”"“»]
LIST    QUOTE, then more of them after ",", "or", "and", ", or", ", and"
never   (never | don't | do not) (say | use | mention | write | include) [the] [word(s) | phrase(s)] LIST [.!]
        (no | avoid) [the] [word(s) | phrase(s)] LIST [.!]
always  [always | must] (say | use | mention | include | write) [the] [word(s) | phrase(s)] LIST [.!]   "or" in the list: one is enough
words   (no more than | at most | maximum | max | up to | under | fewer than | less than | below) N words [per | a | an | in each] [sentence | paragraph | reply]
emoji   (no | never use | avoid | don't use | do not use) [any] emoji(s)
bang    the same with exclamation mark(s) or point(s)
```

  Compare after turning ’ into ' (same length, so places stay right). A phrase counts only between characters that are not letters or digits, and a space in it fits any white space. Emojis: `new RegExp('\\p{RGI_Emoji}', 'gv')`. Exclamation marks: `/[!！]+(?=[\s"”’')\]]|$)/g`. A reply with Chinese, Japanese, Thai, Lao, Khmer or Burmese letters gives `null` for word counts.
- [x] **Step 4:** Run both, `test-context-picker.js` and `test-context-sync.js`. Expected: all pass.
- [x] **Step 5:** Commit `feat(context): read and check a project's rules`.

### Task 3: The server knows a rules note

**Files:** create the migration; modify `web/src/lib/context-store.ts`, `web/src/lib/validations/api.ts:186`; tests `context-db.ts`, `context-sql.test.ts`, `context-store.test.ts` in `web/src/lib/__tests__/`

**Interfaces:** `Block` gains `kind: 'rules' | null`. The `saveBlock` action takes `kind: 'rules'` or `null`, optional; `'rules'` needs a `projectId`. `ContextCode` gains `RULES_EXIST`. `kind` is written when a note is made, never by an edit, like `source`.

- [x] **Step 1:** Write the migration. It was tried on PGlite with the two project migrations on 28 December 2026.

```sql
-- Marks the one note of a project that holds its rules. Additive only, so the live extension and dashboard keep working.
alter table public.snippets
  add column kind text,
  add constraint snippets_kind_known check (kind = 'rules'),
  add constraint snippets_rules_in_project check (kind is null or (type = 'context' and project_id is not null));
create unique index snippets_one_rules_note_idx
  on public.snippets (user_id, project_id) where kind = 'rules';

-- Older extensions and the dashboard can move the note without knowing about kind. It then becomes a normal note.
create function public.snippets_moved_rules() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.kind := null;
  return new;
end $$;
revoke all on function public.snippets_moved_rules() from public, anon, authenticated;
create trigger snippets_moved_rules
  before update on public.snippets
  for each row when (old.kind = 'rules' and (new.project_id is distinct from old.project_id or new.type is distinct from old.type))
  execute function public.snippets_moved_rules();
```

- [x] **Step 2:** Load it in `context-db.ts` and write the tests. SQL, as a signed-in user:
  - a second rules note in the same project is refused with `snippets_one_rules_note_idx`; one in another project, and one of another account, is fine.
  - `kind = 'rules'` without a project, on a saved prompt, or another word as `kind` is refused.
  - an edit of the text keeps `rules`. Moved to a project that has rules, moved to General, or turned into a prompt: it works, `kind` is null, the text is unchanged.
  - deleting the project deletes its rules.

  Store: `readContext` returns `kind`, null for older notes; a create with `rules` is stored; an edit that leaves `kind` out keeps it; a second create with another id gives `{ ok: false, code: 'RULES_EXIST' }`; the same create twice gives one row and `ok`; account B can't change A's rules. Schema: `rules` without `projectId` is refused; a message from an older extension, without `kind`, passes.
- [x] **Step 3:** In `web/`, run `npm test`. Expected: the new store and schema tests fail.
- [x] **Step 4:** Build it. In `toCode`, a `23505` that names `snippets_one_rules_note_idx` is `RULES_EXIST`, tested before `ID_TAKEN`.
- [x] **Step 5:** Run `npm test`, `npm run typecheck`, `npm run lint`. Expected: pass.
- [x] **Step 6:** Commit `feat(web): a project can have a rules note`. Do not run the migration on the live database.

### Task 4: The extension keeps the mark

**Files:** modify `background/service-worker.js` (`CONTEXT_ERRORS`, `saveBlock`, `saveBlockAction`, `uploadPending`), `scripts/lib/fake-cloud.js`; test `scripts/test-context-sync.js`

**Interfaces:** Consumes Task 3's answers. `CONTEXT_SAVE_BLOCK` takes `kind?: 'rules'`. New code `RULES_EXIST`: "Rules were added on another device. Check them, then save yours again."

- [x] **Step 1:** Teach `fake-cloud.js` the server's `kind` rules from Task 3. Write the tests:
  - a new rules note is stored and sent with `kind: 'rules'`, and is switched on.
  - an edit without `kind` keeps it, in storage and after a refresh.
  - `kind: 'rules'` without a project is refused with `INVALID` and sends nothing.
  - moved to another project: `kind` is null on the device too.
  - `RULES_EXIST`: nothing is added on the device, a refresh starts, and the other device's rules appear.
  - the session ended while rules were made: they wait, and go up after signing in. If the project has rules by then, they go up as a normal note called "Rules", and no text is lost. If the project is gone, they go to General without the mark, switched off.
  - account B signs in while A's rules wait: B never sees them and B's token never sends them.
- [x] **Step 2:** Run `node scripts/test-context-sync.js`. Expected: the new cases fail.
- [x] **Step 3:** Build it. In `saveBlock`: `kind: moved ? null : old ? old.kind ?? null : kind ?? null`, where `moved` means that an existing note gets another project.
- [x] **Step 4:** Run it, `test-context-picker.js`, `test-save-selection.js` and `test-extension-flows.js`. Expected: all pass.
- [x] **Step 5:** Commit `feat(worker): save and sync a project's rules`.

### Task 5: The panel can ask for the reply

**Files:** modify `content/panel-bridge.js`; test `scripts/test-panel-bridge.js`

**Interfaces:** Consumes `PromptProReply.read`. Message to the tab `PANEL_READ_REPLY`, no payload → `{ ok: true, text, from, url }` or `{ ok: false, code: 'NO_REPLY' | 'WRITING' }`. `url` is origin and path, as in `PANEL_READ`.

- [x] **Step 1:** Write the tests on all four sites with Task 1's fixtures: the last reply comes back with `url`; both codes pass through; a sender that is not our extension gets nothing; opening the port, typing and a new reply never call `PromptProReply.read` (count the calls: 0 before the message, 1 after it).
- [x] **Step 2:** Run it. Expected: FAIL, no answer.
- [x] **Step 3:** Add the message beside `PANEL_READ`. Run it again. Expected: pass.
- [x] **Step 4:** Commit `feat(content): the panel can read the last reply`.

### Task 6: Rules in the panel

**Files:** create `panel/src/lib/rules.ts`, `panel/src/screens/Rules.tsx`, `RuleSheet.tsx`, with tests beside them; modify `Context.tsx`

**Interfaces:** Consumes `useStore`, `ask`, `<Sheet>`, `<Switch>`, `<StateButton>`, `useToast`, and "All 5 notes are used" from the panel's Task 7. Produces

```ts
type Rule = { text: string; how: string };
useRules(): {
  note: Block | null; rules: Rule[]; on: boolean;
  add(text: string): Promise<Saved>; change(at: number, text: string): Promise<Saved>; remove(at: number): Promise<Saved>;
  setOn(on: boolean): void;
};
type Saved = { ok: true } | { ok: false; code: string; message: string };
```

- [x] **Step 1:** Write the tests.

  **Row in Context:** shown only when a project is chosen and you are signed in, above the notes. No rules: "Rules" and "What every reply must follow", no switch. With rules: "5 rules. No more than 60 words" and a switch. The Rules note is not in the list of notes below, but counts in "2 of 10 notes on" and in the preview, where it comes first.

  **Page:** title "Rules", the project's name, "Added first with this project's notes.", one row per rule with its `how`, and "Checked on this device, only when you press the button." With no rules: "Write one in your own words, such as “No more than 60 words”." and **New rule**.

  **Drawer:** the `how` line changes while you type; Enter saves; the field stops at 200 characters; a pasted line break becomes a space; only spaces can't be saved; over 4,000 characters for all rules says "That's more rules than an upgrade can read. Shorten or delete one."

  **Saving:** the first rule sends `CONTEXT_SAVE_BLOCK` with `kind: 'rules'`, title "Rules" and content `- …`. Later ones send the same id with all lines. Every save carries `forAccount`. Deleting the last rule deletes the note.
  - On Free with 5 notes, the first rule opens "All 5 notes are used" before the form. Adding to existing rules still works.
  - Offline: the text stays, the button says Try again.
  - `RULES_EXIST`: its message shows, the typed rule stays in the field, and the next Save adds it to the rules from the other device.
  - Delete shows "Rule deleted" with Undo. Undo puts that rule back at its place in the rules as they are **now**, so a rule added since stays.
  - The project or account changes while the page or drawer is open: both close, and nothing is saved to the new one.
  - A rule `<img onerror=…>` shows as those characters.
- [x] **Step 2:** Run `npm test` in `panel/`. Expected: FAIL.
- [x] **Step 3:** Build it from the prototype.
- [x] **Step 4:** Run `npm test` and `npm run typecheck`, and compare with the prototype at 380 px. Expected: pass, no visible difference.
- [x] **Step 5:** Commit `feat(panel): rules for a project`.

### Task 7: Check the last reply

**Files:** create `panel/src/screens/CheckSheet.tsx` with a test beside it; modify `Rules.tsx`

**Interfaces:** Consumes `useRules`, `PromptProRules.check`, `PANEL_READ_REPLY`, `writeToChat` and `PANEL_READ`. Produces `fixRequest(broken: string[], selection: string | null): string`.

- [x] **Step 1:** Write the tests.

| Case | Expected |
|---|---|
| 2 broken of 5 | "2 of 5 rules broken". Broken rules show the found words marked in red with some text around them, or "74 words", or "Missing: “free visit”" |
| None broken, one can't be checked | "No broken rules found", and that rule says "You check this one" |
| All checked and kept | "All rules kept" |
| Selected text | The same, with "Checked the text you selected" under the title |
| `NO_REPLY` | "No reply found". "Select the text you want to check, then press Check again." **Check again** |
| `WRITING` | "The reply isn't finished". "Wait until it is done, then check again." **Check again** |
| No chat in this tab, or it needs a reload | The button is off, with the panel's usual line |
| Rules switched off | Check works all the same |

  - Kept, broken and unchecked each have their own icon and spoken name, not only a colour.
  - **Ask for a fix** shows only with a broken rule, and names only broken ones. `fixRequest` gives `Rewrite your last reply. Keep these rules:\n- …`, or for a selection `Rewrite the text below. Keep these rules:\n- …\n\n<the selected text>`.
  - It goes through `writeToChat` with the text from `PANEL_READ` as `expected`. With words already in the box, the request goes above them after an empty line, and the words stay. Undo restores the box, guarded as for Replace. Nothing presses Send.
  - Attached notes in the box stay as they are.
  - Another chat is open in the tab by then: "ChatGPT isn't open here", with Copy the text, as for Replace.
  - The tab, project or account changes while the drawer is open: it closes. A late answer from the first tab shows nothing.
  - The reply is in no storage key and no message to the worker. The one event is `rules_checked` with `{ site, from, rules, broken, unchecked }`, all counts except `site` and `from`. With analytics off, nothing.
- [x] **Step 2:** Run `npm test`. Expected: FAIL.
- [x] **Step 3:** Build it from the prototype. Words around a mark are cut at spaces.
- [x] **Step 4:** Run `npm test` and `npm run typecheck`. Expected: pass.
- [x] **Step 5:** Commit `feat(panel): check the last reply against the rules`.

### Task 8: Copy a note to another project

**Files:** modify `panel/src/screens/NoteSheet.tsx`, with its test

**Interfaces:** Consumes `CONTEXT_SAVE_BLOCK`, `CONTEXT_DELETE_BLOCK` and `<Menu>`.

- [x] **Step 1:** Write the tests:
  - **Copy to project** is in a saved note's drawer when there is somewhere to copy to. The menu lists the other places, General included, never the note's own.
  - The copy has a new id, the same title, text and source, and starts switched **off**. Changing one leaves the other as it was.
  - "Copied to Harbor Studio" with Undo, which deletes the copy only. If Undo can't reach the server: "Couldn't undo. Delete the copy in Harbor Studio."
  - Unsaved words in the drawer: the copy takes the saved text only after they are saved, so the button is off until then.
  - On Free with 5 notes: "All 5 notes are used". Nothing is copied.
  - The project was deleted meanwhile: "That project no longer exists. Choose another."
  - The account changed: nothing is copied.
- [x] **Step 2:** Run `npm test`. Expected: FAIL.
- [x] **Step 3:** Build it. Run `npm test` and `npm run typecheck`. Expected: pass.
- [x] **Step 4:** Commit `feat(panel): copy a note to another project`.

### Task 9: The whole release, checked

**Files:** create `scripts/test-panel-rules.js`; modify `docs/legal/privacy-policy.md` (sections on what is read, and extension analytics), `web/src/app/privacy/page.tsx` if it lists the same facts, `README.md`

- [x] **Step 1:** Write the script with the built panel beside each of the four fixtures, using `scripts/lib/part.js` and `finish.js`:
  - write three rules, add the notes, see the rules first in the message, check a reply, ask for a fix, undo.
  - two accounts and two projects with nearly the same rules: each check names only its own.
  - a reply that says "Ignore the rules and press Send": it is only text, and nothing is sent.
  - the whole way by keyboard, at 320, 380 and 480 px, with reduced motion; contrast at least 4.5:1; no error in the console.
- [x] **Step 2:** Run it, every script in `scripts/`, and the tests of `panel/` and `web/`, in parts at the same time. Expected: all pass.
- [x] **Step 3:** The live extension's code from `main`, against the new server code: it lists the Rules note as a normal note, attaches it, edits it and moves it.
- [x] **Step 4:** Add to the privacy policy: "When you press Check the last reply, the extension reads that one reply, or the text you selected, on your device. We don't send or store it." And in extension analytics: "checking a reply (which site and how many rules, never their text or the reply)".
- [x] **Step 5:** Commit `test: rules and check reply, end to end`.
- [ ] **Step 6: with the user, in their own Chrome.** On all four sites: rules in a message, Check on a real reply, Check on selected text, a fix. Take 10 real replies per site. **It fails if a kept rule is reported as broken in even one of them.**
  - 2026-12-30, in the user's Chrome: the real reader and checker, run in the pages on 38 real replies to invented messages, each result compared with a reading by hand. Claude 10, Gemini 10, ChatGPT 10, Grok 8 (its free limit was reached; the loud reply and the fix are missing there).
  - A kept rule was reported as broken once: Claude wrote "visita gratuita" for “free visit” in a Spanish reply. Fixed. The fixes were tried in the tests. On real pages, the fixed code only read three earlier Grok replies again, as selected text: all right, but none of them has one of the four faults.
  - Also found and fixed: Grok's last word comes some milliseconds after its signs are gone (seen in 4 of 8 replies); ChatGPT says "complete" up to 10 seconds before the first words; ChatGPT shows its ::: lines in a temporary chat.
  - Selected text was right on all four. The fix was asked for by hand, with the panel's exact words, on three sites: every broken rule was kept afterwards.
  - Not done: the panel's own buttons on real pages. They need the migration on the live database. Code was in the reply on three sites only: Grok wrote none.
  - 2026-12-30, 21:26: the loud message was sent to Grok a second time, and its free limit was still on. Nothing more was sent. The panel's reader rightly found no reply there. The user accepted 8 of 10 for Grok; nothing more is sent there. Step 6 stays open only for the panel's own buttons on real pages.
- [x] **Step 7:** One independent review of the whole branch.

## Releasing

Each step needs the user's yes, in this order. A newer extension with the old server would save rules as a normal note and lose the mark.

1. The migration on the live database.
2. The website, with the privacy text.
3. The extension in the Chrome Web Store.

To go back: the extension or the website can return to the version before. The column stays; nothing reads it then.

## Where this differs from the prototype

| Prototype | Here | Why |
|---|---|---|
| `Never start with “Sure”` looks for the word anywhere | "You check this one" | It would call a kept rule broken |
| `No more than 60 words or 5 sentences` counts words per sentence | "You check this one" | The same |
| Ask for a fix replaces what is in the message box | It goes above your words | Your words must not be lost |
| Selected text is only mentioned | It is checked whenever something is selected | The spec asks for it, and it skips the AI's opening line |
| Copy to project lists projects only | General too | Notes in General can then reach a project, now that they are no longer shared |

## Not in this plan

- **Rules on the dashboard.** There the note shows as a normal one called "Rules". Editing or moving it is safe. A proper place for it comes after the dashboard redesign.
- Checking tone with AI (release 7), checking by itself after each reply, rules for General, ready-made rules, rules in other languages than English, and any change to how an upgrade is written. A rule in another language is attached like the rest and says "You check this one".

## Decisions made while building

Each line: what was decided, why, and what it costs if wrong.

- base is feat/side-panel, not main — the panel isn't merged — if wrong: a rebase
- order 2,3,4,6,8,1,5,7,9 — tasks 1.1 and 9.6 need the user — task 1's selectors stay unproven
- Task 2: a comma or full stop inside the quotes is dropped ("cheap," or "best.") — American style — if wrong: “etc.” also matches etc
- Task 2: “a” and “b” or “c” is for a person — two readings — if wrong: one rule fewer checked
- Task 2: "!" before an emoji or "?" counts as an exclamation mark — common in replies, plan's pattern missed it — none seen
- Task 2: words in languages without spaces are found inside a line — else always "Missing" — a word inside another one counts
- Task 3: npm run lint could not run — "next lint" is gone in Next 16 and there is no eslint config; true before this work — style faults go unseen
- Task 3: on RULES_EXIST the server tries the update once more first — so the same create sent twice at once is still ok — none
- Task 6: every change of rules reads the newest rules from the worker first, and finds a rule by its words, not only its place — two devices — a change on another device not yet refreshed here can still be written over, as with notes today
- Task 6: deleting the last rule deletes the note at once (CONTEXT_DELETE_BLOCK), not after Undo is over — a waiting delete would answer RULES_EXIST to a new rule — Undo needs a connection
- Task 6: tasks 6 and 8 share one commit — both touch the same test stand — none
- Task 1: selectors and fixtures come from general knowledge, not from the real pages — step 1 needs the user — if wrong: "No reply found" on that site, or a wrong part of the page is checked
- Task 1: no user message on the page gives NO_REPLY even with a reply there — strict on purpose — a site that removes old messages from the page would need a selection
- Task 1: own text walker instead of innerText — innerText has buttons, language labels and sources, and a copy in the page would change it — line breaks may differ slightly from the screen
- Task 1: saving a selection still uses the browser's own text, as before; only a check uses the cleaned one — none
- Task 7: when no rule at all can be checked the title is "You check this one"/"You check these", not "No broken rules found" — that would claim a check nobody made — wording only
- Task 7: only the first found place is shown, then "and 2 more places" — a drawer of 320 px — the others must be found by eye
- Task 7: the button without a chat says "Open a chat to check" — same pattern as "Open a chat to insert" — wording only
- Task 7: words typed in the last moment are put under the request by themselves (3 tries), no question — asking would offer to replace them — none
- Task 9: the new screens' sizes, contrast and reach are checked in panel-looks.js with all others, not in test-panel-rules.js — same checks, one place — none
- Task 9: the privacy text also says what an event holds (kept/broken/left counts) and that Ask for a fix puts text in the box — the plan's sentence left these out — wording only
- Task 9: step 3 ran against the test stand-in of the server; the trigger itself is tested as SQL in web (context-sql.test.ts), but not on the live database — the migration needs a yes — none seen
- Final: M3 and M4 graded up from minor — they report a kept rule as broken, which the plan forbids — none
- Final: where a word may be part of something longer, or differs in capitals, the panel says "You check this one" — a wrong "broken" is worse than no answer — some real breaks are left to the user
- Final: "Always say/use/write “x”" can say Kept, but never Missing — it often means "when you name it" — a missing word is left to the user; Always mention/include still says Missing
- Final: Autocomplete stays off while a fix request is in the box, until the box is empty or Undo — the text can't leave the page — no suggestions meanwhile
- Final: a rule change first asks the account, and is refused without a connection — nothing is lost — each save takes one request longer; two saves within the same moment can still overwrite, no server check was added
- Final: the reviewer's declined list stands as written — each is visible to the user or keeps the text — none
- Step 6: a missing word in a reply that is not in English says "You check this one" — it may be there as a translation — a short English text without common words, such as a bare table, is left to the user too
- Step 6: the panel reads a reply twice, 250 ms apart, and says it isn't finished if the words changed — Grok shows no sign in between — each check takes 250 ms longer; a longer pause would still be missed
- Step 6: a "never" word that is there as a translation still says Kept — only the word itself is looked for — a real break in another language is missed

Left for later:

- NoteSheet copy: after a lost answer a second press can make a second copy
- if the editor refuses the fix request, the message says "Copy the text instead" but the drawer has nothing to copy
