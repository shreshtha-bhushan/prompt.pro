# Project Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** approved by Shreshtha on 26 December 2026. Building on `feat/project-picker`.

**Goal:** Let someone save context once per client and attach it to a message in ChatGPT, Claude, Gemini or Perplexity.

**Architecture:** A `projects` table and a `project_id` on `snippets`, served by a new `/api/extension/context` route. The service worker becomes the only writer of the device copy; the popup and the page send it messages. The in-page picker is a separate file that `content/main.js` calls.

**Tech Stack:** Supabase Postgres, Next.js route handlers, zod, Manifest V3 extension in plain JavaScript. Tests: `node --test` with PGlite, `vm`-based scripts, and `playwright-core` with real Chrome.

**Spec:** `docs/superpowers/specs/2026-12-26-project-picker-design.md` (approved 26 December 2026). Read it with this plan.

## Global Constraints

- Every server query filters by `user_id`. The admin client bypasses row-level security.
- A failed read returns 503, never an empty list.
- Never send project names, block titles or content to analytics.
- Titles: 200 characters. Content: 20,000. Project names: 1 to 60 after trimming, unique per account ignoring capitals.
- Upgrade limits stay: 10 blocks, 4,000 characters each, 12,000 in total.
- The product says "project". Copy strings come from spec section 2, word for word.
- Never write a PromptPro web address in new code. Use `PROD_API_BASE` / `safeApiBase` in the service worker and `getActiveApiBase()` in the popup. This keeps the build independent of `auth/extension-domain`.
- `/api/extension/sync` keeps working unchanged for old extension versions.
- Running the migration on the live database, deploying, and publishing the extension each need Shreshtha's go-ahead.

## Review Focus

Each line has a test in the task named.

1. The site's editor turns `---` or `- ` into formatting, so attached text no longer matches: it must count as edited, never be deleted or doubled (Task 6).
2. An account has more than 1,000 blocks: Supabase silently returns 1,000, and nothing on the device may be removed (Task 2).
3. Someone signs out on the dashboard and another person signs in: no block, name or tick of the first account is shown or uploaded (Task 4).
4. A tick changes while a refresh is on its way: the tick survives (Task 4).
5. Attached context plus the prompt is longer than Upgrade's 10,000-character limit: only the user's own text counts (Task 6).

## Before Task 1

- [ ] `fix/p0-concurrency` is pushed, and its two failing checks are fixed or confirmed outdated: `test-batch1-resilience.js` ("includes requestId in success response body") and `test-batch5-all-residual-risks.js` ("bounds OpenRouter call").
- [ ] `10x/content-script` is finished by its session and merged into `fix/p0-concurrency`.
- [ ] Create `feat/project-picker` from the result, in its own worktree.
- [ ] Commit the `docs` folder there. It is untracked today, so a new worktree would not have it.

`auth/extension-domain` is not needed first. It stays back until the production Clerk keys are live.

## Files

| File | Responsibility |
|---|---|
| `supabase/migrations/20261227090000_projects.sql` (new) | Table, column, rules |
| `web/src/lib/context-store.ts` (new) | Read and change projects and blocks |
| `web/src/app/api/extension/context/route.ts` (new) | Sign-in, limits, status codes |
| `web/src/lib/library-notes.ts` (new) | Library page rules without React |
| `shared/context-rules.js` (new) | Which blocks are in use; attached text |
| `background/service-worker.js` | Only writer of context; refresh |
| `popup/popup.js`, `popup/popup.html` | Context tab |
| `content/context-picker.js` (new) | In-page button and panel |
| `content/main.js` | Places the button; Upgrade; backslash menu |

---

### Task 1: Database

**Files:**
- Create: `supabase/migrations/20261227090000_projects.sql`, `web/src/lib/__tests__/context-db.ts`
- Test: `web/src/lib/__tests__/context-sql.test.ts`

**Interfaces:**
- Produces: `createContextDb(): Promise<PGlite>` and `asUser(db, userId, fn)`, which runs `fn` as role `authenticated` with that user's JWT, then resets the role.

- [ ] **Step 1: Write `context-db.ts`** like `billing-db.ts`. `auth.jwt()` returns `current_setting('request.jwt.claims', true)::jsonb`. The `snippets` stub has `id, user_id, title, content, type, created_at` and the four own-row policies and grants from `20260818130000_rls_hardening.sql`. Then apply the new migration.
- [ ] **Step 2: Write the failing tests**

