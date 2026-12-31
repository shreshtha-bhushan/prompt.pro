# For coding agents

Read `docs/development.md` first: the parts, set-up, tests, database, releases and conventions.

- This repository is public. Never commit keys, real user data, private audits or descriptions of open security faults. Never push `refs/recovery/*`.
- Ask the owner before a change to the live database, a push to `main`, a forced push, or the deletion of a branch on GitHub.
- `content/`, `background/` and `shared/` are plain JavaScript without a build step. Only `panel/` and `web/` use React.
- A change to how something looks needs the owner's approval before `UPDATE=1` replaces the approved pictures.
- `web/` uses a newer Next.js than you may know: see `web/AGENTS.md`.
- Before you say that something works, run its tests and read their output. Never skip or weaken a failing test to make it pass.
