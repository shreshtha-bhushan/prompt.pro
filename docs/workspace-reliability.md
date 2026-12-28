# Usage reporting and workspace maintenance

## Release

1. Apply supabase/migrations/20261228100000_usage_summary.sql to the target database first. Verify service_role can read the three tables and call public.usage_summary(text, integer). The function is invoker-only and uses the server-authenticated Clerk ID. The browser cannot call it directly. Check the profile and ledger schema against the migration before applying it.
2. Compare a test account's settled transactions against the 7-day report. Test another account and the failure state. Then release the web app and package the extension including shared/foundations.css. Existing endpoints and extension request formats remain available.
3. Roll back the app first if needed. The migration is additive. Once all consumers are rolled back, the usage_summary function and the ledger_usage_account_date and ledger_usage_ref indexes may be dropped. No history is rewritten.

Reports end on today's UTC date. The 365-day view hides comparisons because two years of history are unavailable. Activity reflects retained history. Paid mode counts use ledger reasons and costs use signed deltas. The reservation records mode, cost and ID at execution. Its linked ledger debit survives reservation cleanup. Zero-cost runs have no debit and are excluded from paid mode counts. A linked refund cancels the original debit. Older unlinked refunds use their posting date because matching them to prompts would require guessing. Never reconstruct a historical charge from the strategy.

## Verification

Use Node 24. In web run npm ci, npm run typecheck, npm test and npm run build. Database tests use PGlite with synthetic accounts, not production credentials. The telemetry transport test uses a mock.

The extension and web share radii, motion and meter tokens. Edit shared/foundations.css and copy it to web/src/styles/foundations.css for the standalone web build. The layout test enforces parity. Run python scripts/layout-baseline.py from root with Python Playwright, Chromium and tsx 4.23.16 resolvable from web. Set CHROMIUM to override the executable. The fixture uses the actual compiled analytics skeleton at five widths and popup header at 400px with scripts and remote fonts disabled. It compares geometry, colors and radii. Use --record only after reviewing intentional changes.

## Dependency decisions

Reviewed the manifest and lockfile changes for each PR against its merge base. Keep these independent from billing changes. These are review decisions, not claims that the proposed versions passed integration tests.

| PR | Decision and check |
|---|---|
| 28 | Stage the Upstash rate limiter and Redis together. Verify rate limit response headers and store timeouts. |
| 29 | Hold TanStack Table 9 until data-table.tsx sorting, selection and pagination are migrated and exercised. |
| 30 | UUID patch is a low-risk separate candidate. Confirm lockfile integrity and UUID generation in both runtimes. |
| 31 | Hold Node 26 types until the deployment runtime matches. Tests here use Node 24. |
| 32 | Stage PostHog browser SDK separately. Test consent, opt-out and duplicate captures on navigation. |
| 33 | Hold Whop 2 pending compatibility tests for the SDK client in whop.ts, entitlement checks and sandbox billing. |
| 34 | Align React DOM and its types before changing React. Check hydration and Clerk rendering. |
| 35 | Hold Tailwind 4 until migrating PostCSS and the v3 directives in globals.css. Check layout baselines. |
| 36 | Hold Motion 15 pending route transition and reduced-motion checks. |
| 37 | Autoprefixer is a separate candidate. Build CSS and compare browser output with the current Tailwind stack. |

## Branch cleanup

scripts/merged-tips.txt records the 24 non-default branch tips verified as ancestors of main at 4767023. Run bash scripts/cleanup-merged.sh to preview on an authenticated checkout. The --apply option deletes only unchanged, still-merged branches using a Git lease. Keep this list as a recovery record. To restore a branch use git push origin SHA:refs/heads/NAME with the matching recorded SHA and name.
