# Side panel implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** the design is approved, with eight revisions (28 December 2026). This plan includes them. On 28 December the user chose to have it built in one session, with one independent review at the end.

**Goal:** a side panel beside the chat replaces the popup, and does the whole job: read the message, add notes, upgrade, put it back.

**Architecture:** the service worker becomes the only part that calls the server or writes account data, and it owns everything unfinished: running upgrades and pending deletes, stored before they start and tied to their account. The panel is a React app in `panel/`, built into `panel/dist/`; it reads `chrome.storage` and sends requests. The chat page gets one small plain file, `content/panel-bridge.js`, that reads and changes the message. The toolbar icon opens the popup until the last task, so the branch works at every commit.

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind 4, `motion` 12, `@paper-design/shaders`, Vitest 5 with Testing Library; Playwright scripts for the built panel. Plain JavaScript everywhere else.

**Spec:** [design](../specs/2026-12-27-side-panel-design.md). The [prototype](../specs/2026-12-27-side-panel/prototype.html) (`prototype.html`, `prototype.js`, `parts.js`) is the reference for every look, size, timing and text. Where this plan and the prototype differ, this plan wins.

## Global Constraints

- Chat pages and the service worker stay plain JavaScript with no build step.
- `minimum_chrome_version` is `"116"`. The only new permission is `sidePanel`.
- The panel loads nothing from the network: fonts, the star and the grain image are packaged. No inline scripts (extension rules forbid them).
- The panel never calls `fetch` and never writes `authSession`, `promptDb` or `projects`.
- No change to plans, prices, the rewrite, the web dashboard's screens or the database. No migration. The only changes in `web/` are one read-only answer about a request (Task 3) and one added field in the sync answer (Task 11). The panel works without both, and each release needs the user's approval.
- No text, title, project or link in analytics.
- No library component is used as it comes. Its source goes into `panel/src/ui/`, and it is done when it looks like the prototype side by side at 380 px. The first line of the file names the original and the date it was taken. Only the free, MIT-licensed items are used; their licence notices, and the one for Paper Shaders, go into `panel/public/licenses.txt`, which ships with the extension.
- User text is rendered as text. No `dangerouslySetInnerHTML`.
- Names: "General", "Ultra" for the plan whose code is `max`, "Max" for the mode.
- Costs: Quick 1, Advanced 5, Max 10. Free limit: 5 notes.
- Widths 320 to 480 px. Buttons at least 44 px high, or 32 px inside a row. Text contrast 4.5:1. Reduced motion: no movement. No motion for a change made with the keyboard, except the slider's knob.
- A drawer to choose a project or tone and to read or fill in something; `Menu` for the mode list, "…" and choices inside a drawer; a page to work on something. No native `<select>`.
- Motion: feedback 100–200 ms, spatial 200–320 ms, signature 400–800 ms; one prominent movement at a time. Only the old toggle (300–400 ms), waiting rings and the star differ. No action waits for a movement.
- Every write to the chat goes through `PANEL_WRITE` with the exact text it expects to find. Nothing writes without it, Undo included.
- Everything unfinished is stored with its `owner` before it starts, and `owner` is checked before sending and again before storing an answer.
- The panel does its whole job with the still star: no shader, no graphics card, no sound.
- Before every commit: `node scripts/<file>.js` for each script the task touches. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Nothing is pushed, released or deployed without the user's approval.

## Review Focus

The user's own list is covered by the tests marked **[R]**. These five are not in it and are the most likely to go wrong:

1. A new chat gets its address only after the first message, so the conversation's address changes while an upgrade runs. The panel treats it as another chat and offers Copy, and never guesses. (Task 8)
2. The chat tab was open before the extension was installed or updated, so our code is not in it: the panel says "Reload this page", not "No chat here". (Task 5)
3. A site rewrites our text as it is inserted, for example its line breaks. Undo must compare with what the box holds after writing, or it would always ask. (Task 4)
4. The same prompt text is in History twice, and one is deleted: the server deletes by text, so both go. The panel hides both, and Undo brings both back. (Task 2)
5. The computer sleeps during an upgrade, and the result is no longer on the server: the panel says so and shows the true balance. (Task 3)

## Files

| File | Responsibility |
|---|---|
| `background/account-sync.js` (new) | Merge, save, delete, clear and sign-out, moved out of `popup.js`; pending deletes |
| `background/upgrades.js` (new) | Running upgrades: start, leave, finish, recover |
| `background/sign-in.js` (new) | A sign-in in progress: waiting, cancelled, too late |
| `web/src/app/api/upgrade/route.ts` | `GET`: what became of a request |
| `background/service-worker.js` | Loads the three files above; basic rewrite; opens the panel from the icon |
| `content/panel-bridge.js` (new) | The panel's hands in the chat page |
| `shared/prompt-variables.js` (new) | `{{blanks}}`, moved out of `main.js` |
| `panel/src/lib/` | `chrome.ts` (messages), `store.ts` (stored data), `chat.ts` (the open tab), `diff.ts`, `format.ts`, `fits.ts` (note limits), `sound.ts` |
| `panel/src/ui/` | Shared parts: `Sheet`, `Toast`, `Switch`, `Segments`, `NavBar`, `Row`, `Star`, `icons` (Task 5), the parts you touch (Task 6), and the decoration (Task 12) |
| `panel/src/screens/` | One file each: `Home`, `Upgrade`, `History`, `Library`, `Context`, `Profile`, `Plans`, `Welcome` |
| `panel/src/App.tsx` | Tabs, pages on top, keyboard |

---

### Task 1: A project uses only its own notes

**Files:** modify `shared/context-rules.js`, `content/context-picker.js:461`, `popup/popup.js:1609`; tests `scripts/test-context-rules.js`, `test-context-picker.js`, `test-popup-context.js`

**Interfaces:** Produces `visibleBlocks(blocks, projectId)`: with a project, only that project's blocks; without one, only blocks with no project. `blocksInUse` follows it. Signatures do not change.

