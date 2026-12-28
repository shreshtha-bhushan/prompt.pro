# Side panel: how fast it is

Measured on 28 December 2026 with `node scripts/measure-panel.js`, five times each. It loads the packed extension in Chrome with an empty profile, opens **Chrome's real side panel** from a script, and measures in it. The account has 50 upgrades, 20 prompts and 20 notes. Nothing goes to a server.

The computer: Intel Core i5-12450H, 16 GB, 144 Hz screen, **on battery** (Balanced plan, processor held at about 2.0 GHz). On mains power it should be faster; that is not measured.

| What | Target | With the graphics card: median (worst) | Without it: median (worst) |
|---|---|---|---|
| Cold start: Chrome just started, first opening, until Upgrade can be pressed | 600 ms | **718 ms (779), missed** | 460 ms (466) |
| Warm start: opened again | 250 ms | 242 ms (342) | 208 ms (220) |
| First drawing of History | 100 ms | **128 ms (144), missed** | **104 ms (104), missed** |
| First drawing of Library | 100 ms | 80 ms (88) | 88 ms (88) |
| First drawing of Context | 100 ms | **136 ms (168), missed** | 80 ms (88) |
| First drawing of the profile | 100 ms | 56 ms (64) | 72 ms (80) |
| Scrolling 50 rows of History: frames within 17 ms | 95% | 99.6% (99.6) | **75% (75), missed** at 144 Hz; 100% at 60 Hz (one run) |
| Memory after ten minutes and 50 tab changes | under 25 MB, not growing | not measured yet | not measured yet |
| At rest: processor use | under 1% of a core | not measured yet | not measured yet |

Chrome's very first opening after the extension is installed takes longer: 1100 ms (1147) with the card, 439 ms (447) without. Chrome builds everything it draws with then, and keeps it for later.

An earlier set of five, taken while the computer was busier, had single cold starts up to 1761 ms and single first drawings up to 1104 ms with the card. So a slow first moment can happen.

## Why the targets are missed

- **Cold start, and the first drawing of History and Context, with the card.** The panel's own code is not what takes the time: without the card the same code meets the target. A trace shows Chrome's graphics process busy for that moment, building the small programs it draws with and sending pictures to the card. The place differs from run to run.
- **History without the card** is 4 ms over: 50 rows.
- **Scrolling without the card.** The processor draws everything and can't keep up with a 144 Hz screen: about 95 uneven frames a second. At 60 Hz none was late in the one run made.

## What was found and changed on the way

- The first start of the moving star held up the whole panel for about 3 seconds. A worker builds its program now, and the star starts only after 3 seconds, once nobody has pressed anything for a second.
- History draws only the rows that can be seen.

## How to read this

- These are our own targets. Nothing in the design was changed to meet them.
- Under 20% battery, Chrome's Energy Saver draws every page at 30 frames a second. The script turns it off in its own profile.
