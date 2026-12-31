# Dashboard, second round

**Goal:** what the user asked for after looking at the first build on localhost, on 30 December 2026.

**Where:** branch `feat/dashboard-redesign`. Nothing is committed or pushed until the user has checked it on localhost.

## Limits

- The side panel keeps its look and its behaviour. Sizes for the dashboard live in `workspace.css`.
- No change of prices, of the live database or of the server's plan rules. Quick is on every plan, Advanced needs Plus, Max needs Ultra.
- Green stays for the improved score. Charts are grey otherwise. Every chart has a table and works with the keyboard.
- Only true numbers. No "time saved", no invented loading words.

## Tasks

- [x] 1. Larger text: page titles 28 px with the count on a second line, body 15 to 16, small 14, wider pages.
- [x] 2. Home is an overview: the whole star, sharp, in a card with a 48 px greeting and a button to Studio; four key numbers with small charts; recent upgrades; activity; projects. The prompt box goes.
- [x] 3. Name instead of "Account": full name, then username, then the part of the email before @.
- [x] 4. Analytics with the bklit charts (source in `web/src/components/charts`).
- [x] 5. Studio: Enhance, Elaborate, Concise on every plan, no Expert; the mode slider decides the cost.
- [x] 6. History, prompts and notes: filters and sorting, active filters as chips; swipe left to delete; pull down to sync.
- [x] 7. Every delete button: a red bin on hover, and a question before anything is deleted.
- [x] 8. A switch for each rule of a project. A rule that is off is neither sent nor checked.
- [x] 9. The rule reader understands "must not be over 60 words" and "never say cheap".
- [x] 10. Loading: each page shows its own outline; the full-screen star only when the app opens and on signing in or out.
- [x] 11. Sign in, sign up, code and password screens in one design; Clerk's account window is not squashed any more.
- [x] 12. "Plans and Billing".
- [x] 13. All tests, every page looked at, then the report.