- [ ] **Step 1:** Change the tests:

```js
assert(!titles(visibleBlocks(all, 'acme')).includes('Newsletter playbook'));
assert.deepStrictEqual(titles(visibleBlocks(all, null)), ['Newsletter playbook', 'About me']);
```

  In the picker and popup tests, General shows its number of notes instead of "Used with every project", and a project shows no General group.
- [ ] **Step 2:** Run the three scripts. Expected: these cases fail.
- [ ] **Step 3:** Change the rule, the comment at the top of the file and the two texts. The backslash menu (`main.js:3579`) follows without a change.
- [ ] **Step 4:** Run the three scripts and `test-context-sync.js`. Expected: all pass.
- [ ] **Step 5:** Commit `feat(context): a project uses only its own notes`.

### Task 2: The service worker owns the account's data

**Files:** create `background/account-sync.js`; modify `background/service-worker.js`, `scripts/lib/boot-worker.js`; test `scripts/test-extension-flows.js`

**Interfaces:** Produces these messages. All answer `{ ok: true }` or `{ ok: false, code }`. `forAccount` is the user id, or `null` when signed out.

| Message | Payload | Codes |
|---|---|---|
| `SYNC_ACCOUNT` | none | `OFFLINE`, `SIGNED_OUT` |
| `SAVE_PROMPT` | `{ title, text, tags?, forAccount }` | `ACCOUNT_CHANGED` |
| `DELETE_LATER` | `{ kind: 'prompt' \| 'upgrade' \| 'note', items: { id, title?, text }[], forAccount }` → `{ ok, key }` | `ACCOUNT_CHANGED` |
| `UNDO_DELETE` | `{ key, forAccount }` | `TOO_LATE`, `ACCOUNT_CHANGED` |
| `CLEAR_ALL_HISTORY` | `{ forAccount }` | `OFFLINE`, `ACCOUNT_CHANGED` |
| `SIGN_OUT` | `{ discard: boolean }` | `UNSAVED` |

  Also produces the storage key `pendingDeletes: { key, owner: string | null, kind, items, dueAt: number, tries: number, state: 'waiting' | 'sending' | 'refused' }[]`, `resumeDeletes(): Promise<void>`, and the storage key `syncStatus: { state: 'synced' | 'syncing' | 'error' | 'offline', at: number }`, and `UPGRADE_PROMPT` with `basic: true`.

- [ ] **Step 1:** Make `boot-worker.js` run the worker in a `vm.createContext` context with an `importScripts` that runs files from `background/` in that same context.
- [ ] **Step 2:** Move the cases of `bootPopup` and `bootMerge` in `test-extension-flows.js` to the worker's messages. Keep every case; the tests of the live popup's own copy stay until Task 14. Add:
  - `SYNC_ACCOUNT` sent twice at once makes one merge.
  - A delete during a merge waits for it, and the item does not come back. A merge never brings back an item in `pendingDeletes`.
  - `DELETE_LATER` stores the delete before it answers, and sends it 7 seconds later. `UNDO_DELETE` before that sends nothing; after it, `TOO_LATE`.
  - **[R]** The worker stops after `DELETE_LATER` and starts again: the delete is sent once, with no panel open. If `dueAt` is still ahead, it waits until then.
  - Without a connection the delete stays, hidden, and goes out at the next start, sync or `online`. A refused one becomes `refused` and the item shows again.
  - **[R]** Account B signs in while A's delete waits: B's token is never used for it, B never sees it, and B's own item with the same text stays. A signs in again: it is sent. After 30 days it is dropped.
  - Two history items with the same text are one delete, as on the server.
  - `CLEAR_ALL_HISTORY` offline answers `OFFLINE` and removes nothing on the device.
  - `SIGN_OUT` first sends what is pending. With unsent items, pending deletes or a running upgrade it then answers `UNSAVED` and keeps everything; with `discard: true` it clears.
  - Every message above with another account's `forAccount` answers `ACCOUNT_CHANGED` and sends nothing to the server.
  - An answer to `UPGRADE_PROMPT` or `REFRESH_ENTITLEMENT` that arrives after the account changed writes no balance and no `authExpired`. Today it does.
  - `UPGRADE_PROMPT` with `basic: true` makes no server call and answers `isLlmApi: false`, signed in or out.
  - The same text in Quick and then in Max makes two server calls. Today the second gets Quick's answer, because `upgradeCacheKey` leaves out the mode.
  - After a rewrite that fell back because of the connection, the next try calls the server again. Today the fallback is remembered.
- [ ] **Step 3:** Run it. Expected: the new cases fail with no answer.
- [ ] **Step 4:** Move the logic of `popup.js:333–700` into `account-sync.js`, loaded with `importScripts('account-sync.js')`. Read the session and data from storage at each step in place of the popup's variables. Use the worker's own `resolveFreshToken` and `getNewToken`. Leave `popup.js` as it is. `resumeDeletes` runs each time the worker starts, on `runtime.onStartup` and after each sync; a delete that is due uses `setTimeout` meanwhile. No `alarms` permission. Give `entitlementSnapshot` an `owner`, and write a balance only when that owner is still signed in, in the old upgrade code too. Add `mode` and `basic` to `upgradeCacheKey`, and store only answers with `isLlmApi: true` or `basic`.
- [ ] **Step 5:** Run `test-extension-flows.js`, `test-context-sync.js`, `test-api-origin.js` and `test-batch0-security.js`. Expected: all pass.
- [ ] **Step 6:** Commit `feat(worker): sync, delete and sign out from the service worker`.

### Task 3: Upgrades that survive

**Files:** create `background/upgrades.js`; modify `background/service-worker.js`, `web/src/app/api/upgrade/route.ts`, `web/src/lib/upgrade-deps.ts`; tests `scripts/test-panel-upgrades.js`, `web/src/lib/__tests__/upgrade-status.test.ts`

