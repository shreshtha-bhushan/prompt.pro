# Panel redesign: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** approved 2026-12-27; the user asked for it to be built without another review.

**Goal:** the two panels in the extension look and work as the approved prototype.

**Architecture:** the same three files as today. `context-picker.js` and `save-selection.js` each keep one fixed template and only change what differs, so that switches can move and a press is never lost to a redraw. Messages to the service worker, stored data and the inserted text stay as they are.

**Tech Stack:** plain JavaScript and CSS in a Manifest V3 extension; Playwright scripts for tests; Next.js for the Library names.

**Spec:** [design](../specs/2026-12-27-panel-redesign-design.md)

## Global Constraints

- Nothing about storage, accounts, plan limits or `formatAttachment()` changes. No migration.
- Unsaved blocks never reach another account. A save or an Undo is for the account that was there when it began.
- No text, title, project or link in analytics.
- All user text goes in with `textContent`.
- Copy: exactly as in the design. Names: "General", never "All projects" or "No project".
- No motion with reduced motion. Focus is always visible, and never lost to the page.

## Review Focus

1. The message is sent, or another chat opens: ✓ is + again, and a press on it never deletes what the user typed.
2. A key held down on "Save to …" does not press Undo.
3. The account changes while "Saved | Undo" shows: Undo goes away.
4. One press at the plan's limit or offline: the form opens, the text is not lost, and a second try can't save twice.
5. A window of 400 × 320 pixels: both panels stay inside it and their button can be reached.

### Task 1: Capsule and Context panel

**Files:** `content/context-picker.js`, `content/main.js` (getPicker), `styles/injected.css`; test `scripts/test-context-picker.js`

**Interfaces:** `create()` also takes `getBox()` (the message box's rectangle, as `start()` in save-selection has) and returns `element` (the capsule) in place of `button`. `.promptpro-picker-btn` opens the panel, `.promptpro-picker-add` is the right part. Keys in the panel: `projects`, `library`, a note's id, `attach`, `remove`, `start` (empty states), `back`, `project:<id>` and `project:` for General.

- [x] Change the tests to the new names and wording; add: + adds, turns to ✓ and removes; ✓ becomes + when the message is cleared and when the context is edited; + with nothing on opens the panel; counts on the Projects page; Escape goes back, then closes; the panel is above the message box and inside a 400 × 320 window; a switch keeps its element when drawn again.
- [x] Run them, see them fail, build, see them pass.
- [x] Commit.

### Task 2: One-press save, Undo and the form

**Files:** `content/save-selection.js`, `styles/injected.css`; test `scripts/test-save-selection.js`

**Interfaces:** uses `CONTEXT_DELETE_BLOCK { id }`, `GET_DATABASE` and `DELETE_LIBRARY_ENTRIES { ids, forAccount }`. Keys: `now` (one press), `open` (⋯), `undo`; in the form `cancel` (✕), `context`, `prompt`, `title`, `text`, `project`, `active`, `save`, `upgrade`.

- [x] Change the tests; add one for each of Review Focus 2–5, Undo of a note and of a prompt, a failed Undo, and a double click on one-press save.
- [x] Run them, see them fail, build, see them pass.
- [x] Commit.

### Task 3: "General" everywhere

**Files:** `popup/popup.js`, `web/src/app/dashboard/library/library-client.tsx`, `web/src/app/dashboard/library/project-controls.tsx`, comments that quote the old name; test `scripts/test-popup-context.js`

- [x] Change the test, see it fail, rename, see it pass. Web type check and tests.
- [x] Commit.

### Task 4: Check the whole

- [x] All `scripts/test-*.js`, web tests, type check and build.
- [x] Pictures of every state, light and dark, wide and narrow; the real sites (not Claude: its site needs a sign-in).
- [x] Review of the whole diff; fix what it finds.
