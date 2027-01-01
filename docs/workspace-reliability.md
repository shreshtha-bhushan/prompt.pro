# Usage reporting and workspace maintenance

## Release

1. Apply supabase/migrations/20261228085552_usage_summary.sql to the target database first. Verify service_role can read the three tables and call public.usage_summary(text, integer). The function is invoker-only and uses the server-authenticated Clerk ID. The browser cannot call it directly. Check the profile and ledger schema against the migration before applying it.
2. Compare a test account's settled transactions against the 7-day report. Test another account and the failure state. Then release the web app and package the extension. Existing endpoints and extension request formats remain available.
3. Roll back the app first if needed. The migration is additive. Once all consumers are rolled back, the usage_summary function and the ledger_usage_account_date and ledger_usage_ref indexes may be dropped. No history is rewritten.

Reports end on today's UTC date. The 365-day view hides comparisons because two years of history are unavailable. Activity reflects retained history. Paid mode counts use ledger reasons and costs use signed deltas. The reservation records mode, cost and ID at execution. Its linked ledger debit survives reservation cleanup. Zero-cost runs have no debit and are excluded from paid mode counts. A linked refund cancels the original debit. Older unlinked refunds use their posting date because matching them to prompts would require guessing. Never reconstruct a historical charge from the strategy.

## Verification

Use Node 24. In web run npm ci, npm run typecheck, npm test and npm run build. Database tests use PGlite with synthetic accounts, not production credentials. The telemetry transport test uses a mock.

See `docs/development.md` for every test and how to run it.

## Dependency decisions

Dependabot does not offer the major updates that are held here (`.github/dependabot.yml`). Take each of the others as a pull request of its own.

| Package | Decision and check |
|---|---|
| Tailwind 4 in `web/` | Held. It needs the PostCSS plugin moved and the v3 directives in globals.css changed. Compare with `test-dashboard.js looks`. |
| Whop SDK 2 | Held until the client in whop.ts, the entitlement checks and billing in the sandbox are tested with it. |
| Motion 15 | Held until the page changes and reduced motion are checked. |
| Node 26 types | Held until the website runs on Node 26. The tests use Node 24. |
| Upstash rate limiter and Redis | Update together. Check the rate limit headers and the timeouts. |
| PostHog browser SDK | On its own. Check consent, opt-out and that a page change is counted once. |
| React and React DOM | Together with their types. Check hydration and the Clerk screens. |

TanStack Table and uuid are no longer used.

## Branch cleanup

scripts/merged-tips.txt records branch tips that were verified as ancestors of main: 24 at 4767023, and the later ones at 30e8cef. Run bash scripts/cleanup-merged.sh to preview on an authenticated checkout. The --apply option deletes only unchanged, still-merged branches using a Git lease. Keep this list as a recovery record. To restore a branch use git push origin SHA:refs/heads/NAME with the matching recorded SHA and name.