**Interfaces:** Consumes Task 2's owner checks. Produces the storage key `upgrades: Upgrade[]` and three messages.

```ts
type Upgrade = {
  id: string;                    // also the X-Request-Id
  owner: string | null;          // null: made signed out
  tabId: number; url: string;    // origin + path of the conversation
  siteId: string; projectId: string | null; projectName: string;
  blocks: { title: string; content: string }[];
  text: string; strategy: string; tone: string | null; mode: 'quick' | 'advanced' | 'max';
  body: object;                  // exactly what is sent, so sending it again gives the same request
  basic: boolean; cost: 0 | 1 | 5 | 10;
  state: 'ready' | 'sent' | 'done' | 'failed' | 'lost';
  left: boolean; startedAt: number;
  result?: { rewritten: string; score: { before: number; after: number }; contextUsed: string[] };
  error?: { code: string; message: string };
};
```

| Message | Payload | Answer |
|---|---|---|
| `START_UPGRADE` | everything the panel chose, and `forAccount` | `{ ok: true, id }`, or `ACCOUNT_CHANGED`, `EMPTY`, `TOO_LONG` |
| `LEAVE_UPGRADE` | `{ id, forAccount }` | `{ ok: true, sent: boolean, cost }` |
| `CLOSE_UPGRADE` | `{ id, forAccount }` | `{ ok: true }`; removes a finished one that has been seen |

  `GET /api/upgrade?requestId=…` answers `{ state: 'running' | 'done' | 'unknown', result?, creditsBalance }` for the signed-in user's own request, from `credit_reservations`. It never reserves, charges or refunds. A `done` whose result has been cleared has no `result`. No migration.

- [ ] **Step 1:** Write the tests, with a server stand-in that keeps results by request ID as `reserve_credits` does:
  - The entry is stored as `ready` before the request is made and `sent` just before `fetch`.
  - **[R]** Changing project, notes, strategy, tone or mode after the start changes neither the request nor the stored entry.
  - **[R]** Left before sending: no request, entry gone, `sent: false`. Left after: `sent: true` with cost 1, 5 or 10 for its mode; the result goes to History with `forAccount`, the entry goes, and no message is sent to the tab.
  - **[R]** Account B signs in while A's upgrade runs: the result waits with owner A, B's History and balance do not change, and `GET_DATABASE` for B does not contain it. A signs in again: it goes to A's History once.
  - Starting the same request again while it runs returns the same `id` and clears `left`; one charge. A different one starts beside it.
  - **[R]** The worker stops while `sent` and starts again: `GET` is asked. `done` → finished without a second charge; `running` → asked again every 2 seconds, for at most 60; `unknown` → sent again if the user is still waiting, else `lost`.
  - With an older server, which answers `GET` with 405: sent again under the same ID if the user is still waiting and it is under 10 minutes old, else `lost`.
  - No connection after sending is not a failure yet: it recovers as above. Only an entry that never left `ready` may start over freely.
  - 401: one renewal and the same ID again. If that fails, `failed` with `SIGNED_OUT`, and the text is kept.
  - 402, 403, 413, 429 and 5xx: `failed` with the server's message. None becomes a basic rewrite.
  - After `done`, `failed` and `lost`, the balance is read from `/api/entitlement`. Two upgrades that end in the other order leave the server's last number.
  - The button in the chat behaves as before: `UPGRADE_PROMPT` keeps its tests.
  - Route: another user's request ID gives `unknown`; no sign-in gives 401; a bad ID gives 400; it uses the `sync` rate limit.
- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3:** Build `upgrades.js` on the request code of `UPGRADE_PROMPT`, moved into one function that takes all choices as arguments and reads none from storage. `resumeUpgrades()` runs when the worker starts. A finished entry that nobody opened becomes a History item after a day, and one that waits for another account goes after 30 days.
- [ ] **Step 4:** Run both, `test-extension-flows.js` and `metered-upgrade.test.ts`. Expected: pass.
- [ ] **Step 5:** Commit `feat(web): say what became of an upgrade`, then `feat(worker): upgrades that survive`. The web change is released only with the user's approval.

### Task 4: The bridge in the chat page

**Files:** create `content/panel-bridge.js`, `shared/prompt-variables.js`; modify `manifest.json` (content scripts), `content/main.js`, `content/context-picker.js`, `scripts/lib/open-site.js` (its script list, and an `onMessage`/`onConnect` that tests can call); test `scripts/test-panel-bridge.js`

**Interfaces:**
- `create()` in the picker also returns `status(): 'add' | 'added' | 'update'`, `attach(): Promise<boolean>`, `detach(): Promise<boolean>`.
- `globalThis.PromptProVariables = { parse(text): { placeholder, name, defaultValue }[], fill(text, values: Record<string, string>): string }`.
- Port `promptpro-panel`, opened by the panel. The page sends `PageState` at once and after each change:

```ts
type PageState = { site: 'chatgpt' | 'claude' | 'gemini' | 'grok'; hasBox: boolean; text: string; score: number; notes: 'add' | 'added' | 'update' };
```

  `text` is the user's own words, without attached notes. `site` is the adapter's `siteId`.
- Messages to the tab: `PANEL_ADD_NOTES`, `PANEL_REMOVE_NOTES` → `{ ok }`. `PANEL_READ` → `{ ok, text, blocks: { title, content }[], url }`. `PANEL_WRITE { text, expected, url }` → `{ ok: true, previous, written }` or `{ ok: false, code: 'CHANGED' | 'MOVED' | 'REFUSED' | 'NO_BOX', now?: string }`. `expected` is required. `written` is what the box holds afterwards, and Undo sends it as its `expected`. With `CHANGED`, `now` is the text in the box, and "Replace anyway" sends that as `expected`. `url` is origin and path.

