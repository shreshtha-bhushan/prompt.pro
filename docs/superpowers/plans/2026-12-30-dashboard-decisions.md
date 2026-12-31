# Dashboard: decisions taken while building

Each line says what was decided, why, and what it costs if it was wrong. Taken on 30 December 2026 without asking, because the user was away.

## Task 1

- vertex shader of the package copied verbatim into ui/star-vertex.ts, a test compares it with the package - importing the package on the server/first paint pulled it all in - cost if wrong: a package update fails one test
- moved .ts tests renamed .test.tsx and run with Vitest; ui tests no longer run in the panel's plain mode - the plan runs them in web/ only - cost: plain mode of a shared part is seen by the panel's own 220 plain tests only
- test set-up kept twice (panel, web) - each app has its own Vitest - cost: two small files to keep alike
- react-hooks/refs is a warning for web/src/ui - 9 places read refs on purpose while drawing, unchanged since the panel shipped - cost: a new wrong ref read there is only a warning
- ui.css nested inside :where(.pp) instead of selectors starting with .pp - globals.css has its own .card and .bar - cost: browsers without nesting get the lowered form from the build
- NavBar takes tab null; dashboard icons are in the shared list - Task 2 needs them - cost: 1 KB in the panel

## Task 2

- the room for a third pane is measured on .main, not on Split - Split always fills .main, and the toolbar needs the answer too - cost: a Split that does not fill the page would need its own measurement
- entitlement.ts got `found` - without a profile the sidebar would show 50 credits as if it knew - cost: none seen
- scripts/test-dashboard.js and lib/dashboard-sample.js started now, not in Task 10 - every task needs the same browser checks - cost: none
- shared class `.card` stays the panel's own; no dashboard part may use it (test) - globals.css styles .card - cost: none

## Task 3

- search is a native dialog, not role=dialog with inert set by hand - the browser keeps the rest out of reach also over an open sheet, whose typed text stays - cost: none seen
- a typed * stands for any one character - PostgREST reads * as % and has no way to escape it - cost: "a*b" also finds "axb"
- projects are found in the sidebar's list, not on the server - they are there already - cost: none found while that list could not be read
- the server gives the user id to the window (Shell userId) - useAuth knows it only after Clerk's script has loaded - cost: none
- findSaved gets an optional abort signal; it throws when a part fails - an incomplete result must not say "no matches" - cost: none

## Task 4

- `useUndoDelete` has no `onFailed` — the hook itself brings the row back and says so — a page that wants its own message has to add it.
- a delete is sent 6.2 s after it was asked for, also from another page — the Undo stays for 6 s — closing the tab inside those seconds means nothing is deleted.
- search asks once per column instead of an or() filter — typed text never becomes part of a filter — two requests per search.
- "Biggest improvement" compares the newest 1,000 upgrades that have a score and says how many days that is — no database change allowed — older jumps are left out for very busy accounts.
- `renew` added beside `mergeRows`, and a re-read part of the list decides the order — a deleted row made an older one jump to the top — none known.
- `draft.ts` is made here, Studio takes the text only from Task 6 — "Open in Studio" needs both — between the two commits the text is not taken over.
- `web/src/ui/Changes.tsx` is a copy of the panel's, which keeps its own — Tasks 2-10 may not touch the panel — two copies to keep alike.
- extra files List.tsx, address.ts, save-prompt.ts, settled.ts — used again by Task 5 — none.
- an empty history is one centred message instead of an empty list and item — phones see it too — none.

## Task 5

- a base text over 6,000 encoded characters is compared by reading it first, then only its first and last 200 characters in the update — a longer address would be refused — a change in the middle within the same moment by another tab could be lost.
- kept.ts holds what stays in the browser for switches and edits — both need the same — none.
- a prompt can no longer be turned into a note in the dashboard — the new design has a place for each — someone who used that has to copy the text.
- "Delete all" is for prompts only, notes stay — the design keeps notes with their project — notes are deleted one by one or with their project.
- the plan's limits for saved prompts and notes are explained and kept in the dashboard before saving, for prompts too (before, only the extension did) — the plan asks for it for notes, the price page names both — a Free account over the limit can't add more there.
- a note can be moved to another project from its editor, with Undo — the old page could do it in its form — none.
- after a clash only "Keep mine" and "Use the newer one" are shown, no Save — two choices, no third that does the same — none.
- on phones the count stands under the page's name — it was cut off beside it — none.

