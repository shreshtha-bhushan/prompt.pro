# Product analytics: design

Approved in chat on 1 January 2027: "go ahead with posthog, but keep cookies on landing page".

**Why:** to see which sources bring people to promptpro.one, whether they press Get, sign up, make a first upgrade, come back and pay.

## What is built

1. **Repair.** Events reach PostHog for visitors who are not signed in and for the extension. The visitor's identity is reset only when somebody signs out, not on every page without an account. The page on which somebody accepts is counted.
2. **Nothing private.** Recordings and click tracking hide all text on the screen and all attributes. Addresses are sent without their query, except campaign names. The web app sends the account ID and role, not the name or the email address.
3. **Landing page.** The same PostHog project, behind a cookie banner. The choice is a cookie for promptpro.one and its subdomains, so the web app does not ask again. Without Accept, nothing of PostHog is loaded. Events: `$pageview`, `section_viewed`, `get_clicked`, `plan_clicked`.
4. **Sign-up source.** The Get and plan links carry the place that was pressed and the campaign. It works without cookies, because it is part of the link.
5. **Web app.** From the server: `signed_up`, `optimization_run` and `optimization_failed` for the dashboard only (the extension reports its own), `checkout_completed`, `plan_canceled`, `plan_downgraded`. In the browser, after Accept: `checkout_started`, `project_created`, `note_created`, `prompt_saved`, `limit_reached`.
6. **Legal pages** say the same as the code.

No event holds the text of a prompt, a title, a project name or a link.

## Approaches

- **PostHog in all three places, cookie banner on the landing page (chosen).** Follows one person from the first visit to payment, if they accept. Costs a banner, and those who decline are only in Vercel's counter.
- PostHog without cookies on the landing page. No banner, but somebody who returns another day is a new visitor.
- Google Analytics on the landing page. Better with Google Ads, but a second tool that does not know the product.

## Calls made while building

- Vercel's visitor counter stays. It counts everybody, without cookies.
- Somebody who declines is not counted in PostHog at all, not even anonymously: the Cookie Policy promises that.
- Limits on credits are in `optimization_failed` with `error_type`; `limit_reached` is for notes and saved prompts.

## Not part of it

Feature flags, A/B tests, Google Ads, and the reports inside PostHog, which need its first real events.