- [ ] **Step 1:** Write the tests, on all four sites of `open-site.js`:
  - the first `PageState` arrives on connect; typing sends one within 500 ms; clearing the box without an event sends `text: ''`.
  - after the port closes, the page reads nothing any more.
  - `PANEL_ADD_NOTES` then `PANEL_REMOVE_NOTES` leaves the user's text as it was.
  - `PANEL_WRITE` with attached notes changes only the user's words.
  - text different from `expected` → `CHANGED`, and the message is not touched; another chat's `url` → `MOVED`; no `expected` → `CHANGED`.
  - **[R]** write, then type a word, then Undo → `CHANGED` with `now`, and the typed word is still there. Undo with `now` works once; typing again in between gives `CHANGED` again.
  - `written` equals what the box holds on each site, line breaks included, so Undo right after Replace never asks.
  - `PANEL_ADD_NOTES` and `PANEL_REMOVE_NOTES` keep words typed after the last `PageState`.
  - `fill('Write to {{client}} about {{topic:launch}}', { client: 'Acme', topic: 'launch' })` is `'Write to Acme about launch'`.
- [ ] **Step 2:** Run `node scripts/test-panel-bridge.js`. Expected: FAIL, no bridge.
- [ ] **Step 3:** Build it. `main.js` hands the bridge its adapter, `getPicker` and `scorePromptClient` in one `PromptProBridge.start({ ... })` call. While a port is open, compare the message every 400 ms as the picker does, since sites clear it without an event. Compare and start writing in the same turn, with no `await` between them. Writing goes through `picker.replaceUserText` when notes are attached, else `adapter.setPromptText`.
- [ ] **Step 4:** Run the new script, `test-context-picker.js`, `test-preview-clicks.js` and `test-batch4-dom-watchdog.js`. Expected: all pass.
- [ ] **Step 5:** Commit `feat(content): let the panel read and change the message`.

### Task 5: The panel opens, with its shared parts

**Files:** create `panel/package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles.css`, `src/lib/{chrome,store,chat}.ts`, `src/ui/*`, `public/star.png`, `scripts/make-star.mjs`, `src/test/chrome.ts`; modify `manifest.json`, `background/service-worker.js`, `README.md`

**Interfaces:**
- `ask<T>(type: string, payload?: object): Promise<T>`; a closed worker or no answer gives `{ ok: false, code: 'OFFLINE' }`.
- `useStore(): Store` with `account: { id, name, email, picture } | null`, `expired: boolean`, `plan: Entitlement`, `settings`, `mode`, `history`, `library`, `blocks`, `projects`, `project: Project | null`, `sync`, `loading: boolean`. It follows `chrome.storage.onChanged`.
- `useChat(): { state: 'none' | 'reload' | 'ready'; tabId; page: PageState | null; send(type, payload) }`. It follows `tabs.onActivated`, `tabs.onUpdated` and `windows.onFocusChanged` for its own window only.
- `<Sheet title open onClose onBack?>`, which glides to its content's new height, `useToast(): (text: string, undo?: () => void) => void`, `<Switch checked onChange label>`, `<Segments value options onChange>`, `<NavBar tab onTab>`, `<Star place="home" | "upgrade" | "welcome">`, which is a still picture until Task 12.
- `src/test/chrome.ts`: `fakeChrome({ store, page, answers })`, used by every component test.

- [ ] **Step 1:** Set up the package with `npm run build`, `test` and `typecheck`. Vite: `base: './'`, output `dist`, no inline scripts. In `styles.css`, give the colour names that beUI uses (`background`, `border`, `muted-foreground` and the rest) the prototype's values, so that every component taken later starts close to our look. Copy both Geist fonts and `grain.png` from the prototype's folder.
- [ ] **Step 2:** Write the tests:
  - `useChat`: a tab on another site → `none`; a chat tab that refuses the port → `reload`; a tab change closes the old port and ignores its late messages.
  - `Sheet`: opens with focus inside; Escape, ✕ and the veil close it; focus returns to the button that opened it. With `onBack`, a back button shows and Escape still closes the whole sheet.
  - `NavBar`: arrow keys move between tabs; only the chosen tab shows its name.
  - `Switch`: has `role="switch"` and its label; Space changes it.
  - `useStore`: ignores a balance, history or upgrade whose `owner` is not the signed-in account. **[R]** When the account changes, the app starts again from Home with nothing of the first account on screen.
  - **[R]** Two windows with different chats: each panel shows its own window's chat and upgrades; a tab moved to the other window moves with its upgrade.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL.
- [ ] **Step 4:** Build the parts. `Sheet` and `CopyButton` start from beUI's `bottom-sheet` and `copy-button`: keep the dragging (120 px or 600 px/s, 0.02 resistance upward), focus trap and exit handling; drop snap points, translations and the page scroll lock, which the panel does not need; take every colour, size, corner, shadow and timing from the prototype. Take the CSS of the header, bottom bar (54 px high, icons 44 px, chosen 110 px), toggle with its hover sweep, segments and rows from `prototype.html` value for value. `make-star.mjs` runs `toProcessedHeatmap` once in Chrome and writes `star.png`; the same script saves the still picture. The app's root is keyed by the account's id.
- [ ] **Step 5:** Manifest: `sidePanel`, `side_panel.default_path: "panel/dist/index.html"` and `minimum_chrome_version`. Leave `default_popup`. README: run `npm install` and `npm run build` in `panel/` before loading the extension.
- [ ] **Step 6:** Run `npm test`, `npm run typecheck`, `npm run build`. Load the extension in Chrome, right-click its icon and choose **Open side panel**. Expected: the panel opens with four empty tabs.
- [ ] **Step 7:** Commit `feat(panel): side panel with its shared parts`.

### Task 6: The parts you touch

**Files:** create in `panel/src/ui/`: `ModeSlider.tsx`, `Menu.tsx`, `SwipeRow.tsx`, `PullToSync.tsx`, `StateButton.tsx`, `Collapse.tsx`; in `panel/src/lib/`: `fits.ts`; tests beside them