## Task 6

- the real Quick upgrade was made against the stand-in server and its database, not a live account — no real keys are used here — a difference on the live server would show only at release; it is on the release list.
- a failure repeats the server's words on credits and says nothing about them otherwise — nothing may be claimed unconfirmed — less comfort in rare failures.
- Studio and Home are two commits made from one working tree; the shared score part of List.tsx came with Studio — they were built together — none.

## Task 7

- the dashboard has its own still star (104 KB) and settings from the prototype — the panel's picture is cut for 204 px — one more picture to renew when the star changes.
- the extension link stays the old one — no version is in the store — must change at release.
- half-written text on Home stays in this tab's storage — it survives a change of page — none.

## Task 8

- credits and modes come from the summary of the ledger that is live (usage_summary), by UTC days; everything else by the user's days, and the page says so — no database change is allowed — around midnight a credit can stand on the day beside its upgrade.
- getAnalytics keeps its name but sends facts only; lib/usage.ts is deleted — the browser counts now — none.
- upgrades are read as the user, so the database's own rules apply; the ledger with the service key, for the signed-in account only — the ledger has no rule for users — none.
- an account whose plan could not be read gets an error with Try again, not the Free view — as today — none.

## Task 9

- "Cancel in Whop" stands where "Select Plan" for Free was, which opened the payment page of Plus — cancelling is done in Whop — none.
- history in the plan table is historyKeptDays (180, 180, 365), not the 30 and 90 days in PLAN_CONFIG — that is what is really kept — the public price page still says 30 and 90.
- settings are sent to this page's own address instead of "*" — the extension's script reads them in the same page — none seen.
- Help has pages, shortcuts, privacy and terms; no answers and no contact row — the answers wait for the user's check, and there is no support address — a thin page until then.
- a contrast check of every text was added to the page checks now — pictures showed two faults that tests did not — none.

## Rules, web notes, find, export and settings

- Copy to project makes no new switch choice in the extension; only the browser switch is off - each keeps its own switches - cost: the copy is on in the extension after sync unless it is web text there.
- "Rules" are always the first row of a project, also in a search without matches elsewhere only when they have the word - cost none.
- saveSetting answers true/false, not three words - the page knows already whether an extension answers - cost none.
- the extension reports the panel defaults where nothing is stored (siteMemory on, noFluff on), though content/main.js reads a missing siteMemory as off - same words in both places - cost: old difference in the chat script stays.
- Studio shows 5 notes and "Show all N notes" from 7 on - otherwise Strategy is out of sight - cost: one press.

## After the review

- copy to project is off in Studio but on in chats — switches count per browser in Studio only, the list says so — cost: a surprise in chats.
- siteMemory shown as on where nothing is stored, main.js treats it as off — older difference, content/ belongs to the other session now — cost: the page can show "Remember each site" on while chats don't.
- subscription to projects/DELETE not added — a table outside the publication breaks the whole channel; the news come with focus — cost: two windows side by side stay different until one is clicked.

## Small things left as they are

- With more than 10,000 upgrades, the note about missing ones checks only the current period, so the figure for the period before can be too low.
- Eight components without any use, and `data.json`, were there before this work and were left: `chart-area-interactive`, `data-table`, `nav-documents`, `nav-main`, `nav-secondary`, `nav-user`, `section-cards`, `site-header`.
- `filterNotes` and `deleteProjectWarning` in `library-notes.ts` are used only by tests now.
- The part that shows changes in a text exists twice, in the panel and in the dashboard.
- "Save to Library" outside the Library does not check the plan's limit first.
- `help/layout.tsx` repeats the title and description of its page.
