# Dashboard Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Status:** the user approved the design on 28 December 2026 and asked for tasks 1 to 10 to be settled. They were amended the same day after an outside review; section 7 of the spec lists what was taken and what was not. On 28 December the user also approved items H, C, D and I (Tasks 1, 13, 14 and 15), as decisions: at that time building was not approved. **On 30 December 2026 the user approved building tasks 1 to 10 on a new branch, `feat/dashboard-redesign`. Later that day they asked for the complete dashboard, so Task 14 and the dashboard part of releases 2 to 4 were built too (see 2026-12-30-dashboard-rules-find-export.md), and Task 13 is covered by the ledger summary that is live. It waits for the user’s check on localhost before any commit. No change to the live database, no push and no release is approved.** Task 15 was built on its own branch. Task 11 (item A) still needs its own yes, because it changes prices. They also chose 30 days of grace for history after someone leaves Ultra. Open: items A, E, F, G and J.

**Goal:** the dashboard becomes the side panel's big sibling: the same parts and words in a Mac-style window, with every number true or marked as an estimate.

**Architecture:** the Next.js routes, sign-in, Supabase access and server code stay. A shared folder, `web/src/ui/`, holds the React parts that the side panel and the dashboard both use. Server components load the first data as today; client components own selection, editing and undo. Decisions that can be wrong (costs, chart buckets, grouping, edits, limits) live in plain `.ts` files with tests.

**Tech Stack:** Next.js 16, React 19, TypeScript, plain CSS with tokens for the new parts, `@paper-design/shaders`, Clerk, Supabase. The shared parts move with the browser's own animations, so they need no animation package. New development packages in `web/`: Vitest 5, Testing Library, jsdom. Playwright scripts for the finished pages.

**Spec:** [review and spec](../specs/2026-12-28-dashboard-redesign/prd-review-and-spec.md), [design guidelines](../specs/2026-12-28-dashboard-redesign/design-guidelines.md). The [prototype](../specs/2026-12-28-dashboard-redesign/dashboard-prototype.html) is the reference for look, size and text; its code is in `prototype.js` and `dashboard.css`. Where this plan and the prototype differ, this plan wins.

## When it starts

After task 14 of the [side panel plan](2026-12-27-side-panel.md) is merged, and before release 2 of the expansion plan. On 28 December the panel's tasks 1 to 12 are committed on `feat/side-panel`, its parts are in `panel/src/ui/`, and another session is still changing them. Moving them earlier would collide with that work. Take the names below from the code again before Task 1.

**Order:** 1, 2, 3, 4, 5, 6, 7, **13**, 8, **14**, 9, 10. So Analytics and Settings are built once, on the final data. Task 11 follows Task 6 when its evaluation is good. Task 15 is separate and can go first. If the ledger can't be read, credits are marked as estimates; without the new extension, Settings keeps its Save button.

Work on a new branch from `main`. Tasks 2 to 10 touch no file outside `web/` and `scripts/`; Task 14 changes the extension. Release all ten together: until Task 9 the window holds old and new pages side by side.

## Global Constraints

- No change to routes, plans, prices, credits, accounts, the rewrite, or the database in Tasks 1 to 10.
- Colours, type, corners and timing come only from `web/src/ui/tokens.css`. No colour value in a component file.
- Black, white and grey. Green only for an improved score, a switch that is on, or a confirmed result. Orange for limits, red for deleting and failure.
- One white button per view. If it costs credits, the cost is written on it.
- Names: "General", "Ultra" for the plan whose code is `max`, "Max" for the mode, "Studio", "Library", "Project". Strategies: Enhance, Elaborate, Concise, Expert (`role`).
- A project uses only its own notes. General notes never mix in.
- Limits from the server: 10 notes, 4,000 characters each, 12,000 in all, 10,000 in a prompt.
- Undo for one deleted item (6 seconds). A question first for "clear all" and for deleting a project.
- Nothing says "saved" or "no credits used" unless an answer confirmed it.
- **Anything that depends on the clock or the time zone is worked out in the browser**: greeting, "today", day groups, calendar, chart days. The server runs in UTC. Until the browser knows, the place stays empty at its final size.
- **A list never relies on one database answer being complete.** Supabase normally returns at most 1,000 rows. Totals come from a count, lists load in pages.
- User text is rendered as text. No prompt, note, title or project name goes to analytics.
- Spacing, glass and shadows come from the tokens in guidelines 1.4 and 1.5. A value outside them needs a comment that says why.
- Panes follow their own width, not the window's: hiding the sidebar gives them room.
- Widths 390, 768, 1024, 1280, 1440. No sideways scroll. Contrast 4.5 : 1. Reduced motion: no movement and a still star. Targets at least 40 px on touch, 28 px with a mouse. The dashboard plays no sounds.
- Before every commit, in `web/`: `npm test`, `npm run typecheck`, `npm run lint`. Commit messages end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Nothing is pushed, released or run on the live database without the user's approval.