```ts
it("hides another account's project")            // asUser B: select → 0 rows
it("refuses a project made for someone else")    // asUser B, user_id 'A' → rejects /row-level security/
it("refuses a block pointing at another account's project") // rejects /snippets_project_fk/
it("refuses 'acme co' when 'Acme Co' exists")    // rejects /projects_user_name_idx/
it("refuses a blank or 61-character name")       // rejects /check constraint/
it("refuses a saved prompt in a project")        // type 'snippet' → rejects /snippets_project_context_only/
it("deletes a project's blocks and no others")   // 2 in project, 1 outside → 1 left
```

- [ ] **Step 3: Run:** `cd web && node --test src/lib/__tests__/context-sql.test.ts`. Expected: FAIL, migration file not found.
- [ ] **Step 4: Create the migration** with the SQL from spec section 5, unchanged.
- [ ] **Step 5: Run again.** Expected: 7 pass.
- [ ] **Step 6: Commit:** `feat(db): add projects for context blocks`

### Task 2: Server route

**Files:**
- Create: `web/src/lib/context-store.ts`, `web/src/app/api/extension/context/route.ts`, `web/src/lib/__tests__/pglite-client.ts`
- Modify: `web/src/lib/validations/api.ts`
- Test: `web/src/lib/__tests__/context-store.test.ts`

**Interfaces:**
- Consumes: `createContextDb`.
- Produces:

```ts
type Project = { id: string; name: string; createdAt: string };
type Block = { id: string; title: string; content: string; projectId: string | null; createdAt: string };
type ContextData = { projects: Project[]; blocks: Block[]; complete: boolean };
type ContextCode = "NAME_TAKEN" | "PROJECT_GONE" | "ID_TAKEN";
readContext(client, userId: string): Promise<ContextData>            // throws on any read error
changeContext(client, userId: string, action: ContextAction): Promise<{ ok: true } | { ok: false; code: ContextCode }>
contextActionSchema // zod union on "action": saveProject, deleteProject, saveBlock, deleteBlock
```

- [ ] **Step 1: Write `pglite-client.ts`**, a stand-in for the Supabase client covering only the calls the store makes: `select` (with `count: "exact"`), `insert`, `update`, `delete`, `eq`, `order`, `limit`. It returns `{ data, error, count }` with Postgres `code` and `message` on errors, and takes `maxRows` to imitate Supabase's cap.
- [ ] **Step 2: Write the failing tests**

```ts
it("returns only this account's projects and context blocks, oldest first") // saved prompts excluded
it("is incomplete when the server caps the rows")   // 3 blocks, maxRows 2 → complete === false
it("throws when either read fails")
it("refuses another account's id for all four actions") // A's rows unchanged after B's calls
it("makes one row when the same create is sent twice")
it("reports NAME_TAKEN, PROJECT_GONE and ID_TAKEN")
it("cannot change a saved prompt through a block action") // saveBlock on its id → ID_TAKEN; deleteBlock → still there
it("recreates a block that was deleted elsewhere")
it("rejects an id that is not a UUID, a 201-character title and 20,001 characters") // schema
```

