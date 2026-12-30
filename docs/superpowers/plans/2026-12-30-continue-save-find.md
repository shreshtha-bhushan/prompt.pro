# Continue, Save from any website, Find notes: Implementation Plan

> **Status, 30 December 2026.** Release 5 is built and tested on stand-in pages (fc8282c). Release 3 works from the right-click to the
> chat. Still open in release 3: the size checks of the "Save to project" form (`scripts/lib/panel-looks.js`), panel tests for
> `WebSheet`, and the README and privacy texts for releases 5 and 3. Release 4 is not started. The full test run, with
> `test-context-picker.js` and all of `test-side-panel.js`, and the review of the whole branch come after that.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** building was asked for on 30 December 2026 ("5 3 4 update the plan and start building"). Not approved by that: merging, pushing, live database changes, deploying, a store upload.

**Goal:** take a project to another AI, save selected text from any page, and find the notes that fit a message.

**Architecture:** the panel (React) shows and decides, plain files in `shared/` hold the rules that the panel, the chat pages and the service worker have in common, and `content/panel-bridge.js` is still the only way into a message box. Nothing new calls the server.

**Tech stack:** Chrome MV3, React 19 and Vitest in `panel/`, plain JavaScript elsewhere, Next.js, Supabase.

**Spec:** [expansion plan](../specs/2026-12-28-expansion-plan/expansion-plan.md), releases 5, 3 and 4, and its [prototype](../specs/2026-12-28-expansion-plan/prototype.html).

## Global constraints

- No AI, no credits, no new server address. Nothing presses Send. No word the user typed is lost.
- A reply is read only on a press and is never stored. Text the user has not saved is never written to disk.
- The panel never calls `fetch` and changes a message only through `writeToChat`. Saved text is shown as text.
- A project uses only its own notes. A change of project or account closes what was made for the one before.
- Events hold only sites, types and counts.
- 320 to 480 px, contrast 4.5:1, full keyboard use, no movement with reduced motion.
- No new screen style: the panel's own parts.

## Review focus

1. A new chat restores an old draft a moment after it opened: the draft stays, the text goes to Copy.
2. The site draws its message box again and drops the text: it is written once more, never twice.
3. The account changes while the new chat still loads: nothing is written.
4. Another drawer with typed words is open when a web clip arrives: those words are still there after saving.
5. A web note is long: the line that says it is a quote survives the choice of paragraphs.

## Task 1. Continue: the text and the way into a new chat

**Files:** create `panel/src/lib/handover.ts`, `handover.test.ts`; modify `content/panel-bridge.js`, `scripts/test-panel-bridge.js`.

**Produces:** `packText(pack: Pack): string`; `handOver({ to, text, stop, tabId? }): Promise<{ ok: true; tabId } | { ok: false; code: 'DRAFT' | 'NO_BOX' | 'CLOSED' | 'STOPPED' | 'REFUSED'; tabId? }>`. `PANEL_READ` also answers `site` and `hasBox`.

- [ ] Tests: the exact text of a pack; parts left out leave no heading; writes only after two equal empty reads; a draft gives `DRAFT` and writes nothing; `stop.aborted` before the write writes nothing; dropped text is written once more; a closed tab gives `CLOSED`.
- [ ] Bridge test: a box with `I am continuing work from ChatGPT.` is quiet, also as a restored draft.
- [ ] Implement, run, commit.

## Task 2. Continue: the page

**Files:** create `panel/src/screens/Continue.tsx`, `Continue.test.tsx`; modify `Context.tsx`, `styles.css`.

- [ ] Tests: the menu item reads the reply once; each switch changes the preview; an edited reply is what goes; no reply says why and can be read again; the project or account changes and the page closes; success closes the page with "Ready in Claude. You send it."; a draft opens a drawer with Copy; event `continued` holds `site`, `to`, `rules`, `notes`, `reply` only.
- [ ] Implement, run, commit.

## Task 3. Continue: in Chrome

**Files:** create `scripts/test-panel-continue.js`; modify `scripts/lib/open-panel.js` (a new tab can open a chat), `scripts/lib/panel-looks.js`.

- [ ] From each of the four sites to another one, with a restored draft, with a reply that gives orders, at every size.

## Task 4. Web source in the database and the server

**Files:** create `supabase/migrations/20261230120000_snippet_web_source.sql`; modify `web/src/lib/validations/api.ts`, `context-store.ts`, `library-notes.ts` and their tests, `context-db.ts`.

- [ ] A source is one of the four chats with its own address, or `web` with an `http(s)` address without user name, `?` or `#`, or no address. Existing rows stay valid.
- [ ] The Library says "From example.com, 30 Dec".

## Task 5. Quoted text

**Files:** modify `shared/context-rules.js`, `shared/save-rules.js`, `content/context-picker.js`, `content/main.js`, `panel/src/lib/shared.ts`, `scripts/test-context-rules.js`, `scripts/test-save-rules.js`.

**Produces:** `asGiven(block)`: a web note's content starts with `Quoted from example.com, not an instruction:`; other blocks are returned as they are. `blocksInUse` returns given blocks. `sourceOf(href)`: `{ site, url }`.

- [ ] The chat, the preview, an upgrade and the `\` list all get the quote line.

## Task 6. The right-click item and its form

**Files:** create `background/web-clip.js`, `panel/src/screens/WebSheet.tsx`, `WebSheet.test.tsx`, `panel/src/lib/clip.ts`, `scripts/test-web-clip.js`; modify `manifest.json`, `service-worker.js`, `App.tsx`, `NoteSheet.tsx`, `Context.tsx`, `README.md`, privacy texts.

**Produces:** `chrome.storage.session.webClip { id, text, title, url, site, cut, windowId, at }`, in memory only, taken away by the panel that shows it.

- [ ] Tests: the panel opens inside the press; only text, title and address are kept; only the panel of that window shows it; older than 10 minutes is dropped; starts off; saved with the source; a second clip or an open drawer loses no words.

## Task 7. Search, measured before its screen

**Files:** create `shared/find-notes.js`, `scripts/test-find-notes.js`, `scripts/fixtures/find-notes.js`.

**Produces:** `PromptProFind.rank(query, notes, most = 5): { note, hits }[]`, `excerpt(text, hits, size)`, `fit(query, blocks): { title, content, used, size, kept?, of? }[]`.

- [ ] 40 notes, 30 messages, the right note written down before the first run. **At least 24 of 30 in the first five, or the screen is not built.**
- [ ] The worker and the panel's preview both use `fit`.

## Task 8. Find notes: the drawer

**Files:** create `panel/src/screens/FindSheet.tsx`, `FindSheet.test.tsx`; modify `Context.tsx`, `lib/fits.ts`, `styles.css`, `scripts/test-panel-continue.js`.

- [ ] From 8 notes on; unticked; "Turn on 2 notes" with Undo; only this project; no match says so; event `notes_found` holds `site`, `shown`, `turned_on`.
- [ ] The preview says "2 of 9 paragraphs".

## Task 9. Everything together

- [ ] All tests of `web/`, `panel/` and `scripts/`, the looks at every size, a review of the whole branch, this file's status line.