## Review Focus

1. An upgrade is running and the user opens another page or changes the text. The result must belong to the text that was sent, and must not replace newer text. (Task 6)
2. A live update arrives while an item is being edited. The unsaved words must stay. (Task 5)
3. The same page is open in two tabs and an item is deleted in one. The other shows "This was deleted" and lets the user copy the text. (Task 4)
4. The user's day ends at midnight in their own time zone. "Today", the calendar and the charts must agree on it; today the charts use UTC. (Tasks 7 and 8)
5. An account with more than 1,000 upgrades: History, Home and Analytics must stay right. Analytics asks for all rows, oldest first, so today the newest would probably be the ones missing. (Tasks 4, 7 and 8)

## Files

| File in `web/src/` | Responsibility |
|---|---|
| `ui/tokens.css`, `ui/ui.css` (new) | The panel's tokens; styles of the shared parts |
| `ui/*.tsx`, `ui/*.ts` (moved) | All of `panel/src/ui/`: Activity, Collapse, CopyButton, Find, Form, Menu, ModeSlider, NavBar, Pick, PullToSync, Reveal, Row, Segments, Sheet, Star, StateButton, Status, Swap, SwipeRow, Switch, Ticker, Toast, icons, surfaces and their helpers |
| `ui/lib/` (moved) | `format`, `motion`, `hooks`, `sound`, `modes`, `fits`, `diff` from `panel/src/lib/`; `tones.ts` and `strategies.ts` (new) with the two lists from `panel/src/lib/settings.ts`; `types.ts` (new) with `Mode` and `Refusal` |
| `components/workspace/` (new) | Dashboard only: `Shell`, `Sidebar`, `Toolbar`, `Split`, `Inspector`, `Search`, `Editor`, `Chart`, `PlanTable`, `workspace.css` |
| `lib/dashboard/` (new) | `costs.ts`, `edits.ts`, `rows.ts`, `undo.ts`, `note-switches.ts`, `studio.ts`, `draft.ts`, `periods.ts`, `search.ts`, `places.ts` |
| `app/dashboard/**` | Pages: load data, compose parts |

Tests of plain `.ts` files are `*.test.ts` and run with `node --test`, as today. Tests of parts and hooks are `*.test.tsx` and run with Vitest. Both lie in a `__tests__` folder beside the code.

---

### Task 1: One home for the shared parts

**Files:** move `panel/src/ui/**` and the seven files above; create `web/src/ui/{tokens,ui}.css`, `web/src/ui/lib/{types,tones,strategies}.ts`, `web/vitest.config.ts`, `web/src/ui/test/setup.ts`; copy `star.png`, `star-home.webp`, `star-tall.webp`, `grain.png` to `web/public/`; modify `web/package.json`, `panel/{vite.config.ts,tsconfig.json,package.json}`, `panel/src/styles.css`, imports in `panel/src/`

**Interfaces:** Produces every part with the name and props it has in the panel today. New: `<Sheet place="bottom" | "center">` and `<SurfacesProvider sheets="bottom" | "center">`, both `"bottom"` when missing; `<NavBar links?: Record<Tab, string>>`, which draws links with `aria-current` in place of tabs.

A trial on a copy, on 28 December, showed what this needs. The panel builds from the moved folder with the same size and one copy of React. Next.js builds eleven of the parts and draws them on the server, after the three fixes in step 4. The other faults it found are in the steps too.

- [x] **Step 1:** Add Vitest for `src/**/*.test.tsx` as `test:ui` in `web/`, with `npm test` running `node --test` and then it. Move the tests of the parts with the parts; they run in `web/` only. `fits.test.ts` stays in `panel/`, because it reads the service worker.
- [x] **Step 2:** Write the new tests:
  - Every part renders with `renderToString` where `document`, `window` and `navigator` do not exist.
  - `Sheet place="center"` closes with Escape and returns the focus.
  - `NavBar` with `links`: four links, one with `aria-current="page"`, no `role="tab"`.
  - The four pictures in `web/public/` equal those in `panel/public/`, byte for byte.
  - Every import in `ui/` leads to `ui/`, `react`, `react-dom` or `@paper-design/shaders`; a file that imports `@/lib/plans` or `next/link` fails the test.
  - `ui.css` has no colour outside `tokens.css`, no `@tailwind`, no `@layer`, and no bare element selector.