**Interfaces:**
- `<ModeSlider value last onChange onLocked onHint>`: `last` is the highest mode the plan has.
- `<Menu trigger items label>`, with items `{ key, title, note?, icon?, value?, checked?, danger?, onPick }`.
- `<SwipeRow id left? right? onDelete?>`: `left` and `right` are `{ label, icon, danger?, run }`.
- `<PullToSync enabled run>`: `run(): Promise<boolean>`.
- `<StateButton state>`: `'' | 'busy' | 'ok' | 'bad'`. It returns to its first label after 1.5 seconds when `once` is set. `<Collapse open>`.
- `fits(blocks): { title: string; used: number; size: number }[]`, with 10 notes, 4,000 each, 12,000 in all.

| File | Starts from beUI's |
|---|---|
| `ModeSlider` | `range-slider`, `range-slider-fluid` |
| `Menu` | `dropdown-menu` |
| `SwipeRow`, `PullToSync` | `swipeable-list`, `pull-to-refresh` |
| `StateButton` | `button-stateful`, `status-icon` |
| `Collapse` | `collapsible` |

- [ ] **Step 1:** Write the tests:
  - `ModeSlider`: the knob is as high as the track (44 px); a press moves to that stop; a drag lets go to the nearest; a flick goes one stop on; arrow keys, Home and End work; `aria-valuetext` is "Advanced, 5 credits". Past `last`, `onChange` is never called, and letting go calls `onLocked` once. A key past `last` calls `onHint` and moves nothing.
  - `Menu`: focus starts on the checked line; arrows go round; typing finds a line; Escape and a press outside close it and return focus; it stays 8 px inside the panel at 320 px. Inside a drawer it is as wide as its field, Escape closes only the menu, and it sets the form's value.
  - `SwipeRow`: under 39 px it returns; past that it opens to 84 px; past 55% of the width, letting go runs the action; one row is open at a time; going back before letting go does not; the lid's angle and the arrow's length depend only on the distance; a vertical drag scrolls; a swipe never counts as a press; hidden buttons are not in the tab order.
  - The finger may start on a child, such as the row's button or a switch. The child then reports `lostpointercapture` when the row takes over. That must not end the swipe: the prototype had this fault.
  - `PullToSync`: runs only past 64 px and only from the top of the list; a mouse wheel never starts it; `false` shows "Couldn't sync".
  - `StateButton`: a second press while busy does nothing; busy shows only after 150 ms.
  - `fits`: a note of 5,255 characters gives `used: 4000`; the three limits equal `CONTEXT_MAX_*` in `background/service-worker.js`, read from that file.
  - With reduced motion, none of them starts an animation.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Build them: take each source with beUI's `get_component`, keep the behaviour, and take the numbers and the look from `parts.js` and the CSS under "the moving parts" in `prototype.html`. Add beUI's notice to `licenses.txt`.
- [ ] **Step 4:** Run `npm test`, `npm run typecheck`, and compare each part with the prototype at 380 px. Expected: pass, and no visible difference.
- [ ] **Step 5:** Commit `feat(panel): slider, menus, swiping and buttons`.

### Task 7: Home and Context

**Files:** create `panel/src/screens/Home.tsx`, `Context.tsx`, `ProjectSheet.tsx`, `ToneSheet.tsx`, `NoteSheet.tsx`, `src/lib/format.ts`, with tests beside them

**Interfaces:** Consumes Task 5's hooks and the worker's `CONTEXT_*` messages. Produces `<ProjectSheet>` (choose, add, rename, delete), `upgradeCost(store, online): { kind: 'ai' | 'basic' | 'none'; credits: number; label: string }`.

- [ ] **Step 1:** Write the tests. `upgradeCost`:

| Case | kind | label |
|---|---|---|
| Quick, 342 credits | `ai` | `1 credit` |
| Max on Ultra | `ai` | `10 credits` |
| Signed out, or AI optimization off | `basic` | `Free, on this device` |
| Session ended | `none` | "Sign in to upgrade", and "Use the basic rewrite" |
| Offline | `basic` | `Free, on this device` |
| Credits below the cost | `none` | as in the prototype: "Use the basic rewrite" and the date credits return |

  Hero: full (204 px) on opening; compact (120 px) under 720 px of panel height, and on coming back to Home from another tab or page while there is a message. **Nothing the user or the chat does changes its height while Home is on screen**; only the panel's own height does. Upgrade is in view without scrolling at 320 × 560.

  Screens: each state in the design's table; **+** turns to a tick only when the page answers `added`; a locked mode, from the slider or from the list, opens the sheet with its plan and cost and does not become the mode; the sixth note on Free opens "All 5 notes are used" before the form; the preview shows exactly `formatAttachment(...)`, with the meter from `fits`; a note over 4,000 characters shows the warning; swiping a note left deletes it, with Undo; a project never lists a General note; a note with a `source` shows "Saved from ChatGPT, 26 Dec" and opens that chat; strategy and tone are saved for this site when `siteMemory` is on, as `main.js:1918–1934` does.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Build both screens from the prototype. `navigator.onLine` with its events gives `online`. The mode uses `<ModeSlider>` and `<Menu>`; tone and projects are drawers, whose tick moves before they close; "…" uses `<Menu>`; saving a note uses `<StateButton>`; the note's project is a `<Menu>` in its drawer.
- [ ] **Step 4:** Run `npm test` and `npm run typecheck`. Expected: pass.
- [ ] **Step 5:** Commit `feat(panel): Home and Context`.

### Task 8: The Upgrade screen

**Files:** create `panel/src/screens/Upgrade.tsx`, `src/lib/diff.ts`, with tests beside them

**Interfaces:** Consumes `PANEL_READ`, `PANEL_WRITE`, Task 3's messages and `upgrades`, `upgradeCost`. Produces `writeToChat({ tabId, url, text, expected }): Promise<{ ok, undo? } | { ok: false, code, now? }>`, which Insert, Use an example and every Undo use as well. Produces `changes(before: string, after: string): { kind: 'same' | 'added' | 'removed'; text: string }[]`, and `<Result item={HistoryItem}>`, which History opens too.

