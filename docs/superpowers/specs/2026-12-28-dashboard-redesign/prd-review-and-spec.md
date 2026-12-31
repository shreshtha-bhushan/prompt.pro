# Dashboard redesign: PRD review and corrected spec

The design, with the eight decisions in section 4, was approved on 28 December 2026. Building is not approved, and section 5 lists what still needs your yes. Two details changed while the plan was settled: how Settings saves until item D, and the 1-year view in Analytics. An outside review the same day led to section 7.

Read with: [design guidelines](design-guidelines.md), [prototype](dashboard-prototype.html), [plan draft](../../plans/2026-12-28-dashboard-redesign.md).

---

## 1. Verdict on the PRD

Keep its bones: a Mac-like workspace, list beside detail, honest loading and error states, no change to credits or accounts, tests at five widths. Replace its look, because it was written without seeing the side panel. Correct its facts, because in thirteen places the dashboard does not work the way it assumes.

### 1.1 Kept as written

- Shell stays in place while pages change. No brand animation on every visit.
- Home, History, Library, Studio, Analytics, Billing, Settings and Help keep their addresses.
- Library stays one address for prompts and projects. No new server routes for looks.
- History and Library show a list beside the opened item.
- Empty is different from "no matches". Errors keep what you typed. Nothing says "saved" before it is.
- Widths 1440, 1280, 1024, 768 and 390. Reduced motion, reduced transparency, keyboard, contrast 4.5 : 1.

### 1.2 Changed to match your side panel

| PRD says | Changed to | Why |
|---|---|---|
| Its own colours: canvas `#111113`, green `#55D88D`, red `#FF8585`, amber `#F5C16C` | Panel tokens: `#080808`, `#30d158`, `#ff6961`, `#ff9f0a` | Two greens would make two products |
| System font | Geist, already in both | Your panel uses it |
| Buttons with 8 px corners | Pills and circles | Panel shapes |
| Cards 12–16 px with a visible border | Groups 20 px, no border | Panel shapes |
| Dashboard and extension get different radii | Same radii, only heights shrink for a mouse | Shape is the family likeness |
| Metric strip of four on Home | One activity calendar with one sentence | Two of the four numbers are wrong today, see 1.3 |
| Suggested actions, streak | Removed | Filler. The panel has neither |
| Trends as its own destination | A "Compare" switch inside Analytics. The old address still opens it switched on | Today both pages are identical |
| Notifications in the toolbar | Removed | There are no notifications. The bell does nothing |
| Settings with "Save Preferences" | Switches act at once and say where they were saved | Panel and System Settings behave this way |
| Confirm every delete | Undo for one item, confirm for "clear all" and for deleting a project | Panel rule |
| Skeleton pulse 1.6 s | Still grey bones | The panel's do not pulse |
| Projects as a filter on Library | Projects in the sidebar | You decided that context leads |

### 1.3 Corrected, because the code says otherwise

Checked by reading the code. I have not run these against real accounts.

| # | PRD assumes | What is really there |
|---|---|---|
| 1 | Studio has strategies and their costs, so keep them | Studio never sends a mode. Chain-of-Thought and Expert Role-Play **silently cost 5 credits**, and so would Elaborate. Free accounts are refused without knowing why. `mapStrategyToMode` in `web/src/app/api/upgrade/route.ts` |
| 2 | Four working strategies in Studio | Chain-of-Thought gives the engine **the same instruction as Elaborate**. Few-Shot Examples gives it **none**, so it equals Clarity & Structure. `buildDirectives` in `web/src/lib/engine/prompts.ts` |
| 3 | Studio failures are reported truthfully | The error card always says no credits were used and that they were refunded, whatever happened. Failed saves to history and library are ignored |
| 4 | A working search and notifications | The search box, its ⌘K hint and the bell are only drawn. The bell always shows a green dot |
| 5 | Trends is a focused view | It is the same page. Both sidebar items light up together |
| 6 | "Average score and time saved" are real | Home reads at most 10 library items and 100 upgrades, then shows those as totals. Time saved is upgrades × 4.5 minutes |
| 7 | Analytics are right, only the look changes | The page asks the credit ledger for columns `amount` and `balance_after`. The database scripts create `delta`. If the live table matches the scripts, credits used is always a guess based on strategy. The mode chart is a guess too, because history does not store the mode |
| 8 | "Preserve invoices" | There are none. Payments and invoices live on Whop |
| 9 | "Group existing documentation" | Help has one slogan. No topics, no support address |
| 10 | "Maintain existing save semantics" for settings | Saving waits a pretend 0.6 s and always reports success, even without the extension installed |
| 11 | Background refresh keeps content | History and Library appear to go back to a full skeleton when a live update arrives |
| 12 | A year of history to chart | The server deletes upgrades after 180 days, and the privacy page says so. The Ultra plan promises 365 |
| 13 | Saved prompts are one library | Studio saves with a type that the extension's sync leaves out, so those prompts never reach the panel |

