# PromptPro design guidelines

Draft 1, 28 December 2026.

**Part 1** is taken only from the side panel you approved: its spec, its prototype and the eight revisions you asked for. Nothing in it comes from the PRD. **Part 2** says how the same rules behave in a big window, with ideas from Apple's Mac apps. When the two disagree, Part 1 wins.

Source files: [side panel spec](../2026-12-27-side-panel-design.md), [side panel prototype](../2026-12-27-side-panel/prototype.html), [its moving parts](../2026-12-27-side-panel/parts.js).

---

## Part 1. What the side panel says you like

### 1.1 The six preferences behind everything

1. **Black, grey and white. Colour only when it means something.** Green is on, ready, done or the better score. Amber is running low. Red deletes or failed. No brand colour, no tinted cards.
2. **One white button per view.** White fill is the strongest thing on screen, so it marks the next step, or the choice you have made in a segmented control. Nothing else is white and filled, except the small plan badge.
3. **The cost is on the button.** "Upgrade  1 credit". You never learn the price after pressing.
4. **The star is the only decoration.** Grainy, slow and black and white. It appears on Home, while an upgrade runs, and on the welcome screen. Never behind text you have to read.
5. **Soft shapes, hard hierarchy.** Big radii and full pills, no borders, no shadows on cards. Order comes from size, weight and grey level.
6. **It answers at once and forgives.** Every press responds within 200 ms. Undo replaces "Are you sure?" wherever the action can be undone.

### 1.2 Colour

| Token | Value | Use |
|---|---|---|
| `--canvas` | `#080808` | The window, behind everything |
| `--base` | `#111113` | Rarely: one step above the canvas |
| `--surface` | `#1c1c1e` | Groups, cards, fields, the paper |
| `--raised` | `#2c2c2e` | Secondary buttons, menus |
| `--active` | `#3a3a3c` | Hover on a raised part, toast |
| `--ink` | `#fafafa` | Main text, main button |
| `--picked` | `#e5e5ea` | A pressed chip, a filled meter |
| `--soft` | `#aeaeb2` | Second line of a row, values |
| `--mute` | `#8e8e93` | Day labels, placeholders |
| `--off` | `#636366` | An "off" dot. Never text |
| `--ok` | `#30d158` | On, ready, done, after-score |
| `--warn` | `#ff9f0a` | Low credits. Text uses `#ffc266` |
| `--bad` | `#ff6961` | Delete, failed |
| `--line` | `#ffffff14` | Hairline inside a group |
| `--hover` | `#ffffff0d` | Row under the pointer |
| `--lit` | `#ffffff24` | Top edge of glass |

### 1.3 Type

Geist everywhere. Geist Mono only in the plan badge. Sentence case. Numbers that change use tabular figures.

| Role | Size / line | Weight | Spacing |
|---|---|---|---|
| Greeting, page title | 28 / 32–34 | 700 | -.02em |
| Heading of an opened item | 22 / 28 | 700 | -.02em |
| Sheet title | 20 / 26 | 650 | -.02em |
| Section label | 15 / 20 | 600 | -.01em |
| Row title, field text | 15 / 20 | 500 | -.005em |
| Prompt text ("paper") | 15 / 23 | 400 | 0 |
| Body, buttons in rows | 14 / 20 | 400–550 | 0 |
| Second line, day label | 13 / 18 | 400–500 | 0 |
| Score change | 34 / 40 | 600 | -.04em |

Smallest text is 12 px. No all-caps labels, no eyebrows above titles.

### 1.4 Shape and space

- Spacing: steps of 4, from 4 to 48, mostly 8, 16 and 24. Two values stand outside it for the eye, both from the panel: 14, where text starts inside a row, card or field, and 9, above and below a row's text. Row padding 9 × 14. Gap between groups 12. Section label 24 above, 8 below.
- **Radii are concentric.** Sheet 28, group and card 20, menu 20 with rows of 15, segmented track 20 with a 16 thumb. An inner radius is the outer one minus the gap.
- **Buttons are pills or circles.** Main 48 high, small 36, round icon 40, search 44.
- Rows of one kind sit in one group, split by hairlines that start 14 px in. A list is never a stack of separate boxes. Only saved prompts, which carry their own buttons, are cards.
- Icons: outline, 24 grid, 1.75 stroke, round ends, 16–20 px, in `--soft`. Emojis only for strategy and mode, always in grey.

### 1.5 Glass

Only for things that float above moving content: header after scrolling, bottom bar, sheet, menu, toast. Fill 70–95% opaque, blur 20–32, a 1 px light top edge. Four materials, with the panel's values: header `#0c0c0ddb` blur 24, bottom bar and sidebar `#121216b8` blur 28, sheet and dialog `#232326f2` blur 32, toast and menu `#3a3a3cf2` blur 20. Three heights: on the window (no shadow), floating (`0 12px 36px #000c`), above everything (`0 -20px 60px #0009` for a sheet, the same downwards for a dialog). They become named tokens in Task 1; if the panel's code has changed by then, the code wins. With "reduce transparency" or "more contrast" it turns into solid `#232326`.

### 1.6 Motion

| Kind | Time | Examples |
|---|---|---|
| Answer to a press | 100–200 ms | scale .97, tick, menu, digits rolling |
| Something changes place | 200–320 ms | page, sheet, segmented thumb (spring), fold |
| The star | 400–800 ms | upgrade starts or ends, words rising on first view |

Curves: `cubic-bezier(.23,1,.32,1)` for answers, `cubic-bezier(.32,.72,0,1)` for sheets and pages, one light spring for the segmented thumb. Only one thing asks for attention at a time. Nothing waits for an animation. With reduced motion, everything is instant and the star is a still picture. The star stops when it cannot be seen.

