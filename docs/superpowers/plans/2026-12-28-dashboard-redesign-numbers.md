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

## After (30 December 2026, with rules, finding notes and export)

Measured in the evening, when the same computer was about three times slower than in the morning. So the old dashboard was measured again a few minutes later, and only these two columns can be compared. Medians of three loads.

| Page | JavaScript, old | new | Main text shows, old | new | Largest part shows, old | new | Longest task, old | new |
|---|---|---|---|---|---|---|---|---|
| Home | 426 KB | 335 KB | 358 ms | 361 ms | 600 ms | 588 ms | 168 ms | 80 ms |
| Studio | 417 KB | 339 KB | 254 ms | 418 ms | 916 ms | 728 ms | 135 ms | 80 ms |
| History | 432 KB | 329 KB | 321 ms | 692 ms | 484 ms | 728 ms | 161 ms | 71 ms |
| Library | 416 KB | 344 KB | 283 ms | 675 ms | 452 ms | 704 ms | 160 ms | 75 ms |
| Analytics | 519 KB | 329 KB | 294 ms | 368 ms | 536 ms | 748 ms | 179 ms | 76 ms |
| Plans | 411 KB | 322 KB | 278 ms | 342 ms | 888 ms | 688 ms | 144 ms | 98 ms |
| Settings | 430 KB | 323 KB | 279 ms | 356 ms | 1080 ms | 644 ms | 163 ms | 67 ms |
| Help | 422 KB | 322 KB | 276 ms | 362 ms | 420 ms | 660 ms | 118 ms | 75 ms |

Layout shift is at most 0.001 on every page.

**What is met:** every page shows its main content within 2.5 seconds at normal speed, sends a fifth to a third less JavaScript, and has shorter tasks.

**What is not met:** "not slower than before" for the first text, on every page but Home. History and Library show grey lines until the list is there, where the old pages showed words of their frame first. Their largest part also comes about 250 ms later in this measurement; in the morning it was 40 ms later on History and 90 ms earlier on Library. Analytics and Help are about 200 ms later.

**Answer to a press** (opening Search) with the processor four times slower: 160 to 376 ms, over the limit of 200 ms on most pages. In the morning it was 32 to 72 ms at normal speed. The first opening takes longest: the browser works out the styles of the whole page again when a dialog opens over it. The second opening is about twice as fast.
