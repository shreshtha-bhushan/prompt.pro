# Dashboard: weight and speed, before and after

Medians of five loads of each page from a production build, with an empty cache, in Chrome on the same computer, against a stand-in for the database, the sign-in and the AI (`node scripts/measure-dashboard.js`). 300 upgrades and 40 saved texts in the account.

"Main text shows": the first moment the page's main area has 40 characters. "JavaScript sent": compressed, from our own address only.

## Before (30 December 2026, d685cf3)

| Page | JavaScript sent | Main text shows | Largest part shows | Longest task |
|---|---|---|---|---|
| Home | 426 KB | 97 ms | 184 ms | 52 ms |
| Studio | 421 KB | 87 ms | 172 ms | 57 ms |
| History | 436 KB | 140 ms | 368 ms | 0 ms |
| Library | 420 KB | 143 ms | 368 ms | 0 ms |
| Analytics | 523 KB | 144 ms | 420 ms | 53 ms |
| Plans | 415 KB | 133 ms | 236 ms | 52 ms |
| Settings | 434 KB | 89 ms | 404 ms | 0 ms |
| Help | 426 KB | 85 ms | 616 ms | 238 ms |
