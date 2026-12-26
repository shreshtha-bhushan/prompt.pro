# Save to Project Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** approved by Shreshtha on 26 December 2026, to be built with superpowers:subagent-driven-development (a new agent per task, each reviewed by another). Built on the reviewed picker branch, before that is merged.

**Goal:** Let someone select text in ChatGPT, Claude, Gemini or Grok and save it to a project as context, or to their library as a prompt.

**Architecture:** Two nullable columns on `snippets` record where a block came from. The existing `CONTEXT_SAVE_BLOCK` message gains an optional source and tick. A new content script shows a button by the selection and a form in the existing shadow root.

**Tech Stack:** Supabase Postgres, Next.js route handlers, zod, Manifest V3 extension in plain JavaScript. Tests: `node --test` with PGlite, `vm`-based scripts, and `playwright-core` with real Chrome.

**Spec:** `docs/superpowers/specs/2026-12-26-save-to-project-design.md`. Read it with this plan.

## Global Constraints

- Nothing leaves the page before the user clicks Save.
- Every server query filters by `user_id`. The admin client bypasses row-level security.
- Titles: 200 characters. Content: 20,000. Upgrade uses the first 4,000 of a block.
- Sites are `chatgpt`, `claude`, `gemini`, `grok` (Grok replaced Perplexity on 27 December 2026). Links are `https`, on those sites, at most 500 characters, without `?` or `#`.
- Never send text, titles, project names or links to analytics.
- The product says "project". Copy strings come from spec section 2, word for word.
- No new browser permission. No whole-chat capture, no AI, no other resource types.
- The live migration, each deploy and the extension release each need Shreshtha's go-ahead.

## Review Focus

Each line has a test in the task named.

1. The answer to a save is lost and the user clicks Save again: one block, not two (Task 2).
2. The AI site sends every key press to its own message box: typing in the form must stay in the form (Task 3).
3. The chosen project is deleted elsewhere before Save: the text stays and nothing goes to "All projects" (Task 3).
4. The account changes while the form is open or a save is out: the text is not stored in the new account (Tasks 2 and 3).
5. The site redraws the chat while the form is open, for example as a reply streams in: the form keeps the captured text (Task 3).

## Before Task 1

- [x] The project picker is reviewed (`98c9ac1`). It is not merged: this branch starts from it, as Shreshtha asked, and merges after it. This plan uses its `scripts/lib/open-site.js` and `PromptProPicker`, which are in its Task 6.
- [x] Four bugs found in the picker are fixed on its branch (`7819053`): a resent save reaching the wrong account, a block left ticked when its project is deleted, copies after a retry, and missing plan limits.
- [x] Create `feat/save-to-project` from the result, in its own worktree, and commit the design, this plan and `docs/research/roadmap-later.md` there.

## Files

| File | Responsibility |
|---|---|
| `supabase/migrations/20261228090000_snippet_source.sql` (new) | Source columns and their rules |
| `web/src/lib/validations/api.ts`, `web/src/lib/context-store.ts` | Accept, store and return the source |
| `web/src/lib/library-notes.ts`, `web/src/app/dashboard/library/library-client.tsx` | "From ChatGPT, 26 Dec" |
| `background/service-worker.js` | Carry the source and the tick |
| `shared/save-rules.js` (new) | Title, chat link and limit rules, without the page |
| `content/save-selection.js` (new) | Button and form |
| `content/main.js`, `styles/injected.css`, `manifest.json` | Start it, style it, load it |
| `docs/legal/privacy-policy.md`, `web/src/app/privacy/page.tsx` | What is stored |

---

### Task 1: Source in the database, server and Library

**Files:**
- Create: `supabase/migrations/20261228090000_snippet_source.sql`
- Modify: `web/src/lib/validations/api.ts`, `web/src/lib/context-store.ts`, `web/src/lib/library-notes.ts`, `web/src/app/dashboard/library/library-client.tsx`, `web/src/lib/__tests__/context-db.ts` (run the new migration after the projects one)
- Test: `context-sql.test.ts`, `context-store.test.ts`, `library-notes.test.ts` in `web/src/lib/__tests__/`

**Interfaces:**
- Produces:

```ts
type Source = { site: "chatgpt" | "claude" | "gemini" | "grok"; url: string | null };
// contextActionSchema, saveBlock: gains  source?: Source | null
// Block (GET /api/extension/context): gains  source: Source | null
sourceLabel(note: Note): { text: string; href: string | null } | null   // library-notes.ts
// Note gains  source_site?: string | null; source_url?: string | null
```