- [ ] **Step 1:** Write the tests:
  - `changes`: joining `same` and `added` gives `after`, joining `same` and `removed` gives `before`, comparing words and not spaces; 1,500 words take under 300 ms.
  - Upgrade reads the message again, so what is sent is what is in the box now. The screen follows the stored `Upgrade`, not a promise.
  - **[R]** Back while waiting sends `LEAVE_UPGRADE`. Sent: "Still finishing. This may use 5 credits." with the cost of its own mode, "1 credit" for Quick. Not sent: "Stopped." When it finishes, no screen opens, no sound plays, `PANEL_WRITE` is never sent, and History has it.
  - **[R]** The panel closes while waiting and opens again: the waiting screen, or the result, is there. After leaving first, Home is.
  - **[R]** Changing project, mode, strategy or tone while waiting: the result names its own notes and strategy, and Home keeps the new choice.
  - **[R]** Another account signs in while waiting: Home of the new account, nothing else.
  - `lost`: "We couldn't get this upgrade back", with the balance from the server and Try again.
  - Errors 402, 403, 413, 429 and signed out show the worker's `message` and one next step, and for 5xx Try again and Use the basic rewrite; none turns into a basic rewrite by itself.
  - A quick change shows its cost, and sends the current text followed by `\n\n[Refinement Directive: …]`, as the chat does. A failed one keeps the text. It is an `Upgrade` like any other, so leaving it keeps its result in History.
  - **Replace message**: `CHANGED` opens "Your message changed" with "Keep my message" as the main button and "Replace anyway"; `MOVED` says "ChatGPT isn't open here", with "Go to that chat" (that tab, if it still shows that conversation) and "Copy the text"; a closed tab offers only Copy.
  - **[R]** Undo writes `previous` back with `expected: written`. After an edit it asks: "Undo would remove what you wrote since." After a change of conversation it changes nothing.
  - The message is replaced at once. The button says "Replaced", and then the page goes back.
  - Text with `{{blanks}}` asks for them before replacing.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Build it from the prototype: still star while waiting, then score, the three views, editable text, quick changes, notes used, Replace, copy and save. Directives:
  - Shorter: "Make this prompt shorter. Keep every requirement."
  - Step by step: "Ask for the answer as numbered steps."
  - Set a format: "State the output format: sections, length and layout."
  - Expert role: "Open with the expert role the AI should take."
- [ ] **Step 4:** Run `npm test` and `npm run typecheck`. Expected: pass.
- [ ] **Step 5:** Commit `feat(panel): upgrade a message from the panel`.

### Task 9: History and Library

**Files:** create `panel/src/screens/History.tsx`, `Library.tsx`, `FillSheet.tsx`, with tests beside them

**Interfaces:** Consumes `<Result>`, `PromptProVariables`, Task 2's messages. Produces `useDelete(): (kind, items, label) => void`, also used by Context for notes. What is hidden comes from `pendingDeletes`, not from the panel's memory.

- [ ] **Step 1:** Write the tests:
  - Delete sends `DELETE_LATER` at once and the item is hidden in every window; Undo, offered for 6 seconds, sends `UNDO_DELETE`.
  - **[R]** The panel closes and opens again within the 6 seconds: the item is still hidden, and the panel sent nothing on `pagehide`.
  - A `refused` delete shows the item again with "Couldn't delete. Check your connection and try again."
  - Clear history names the count, and "this device and your account" when signed in, or "this device" when not.
  - Search finds words in titles, texts and tags. Groups: Today, Yesterday, Previous 7 days, Previous 30 days, then one for each month.
  - Signed in with 50 upgrades, the list ends with "See older upgrades", which opens the dashboard's history. With fewer, or signed out, it doesn't.
  - Swiping a row left deletes it with Undo, and right puts it in the chat. With no chat open there is no right swipe. Right-click and the Delete key do the same.
  - Pulling the list down sends `SYNC_ACCOUNT`; signed out, it does nothing.
  - Old history items without `originalText` or scores open without an error.
  - At the plan's prompt limit (from `shared/save-rules.js`), a sheet says so before the form opens.
  - Insert asks for blanks with their default values filled in; Copy works with no chat open and Insert is disabled. Insert goes through `writeToChat`, then says "Inserted" and offers the guarded Undo; Copy says "Copied". Both return to their first label.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Build both screens from the prototype.
- [ ] **Step 4:** Run `npm test` and `npm run typecheck`. Expected: pass.
- [ ] **Step 5:** Commit `feat(panel): History and Library`.

### Task 10: Sign-in and first use

A task of its own: it can be built, reviewed and accepted without Tasks 8, 9 and 11.

