# Side panel: decisions made while building

The plan and the design left these open, or they had to be decided differently. Each line says what was decided, why, and what it costs if it is wrong. The panel is not released, so each can still be changed.

## Task 1

- test scripts got PART/PAGES splitting and scripts/lib/finish.js, not in the plan — the browser suites took minutes and crashed on this loaded computer — costs only test tooling if wrong. The seven picker tests that ran out of time in the split run each passed alone.

## Task 2

- a deleted item leaves promptDb at once and is kept in its pendingDeletes entry (`removed`, with its place) — so every reader hides it without knowing about pendingDeletes, and Undo puts it back where it stood — if wrong, only Undo's place in the list.
- saving a prompt again while its delete waits cancels the delete — sending it would remove the new copy too — costs nothing if wrong.
- failed answers also carry a `message`, as the context messages do.
- a pending delete has no timed retry while offline; it goes at the next worker start, sync, sign-in or `online` — a timer over 30 s would not outlive the worker.

## Task 3

- a finished upgrade goes to History when it arrives, not when it is closed or after a day — the design says so ("saved by the service worker when it arrives, because it has been paid for"); the entry itself then goes after a day — if wrong, a result you closed without using is in History.
- Try again on a `lost` upgrade asks for the same request ID while it is under 10 minutes old, unless the server had cleared the result — so it can't be charged twice.
- with AI optimization turned off in the settings, an upgrade from the panel is the free basic rewrite, as in the chat today.
- an unknown or never-sent upgrade older than 10 minutes is not sent again by itself — nobody expects a charge the next morning.
- `background/upgrades.js` also holds the chat button's request code, so two old text checks (batch 1, batch 5) now read that file.

## Task 4

- the bridge answers one message at a time, and closes an open chat preview before it writes — two writes at once could mix — a slow write delays the next one.
- Add notes asks the worker for the newest notes first — the panel may have changed them just now.
- notes the user edited in the message count as the user's own words, so an upgrade reads them as text.
- the page's own toast shows only for the page's own buttons; the panel says what its buttons did.
- a {{blank}} with the same name but another default is now filled too — the old code left it in the prompt.
- a replacement is refused when the user typed meanwhile, so nothing they wrote is lost.

## Task 5

- no `motion` library — the prototype's own CSS and pointer code already is the adapted version, and the panel opens faster without it — movements that need springs would be more work later.
- Tailwind is imported as theme and utilities only; the prototype's CSS is one component layer, with beUI's colour names mapped to our values.
- @paper-design/shaders is pinned to 0.0.77, the version of the dashboard, so the star looks the same.
- the still star is two pictures (Home, and a tall one for Welcome and waiting) next to star.png for the shader — one picture can't fit both places.
- an upgrade whose tab was closed before the panel opened shows in every window's panel — a paid result must not get lost — it can show in two windows.
- after "Reload this page" the panel quietly tries twice more (0.5 s, 1.5 s) — a page that just loaded can get our code late.

## Task 6

- SwipeRow takes { label, run } per side; the bin and the arrow are part of the row, because they move with the finger.
- the comparison of each part with the prototype is made on the finished screens (Tasks 7 to 11), where size and place are real.
- the letters of a changing label (Swap) came with the stateful button instead of in Task 12, because the button's words need it.

## Task 7

- deleting a project asks first in a drawer, in place of the prototype's Undo — the server deletes a project with its notes at once, so Undo could not bring them back — costs one more press.
- "Use the basic rewrite" (no credits, or session ended) upgrades with the basic rewrite once and leaves AI optimization on — the setting is the user's — costs nothing.
- an upgrade whose plan is not known yet is shown with its AI price; an admin is never out of credits — the server has the last word on credits — a wrong label for a moment at worst.
- a strategy, tone, mode or switch shows at once and follows storage again after 1.5 s, so a refused change goes back by itself.
- the ways to upgrade, sign in and plans are given by App (lib/go.tsx); Tasks 8, 10 and 11 fill them. Until then plans opens the website as the popup does.
- a note's "Open the chat" is only offered for an address of the four chats, because the address comes from the server.
- a chat page from before the installation gets its own card, "Reload this page", with a warning to copy an unsent message first.