- [x] **Step 3:** Run `npm run test:ui`. Expected: FAIL. `stage.ts` calls `document` when it is loaded; `Star` and `useOnline` have no server value.
- [x] **Step 4:** Move the files and fix the three: a guard in `stage.ts`; server values "calm", "visible" and "online" for `useSyncExternalStore`. `shader.ts` loads `/star.png`, because `star.png` alone breaks on `/dashboard/history`. Files in `ui/` import only from `ui/`, `react` and the shader package, never from `@/` or `next/*`.
- [x] **Step 5:** Split `panel/src/styles.css`. Rules of the shared parts go to `ui.css`, rules of the panel's screens stay. Resets are written `:where(.pp) button`, so that they never reach the public pages. Fonts come from `var(--sans)` and `var(--mono)`. The class `bar` becomes `sheetbar`, because `globals.css` has a `.bar` too. The panel imports the file with `layer(components)`; the dashboard's layout imports it without a layer, after `globals.css`.
- [x] **Step 6:** In the panel: alias `@ui` to `web/src/ui`, `resolve.dedupe` for `react`, `react-dom` and `@paper-design/shaders`, the same three plus `react/*` as `paths` in `tsconfig.json`, and `@types/node`. Nothing in `panel/` may need `web/node_modules`.
- [x] **Step 7:** Run all tests, typecheck and build in `panel/` with `web/node_modules` absent (a fresh clone), then all tests and `npm run build` in `web/`, then every script in `scripts/` that opens the panel. Expected: PASS; the panel's JavaScript within 1% of before; pictures of all its screens at 320, 380 and 480 px equal to those from before the move.
- [x] **Step 8:** Commit `refactor(ui): one home for the parts of the panel and the dashboard`.

### Task 2: The window

**Files:** create `components/workspace/{Shell,Sidebar,Toolbar,Split,Inspector}.tsx`, `workspace.css`; modify `app/dashboard/{layout,template,loading,error}.tsx`, `lib/sidebar-data.ts`, `app/api/sidebar/route.ts`, `components/dashboard-sync.tsx`

**Interfaces:**
- `getSidebarData(userId)` also returns `name: string | null`, `projects: { id: string; name: string; notes: number }[]`, `generalNotes: number`. `libraryCount` counts prompts only. `streakCount` goes.
- `<Toolbar title count? actions? back?>`, `<Split list item inspector? open: boolean onBack>`, `<Inspector label open onToggle>`: a pane while `Split` is at least 844 px wide (a 1100 px window with the sidebar), a `Sheet` below.
- `PLACES: { id: string; label: string; href: string; icon: IconName; in: ('sidebar' | 'phone' | 'account')[] }[]` in `lib/dashboard/places.ts`: the only list of pages, read by the sidebar, the phone's bar, the account menu and search.
- `useSidebar(): { open: boolean; toggle(): void }`, remembered in this browser.
- `useNow(): number | null`: `null` on the server and in the first drawing, then the time, renewed at midnight and when the tab is shown again.

- [x] **Step 1:** Write the tests: the current page's link has `aria-current="page"` and only one link has it, also at `?view=trends`; a project link is current for its own id only; Ctrl/⌘ `\` hides the sidebar and focus lands on "Show sidebar"; 0 credits shows "0 credits" and an empty meter; a `getSidebarData` that takes 5 seconds does not hold back the page or its title; a failed one shows the page without counts, not an error and not zeros; a prompt and a context note give `libraryCount` 1.
- [x] **Step 2:** Run the tests. Expected: FAIL.
- [x] **Step 3:** Build the shell with the sizes in guidelines 2.2. The layout must not wait for `getSidebarData`, as it does today: the window and the page show at once, and the counts arrive through `Suspense` into places of their final size. Each page does the same with its list. `Split` is a CSS container: from 844 px of its own width it shows the inspector as a pane, under 644 px list and item take turns, and under 768 px of window they always do. `Inspector` learns pane or sheet from a `ResizeObserver` on `Split`. The outermost box has the class `pp` and holds `MenuProvider`, `ToastProvider` and `SurfacesProvider sheets="center"` (`"bottom"` under 768 px), and calls `followKeyboard()` once. Remove `HeatmapLoadingScreen`, `TopCommandBar`, `AppSidebar` and `DashboardScroll` from the layout. The layout stays mounted between pages. The account menu holds Settings, Plans and billing, Help, Sign out. `DashboardSync` refreshes data only, at most once a second.
- [x] **Step 4:** Under 768 px show `NavBar` with `links`: Home, History, Library, and Context, which opens the last used project. The account picture opens the rest.
- [x] **Step 5:** Run all checks. Open every dashboard address at the five widths, then the landing, sign-in and upgrade pages reached from the dashboard by a click. Expected: PASS, no sideways scroll, old pages work inside the new window, public pages look as before.
- [x] **Step 6:** Commit `feat(dashboard): the new window`.

### Task 3: Search that searches

**Files:** create `lib/dashboard/search.ts`, `components/workspace/Search.tsx`

