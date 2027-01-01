# Working on PromptPro

## The parts

| Folder | What it is |
|---|---|
| `manifest.json`, `background/`, `content/`, `shared/`, `styles/` | The Chrome extension. Plain JavaScript, no build step. `background/service-worker.js` holds the account, the upgrades and the synced data. `content/` runs in the chat pages. |
| `panel/` | The side panel: Vite, React 19, Tailwind 4. Built into `panel/dist`, which the manifest opens. |
| `web/` | The website at app.promptpro.one: Next.js 16, Clerk, Supabase, Whop, Upstash, PostHog, Tailwind 3. The dashboard and every `/api` route. |
| `web/src/ui/` | Parts and colours that the panel and the dashboard share. The panel imports them as `@ui`. |
| `assets/` | The logo, the extension's icons, and the pictures of the store and the README. One script makes the logo files, for both websites too: see `assets/README.md`. |
| `supabase/migrations/` | The database, in order. The live database holds the same list. |
| `scripts/` | Tests of the extension and the dashboard, the packer, and approved pictures in `scripts/looks/`. |
| `docs/superpowers/` | Approved designs and plans, kept as a record. The code is the truth where they differ. |

The page at promptpro.one is another repository.

**How an upgrade runs:** a chat page or the panel sends `UPGRADE_PROMPT` to the service worker. The worker calls `/api/upgrade` with the account's token. The server checks the plan, reserves the credits, asks a model through OpenRouter and settles the credits, or gives them back if the model fails. Without a connection or an account, the worker rewrites the prompt on the device.

**Accounts:** Clerk signs people in. The browser reads its own rows in Supabase with a Clerk token, under row level security. Credits, plans and billing are written only by the server with the service key.

## Set up

You need Node 24 and Google Chrome.

```
npm ci --prefix web
npm ci --prefix panel
npm install --no-save playwright-core
```

Run the last one in the root folder: the browser tests use it with the Chrome on your computer.

Copy `web/.env.example` to `web/.env.local` and fill it in. Then:

```
npm run dev --prefix web        the website at localhost:3000
npm run build --prefix panel    the side panel
node scripts/pack-extension.js  build/extension, ready for "Load unpacked"
```

The packed extension leaves out `localhost`. To use a server on your computer, load the root folder instead.

If the type check complains about pages that do not exist, delete `web/.next` and build again: Next.js keeps the types of an earlier build there.

## Tests

| What | Command |
|---|---|
| Website: lint, types, tests | `npm run lint`, `npm run typecheck`, `npm test`, all with `--prefix web` |
| Website without unused names | `npx tsc --noEmit --noUnusedLocals` in `web/` |
| Panel | `npm run typecheck`, `npm test`, `npm run build`, all with `--prefix panel` |
| Extension | `node scripts/test-<name>.js`, one file for each subject |
| Side panel in Chrome | `node scripts/test-side-panel.js saved`, then `work`, then `looks` |
| Dashboard in Chrome | `node scripts/test-dashboard.js`, or one part, such as `history` |
| Dashboard against the approved pictures | `node scripts/test-dashboard.js looks`. `UPDATE=1` replaces them: only after the change is approved |

- Every test uses stand-ins. None needs a real account or key.
- Build the panel before the tests with "panel" or "pack" in their name.
- `SKIP_BUILD=1` uses the build in `web/.next`. Do not use it after a change to `web/`.
- The browser tests need a lot of memory. With 16 GB, run two at a time and set `PAGES=2`. `PART=1/3` runs a third of a long one. "Target crashed" and 15 second timeouts mean that the computer was full: run that test alone before you look for a fault.

## Database

1. Add a file to `supabase/migrations/` whose name starts with the date and time. Never change one that has been applied.
2. Every new table needs row level security and its policies in the same file.
3. The tests run the migrations in PGlite: `web/src/lib/__tests__/`.
4. Apply it to the live database before the website that needs it. Keep each migration safe for the version of the website that is already live.

The credits are reset every hour in the database by `reset_due_credits()`. The Edge Function in `supabase/functions/reset-credits` is no longer used.

## Analytics

PostHog counts what people do. The landing page, the web app, the server and the extension send to the same project, so one person can be followed from the first visit to the payment.