- [ ] **Step 3: Run:** `node --test src/lib/__tests__/context-store.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement `context-store.ts`.** Save: update where `id`, `user_id` (and `type = 'context'` for blocks) match. If no row matched, insert. On `23505` for the primary key, try the update once more, then return `ID_TAKEN`. `23505` naming `projects_user_name_idx` is `NAME_TAKEN`; `23503` is `PROJECT_GONE`. `complete` is true only when the exact counts of both lists equal the rows returned. Don't compare against 1,000.
- [ ] **Step 5: Implement the route**, copying sign-in, CORS, rate limit (`sync`), JSON and validation handling from `sync/route.ts`. A `readContext` error is 503 `CONTEXT_UNAVAILABLE`; `ok: false` is 409 with its code.
- [ ] **Step 6: Run:** the test file, then `npm run typecheck`. Expected: 9 pass, no type errors.
- [ ] **Step 7: Commit:** `feat(api): add the project context route`

### Task 3: Library page

**Files:**
- Create: `web/src/lib/library-notes.ts`
- Modify: `web/src/app/dashboard/library/library-client.tsx`
- Test: `web/src/lib/__tests__/library-notes.test.ts`

**Interfaces:**
- Produces: `isContextNote(note): boolean`, `filterNotes(notes, { category, projectId, query })` where `projectId` is `"all"`, `null` (no project) or an id, and `deleteProjectWarning(name: string, blocks: number): string`.

- [ ] **Step 1: Write the failing tests**

```ts
isContextNote({ type: "snippet", title: "Brand tone stack" }) === false
isContextNote({ type: "context", title: "x" }) === true
deleteProjectWarning("Acme Co", 4) === "Delete Acme Co and its 4 blocks? This can't be undone. Move blocks first to keep them."
deleteProjectWarning("Acme Co", 1) === "Delete Acme Co and its 1 block? This can't be undone. Move it first to keep it."
deleteProjectWarning("Acme Co", 0) === "Delete Acme Co? This can't be undone."
// filterNotes: an id returns only that project's context blocks; "all" also returns saved prompts
```

- [ ] **Step 2: Run, see it fail, implement, run again.** Expected: PASS.
- [ ] **Step 3: Change the page:** project filter, project name on each context block, project field for context blocks only, editing of existing notes, and create, rename and delete for projects. Remove the on/off switch and the three fake context examples; keep the "Senior Review" example. "Clear all" says "including context blocks in every project". Show "Couldn't save. Check your connection and try again." and "You already have a project called X." with the typed text kept.
- [ ] **Step 4: Check in the browser** with a test account on a local database: create, rename, move a block, duplicate name, delete with blocks. Then `npm run typecheck && npm run build`.
- [ ] **Step 5: Commit:** `feat(library): group context blocks into projects`

### Task 4: Service worker owns context

**Files:**
- Modify: `background/service-worker.js`
- Test: `scripts/test-context-sync.js` (new; reuse `boot()` from `test-extension-flows.js` by moving it to `scripts/lib/boot-worker.js`)

**Interfaces:**
- Produces, as `chrome.runtime` messages:

| Message | Payload |
|---|---|
| `GET_CONTEXT` | `{ refresh: "always" or "stale" }`; stale means over 60 seconds old |
| `CONTEXT_SET_PROJECT` | `{ id }` or `{ id: null }`, plus `site` |
| `CONTEXT_SET_ACTIVE` | `{ id, active }` |
| `CONTEXT_SAVE_PROJECT` | `{ id?, name }` |
| `CONTEXT_DELETE_PROJECT` | `{ id }` |
| `CONTEXT_SAVE_BLOCK` | `{ id?, title, content, projectId }` |
| `CONTEXT_DELETE_BLOCK` | `{ id }` |
| `CONTEXT_FLUSH` | none; uploads pending blocks |
| `CONTEXT_CLEAR` | none; used by sign-out |
| `SAVE_HISTORY_LIBRARY` | `{ history, library }`; never touches context |

  Each answers `{ ok: true, state }` or `{ ok: false, code, message }`. Codes: the three server codes, `SIGNED_OUT`, `OFFLINE`. `state` is `{ projects, currentProjectId, blocks, signedIn, refreshFailed }`; a block is `{ id, title, content, projectId, active, pending? }`.

- Storage: `promptDb.contextBlocks`, `projects`, `currentProjectId`, as in spec section 7.

- [ ] **Step 1: Write the failing tests**

```js
'ticks survive a refresh'
'a failed answer and an incomplete answer remove nothing'
'a block deleted on the dashboard is gone after a complete refresh and is not uploaded again'
'a tick changed while a refresh is on its way is kept'
'two saves at once both survive'
'a save that fails stores nothing and answers OFFLINE'
'a new block starts ticked in a project and unticked outside one; moving it does the same'
'a deleted current project becomes null'
'old ctx_ blocks take the server id and keep their tick; unmatched ones upload once with a UUID'
'untouched example blocks are dropped, not uploaded'
'a block made while signed out uploads after sign-in'
'after a dashboard sign-out, the next account sees and uploads nothing from the first'
'SAVE_HISTORY_LIBRARY with an old copy leaves context blocks alone'
```

- [ ] **Step 2: Run:** `node scripts/test-context-sync.js`. Expected: FAIL.
- [ ] **Step 3: Put every `promptDb` write behind one queue**, `withDb(change)`: read, change, write, one at a time, including history and library. Network calls run outside the queue.
- [ ] **Step 4: Implement `mergeContext(local, server)`** as a pure function:
  - Match a server block by id, else match a local block whose id is not a UUID by title and content. Keep the match's tick. With no match, tick it only if it has a project.
  - Keep local blocks marked `pending`. Non-UUID blocks with no match get `crypto.randomUUID()` and `pending: true`, except untouched `ctx_react` and `ctx_tone`, which are dropped.
  - Remove other local blocks missing from the server only when `complete`.
- [ ] **Step 5: Implement refresh:** upload pending blocks, fetch, then merge inside the queue. A counter goes up on every context change; if it moved during the fetch, fetch again instead of merging. Answer `GET_CONTEXT` with the saved copy at once; the update arrives through `storage.onChanged`.
- [ ] **Step 6: Tie context to its account.** Pending blocks carry `ownerId` (null when signed out). A dashboard sign-out removes everything except pending blocks, which stay hidden. They upload if the same account returns and are deleted when a different one signs in.
- [ ] **Step 7: Stop adding example context blocks** to new installs. Keep the old `ADD_`, `DELETE_` and `TOGGLE_CONTEXT_BLOCK` messages for now: the popup uses them until Task 5.
- [ ] **Step 8: Run** the new test and `node scripts/test-extension-flows.js`. Expected: both pass.
- [ ] **Step 9: Commit:** `feat(extension): make the service worker the only owner of context`

### Task 5: Shared rules and the popup

**Files:**
- Create: `shared/context-rules.js`
- Modify: `popup/popup.html`, `popup/popup.js`, `manifest.json` (load the shared file before `content/main.js`)
- Test: `scripts/test-context-rules.js`; extend `scripts/test-extension-flows.js`

**Interfaces:**
- Consumes: Task 4's messages and `state`.
- Produces `globalThis.PromptProContext`:

```js
blocksInUse(blocks, currentProjectId)      // ticked; project's first, then "All projects"; order kept
visibleBlocks(blocks, currentProjectId)    // same, ticked or not
formatAttachment(projectName, blocks)      // string ending "\n\n---\n\n"
splitAttached(text, attachedText)          // { present: boolean, userText: string }
blocksNotInText(blocks, text)              // drops blocks whose full content is in text
```

- [ ] **Step 1: Write the failing tests**

```js
blocksInUse: a ticked block of another project is never returned
formatAttachment('Acme Co', [voice, decisions]) starts 'Context: Acme Co\n\nBrand voice\n'
formatAttachment(null, [aboutMe]) starts 'Context\n\nAbout me\n'
formatAttachment keeps '{{name}}' as written
splitAttached: found when line breaks and spaces differ; userText keeps its own line breaks
splitAttached: one changed letter in the context → present false, userText is the whole text
splitAttached: nothing after the context → present true, userText ''
```

- [ ] **Step 2: Implement.** `splitAttached` compares both texts with all whitespace removed, then walks the original text past the same number of non-space characters. Run: `node scripts/test-context-rules.js`. Expected: PASS.
- [ ] **Step 3: Change the popup's Context tab** to spec section 2: project menu, "New project…", Rename, Delete, then the project's blocks and the "All projects" blocks with the line "Playbooks and notes for any client". Each block can be ticked, edited, moved and deleted. The block limit check stays.
- [ ] **Step 4: Change sync and sign-out.** `runMerge` sends `contextBlocks: []` and saves through `SAVE_HISTORY_LIBRARY`. Sign-out sends `CONTEXT_FLUSH`, shows today's warning if it fails, then `CONTEXT_CLEAR`. Then remove `ADD_`, `DELETE_` and `TOGGLE_CONTEXT_BLOCK` from the service worker.
- [ ] **Step 5: Add tests** to `test-extension-flows.js`: `'the popup merge sends no context blocks'` and `'sign-out asks before discarding blocks that could not upload'`. Run it with `test-popup-redesign.js` and `test-context-sync.js`. Expected: all pass.
- [ ] **Step 6: Commit:** `feat(popup): manage projects in the Context tab`

### Task 6: Button, panel, Attach and Upgrade

**Files:**
- Create: `content/context-picker.js`
- Modify: `content/main.js`, `background/service-worker.js` (`UPGRADE_PROMPT` answer), `styles/injected.css`, `manifest.json`
- Test: `scripts/test-context-picker.js` (new, real Chrome; share `open()` with `test-preview-clicks.js` through `scripts/lib/open-site.js`, and add Gemini and Perplexity layouts)

**Interfaces:**
- Consumes: `PromptProContext`, Task 4's messages.
- Produces:
  - `globalThis.PromptProPicker.create({ siteId, getInput, panelRoot, openLibrary, toast })` → `{ button, close(), attachment() }`. `attachment()` returns `{ text, blocks }` or `null`.
  - `UPGRADE_PROMPT` answers also carry `contextUsed: string[]`, the titles left after `fitContextBlocks`.

- [ ] **Step 1: Write the failing tests**, each on all four layouts unless noted

```js
'the button is visible, clickable and reads "Acme Co · 3"'
'attaching keeps the text already typed'
'a second attach is not possible; the button reads "Attached"'
'another project gives "Replace", and only the new context remains'
'Upgrade sends only the user text, plus the attached blocks'
'Apply replaces the user text and leaves the context above unchanged'
'an edited context is sent as user text, without blocks still in it'
'an editor that turns --- into a line counts as edited; nothing is deleted or doubled'  // ChatGPT
'12,000 characters of context and a short prompt can still be upgraded'                 // ChatGPT
'the Upgrade panel names exactly contextUsed, and hides the line when empty'            // ChatGPT
'the backslash menu lists only the current project and "All projects"'                  // ChatGPT
'Tab, Space, Enter and Escape work in the panel'                                       // ChatGPT
```

- [ ] **Step 2: Run:** `node scripts/test-context-picker.js`. Expected: FAIL.
- [ ] **Step 3: Implement `replaceStart(input, count, text)`** in `context-picker.js`: replace the first `count` non-space characters of the box with `text`. Attach uses `count = 0`; Replace uses the attached text's count. For a textarea, use `setRangeText`, then the same events as `_setTextarea`. For an editor, walk text nodes to find the end point, select that range, and use `execCommand('insertText')`. Never use `selectAll`, `innerHTML` or `textContent`: they would retype the user's text. If the editor refuses, change nothing and show "Couldn't attach. Copy it from the PromptPro popup instead."
- [ ] **Step 4: Implement the button and panel** from spec section 2, including the empty and error states. The button goes in `.promptpro-container`; the panel goes in the shadow root with `pointer-events: auto`. On a narrow box the button shows the icon and the number.
- [ ] **Step 5: Change Upgrade in `main.js`.** At open: if `splitAttached` finds the attachment, `STATE.originalText` is `userText` and the blocks sent are the ones attached. Otherwise send `blocksNotInText(blocksInUse(...), text)`. Apply writes after the attachment with the same range method. Refresh the preview when `projects`, `currentProjectId` or the blocks in use change.
- [ ] **Step 6: Show what was used:** "Using Acme Co: Brand voice, Decisions so far", from `contextUsed`. With no project: "Using: About me".
- [ ] **Step 7: Run** the new test together with `test-button-placement.js`, `test-preview-clicks.js`, `test-live-query.js` and `test-extension-flows.js`. Expected: all pass.
- [ ] **Step 8: Commit:** `feat(extension): attach a project's context from the message box`