**Interfaces:** `type Hit = { kind: 'page' | 'project' | 'note' | 'prompt' | 'upgrade' | 'action'; id: string; title: string; hint?: string; href?: string }`; `rankHits(query: string, hits: Hit[]): Hit[]`; `likePattern(query: string): string`, which Task 4 uses too; `findSaved(client, userId, query): Promise<Hit[]>`, at most 5 of each kind.

- [x] **Step 1:** Write the tests: a title that starts with the query comes before one that contains it; `100%`, `a_b`, `a\b`, `a,b` and `a"b)` are searched as plain characters; an old answer that arrives late is ignored; without a connection pages and actions still work and the box says saved items can't be searched; every query filters by `user_id`.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build it. Ctrl/⌘ K opens it from anywhere, also while typing. Title and text are asked in separate `ilike` queries and joined in the browser, so that no typed character reaches an `or()` filter. Wait 150 ms after typing before asking the server. `role="combobox"` with `aria-activedescendant`.
- [x] **Step 4:** Run. Expected: PASS. Commit `feat(dashboard): search`.

### Task 4: History

**Files:** create `lib/dashboard/{rows,undo}.ts`; rewrite `app/dashboard/history/history-client.tsx`; modify `history/page.tsx`, `lib/history-rows.ts`

**Interfaces:** Consumes `Split`, `useNow`, `likePattern`, and from `ui/lib`: `changes`, `groupOf`, `shortDate`, `ago`. Produces, for Task 5 as well:
- `mergeRows<T extends { id: string }>(shown: T[], fresh: T[], hidden: Set<string>): T[]`
- `useUndoDelete({ remove: (id: string) => Promise<boolean>, onFailed: (id: string) => void }): { hidden: Set<string>; del(id: string, name: string): void }`
- `nextPage(client, userId, { query, site, sort, after }): Promise<{ rows, more: boolean }>`, 100 rows, continuing after the last row's `created_at` and `id`, so that new upgrades do not shift the pages.

- [x] **Step 1:** Write the tests:
  - `mergeRows` keeps the order, puts new rows on top, and never shows a hidden one.
  - The skeleton appears only before the first answer. A live update never brings it back.
  - Delete hides the row; Undo within 6 seconds sends nothing; without Undo exactly one delete is sent, also when the user opens another page of the dashboard within the 6 seconds; a failed delete brings the row back and says so.
  - Closing the tab within the 6 seconds deletes nothing: the row is there again next time.
  - The open item was deleted elsewhere: "This was deleted", with Copy.
  - An empty history says "No upgrades yet"; a search without results says "No matches" and offers Clear.
  - Sorting by biggest improvement leaves out upgrades without a score, and says how many days it covers: it sorts the newest 1,000, because the database holds no column for the difference.
  - 250 upgrades with the same second in `created_at` are each listed once.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build it as in the prototype: search, site filter, two sorts, day groups, three views, Copy, Save to Library, Open in Studio, "…", right-click, arrow keys, Delete. More rows load on scroll; search and the site filter ask the server. The address keeps the item, `?id=`, and a day, `?day=2026-12-28`. "Clear all" keeps its question. Save to Library stores `type: "snippet"`, as today. Strategies `cot` and `fewshot` read "Chain of thought" and "Examples".
- [x] **Step 4:** Run. Expected: PASS. Commit `feat(dashboard): history as list and detail`.

### Task 5: Library and projects

**Files:** create `lib/dashboard/{edits,note-switches}.ts`, `components/workspace/Editor.tsx`; rewrite `app/dashboard/library/library-client.tsx`; modify `library/page.tsx`; delete `project-controls.tsx` once unused

**Interfaces:**
- `useEdits(userId, kind: 'prompt' | 'note'): { get(id): Draft | null; set(id, draft): void; clear(id): void }`, kept in `sessionStorage` so that a reload does not lose words. `Draft = { title: string; content: string; base: string }`, where `base` is the text the edit started from.
- `readSwitches(userId): Record<string, boolean>`, `setSwitch(userId, noteId, on): void`, in `localStorage`: this browser only. A note without an entry is on in its project and off in General.
- `notesInUse(notes: Note[], projectId: string | null, switches): { title: string; content: string }[]`, oldest first. Tasks 6 and 7 use the same call, with `fits()` for what the AI reads.

- [x] **Step 1:** Write the tests:
  - Save and Cancel show only after a change; typing the old text back hides them.
  - A live update to the note being edited keeps the unsaved words. Saving then says "This changed somewhere else" and offers **Keep mine** and **Use the newer one**. The check is part of the update itself (`content` must still equal `base`), so that two tabs can't both win.
  - `notesInUse` for project A never returns a note of B or General. Its rule equals `visibleBlocks` in `shared/context-rules.js` for the same notes.
  - A note of 5,255 characters shows "First 4,000 of 5,255". An eleventh note shows "Not read: only 10 fit".
  - Free with 5 notes: "New note" explains the limit before the user types. The number comes from `featureLimits()`.
  - Deleting a project names how many notes go with it, from `countProjectBlocks`; if that can't be asked, it says so and does not delete. A project name that is taken gives the message from `saveErrorMessage`.
  - Signing in as someone else shows none of the first account's edits or switches.
  - An unknown `?project=` says "This project is gone" and offers General.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build both pages on the same route: without `project` it is the prompt library, `?project=<id>` or `?project=general` is a project. Prompts are every row whose type is not `context`. "What the AI gets" is the inspector. Under the switches write once: "These switches count in Studio, in this browser." (Item E in the spec.)