## Task 8

- a quick change stores `change` and `original` with its Upgrade in the worker — History keeps the message it all began with, and the panel can show the earlier text again after it was closed — cost if wrong: two extra stored fields.
- quick changes without AI are small fixed additions made by the worker (`BASIC_CHANGES`); Shorter is not offered there, as nothing on the device can shorten a text well — cost if wrong: one button fewer in Basic.
- pressing a chosen quick change again goes back to the text before it, free, with Undo — follows the prototype's aria-pressed chips.
- errors carry the HTTP `status`, so the panel picks the next step by status and not by the server's code names; 402/403/413 lead to plans, or to the basic rewrite on the top plan.
- "New chat" that got its address after the first message counts as another chat; Copy is offered (plan's rule kept).

## Task 9

- History does not say "Plus keeps 90 days" as the prototype does — the plans say 30/90/365 days but the website says history is deleted after 180, and nothing removes it by plan, so the sentence could be untrue — cost if wrong: one line of text less.
- "See older upgrades" uses a new worker message OPEN_HISTORY beside OPEN_LIBRARY, as only the worker knows the account's address.
- the panel answers a refused delete with UNDO_DELETE, which the worker already accepts to clear the message, so it is said once.

## Task 10

- `signIn` has no 'cancelled' state — the table asks for storage as it was before, so Cancel removes the key — costs nothing if wrong.
- with an account whose session ended, the second choice after 10 minutes is "Not now", not "Use without an account" — that account stays on the device, so the other words would be untrue — one label if wrong.
- "Back to ChatGPT" takes the place of the four sites on Home while our website's tab is in front, and goes once the user is back or the chat is closed.
- "Hide tip" stores `upgraded: true`, as nothing else reads that key — if wrong, one more key.
- installed before but never opened (an update with no account and no skipLogin) gets the welcome.
- an account that comes to a guest without this window waiting for it restarts nothing; one that goes away, or another one, starts the panel again.

## Task 11

- the calendar also counts upgrades on this device that the account has not counted yet (more on the device than in `activity` for that day) — the account only counts at the next sync, so today's work would be missing — if wrong, a day may show one more until the next sync.
- a lower plan opens the dashboard's billing page, a higher one the checkout with that plan — the checkout page can't change a plan down — if wrong, one more click.
- new worker messages OPEN_ACCOUNT, OPEN_BILLING, OPEN_PRIVACY, and a plan in OPEN_UPGRADE — the panel must not build addresses itself (test host) — costs nothing.
- with an ended session Profile shows "Sign in" in place of Sync now — a sync can't work then.
- the sign-out warning counts what has not reached the account (upgrades, prompts, notes, deletions) — design line 165 asks what would be lost.

## Task 12

- the part for changing words stays `ui/Swap.tsx` (<Swap>), not SwapText — it exists since Task 6 and is used in many places — cost if wrong: a rename.
- `flyStar` answers with a promise (resolved when the star is away) instead of void — the label must follow the star — cost: none.
- greeting words rise in 300 ms, not the prototype's 400 — the 320 ms limit wins — cost: slightly quicker greeting.
- the star asks for `failIfMajorPerformanceCaveat` first, and without a graphics card draws a small star 15 times a second — changed on 2026-12-28, when it turned out that turning off graphics acceleration in Chrome left only the still picture; at full size the processor needs more than 8 cores, this way about half of one — cost: a coarser grain there. Chromes without WebGL keep the still picture.
- pages and drawers moved by styles.css are only reported to the stage; a press lets them finish, and ends the flight and the score at once — they can be caught on their way — cost: none seen.
- "Inserted" shows 420 ms before the message with Undo comes, as in the prototype — cost: Undo is 0.7 s later than before. The text is in the chat at once.
- two quick presses on Insert or Replace count as one — the second used to replace what Undo goes back to, or to ask about the user's own change.
- "saved" also makes the finish sound, as in the prototype.

## Task 13

- the moving star starts after 3 s and 1 s without a press — its start holds the graphics card and with it every drawing — cost if wrong: a still star for 3 seconds.
- memory is measured in 5 panels at once, and the real side panel is opened by a script (chrome.sidePanel.open from a page of the extension) in place of by hand — cost if wrong: none seen.

## Task 14

- worker messages that only the popup sent are removed (GET_AUTH_TOKEN, SAVE_HISTORY_LIBRARY, CLEAR_HISTORY, MARK_LIBRARY_SYNCED, DELETE_HISTORY_ENTRIES, CONTEXT_FLUSH, CONTEXT_CLEAR, and INJECT_TEMPLATE in the page) — nothing sends them any more, and one gave out the session token — cost if wrong: add one back.
- the pack holds assets/icons and not all of assets/ — assets/images (1.2 MB) belongs to the README — cost if wrong: one line.
- done before Task 13's numbers were finished, because the battery ran out during them — costs nothing.
- an answer from our website before the panel has heard of the website's tab is a fault of the test stand, not handled in the panel — Chrome tells the panel at once and a page takes far longer to load — cost if wrong: "Back to ChatGPT" is missing once.

## After the review

- the reviewer runs on Opus 5.6, not Fable 5.2 — Fable refused with "requires usage credits", and buying credits is the user's decision — cost if wrong: a somewhat weaker review.

## Task 14

- step 4 (by hand in the user's own Chrome) is left to the user and listed in the release notes — only they can do it — cost if wrong: a fault that shows only on the real sites is found by them.

## After the review

- Insert offers "Keep my message" and "Replace anyway", as the other questions do, not "Add below it" — one pattern, no new editor operation — if wrong: joining two texts by hand
- unsent data of a signed-out account waits on the device for 30 days, then goes; "Sign out" in the panel removes it at once — nobody loses work by a second sign-in, and it is not kept for ever — if wrong: on a shared computer it stays in Chrome's storage for up to 30 days, not shown to the other account
- items too long for the account stay on the device and are never cut — cutting would lose words silently — if wrong: they are missing on the website
- an upgrade shows in every window after its own tab is closed — else its paid result would be lost — if wrong: one more notice in another window
- the chat's own Upgrade button can fall back to a basic rewrite after a lost connection although the server may charge; as before this work — if wrong: a rare credit without the AI result, until that button uses the new way too
- the chat's own button can use a website sign-in cookie; as before this work — if wrong: it can use another account than the panel shows, when the two differ
- our code in chat pages may send CONTEXT_*, UPDATE_SETTINGS, GET_DATABASE and CLEAR_AUTH_SESSION; as before this work. A web page itself can't — if wrong: a chat page's own process, once taken over, could read notes
- the device keeps 50 upgrades, so of more than 50 unsent ones the oldest go; as before this work — if wrong: old upgrades lost after a long time offline
- an upgrade sent to the account later gets the day of the sync there — changing that needs the server — if wrong: a wrong day in the calendar
- deleting a project asks first and has no Undo; the calendar can be one ahead until the next sync — if wrong: one more press; a number off by one for a moment
- when the panel opens on a newer upgrade, an older failed one is not shown — the newer one is what the user waits for — if wrong: a failure without a notice
- "Syncing" can stay on screen if Chrome stops the worker in the middle, until the next sync — nothing is lost — if wrong: a wrong word for up to some minutes

## Small faults left as they are

- Sign in after a quick change that failed closes the page. Edits made to that result are lost; the result itself is in History.
- When the sign-in can't be renewed for a moment, the panel says "Sign in to upgrade" in place of "Try again". Nothing is charged.
- `background/analytics.js` is shipped but nothing loads it. It was so before.