- [ ] **Step 1: Write the failing tests**

```ts
// context-sql.test.ts, as a signed-in user, the way the dashboard writes
it("accepts a chat link on each of the four sites")
it("refuses javascript:, http:, other sites, chatgpt.com.evil.example, and links with ? or #")
it("refuses a link without a site, and an unknown site")

// context-store.test.ts
it("stores the source on create and returns it")      // { site: "chatgpt", url: "https://chatgpt.com/c/1" }
it("keeps the source when the block is edited without one")
it("keeps the first source when an edit sends another")
it("returns source null for older blocks")
it("schema refuses a link to another site, and accepts url null")

// library-notes.test.ts, created_at 2026-12-26T10:00:00Z
sourceLabel({ source_site: "chatgpt", source_url: "https://chatgpt.com/c/1", ... })
  // → { text: "From ChatGPT, 26 Dec", href: "https://chatgpt.com/c/1" }
sourceLabel({ source_site: "claude", source_url: null, ... })   // → { text: "From Claude, 26 Dec", href: null }
sourceLabel({ ... })                                            // no source → null
```

- [ ] **Step 2: Run:** `cd web && npm test`. Expected: the new tests fail.
- [ ] **Step 3: Write the migration.** It only adds, so it is safe with the live extension and dashboard:

```sql
alter table public.snippets
  add column source_site text,
  add column source_url text,
  add constraint snippets_source_site_known
    check (source_site in ('chatgpt', 'claude', 'gemini', 'grok')),
  add constraint snippets_source_url_safe check (
    source_url is null or (
      source_site is not null
      and char_length(source_url) <= 500
      and source_url ~ '^https://(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|grok\.com)/[^?#[:space:]]*$'
    )
  );
```

- [ ] **Step 4: Implement the server part.** The schema uses the same pattern as the migration. `changeContext` writes the source in its `insert` only, never in an update.
- [ ] **Step 5: Show it in the Library.** Add `sourceLabel` under a context block's text. With an `href` it is a link with `target="_blank" rel="noopener noreferrer"`.
- [ ] **Step 6: Run:** `cd web && npm test && npm run typecheck`. Expected: all pass.
- [ ] **Step 7: Commit:** `feat(context): remember which chat a block came from`

### Task 2: Service worker

**Files:**
- Modify: `background/service-worker.js` (`saveBlockAction`, `ContextStore.saveBlock`), `scripts/lib/fake-cloud.js` (store the source on create only)
- Test: `scripts/test-context-sync.js`

**Interfaces:**
- Consumes: Task 1's `source`.
- Produces: `CONTEXT_SAVE_BLOCK` takes `{ id?, title, content, projectId, source?, active?, forAccount? }`. A block in `state.blocks` gains `source`. `state` gains `accountId` (`contextMeta.ownerId`, null when signed out). New answer code: `ACCOUNT_CHANGED`.

- [ ] **Step 1: Write the failing tests**

```js
'a saved block carries its source to the server and back'
'editing a block keeps its source'                              // the popup sends no source
'a block saved signed out keeps its source and tick after it uploads'
'active: false saves an unticked block in a project, and it stays unticked after a refresh'
'active: true saves a ticked block in "All projects"'
'without active, the tick follows the project as before'
'saving again after a lost answer leaves one block, with the newer text'
'a save that is out while another account signs in is stored in neither device copy nor the new account'
'a save made for one account is refused with ACCOUNT_CHANGED once another is signed in, or none is'
'Upgrade sends no source'                                       // request body of UPGRADE_PROMPT
```

The lost answer, the save that is out, and the Upgrade tests may already pass. Keep them.

- [ ] **Step 2: Run:** `node scripts/test-context-sync.js`. Expected: the source and `active` tests fail.
- [ ] **Step 3: Implement.** The source is `old?.source ?? source ?? null`, and `saveBlockAction` always includes it, so a block that was deleted elsewhere and is saved again keeps it. When `active` is a boolean it decides the tick; otherwise today's rule stays. When `forAccount` is present, compare it with the current owner before the request and refuse if it differs. The popup doesn't send it.
- [ ] **Step 4: Run** it with `node scripts/test-extension-flows.js`. Expected: both pass.
- [ ] **Step 5: Commit:** `feat(extension): keep a block's source and chosen tick`