- [x] **Step 4:** Run. Expected: PASS. Commit `feat(dashboard): library and projects`.

### Task 6: Studio

**Files:** create `lib/dashboard/{costs,studio,draft}.ts`; rewrite `app/dashboard/optimization/optimization-client.tsx`; modify `optimization/page.tsx`, `app/api/upgrade/route.ts` (one import)

**Interfaces:**
- `modeFor(strategy?: string, requested?: OptimizationMode): OptimizationMode`: the server's `mapStrategyToMode`, moved here unchanged, used by both. `upgradeCost(strategy: string, requested?: OptimizationMode): number` is `CREDIT_COSTS[modeFor(...)]`: 5 for `elaborate` and `role`, else 1.
- `failureText(status: number | null, body: { code?: string; message?: string } | null): { title: string; text: string; retry: boolean }`.
- `useStudio(userId)`: state outside the page, so that it outlives a change of page: `{ text, projectId, strategy, tone, noFluff, lowToken, run: Run | null, start(), retry(), leave() }`. `Run = { requestId: string; sent: UpgradeBody; state: 'running' | 'asking' | 'done' | 'failed' | 'unknown'; result?: string; logged?: boolean }`. Text, settings and `run` are kept in `sessionStorage` per account.
- `putDraft(userId, text: string, projectId: string | null): void`, `takeDraft(userId): { text, projectId } | null`, which clears it.

- [x] **Step 1:** Write the tests:
  - The button says "Upgrade 5 credits" for Expert and Elaborate on Plus. On Free both are marked as needing Plus before the press, by `canUseMode`.
  - The request carries `contextBlocks` cut to what `fits()` allows, `site: "Dashboard (Manual)"`, no `mode`, and its own id in the header `x-request-id`.
  - `failureText` repeats the server's own sentence about credits. When no answer came: "We don't know yet whether this finished", never "no credits used".
  - No answer: it asks `GET /api/upgrade?requestId=` every 3 seconds for up to a minute. `done` shows the result, `running` keeps waiting, `unknown` offers Try again.
  - Trying again sends the **same** id and the same body, so nobody pays twice. A changed text gets a new id.
  - Opening another page and coming back, or reloading, keeps the text, the settings and the run. The result is stored with the text it was made from.
  - Editing the text during a run does not change the result's Original. A second press while running sends nothing.
  - A failed save to History says so beside the result, with **Save again**, which adds one row, not two. The result stays.
  - After a result Copy is white; after any change Upgrade is white again.
  - Signing in as someone else shows none of it.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build it. The star fills the result pane while waiting. Ctrl/⌘ Enter upgrades. "Save to Library" stores `type: "snippet"`, not `"general"` as today: the extension's sync leaves `"general"` out, so such prompts never reach the panel. Tones and strategies come from `ui/lib`; Studio adds Expert.
- [x] **Step 4:** Run. Expected: PASS. Then make one real Quick upgrade with a test account on a local server and compare the balance before and after with the button. Commit `feat(dashboard): studio`.

The mode slider arrives with Task 11. Without that approval, Studio shows the true price of each strategy and no slider.

### Task 7: Home

**Files:** rewrite `app/dashboard/page.tsx`; create `app/dashboard/home-client.tsx`

**Interfaces:** Consumes `Activity`, `Star`, `useNow`, `greeting` from `ui/lib/format`, `notesInUse`, `putDraft`.

- [x] **Step 1:** Write the tests: "Open in Studio" sends no request and carries text and project; a text of 10,001 characters is not cut, and the button says why it waits; with 1,200 upgrades in 13 weeks the calendar's sentence says 1,200, from a count, though only 1,000 times are loaded; a first visit shows the composer and one line on the extension, and no zeros; pressing a day opens `/dashboard/history?day=…`; no name gives a greeting without a name; the server's HTML contains no greeting and no date.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build it. Remove weather, streak, time saved and suggested actions. The star is a still picture first and starts moving after the page is ready. It stops when hidden, scrolled away or with reduced motion.
- [x] **Step 4:** Run. Expected: PASS. Commit `feat(dashboard): home`.

### Task 8: Analytics

**Files:** create `lib/dashboard/periods.ts`, `components/workspace/Chart.tsx`; rewrite `app/dashboard/analytics/{analytics-dashboard,analytics-charts}.tsx`; modify `analytics/page.tsx`, `lib/analytics.ts`, `app/api/analytics/route.ts`