Also found: the first-name fallback on Home is "Bhushan" for everyone without a name. `components/layout/Sidebar.tsx` is an older sidebar with a made-up "4 day streak". Only `app/(main)/layout.tsx` uses it, and that folder has no pages.

---

## 2. The dashboard, corrected

**Purpose.** The side panel is for the moment you write in a chat. The dashboard is for the work around it: keep the notes the AI should know, go back through what you made, write a long prompt with room.

**Not in this redesign.** New prices, new modes, reply checking, light theme, teams, new notifications. Reply checking stays a later feature.

### 2.1 Shell

Floating glass sidebar, 56 px toolbar, panes. Exact sizes are in the guidelines, 2.2.

Sidebar, top to bottom: logo with plan badge · search · Home, Studio, History, Library, Analytics · **Projects**: General, then your projects, New project · credits left with reset date · your account. The account menu holds Settings, Plans and billing, Help, Sign out.

Below 1100 px the inspector becomes a sheet. Below 900 px list and item take turns. Below 768 px the sidebar goes and the panel's own bottom bar returns with Home, History, Library and Context. Everything else is behind your account picture.

### 2.2 Pages

**Home** `/dashboard`. The star at the right behind the greeting, under 200 px high. A composer with the project it will use. "Open in Studio" carries the text over and spends nothing. Below: recent upgrades, activity calendar, projects with their note counts. First visit: the composer with an example and one line on installing the extension.

**Studio** `/dashboard/optimization`. Your prompt left, result right, inspector at the edge. The inspector has the project notes, Strategy (Enhance, Elaborate, Concise, Expert), the panel's mode slider, Tone and the two writing switches. **The strategy no longer changes the price. Only the mode does, and the button shows it.** While it runs, the star fills the result pane. Your prompt and settings stay as they were. The result has Upgraded, Changes and Original, plus Copy and Save to Library. No score is shown, because Studio gets none.

**History** `/dashboard/history`. List grouped by day as in the panel, item beside it: score change, three views, Copy, Save to Library, Open in Studio. Filter by site, sort by date or by biggest improvement. Delete with undo.

**Library** `/dashboard/library`. Saved prompts. List, then the prompt itself, editable in place. Save and Cancel appear only after a change. Words in `{{braces}}` show as blanks to fill in.

**Project** `/dashboard/library?project=<id>`. Its notes with on/off switches, the open note beside them, and "What the AI gets" at the edge with the panel's meter and limits. The switches decide what Studio uses, which is new: Studio sends no notes today. General is its own entry and never mixes in.

**Analytics** `/dashboard/analytics`. 7 days, 30 days, 90 days, 1 year. The last one says that upgrades are kept for 180 days. One row of four figures: upgrades, credits, average score, active days. Then upgrades by day, score before and after, sites, strategies. "Compare" adds the previous period to figures and charts. Estimated numbers are labelled. Score charts stay a Plus and Ultra feature.

**Plans and billing** `/dashboard/billing`. Your plan, credits, reset date. Free, Plus and Ultra in one table, the panel's rows side by side. Payment method and invoices open Whop, and say so.

**Settings** `/dashboard/settings`. The seven settings that exist today, in groups. Each says "Saved in your extension" only when the extension has answered. Otherwise: "Saved in this browser. Install the extension to use it in chats." Until item D is built there is one Save button instead: today the extension replaces all seven at once, so a single switch here would undo what you chose in the panel.

**Help** `/dashboard/help`. Search over short answers, shortcuts, and a way to reach you. The answers in the prototype are drafts for you to check.

### 2.3 Search

`Ctrl/⌘ K` opens one glass field in the middle, as Spotlight does. It finds pages, projects, notes, prompts, upgrades and a few actions. Arrow keys and Enter.

### 2.4 States every page has

Loading bones in the final shape, nothing yet, no matches, offline with what is here, session ended, not enough credits, not in your plan. A live update changes rows in place and never brings the bones back.

---

## 3. Reuse from the side panel

The panel's shared parts are built, in `panel/src/ui/` (tasks 5 to 12 of [its plan](../../plans/2026-12-27-side-panel.md)). They can serve both only from a place both can reach.

**Decision:** one folder, `web/src/ui/`, holds React components and one plain CSS file with the tokens. The website's build only sees files inside `web/`, while the panel's build can import from anywhere, so the shared folder has to sit there. Plain CSS and not Tailwind classes, because the panel uses Tailwind 4 and the website 3.4. The panel's `panel/src/ui/` moves here once the panel is finished. It touches a product you have already approved, so it needed your yes (item H, approved).