**Files:** create `background/sign-in.js`, `panel/src/screens/Welcome.tsx`; modify `background/service-worker.js` (sign-in messages; remove the `?token=` reader at the end of the file), `popup/popup.js` (remove `tryExtractTokenFromTab`'s reading of the address), `panel/src/screens/Home.tsx` (the first-use line); tests `scripts/test-sign-in.js`, `Welcome.test.tsx`

**Interfaces:**
- `START_SIGN_IN { windowId, backTo?: tabId }` opens `/dashboard`, as the popup does, and stores `signIn: { state: 'waiting' | 'cancelled' | 'late', tabId, windowId, backTo, startedAt }`. `CANCEL_SIGN_IN`. The key is removed on success.
- Storage key `firstUse: { welcomed: boolean; upgraded: boolean }`. Someone updating from an older version, signed in or with `skipLogin`, counts as both.
- Consumes `SYNC_CLERK_TOKEN` and `CLEAR_AUTH_SESSION`, unchanged for the website.

- [ ] **Step 1:** Write the acceptance tests. The worker's with `boot-worker.js`, the screens' with `fakeChrome`:

| Case | Expected |
|---|---|
| First installation | Welcome. No request to the server before a choice |
| Returning, signed in; returning with `skipLogin`; updating from the popup version | Home at once, no Welcome |
| Sign in, success | `signIn` gone, Home of that account, "Back to ChatGPT" shows and goes to `backTo`; the website's tab stays open |
| **[R]** Cancel in the panel; the website's tab is closed | Back to the screen before; storage as before `START_SIGN_IN` |
| **[R]** 10 minutes without an answer, also when the worker stopped meanwhile (compare `startedAt`) | "Sign-in took too long", Try again, Use without an account |
| The website signs in after Cancel or after 10 minutes | The account is there, no screen the user is on closes |
| **[R]** The session ends: the token can't be renewed | Items stay, "Sign in to upgrade", basic rewrite as the second choice; signing in again as the same account sends what waited |
| Guest use | Basic rewrite, General notes, saving and History work with no request to the server |
| Guest signs in with 2 notes, 1 prompt and 3 upgrades | All go to that account once; the panel says how many. A second account signing in later gets none of them |
| **[R]** Account B signs in over A | Home of B; none of A's text in the page, in B's stored lists or in any request with B's token; A's pending work waits |
| The website signs out while the panel is open | Home without an account; A's unsent items wait for A |
| A tab opens `https://app.promptpro.one/?token=<another account's token>` | Nothing happens. Today it signs in |
| Skip on the first step | The privacy step, and one press later Home |
| First use, no chat, no message, message | The four sites; "Use an example"; "Press Upgrade" |
| The first upgrade works, AI or basic | `upgraded: true`, the line is gone and stays gone |

- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3:** Build it from the prototype ("First visit", "Sign-in took too long" and "Session ended" in its Show list). Use an example goes through `writeToChat` if Task 8 is done, else `PANEL_WRITE` with `expected: ''`.
- [ ] **Step 4:** Run both, `test-extension-flows.js`, `test-batch0-security.js` and `extension-token.test.ts`. Expected: pass.
- [ ] **Step 5:** Commit `feat(auth): sign-in with cancel, time limit and a first upgrade`.

### Task 11: Profile, Plans and Activity

**Files:** create `panel/src/screens/Profile.tsx`, `Plans.tsx`, `src/ui/Activity.tsx`, with tests beside them; modify `web/src/app/api/extension/sync/route.ts`, `background/account-sync.js`; tests `web/src/lib/__tests__/sync-route.test.ts`, `scripts/test-extension-flows.js`

**Interfaces:** Consumes `SIGN_OUT`, `REFRESH_ENTITLEMENT`, `UPDATE_SETTINGS`, `OPEN_UPGRADE`, `START_SIGN_IN`, storage key `pp_analytics_opt_out`. Produces: `activity: number[]` in the sync answer (the times of the account's upgrades in the last 91 days, in ms, newest first, at most 1,000) and the storage key `activity: { owner: string; times: number[] }`; `<Activity times days onDay>`; the storage key `panelSounds: boolean`, `false` when missing.

- [ ] **Step 1:** Write the tests:
  - Each preference changes the same stored setting as in the popup: `autocompleteEnabled`, `noFluff`, `lowTokenEnabled`, `siteMemory`, `showScoreBadge`, and `pp_analytics_opt_out` (inverted).
  - Sign out: `UNSAVED` opens the warning, and only "Sign out anyway" sends `discard: true`.
  - The route answers with `activity`, and everything else in the answer is as before. When this one query fails, the answer comes without `activity` and the sync still works.
  - Without `activity` for this account there is no calendar; an older server gives that case. With it, days are counted in local time, and arrow keys move between them.
  - A day opens History with only that day. When some of its upgrades are not on the device, it opens the dashboard's history.
  - Sync now says Syncing, then Up to date, or "Couldn't sync. Check your connection and try again."
  - The Sounds switch is off at first and its choice stays after the panel is closed. The sounds come in Task 12.
  - Plans is a sheet. Opened from "Max needs Ultra", Back returns to that sheet.
  - Plans show: Free $0, 50 credits, 25 prompts, 5 notes, 30 days. Plus $10, 500, 250, 50, 90 days. Ultra $25, 2,000, unlimited prompts and notes, 365 days. (Source: `web/src/lib/plans.ts`.)
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Build the screens from the prototype, then expect a pass with `npm run typecheck`, the route's test and `test-extension-flows.js`.
- [ ] **Step 3:** Commit `feat(sync): send the times of recent upgrades`, then `feat(panel): profile, plans and activity`. The web change needs the user's approval to be released. The panel works without it.

### Task 12: The decoration

Everything before this task works without it. Nothing here may change what a control does.

**Files:** create `panel/src/ui/SwapText.tsx`, `Ticker.tsx`, `Reveal.tsx`, `fly.ts`, `stage.ts`, `panel/src/lib/sound.ts`; modify `Star.tsx`, `ModeSlider.tsx` (grain), and the screens that use them; tests beside them

**Interfaces:** `<SwapText>`, `<Ticker value>`, `<Reveal text>`, `flyStar(from: HTMLElement): void`, `sound.play('tick' | 'on' | 'off' | 'done')`, and `stage.run(level: 'signature' | 'spatial', animate: () => Animation): void`: a signature movement waits for a spatial one to end and the other way round; a new press ends what is running.

| Part | Starts from beUI's | Where |
|---|---|---|
| `Ticker` | `number-ticker` | Cost, credits, price and credits a month in Plans |
| `SwapText` | `action-swap-cascade` | Mode title, button labels, all other values in Plans |
| `Reveal` | `text-reveal`, `chromatic-text-reveal` | Greeting, once for each opening; the line of facts while waiting |
| `flyStar` | `send-button` | Replace, Insert in the Library |
| `sound` | `sound-kit` | Switches, slider, finished upgrade |

- [ ] **Step 1:** Write the tests:
  - `Star`: the shader is a chunk of its own, asked for only after the first screen can be used. Missing WebGL, a failed load and a lost graphics context leave the still picture and no error. It stops when hidden, scrolled away, with reduced motion, and on Home after 20 seconds without activity.
  - With `Star`, `flyStar`, `SwapText` and `sound` replaced by nothing, all tests of Tasks 5 to 11 still pass.
  - `stage`: never two at once; Replace runs star, then label, then page; the message is written before any of them.
  - Times: read the computed durations of every element. Nothing but the old toggle, rings and the star is over 320 ms; flight and score are 400 to 800 ms; a label change ends within 200 ms, for 4 letters or 40.
  - `Ticker` and `SwapText`: a screen reader gets the whole value once. Three fast presses end on the last value.
  - `sound`: makes no `AudioContext` while off.
  - With reduced motion, none of them starts an animation. A change made with the keyboard starts none except the slider's knob.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL. Build them with the numbers from `parts.js`, then expect a pass with `npm run typecheck`.
- [ ] **Step 3:** Compare each with the prototype at 380 px. Expected: no visible difference.
- [ ] **Step 4:** Commit `feat(panel): the star, changing numbers and the other decoration`.

### Task 13: The whole panel, tested and measured

**Files:** create `scripts/test-side-panel.js`, `scripts/measure-panel.js`, `docs/superpowers/plans/2026-12-27-side-panel-numbers.md`

- [ ] **Step 1:** Write `test-side-panel.js`: the built panel in real Chrome, connected to the real worker code through `boot-worker.js` and to a page from `open-site.js`; only the server is a stand-in. Carry over every case of `test-popup-context.js` that still applies, and list in the commit message any that do not. Then, from end to end:

| **[R]** Regression | Must hold |
|---|---|
| Replace, edit, Undo, on each site | The edit stays until the user chooses |
| Project changed during an upgrade | First project's notes in the request, new project on Home |
| Account changed during an upgrade | B sees nothing of it; A has it after signing in again; both balances are the server's |
| Upgrade left after sending, for each mode | True cost in the message, chat untouched, one History item, no screen opens |
| Panel closed and opened during an upgrade and during a delete | Both go on; the delete is sent once |
| Worker stopped during an upgrade and during a delete | The same, and one charge |
| Two windows, one with ChatGPT and one with Claude, an upgrade in each | Each result goes to its own chat |
| Sign-in cancelled, too late, session ended | As in Task 10, in the built panel |
| Keyboard only: sign in, choose a project, add notes, upgrade, replace, undo, delete, undo | Possible, focus always visible, never lost |
| Reduced motion: the same path | No movement, every state still readable |
| 320, 380 and 480 px wide, each 480, 560, 720 and 900 px high, in every state | No clipped text, no sideways scroll, main button reachable |

  Also: contrast; no request leaves the panel; everything above once more with WebGL turned off.
- [ ] **Step 2:** Run it, split by an argument so that each part takes about a minute. Expected: pass, or fix the panel.
- [ ] **Step 3:** Write `measure-panel.js`. It loads the unpacked extension in Chrome with a fresh profile, opens the panel's page and measures the six rows of the design's performance table five times, with and without the graphics card. A cold start begins with the worker stopped. Write the median and the worst into the numbers file.
- [ ] **Step 4:** Measure cold start, scrolling and resting processor use once more by hand in the real side panel, through DevTools: a script can't open the panel from the icon. For each missed target, find the cause. If it still misses, stop and show the user the numbers.
- [ ] **Step 5:** Commit `test(panel): the whole panel, and its numbers`.

### Task 14: The popup goes

**Files:** create `scripts/pack-extension.js`; delete `popup/`; modify `scripts/test-extension-flows.js`, `test-api-origin.js`, `test-batch0-security.js`, `content/context-picker.js:338`, `README.md`; replace `scripts/test-popup-context.js`

**Interfaces:** `pack-extension.js` builds the panel and copies only `manifest.json`, `background/`, `content/`, `shared/`, `styles/`, `assets/` and `panel/dist/` to `build/extension/`. It fails if a file named in the manifest is missing.

- [ ] **Step 1:** Search for `popup` in `background`, `content`, `shared` and `scripts`. Move what remains (the text in `context-picker.js:338`, tests that read `popup.js`), then delete `popup/` and `test-popup-context.js`. Remove `default_popup` from the manifest and call `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` when the worker starts; `boot-worker.js` gets a stand-in for it.
- [ ] **Step 2:** Run every script in `scripts/`, the panel's tests, and `pack-extension.js`. Expected: all pass.
- [ ] **Step 3:** Commit `feat(extension): the side panel replaces the popup`.
- [ ] **Step 4: with the user, in their own Chrome.** Load `build/extension/`. On ChatGPT, Claude, Gemini and Grok: type, add notes, upgrade, replace, undo. Swipe, pull and drag the slider with a touchpad, and with a finger if there is a touch screen. Then: change tabs, open a second window with another chat, close the panel during an upgrade and during a delete, sign out and in, turn the connection off. Try a screen reader on Home and Upgrade. Update from the old version and see that nothing is asked and no data is lost.
- [ ] **Step 5:** Write the release notes. They must say that General notes are no longer added with every project. Releasing needs the user's approval.

---

## Before Task 1

The branch is two commits behind `main`, both in `web/`. Commit the design, the prototype and this plan, then merge `origin/main`.

## Not in this plan

Check reply, one client combined with a shared playbook, Tailwind 4 for the dashboard, and stopping a rewrite on the server after it has been sent.

## Coverage of the eight revisions

| Revision | Tasks |
|---|---|
| 1. Motion hierarchy | 12, with the times in Global Constraints |
| 2. Leaving an upgrade | 3, 8 |
| 3. Safe changes to the chat | 3, 4, 8 |
| 4. Pending work | 2, 3, 9 |
| 5. Sign-in and first use | 10 |
| 6. Hero | 7 |
| 7. Performance | 5 to 11 before 12; 13 |
| 8. Tests | Marked **[R]** in 2 to 10, and end to end in 13 |