**Interfaces:** the server sends facts, the browser counts them. So the days are the user's own, and another range needs no request.
- `getUpgradeFacts(client, userId, tier): Promise<{ facts: Fact[]; complete: boolean }>`, `Fact = { at: number; site: string; strategy: string; before?: number; after?: number }`: the last 365 days, newest first, read 1,000 at a time up to 10,000. Without Plus or Ultra, `before` and `after` are left out on the server.
- `buckets(range: '7d' | '30d' | '90d' | '1y', now: number): { from: number; to: number; label: string }[]`: whole local days, by day, day, week, month.
- `summary(facts, charges: Charge[] | null, range, now): { upgrades, credits, estimated: boolean, modes, score, activeDays, days, series, previous: … | null }`. `credits` and `modes` come from the charges of Task 13. With `null`, credits are `upgradeCost` per upgrade with `estimated: true`, and `modes` is `null`.

- [x] **Step 1:** Write the tests:
  - With the clock set to India, an upgrade at 23:30 on the 5th counts on the 5th in the chart, the calendar and the active days.
  - Every upgrade falls into exactly one bucket, and the buckets add up to the figure above them, for all four ranges and across a clock change.
  - 2,300 rows behind a client that returns at most 1,000 give 2,300 facts, with the newest among them. More than 10,000 says "the newest 10,000".
  - `previous` is `null` when the period before starts more than 180 days ago, because the server deletes upgrades after 180 days. Compare is then off and says so. Once Task 15 is live, `historyKeptDays()` replaces the 180 here and in the next sentence. The 1-year view says "Upgrades are kept for 180 days" and shows no empty months before that.
  - Charges that load are never called estimated; `null` charges always are, and then there is no mode chart.
  - An earlier period of 0 gives no percentage.
  - One upgrade with a score draws a dot, not an empty chart.
  - `?view=trends` opens with Compare on.
  - A chart's table has the same numbers as its bars. Arrow keys move between bars.
  - Free sees "Included in Plus and Ultra", and the scores are not in the answer.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build `Chart` as plain SVG from the prototype. Credits are labelled "estimated" only when they are. Drop the insights and the projection. `getAnalytics` goes; nothing else uses it.
- [x] **Step 4:** Run. Expected: PASS. Commit `feat(dashboard): analytics`.

### Task 9: Plans and billing, Settings, Help

**Files:** create `components/workspace/PlanTable.tsx`; rewrite `billing/billing-client.tsx`, `settings/settings-client.tsx`, `help/page.tsx`; modify `billing/page.tsx`

- [x] **Step 1:** Write the tests: the table's numbers equal `PLAN_CONFIG`; `/upgrade?tier=plus`, `/upgrade?tier=max` and the Whop page are reachable as today; the four payment notices for `?status=` still show; the settings page keeps the storage key `promptpro_dashboard_settings` and its seven values; after Save it says "Saved in this browser and sent to your extension, if it's installed", never that the extension has them; a full or blocked storage says that nothing was saved; a help search without a result offers Clear.
- [x] **Step 2:** Run. Expected: FAIL.
- [x] **Step 3:** Build them.
  - **Settings:** with an extension that has Task 14, switches act at once and say where they were saved. With an older or missing one, the page has one Save button. An older extension replaces all seven values with each message, so one press here would silently undo what was chosen in the panel. Both forms stay, because users update at different times.
  - **The plan table leaves out how long history is kept** until Task 15 is live. Then it shows `historyKeptDays()`.
  - Help uses the answers in the prototype **only after the user has checked each one**. Without that it has the shortcuts and links alone. The contact row appears only when there is an address.
- [x] **Step 4:** Run. Expected: PASS. Commit `feat(dashboard): plans, settings and help`.

### Task 10: The whole dashboard, tested

**Files:** create `scripts/test-dashboard.js`; delete, each only if a search finds no other use: `components/app-sidebar.tsx`, `components/layout/{TopCommandBar,Sidebar,DashboardScroll}.tsx`, `components/shared/HeatmapLoadingScreen.tsx`, `components/home/*`, `components/skeletons/*`, `lib/{weather,greeting}.ts`, `app/(main)/layout.tsx`