| Event | Sent by | Says |
|---|---|---|
| `$pageview`, `$autocapture`, recordings | Landing page and web app, after Accept | Pages and clicks. In the web app without any text |
| `section_viewed`, `get_clicked`, `plan_clicked` | Landing page, after Accept | How far people read, and which button or plan |
| `signed_up` | Server | A new account, with `from` (the button) and `utm_*` (the campaign) |
| `extension_installed`, `extension_authenticated` | Extension | The install, and each sign-in. Not each new token. Both wait until the welcome is done |
| `optimization_run`, `optimization_failed` | Extension, or the server for Studio | `source` is `extension`, `panel` or `dashboard`. With `site`, `mode`, scores, or `error_type` |
| `upgrade_used` | Extension | The result was put into the message |
| `context_attached`, `project_selected`, `project_created`, `selection_saved`, `notes_found`, `rules_checked`, `continued` | Extension | The features of the chat pages and the panel |
| `note_created`, `prompt_saved`, `project_created` | Web app, after Accept | The same in the dashboard |
| `limit_reached`, `plans_opened`, `checkout_started` | Web app after Accept, and the extension | What leads to a payment |
| `checkout_completed`, `plan_canceled`, `plan_downgraded` | Server, from Whop's webhook | The payment, and the end of a plan |
| `input_detection_failed` | Extension | The button found no place on an AI website |

- Never send the text of a prompt, a note, a reply, a title, a name or an email address. `web/src/lib/tracking-privacy.ts` takes the query off every address and hides text in recordings.
- The cookie `promptpro_cookie_consent` holds the answer for promptpro.one and app.promptpro.one. Without `accepted`, PostHog is not even downloaded.
- The extension sends nothing, prompts included, before the user presses **Agree and continue** in the welcome. Autocomplete is off until they turn it on.
- Nothing is sent by `npm run dev` or by a preview of a branch. People with the role `admin` are left out of the reports once they have pressed Accept while signed in.
- `scripts/posthog-setup.ts` is the PromptPro dashboard. Without `--write` it only tries every query. A new event needs a line here and, if it answers a question, a report there: `node scripts/test-posthog-reports.js` checks both.

## Release

- **Website:** Vercel builds `main`. A merge to `main` is a release.
- **Extension:** raise `version` in `manifest.json`, run `node scripts/pack-extension.js`, and upload the packed folder as a zip. The store's texts, answers and pictures are in `docs/chrome-web-store.md`. Try it first by hand with `docs/superpowers/plans/2026-12-30-hand-test.md`.
- A new permission or a new kind of data also changes `web/content/legal/privacy-policy.md` and `SECURITY.md`.

## Branches and worktrees

- `main` is the only long-lived branch. Start each piece of work from the newest `origin/main`: `feat/`, `fix/`, `docs/` or `chore/`.
- One branch for one subject, merged within days. After the merge, delete the branch here and on GitHub.
- Use a worktree only for work at the same time as other work, in `.claude/worktrees/`. Before you remove one, run `git status --ignored` in it: files that Git ignores, such as those in `build/`, are lost with it. Then use `git worktree remove` without `--force`.
- Commit or throw away changes at the end of the day. Uncommitted work in a worktree is what gets lost.
- This repository is public. Never commit keys, exports of real data, or descriptions of open security faults.

## Rules that keep the code small

- When something replaces something else, remove the old one in the same pull request: the pages, the styles, the messages, the packages and their tests.
- A colour, a radius or a movement that both the panel and the dashboard use belongs in `web/src/ui/`.
- Plans, prices and limits live in `web/src/lib/plans.ts`. `panel/src/lib/plans.ts` repeats what the panel shows, so change both.
- The top plan is called **Ultra** on every page and `max` in the code and the database. Do not mix the two.
- A message to the service worker needs a sender and a handler. Remove both together.

## Known limits and later work

- `/api/optimize` has no caller since the panel replaced the popup. Removing it, with its tests, is a decision of its own.
- The two next releases of the plan, "Keep notes current" and "AI help", are not approved and not started. See `docs/superpowers/specs/2026-12-28-expansion-plan`.
- Held back on purpose: Tailwind 4 in `web/`, Whop SDK 2, Motion 15, Node 26 types. See `docs/workspace-reliability.md`.
