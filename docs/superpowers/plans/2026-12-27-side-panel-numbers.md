# Side panel: how fast it is

Measured on 28 December 2026 with `node scripts/measure-panel.js`, five times each. It loads the packed extension in Chrome with an empty profile, opens **Chrome's real side panel** from a script, and measures in it. The account has 50 upgrades, 20 prompts and 20 notes. Nothing goes to a server.

The computer: Intel Core i5-12450H, 16 GB, 144 Hz screen, **on mains power**, with the finished code.

| What | Target | With the graphics card: median (worst) | Without it: median (worst) |
|---|---|---|---|
| Cold start: Chrome just started, first opening, until Upgrade can be pressed | 600 ms | 316 ms (478) | 200 ms (207) |
| Warm start: opened again | 250 ms | **464 ms (480), missed** | 81 ms (90) |
| First drawing of History | 100 ms | **104 ms (104), missed** | 56 ms (64) |
| First drawing of Library | 100 ms | 40 ms (72) | 40 ms (40) |
| First drawing of Context | 100 ms | 80 ms (88) | 32 ms (40) |
| First drawing of the profile | 100 ms | 24 ms (48) | 32 ms (40) |
| Scrolling 50 rows of History: frames within 17 ms | 95% | 99.8% (99.6) | 95.2% (92.5) |
| Memory after ten minutes and 50 tab changes | under 25 MB, not growing | 4.3 MB (4.3) | 4.2 MB (4.2) |
| At rest for a minute: processor use of pages and graphics | under 1% of a core | 0.1% (0.1) | 0.1% (0.1) |

Memory grew by 0.06 MB in the last five of the ten minutes. The ten minutes ran before the last fix below. A shorter run after it (50 tab changes in one minute) ended at the same size.

Chrome's very first opening after the extension is installed takes 531 ms (547) with the card and 184 ms (214) without. Chrome builds everything it draws with then, and keeps it for later.

## On battery

An earlier version, before the last fix below, was measured on battery with the processor held at about 2.0 GHz. With the card: cold start 718 ms, warm start 242 ms, History 128 ms, Context 136 ms. Without it: cold start 460 ms, warm start 208 ms, History 104 ms, and 75% of the frames in time while scrolling. The finished code has not been measured on battery.

## Why two targets are missed

- **Warm start with the card** has two outcomes: 94 and 147 ms, or 464 to 480 ms. Without the card the same code takes 81 ms, so the panel's own code is not the cause. An earlier trace of a cold start showed Chrome's graphics process busy at that moment, preparing what it draws with. That is the likely cause here too, but the slow warm starts themselves were not traced.
- **History with the card** is 4 ms over: 50 rows.

## What was found and changed on the way

- **Spinners that nobody sees kept turning.** Every button that can show a spinner had an invisible one running. At rest this took about 40% of a processor core, for as long as the panel was open. Now it is 0.1%, and a test looks for anything that moves at rest.
- The first start of the moving star held up the whole panel for about 3 seconds. A worker builds its program now, and the star starts only after 3 seconds, once nobody has pressed anything for a second.
- History draws only the rows that can be seen.

## How to read this

- These are our own targets. Nothing in the design was changed to meet them.
- Under 20% battery, Chrome's Energy Saver draws every page at 30 frames a second. The script turns it off in its own profile.