- [x] **Step 1:** Before Task 2, on `main`: measure a production build, five times per page: JavaScript sent, time until the main text shows, longest task. Write the medians into `docs/superpowers/plans/2026-12-28-dashboard-redesign-numbers.md`.
- [x] **Step 2:** Write a Playwright script against a local server and a test account: write on Home, upgrade in Studio, find it in History, save it, edit it in Library, switch a note, delete with Undo, search with the keyboard only. It takes a part's name, so that the parts can run at the same time and each needs about a minute.
- [ ] **Step 3:** On all nine pages at 390, 768, 1024, 1280 and 1440 px check: no sideways scroll, no console error or hydration warning, contrast, a name on every control, one `h1`, reduced motion. Test loading, empty, offline, signed out, no credits and Free. Repeat the first script in Firefox and WebKit.
- [x] **Step 4:** Measure again, five times per page, processor slowed 4 times. Limits for each page's median: main content within 2.5 s, layout shift at most 0.1, answer to a press within 200 ms (Google's "good" values), no more JavaScript than today, and not slower than in step 1. If one is missed, find the cause; if it stays, show the user the numbers.
- [x] **Step 5:** Add `node scripts/test-dashboard.js looks`: a picture of each page at the five widths, plus the loading, empty and offline states of History, with fixed sample data, a fixed clock and reduced motion. It compares them with the approved ones in `scripts/looks/dashboard/` and fails when more than 0.1% of the pixels differ. `UPDATE=1` replaces them, after someone has looked. The repository has no build server, so this runs by hand, on one computer and one Chrome version.
- [x] **Step 6:** Put each page beside the prototype and beside the side panel. Fix what differs without a reason. Only then save the pictures of step 5 as approved.
- [ ] **Step 7:** Go through the release list with a test account: sign out and in as someone else and see nothing of the first; two tabs; a payment link from every plan; every old address; one upgrade without a connection; a screen reader on Studio and History; zoom at 200%; the previous version can be put back without a database change.
- [ ] **Step 8:** Commit `test(dashboard): the whole workspace`. Get one independent review of the whole branch, then ask the user for the release.

---

## Tasks that change prices, data or the extension

### Task 11 (item A, not approved): The mode sets the price

**Files:** modify `lib/dashboard/studio.ts` and Studio; tests beside them

- [ ] **Step 1:** Tests: every request from Studio has a `mode`; the button's number equals `CREDIT_COSTS[mode]` for all 12 pairs of strategy and mode; a locked mode is never sent; requests without a mode, from older extensions, still follow the old rule.
- [ ] **Step 2:** Run: FAIL. Add `ModeSlider`, default Quick. Run: PASS. Make one real upgrade in each allowed mode and compare the balance. Commit `feat(studio): choose the mode, see the price`.

What changes for users: Expert and Elaborate cost 1 on Quick instead of a silent 5, and use the smaller model there. **First compare both strategies on Quick with today's Advanced**, and show the user the result. The evaluation in `web/eval/` can't do this yet: its 48 cases know no strategy, and it compares an old Quick with the new one. It needs a `--strategy` option and Advanced as the second side. The writing models and the judge (`EVAL_JUDGE_MODEL`) cost money, so work out the price from `--dry-run` and ask the user before the run. 48 cases are a sign, not proof. Go on if Quick keeps every `mustKeep` as often as Advanced and is not clearly worse in the blind comparison. Otherwise Expert and Elaborate start on Advanced where the plan has it, with the 5 credits on the button.

### Task 12: dropped

Item B wanted new columns for the mode and the cost of each upgrade. They are not needed. The ledger already has a row for every charge, written by the server in the same step as the charge: `delta` is the amount, `reason` names the mode (`advanced_optimize`), and a refund carries the same `reservation_id`. A cost reported by the browser or the extension could disagree with it.

### Task 13 (item C, approved): Credits and modes from the ledger

**Files:** create `lib/charges.ts`; modify `analytics/page.tsx`; test with PGlite and the real migrations

**Interfaces:** `getCharges(client, userId): Promise<Charge[] | null>`, `Charge = { at: number; mode: OptimizationMode; credits: number }`: the last 365 days, read 1,000 at a time, `null` when the query fails. Task 8 uses it.

- [ ] **Step 1:** First look at the live table's columns, reading only. The user's approval of item C covers this look. The scripts create `delta`; today's code asks for `amount` and `balance_after`. If the live table differs from the scripts, stop and show the user.
- [ ] **Step 2:** Tests: one Advanced upgrade (`-5`) and one refunded Quick (`-1`, then `+1` with the same `reservation_id`) give one charge of 5, mode `advanced`; an old refund without a `reservation_id` counts against its own day and mode; `monthly_reset`, `plan_grant`, `plan_downgrade`, `admin_grant` and `admin_deduct` never count; another user's rows are never returned; 1,200 rows give 1,200; a failed query gives `null`, not 0.
- [ ] **Step 3:** Run: FAIL. Build it. Run: PASS. Commit `feat(analytics): credits and modes from the ledger`.

### Task 14 (item D, approved): The extension confirms settings

**Files:** modify `content/auth-sync.js`; create `lib/dashboard/settings-sync.ts`, which the page of Task 9 uses; tests in `scripts/` and beside the file