### 1.7 Behaviour

- **Rows open, "…" holds the rest.** Rare actions live in a menu, with destructive ones last and red.
- **Pages are for work, sheets are for choosing.** A sheet never opens another sheet on top. It goes back instead.
- **Result has three views:** Upgraded, Changes, Original. Chips below adjust it: Shorter, Step by step, Set a format, Expert role.
- **You can see what the AI gets.** The exact notes, the limits (10 notes, 4,000 characters each, 12,000 in all) and what is cut off.
- **A project uses only its own notes.** General is a separate place.
- **Never claim what is not known.** No score is shown when there is none. Credits change only after the server says so. A failed AI upgrade never quietly becomes a basic one.
- **Time groups:** Today, Yesterday, Previous 7 days, Previous 30 days, then months.
- **Every list has five faces:** loading, nothing yet, no matches, offline with what is saved here, and full. "Nothing yet" offers the first step. "No matches" offers to clear the search.

### 1.8 Words

Short, plain, sentence case, no exclamation marks. Say what happens: "Replace message", "Get Ultra", "Resets in 12 days". Errors say what did not happen and give one fix: "Couldn't sync. Check your connection." The top plan is **Ultra**. **Max** is only the AI mode.

### 1.9 Access

Text contrast at least 4.5 : 1. Focus is a 2 px `--ink` ring, 2 px out. Keyboard works for every control, including the mode slider. Colour is never the only sign. Focus returns to where it was after a menu or sheet closes.

---

## Part 2. The same rules in a Mac-size window

Apple facts used here, both from Apple's own material: sidebars [float above the window's content as a pane of glass, while inspectors sit edge to edge beside it](https://developer.apple.com/videos/play/wwdc2025/310/), and toolbar buttons are [grouped on one piece of glass, with window corners that wrap concentrically around them](https://developer.apple.com/videos/play/wwdc2025/310/). The rest of this part is my own judgement from how Mail, Notes, System Settings and Spotlight work, not an Apple specification.

### 2.1 How each panel part grows up

| In the side panel | On the dashboard | Mac app it borrows from |
|---|---|---|
| Bottom bar with a white pill | Floating glass sidebar. The current row has a quiet grey fill, so white stays free for the main button | Mail, Notes |
| Header that turns to glass | 56 px toolbar over the content. Title left, round glass buttons right, related ones share one capsule | Mail |
| Page that slides in over a list | The list stays, the item opens beside it | Mail, Notes |
| Project picker sheet | Projects are always listed in the sidebar | Notes folders |
| "What ChatGPT gets" sheet | An inspector on the right that can be closed | Pages, Xcode |
| Search field per tab | The same, plus one search for everything on Ctrl/⌘ K | Spotlight |
| Swipe a row to delete | Right-click menu, Delete key, "…" button. Swipe stays on touch | Mail |
| Bottom sheet | Centred dialog with the same radius, or a menu next to the button | System Settings |
| Profile page | Settings in grouped rows, no Save button | System Settings |
| Bottom bar | Comes back below 768 px, with the same four tabs | — |

### 2.2 Window

```
┌ 8 ┬──────────────┬───────────────────────────────────────────┐
│   │  sidebar     │ toolbar 56, over the content              │
│   │  240, glass  ├────────────┬──────────────────┬───────────┤
│   │  radius 20   │ list 320   │ the item         │ inspector │
│   │  inset 8     │            │ text max 720     │ 300       │
│   │              │            │                  │           │
└───┴──────────────┴────────────┴──────────────────┴───────────┘
```

- Sidebar: inset 8, radius 20. Rows 36 high, inset 8, radius 12 (20 minus 8). Order: logo and plan, search, Home, Studio, History, Library, then **Projects** (General first), then Analytics. Credits and the account sit at the bottom. Settings, Billing and Help open from the account menu and from search.
- Panes split by one hairline, no boxes around them.
- Reading width is at most 720 px. A wide screen gets more panes, not longer lines.
- No imitation window buttons. It is a website and should not pretend otherwise.

### 2.3 Density

A mouse is more exact than a finger, so controls shrink one step. Shapes stay the same.

| | Panel | Dashboard, mouse | Dashboard, touch |
|---|---|---|---|
| Main button | 48 | 40 | 48 |
| Small button, toolbar button | 36 / 40 | 32 / 36 | 40 |
| Sidebar row | — | 36 | 44 |
| List row | 56 | 56 | 56 |
| Search | 44 | 36 | 44 |
| Segmented button | 40 | 32 | 40 |

### 2.4 Keyboard and pointer

- `Ctrl/⌘ K` search, `/` find in this list, `Ctrl/⌘ Enter` upgrade, `Ctrl/⌘ \` hide the sidebar, arrows move in a list, `Delete` deletes with undo, `Esc` closes the top layer.
- Every icon button has a name on hover. Every right-click action is also behind a visible "…".
- Shortcuts never fire while you type, except the ones with Ctrl or ⌘.

### 2.5 Numbers and charts

- One measure, one chart, one axis. Never credits and upgrades on the same axes.
- Bars and lines are greys. Green is only the after-score line, because it means the same thing in the panel.
- Thin marks: bars up to 24 px with a 4 px round top, lines 2 px, hairline grid. Exact values on hover and with the keyboard. A table view for every chart.
- An estimate says it is one. A number that cannot be calculated truthfully is not shown.
- Four figures in a row are one group with hairlines, not four cards.

### 2.6 Things we do not do

Greeting banners taller than 200 px. Fake waiting. "Saved" before it is saved. Buttons that do nothing. Streak pressure and filler suggestions. Glows. Gradients on cards. Icons in coloured squares. Glass on cards.