### Task 3: Button and form

**Files:**
- Create: `shared/save-rules.js`, `content/save-selection.js`
- Modify: `content/main.js` (start it after the picker), `styles/injected.css`, `manifest.json` (load both before `content/main.js`)
- Test: `scripts/test-save-rules.js`, `scripts/test-save-selection.js` (real Chrome, through `scripts/lib/open-site.js`)

**Interfaces:**
- Consumes: Task 2's message, `GET_CONTEXT { refresh: 'stale' }`, `SAVE_LIBRARY_ENTRY { title, text, tags: [] }`, `GET_DATABASE`, `GET_ENTITLEMENT_CACHE`.
- Produces:

```js
globalThis.PromptProSaveRules = {
  suggestTitle(text),                 // first non-empty line, trimmed, at most 60 characters
  chatUrl(siteId, href),              // origin + path for a specific chat, else null
  isLimitReached(limits, kind, count) // kind: 'contextBlocks' | 'savedPrompts'; "unlimited" → false
}
globalThis.PromptProSaveSelection.start({ siteId, getInput, panelRoot, toast, isDark })  // → { close() }; once per page, like getPicker()
```

- [ ] **Step 1: Write the failing rule tests**

```js
chatUrl('chatgpt', 'https://chatgpt.com/c/abc?model=x#y')        === 'https://chatgpt.com/c/abc'
chatUrl('chatgpt', 'https://chatgpt.com/g/g-p-1/c/abc')          === 'https://chatgpt.com/g/g-p-1/c/abc'
chatUrl('chatgpt', 'https://chatgpt.com/?temporary-chat=true')   === null
chatUrl('claude', 'https://claude.ai/chat/abc')                  === 'https://claude.ai/chat/abc'
chatUrl('claude', 'https://claude.ai/new')                       === null
chatUrl('gemini', 'https://gemini.google.com/u/1/app/abc')       === 'https://gemini.google.com/u/1/app/abc'
chatUrl('gemini', 'https://gemini.google.com/gem/g1/abc')        === 'https://gemini.google.com/gem/g1/abc'
chatUrl('gemini', 'https://gemini.google.com/app')               === null
chatUrl('grok', 'https://grok.com/c/abc?rid=1')                  === 'https://grok.com/c/abc'
chatUrl('grok', 'https://grok.com/')                             === null
chatUrl('grok', 'https://grok.com/project/p1?chat=abc')          === null   // its address needs the part after ?
chatUrl('chatgpt', 'https://chatgpt.com/c/' + 'a'.repeat(500))    === null   // over 500 characters, the server refuses it
suggestTitle('\n  Launch is in March.\nNo discounts.')           === 'Launch is in March.'
suggestTitle('x'.repeat(80)).length                              === 60
isLimitReached({ contextBlocks: 5 }, 'contextBlocks', 5)         === true
isLimitReached({ contextBlocks: 'unlimited' }, 'contextBlocks', 900) === false
isLimitReached(undefined, 'contextBlocks', 5)                    === true   // no plan data yet: Free, as in the popup
isLimitReached(undefined, 'savedPrompts', 24)                    === false
```

- [ ] **Step 2: Implement `shared/save-rules.js`.** Run: `node scripts/test-save-rules.js`. Expected: PASS.
- [ ] **Step 3: Write the failing browser tests**, each on every layout in `open-site.js` unless noted (Gemini has two). The test pages hold only a message box, and most open at an address that is not a chat: add a reply with `openSite`'s `change`, and use `history.pushState` to reach a chat address.

```js
'selecting a reply shows the button, and clicking it opens the form with that text'
'no button for the message box, an edit box on the page, our own panels, or 9 characters'
'the button goes when the selection does, and copying still works'
'saving sends the text, title, project, tick, site and chat link, and nothing was sent before Save'
'typing in the form stays there when the page moves every key press to its message box'
'the form keeps its text when the reply it came from is redrawn'                     // ChatGPT
'the checkbox is on for a project, off for "All projects", and stays put once changed' // ChatGPT
'choosing another project sends no CONTEXT_SET_PROJECT'                              // ChatGPT
'Prompt hides project and checkbox, and sends SAVE_LIBRARY_ENTRY'                    // ChatGPT
'OFFLINE keeps the text, and the second try sends the same id'                       // ChatGPT
'PROJECT_GONE keeps the text, clears the project, and Save waits for a new choice'   // ChatGPT
'a double click on Save sends one message'                                           // ChatGPT
'the form closes with a message when the account changes while it is open'            // ChatGPT
'at the limit, the plan message and upgrade link show, and nothing is sent'          // ChatGPT
'4,001 characters shows the Upgrade note; 20,001 disables Save'                      // ChatGPT
'signed out: no project field, and the save still works'                             // ChatGPT
'Tab reaches every field in order; Escape closes and returns focus'                  // ChatGPT
'the button and form stay inside a 400-pixel-wide window'                            // ChatGPT
```