**Interfaces:** the page sends `{ type: 'PROMPTPRO_SET_SETTING', id, key, value }` with one changed value. The extension changes only that key, and answers `{ type: 'PROMPTPRO_SETTING_SAVED', id, ok: boolean }` after `chrome.storage.local.set` has finished, to `window.location.origin` only. It also answers `{ type: 'PROMPTPRO_GET_SETTINGS', id }` with the seven values, so that the page shows what is really set. `saveSetting(key, value): Promise<'extension' | 'browser'>`.

- [ ] **Step 1:** Tests: changing the tone here leaves a strategy that was chosen in the panel as it is; an answer with the same `id` gives `'extension'`; no answer in 1 second gives `'browser'`; an answer from another origin or with another `id` is ignored; an unknown key or a value of the wrong type is refused; five quick changes end with the last value; an older extension that never answers gets the page with the Save button (Task 9).
- [ ] **Step 2:** Run: FAIL. Build it. Run: PASS. Commit `feat(extension): settings one at a time, and confirmed`. It reaches users with the next extension version.

### Task 15 (item I, approved): Ultra keeps 365 days

**Built on 28 December 2026** and live since that day: database first, then the website (pull request 38, merged into `main`). `lib/plans.ts` there has `historyKeptDays()` for Task 8 and `olderHistoryUntil()`; Plans and billing already shows the date, so Task 9 keeps that notice.

A release of its own. It needs nothing from Tasks 1 to 14 and can go first: until it is live, the clean-up would remove Ultra's older upgrades every night. What is gone does not come back.

Live database, read on 28 December 2026: the database's job is active and succeeded on all 54 nights since 5 November. There are 3 accounts, all Free, with 15 upgrades, the oldest from 17 July. So nobody on Ultra is affected now. It must be live before the first Ultra account holds upgrades older than 180 days; look again before selling Ultra.

**Files:** create `supabase/migrations/<timestamp>_history_retention_by_plan.sql`; modify `api/admin/prune-logs/route.ts`, `app/privacy/page.tsx`, `app/about/page.tsx`, `lib/plans.ts`, the retention checks in `scripts/test-batch0-security.js` and `scripts/test-batch2-shadow-dom.js`; test with PGlite

**Interfaces:** `cleanup_old_optimization_logs(days_threshold integer)` keeps its name and argument, because two jobs call it: the database's own at 03:30 UTC and Vercel's at the same time. Rows of accounts on `max`, and of accounts that left it less than 30 days ago, stay 365 days; all others `days_threshold`. New column `profiles.ultra_ended_at timestamptz null`, written only by a trigger on `profiles`: leaving `max` sets it to now, returning to `max` clears it. A trigger, so that every way a plan can change is covered. `historyKeptDays(tier, ultraEndedAt, now): 180 | 365` in `lib/plans.ts` follows the same rule, for Analytics; the plan table asks it by plan alone. During the 30 days, Plans and billing says until when the older upgrades stay.

- [ ] **Step 1:** Tests: at 181 days a Free and a Plus row go and an Ultra row stays; at 366 days the Ultra row goes; a row without a profile goes at 181; an account that left Ultra 29 days ago keeps its 200-day-old row, and at 31 days it goes; a failed payment followed by a return within 30 days loses nothing, and leaving again starts a new 30 days; spending credits or changing Free to Plus does not touch `ultra_ended_at`; a user can't write it; when the function fails, the route deletes nothing and answers 500. Its fallback of today deletes everything after 180 days, Ultra's too.
- [ ] **Step 2:** Run: FAIL. Write it. Run: PASS. The privacy text names both periods and the 30 days. Commit. **Live database first, then the website, each only when the user says so.**

## No task yet

- **Item E**, note switches shared between panel and dashboard, needs its own small design. It changes the database, the sync answer and what the panel shows.
- **Item J**, prompts saved from Studio before Task 6 stay out of the extension until their type is changed in the live database. Before the update: count the rows, save their ids so that it can be undone, change only `type = 'general'`, and check with one test account that they arrive in the extension. It needs the user's yes.

## Room for the later releases

Checked against the approved order of releases. Nothing is built for them now, no empty registry and no hidden button. Each has a place:

| Release | What the dashboard gets | Where it goes |
|---|---|---|
| 2 Rules, Check reply | Rules above a project's notes | A row on top of the project's list in `Split`; the rules stay notes |
| 3 Save from any website | A new source on a note | `sourceLabel`, already one function |
| 4 Find notes | Nothing planned | |
| 6 Keep notes current | "Check this", an earlier version | A row's second line; a fold in `Editor` |
| 7 AI help | Actions with a cost | The button of Task 6 and `CREDIT_COSTS` |
| Before the public launch | Export a project | The project's "…" menu |

What makes this cheap is already in the tasks: one list of places, `PLACES` from Task 2, one `Hit` type for search, limits only from `featureLimits()` and `canUseMode()`, and shared parts that know nothing about pages.