| Used as it is | Used with a wider layout | New for the dashboard |
|---|---|---|
| Switch, Segments, ModeSlider, Menu, StateButton, SwapText, Ticker, Collapse, Star, icons, Toast, Row, Activity, word diff, dates, note limits | Sheet becomes a centred dialog. NavBar on phones only. SwipeRow on touch only | Sidebar, Toolbar, Split, Inspector, Search, Chart, PlanTable |

In the prototype this is already real: it loads the panel's own `parts.js` and `heatmap.js` unchanged. The slider, menus, switches, rolling digits, buttons and star are the same code.

---

## 4. Decisions I made for you

Say the number to overrule one.

1. **Projects live in the sidebar.** Because context leads.
2. **Trends moves into Analytics** as Compare. Its old address keeps working.
3. **The bell, the streak, "time saved" and suggested actions go.**
4. **The selected sidebar row is grey, not a white pill.** White stays for the main button. The white pill returns on phones.
5. **Home hands your text to Studio** and does not upgrade in place.
6. **Settings apply at once.** No Save button.
7. **Studio gets the panel's strategies**: Enhance, Elaborate, Concise, plus Expert. Chain-of-Thought becomes Elaborate, which it already is. Few-Shot goes, because it does nothing. Old upgrades keep their record.
8. **Emojis stay** for strategy and mode, grey, because the panel has them.

## 5. Needs your yes before anyone builds it

These go further than looks. The plan keeps them in separate tasks. **Approved on 28 December 2026: C, D, H and I**, as decisions, with no building and no live database change yet. Still open: A, E, F, G and J.

| | What | Why it is separate |
|---|---|---|
| A | Studio always sends the mode | Expert and Elaborate cost 5 credits today with no warning. After this they cost what the mode says: 1, 5 or 10. Default is Quick, so many upgrades get cheaper, and use the smaller model |
| B | *Dropped.* The ledger already stores the mode and the amount of every charge | Nothing to approve |
| C ✓ | Read credits and modes from the ledger | Credit totals in Analytics will change. I first look at the live table, reading only |
| D ✓ | The extension answers when settings arrive | Needs a new extension version |
| E | Note switches shared between panel and dashboard | Not stored on the server today. Until then a switch counts only in this browser |
| F | A support address | I found only privacy@ and legal@ |
| G | Help answers | You should check every sentence |
| H ✓ | Shared parts live in `web/src/ui/` | Moves files of the finished side panel. Its look and behaviour must stay the same, and Task 1 checks that |
| I ✓ | How long Ultra keeps history | Ultra promises 365 days, the server deletes after 180. Decided: keep the promise, and keep the older half for 30 days after someone leaves Ultra. Changes the live database and the privacy text |
| J | Bring older Studio prompts into the extension | One update in the live database |

## 6. Done means

- Someone who knows the side panel recognises the dashboard without reading the name.
- Every price is visible before the press. Every number is either true or marked as an estimate.
- Everything works by keyboard. No page scrolls sideways at 390, 768, 1024, 1280 or 1440 px.
- Nothing on screen is a button that does nothing.
- Existing tests pass. No account, payment or extension address changed, apart from the items you approve in section 5.

## 7. The outside review of 28 December

It read the spec, the guidelines and the plan, not the code or the prototype. Its section on the order of work and its extra release checklist arrived empty, so the order and the list in the plan are mine.

| It suggests | Result |
|---|---|
| Record the cost on the server, from the real charge | **Taken, and simpler than expected.** The ledger has it already, so item B goes |
| Build Analytics and Settings after the data is right | **Taken.** Tasks 13 and 14 now come before 8 and 9 |
| Test Quick before it becomes the default for Expert and Elaborate | **Taken.** My plan was wrong here: the existing evaluation can't compare strategies and has to learn it first |
| Honour Ultra's 365 days | **Taken and approved**, Task 15. Two jobs delete, not one |
| Strict limits on what shared parts import | **Taken** as a test |
| Page appears step by step | **Taken.** Today the whole dashboard waits for the sidebar's numbers |
| Panes that follow their own width | **Taken** |
| Named glass, height and spacing values | **Taken**, with the panel's own values. No look changes |
| Pictures compared automatically, speed limits in numbers | **Taken**, run by hand because there is no build server |
| Registries, modules and extension points for later stages | **Not built.** The approved releases need six small additions, and each has a place already. The plan lists them |
| Different kinds of project content, other kinds of AI output | **Not taken.** The approved expansion plan keeps two kinds, notes and rules |