- [ ] **Step 4: Run:** `node scripts/test-save-selection.js`. Expected: FAIL.
- [ ] **Step 5: Implement the button.** Read the selection after `mouseup` and after a `keyup` that follows Shift or Ctrl+A, never on every `selectionchange`; that event only hides the button. Capture the text and link when the button appears. Place it below the end of the selection, because ChatGPT puts its own button above. Its `mousedown` calls `preventDefault()`, so the selection survives. Skip selections that touch `textarea`, `input`, `[contenteditable="true"]` or the PromptPro host.
- [ ] **Step 6: Implement the form** from spec section 2.
  - Create one `crypto.randomUUID()` when the form opens and reuse it for every try.
  - Stop key, input and clipboard events from leaving the form, as the panel in `content/context-picker.js` does. A site that listens on `window` first can still move focus, so take focus back if it leaves during typing.
  - After `PROJECT_GONE`, the project field reads "Choose a project". Never fall back to "All projects".
  - Remember `state.accountId` when the form opens and send it as `forAccount`. A prompt is saved by a different message, so ask `GET_CONTEXT` again and compare first. On a difference, close the form and say "You've switched accounts. Select the text again to save it."
  - Success messages: "Saved to Acme Co", "Saved to All projects", "Saved to your prompts", or signed out, "Saved on this device".
- [ ] **Step 7: Run** the new tests with `test-context-picker.js`, `test-button-placement.js`, `test-preview-clicks.js` and `test-live-query.js`. Expected: all pass.
- [ ] **Step 8: Commit:** `feat(extension): save selected chat text to a project`

### Task 4: Privacy, event and release checks

**Files:**
- Modify: `docs/legal/privacy-policy.md`, `web/src/app/privacy/page.tsx`, `content/save-selection.js`
- Test: `scripts/test-save-selection.js`

- [ ] **Step 1: Write the failing test** `'selection_saved has only site, type and characters'`: with text "SECRETTEXT", title "SECRETTITLE" and project "SECRETNAME", the only `TRACK_EVENT` is `{ site: 'chatgpt', type: 'context', characters: 10 }`, sent after a successful save. A failed save sends none.
- [ ] **Step 2: Send the event** through `TRACK_EVENT`. Run the test. Expected: PASS.
- [ ] **Step 3: Update both privacy texts.** In `privacy-policy.md`, replace the "Other parts of the page" line. On the web page, add it after "Attaching Context to a Message". Update both dates:

> **Text you save from a chat:** when you select text and click Save, we store that text, its title and the date. For context notes we also store the name of the AI site and, when the chat has its own address, a link to it. It stays on your device and, when you're signed in, also syncs to your account, until you delete it. We don't collect any other AI replies or past conversations on those sites.

- [ ] **Step 4: Run everything:** every `scripts/test-*.js`, and `cd web && npm test && npm run typecheck && npm run build`. Expected: all pass.
- [ ] **Step 5: Commit:** `feat: privacy text and event for saved selections`
- [ ] **Step 6: By hand, with a test account,** on each of ChatGPT, Claude, Gemini and Grok: save a decision, attach it on a different site, use Upgrade, and open the original chat from the Library. Include a new chat, a temporary chat and a reply that is still streaming.

**Release order:** migration, then web with the privacy text, then the extension. Stop and ask Shreshtha before each.

## Decisions made while planning

1. A new or temporary chat saves the site without a link, because its address leads nowhere later.
2. Selecting any page text outside an editor shows the button, not only AI replies. Telling replies apart would depend on each site's layout.
3. If the project is deleted while the form is open, the user must choose again. Falling back to "All projects" would offer one client's text everywhere.
4. The source can't be changed after saving, even from another chat.
