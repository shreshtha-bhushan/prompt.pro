# Product analytics: plan

**Goal:** PostHog counts the path from the landing page to payment, without private text.
**Spec:** `docs/superpowers/specs/2027-01-01-product-analytics-design.md`
**Branches:** `feat/product-analytics` here and in PromptProLanding. Work is done in one session, test first.

## Constraints

- Consent cookie: `promptpro_cookie_consent`, `accepted` or `declined`, one year, `Domain=promptpro.one` on that domain and its subdomains.
- Browser events only after Accept. Server events are keyed by account ID.
- A source is `from`, `utm_source`, `utm_medium` and `utm_campaign`; each 1 to 64 letters, digits, `.`, `_`, `-`. Anything else is dropped.
- Nothing in the tests is sent to PostHog.

## Review focus

- An address with a token or an ID in its query: only the path is sent.
- A source in the sign-up link that somebody wrote by hand: bad values are dropped.
- A visitor who accepted, opens the sign-up page and is not signed in: keeps the same identity.
- The same upgrade sent twice after a lost answer: one event.
- PostHog is down or has no key: sign-up, upgrade and checkout work as before.

## Tasks

- [x] 1. `web/src/proxy.ts`, `web/next.config.ts`: leave `/ingest/` out of the sign-in guard, no redirect for a slash at the end. Test: `proxy.test.tsx`.
- [x] 2. `web/src/lib/consent.ts` (`readConsent`, `writeConsent`) and the banner. Test: `consent.test.tsx`.
- [x] 3. `web/src/lib/tracking-privacy.ts` (`bareAddress`, `withoutAddresses`), `posthog.ts`, `posthog-provider.tsx`. Test: `posthog.test.tsx`.
- [x] 4. `web/src/lib/signup-source.ts` (`signupSource`), the sign-up page, `profile-store.ts` (`onCreated`), `entitlement.ts`. Tests: `signup-source.test.ts`, `profile-store.test.ts`.
- [x] 5. `web/src/lib/upgrade-event.ts` (`upgradeEvent`), `/api/upgrade`, `/api/webhooks/whop` (plan on the person). Test: `upgrade-event.test.ts`.
- [x] 6. Dashboard events in the library, Studio, project form and checkout. Tests beside them.
- [x] 7. Landing page: `lib/visit.ts`, `lib/analytics.ts`, `components/landing/cookies.tsx`, rewrites. Test: `lib/visit.test.ts`.
- [x] 8. Privacy Policy, Cookie Policy, `.env.example`, `docs/development.md`.
- [x] 9. The dashboard in PostHog: `scripts/posthog-setup.ts` (43 reports in 7 parts). Test: `scripts/test-posthog-reports.js`.
- [x] 10. All tests, and both sites in Chrome with PostHog's answers replaced.
