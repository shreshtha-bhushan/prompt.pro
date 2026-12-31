# PromptPro website

The website at app.promptpro.one: the dashboard, the sign-in and legal pages, and the API that the extension uses. Next.js 16 (App Router), TypeScript and Tailwind 3, with Clerk, Supabase, Whop, Upstash and PostHog.

```
npm ci
cp .env.example .env.local    fill it in
npm run dev                   http://localhost:3000
npm run lint
npm run typecheck
npm test
npm run build
```

## Where things are

| Folder | What is in it |
|---|---|
| `src/app/dashboard/` | Home, Studio (`optimization`), History, Library, Analytics, Plans and Billing (`billing`), Settings, Help |
| `src/app/admin/` | Pages for admins only |
| `src/app/api/` | `upgrade`, `autocomplete`, `entitlement`, `extension`, `webhooks`, `sidebar`, `analytics`, `admin`; `optimize` has no caller any more |
| `src/components/workspace/` | The frame and the parts of the dashboard |
| `src/components/charts/` | The charts from bklit; `components.json` names their source |
| `src/ui/` | Parts and colours shared with the side panel in `../panel` |
| `src/lib/plans.ts` | Plans, prices, credits and limits |
| `src/lib/engine/` | How a prompt is upgraded |
| `src/proxy.ts` | Which addresses need a sign-in |
| `content/legal/` | The text of the privacy policy and the terms |
| `eval/` | Compares models and their cost. `eval/results/` stays on your computer |

The addresses of the old site (`/history`, `/library`, `/optimization`, `/settings`, `/prompt-data`, `/about`, `/demo`) lead to the new pages: see `next.config.ts`.

Set-up, all tests, the database, releases and conventions: [docs/development.md](../docs/development.md).