### Task 7: Privacy, events and release checks

**Files:**
- Modify: `docs/legal/privacy-policy.md`, `web/src/app/privacy/page.tsx`, `background/service-worker.js`
- Test: `scripts/test-context-sync.js`

- [ ] **Step 1: Write the failing test** `'context events carry no names, titles or text'`: with project "SECRETNAME" and block text "SECRETTEXT", create, select and attach; no analytics request contains either.
- [ ] **Step 2: Add the events** through `swTrack`: `project_created {}`, `project_selected { site }`, `context_attached { site, blocks, characters }`. `site` is `"popup"` when chosen there. Run the test. Expected: PASS.
- [ ] **Step 3: Update both privacy texts:** project names are stored in the account; attached context goes to the AI site when the message is sent.
- [ ] **Step 4: Run everything:** all `scripts/test-*.js` in parallel, and `cd web && npm test && npm run typecheck && npm run build`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat: privacy text and events for projects`
- [ ] **Step 6: By hand on the four live sites**, with a test account: attach, replace, Upgrade, Apply, and attach with a file already in the message. Look for `---` being turned into a line.
- [ ] **Step 7: The spec's "Done when" check:** create a project on the dashboard, attach it in ChatGPT, attach it in Claude, sign out and in, and find it still there.

**Release order:** migration, then web, then the extension. Stop and ask Shreshtha before each.

## Decisions made while planning

The spec left these open. They are worth a look during review:

1. **Dashboard sign-out with unsaved blocks.** No warning can be shown there. The blocks stay hidden on the device and upload if the same account returns. They are deleted if a different account signs in.
2. **Upgrade with attached context uses the blocks that were attached**, even if ticks changed since.
3. **The untouched example blocks** ("React Stack", "Brand Tone") are dropped from existing installs unless they were already saved to the account.
