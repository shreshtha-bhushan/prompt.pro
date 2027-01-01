# Five legal pages: design

Date: 1 January 2027. Shreshtha picked "five public pages" on 1 January 2027. "My call" marks what Claude filled in.

## Why

PromptPro has a Privacy Policy and Terms. Refunds, acceptable use, retention, security and cookies were only sections of those two, or missing.

## Approaches

- **Five public pages (picked).** Each rule is written in full in one place. Terms and Privacy keep a short summary and a link.
- Only the two missing pages (security, retention). Less to keep up to date, but refunds and cookies stay hard to find.

## What changes

- `/refunds`, `/acceptable-use`, `/data-retention`, `/security`, `/cookies`, from `web/content/legal`, drawn by the existing `LegalPage`.
- Refunds and acceptable use are part of the Terms.
- Public routes, sitemap, robots, the support footer and the Help page link to them.
- A "Cookie settings" button in the footer opens the cookie question again (my call).
- `docs/account-deletion.md`: how a deletion request is handled.

## Not changing

Refund terms, plan limits and retention periods. No contributor agreement yet.

## Left open

No safe-harbour promise to security researchers and no fixed reply time: the owner has to decide those.
