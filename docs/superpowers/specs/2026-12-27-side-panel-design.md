# PromptPro side panel

**Status:** design and architecture approved by the user on 28 December 2026, with eight revisions. They are written in below: motion, leaving an upgrade, safe changes to the chat, pending work, sign-in, the hero, performance and tests. Clickable prototype with sample data: [prototype.html](2026-12-27-side-panel/prototype.html). Build plan: [side-panel.md](../plans/2026-12-27-side-panel.md). The real extension has not been changed.

## Why

The popup closes as soon as you click in the chat, so it can hold settings but not work. A side panel stays open beside the chat. The extension can then do the whole job: see your message, add the right project's notes, upgrade it, and put it back.

**Goals**

- The two frequent actions, adding notes and upgrading, take one press from Home.
- You always see which project is in use and exactly what the AI will get.
- It looks and moves like a good iPhone app, and still clearly like PromptPro.

**Not goals:** changes to plans, prices, the rewrite itself or the web dashboard. No fifth tab.

**It has failed if** you have to search for Upgrade, if a note from one project reaches another client's chat, if a message is replaced or your later words are lost without you choosing it, or if one account sees or changes another account's data.

## Approaches

1. **Restyle the popup.** Cheapest, but it still closes on every click outside it.
2. **Float a panel inside the chat page.** Stays open, but covers the chat and has to fight each site's own styles.
3. **Chrome's side panel** (chosen by the user on 27 December). Full height, stays open, sits beside the chat. It costs one new permission and some work to follow the open tab.

**Built with:** React, Vite and Tailwind 4 for the panel only (chosen by the user on 27 December). The code inside chat pages and the service worker stay plain JavaScript without a build step.

| Choice | For | Against |
|---|---|---|
| Plain JavaScript | No build step, starts about 40 ms sooner | Library components have to be rebuilt by hand |
| **React for the panel** (chosen) | beUI and affectUI code can be taken and adapted, screens are easier to grow | A build step, and the prototype's code is rewritten |
| React everywhere | One way of working | Nearly doubles what is loaded into every chat page |

## What stays from the old design

| Part | Kept as |
|---|---|
| Font | Geist, with the popup's weights and spacing, and Geist Mono in the plan badge |
| Emojis | The same grey ones: 🚀 📝 ⚡ for strategy, ⚡ 🚀 👑 for mode, 🔒 for locked |
| Bottom bar | Same bar, icons, sizes and white pill. The chosen icon opens into its name |
| Toggle | Same sizes, colours, timings and hover sweep, red when off and white when on |
| Header | Plan badge, sync dot (shown only while syncing or not synced), avatar |

The toggle's sweep animation now runs only while the pointer is on it. The popup ran it all the time, unseen.

The star is the dashboard's own heatmap from `/web`.

## Screens

**Home.** Greeting and star. Then **Your message**: the text from the chat box, its score, the project with the number of notes that are on, **+** to add them, and **Upgrade** with its cost. Below: strategy, AI optimization with its mode and tone, credits.

- **+** becomes a green tick while the notes are in the message. Pressing the tick removes them.
- The project name opens the project drawer, so you can change client without leaving Home.
- The mode is a slider with three stops: ⚡ Quick, 🚀 Advanced, 👑 Max. Its title says the mode and the cost, and opens the same choice as a list. A mode your plan doesn't have pulls back and shows 🔒.
- **Two sizes of hero.** The full one (204 px) greets you when the panel opens. The compact one (120 px) has the greeting on one line, and the star stays behind it from edge to edge. It is used on panels under 720 px high, and when you come back to Home while a message is waiting.
- The size is chosen just before Home comes on screen and never while you can see it, so nothing moves under your finger. Only changing the panel's height can change it in view.
- Preferences stay in Profile, and the four tabs stay as they are.

**Upgrade.** The star fills the screen while you wait. The result shows the score before and after, three views (**Upgraded, Changes, Original**), four quick changes (**Shorter, Step by step, Set a format, Expert role**) and which notes were used. You can edit the text. A quick change uses credits, and the screen says so. **Replace message** puts it in the chat, with Undo. Leaving while it runs never changes the chat: see "Upgrades, credits and the chat".

**History.** Grouped as Today, Yesterday, Previous 7 days, Previous 30 days, then by month, with search. Each entry opens the same page as a new upgrade. Swipe a row to put it in the chat or delete it. The device holds the newest 50 upgrades, so the list ends with a link to the rest in the dashboard. The prototype shows more than 50 and has no such link. While you swipe, the bin's lid opens and the arrow draws itself in step with your finger. A full swipe opens the lid wide, and letting go then deletes.

**Library.** Saved prompts with search. A prompt with `{{client}}` in it asks for the missing words before it is inserted. **Insert** sends the star to the chat and says Inserted; **Copy** says Copied.

**Context.** The project's name is the title. One line says how many notes are on and whether they are in your message. Pressing it shows the exact text the AI will get. That sheet also shows how much of an upgrade's limit the notes use. A warning appears when a note is too long to be read whole. Below are the notes with their switches. A note saved from a chat says where it came from: "Saved from ChatGPT, 26 Dec."

**Profile** (from the avatar). Sync now, account, plan, credits, activity, preferences, sign out. **Plans** is a sheet that compares Free, Plus and Ultra with the real limits. It opens on top of what you were doing, with a way back.

**Welcome.** See "Sign-in and first use".

**What opens where:** a drawer from the bottom to choose a project or a tone, and to read or fill in something. A small menu for the mode list, for every "…", and for choices inside a drawer, such as a note's project. A page to work on something.

## Every state

| State | What happens |
|---|---|
| No supported chat in this tab | Home offers ChatGPT, Claude, Gemini and Grok |
| Empty message | Upgrade is off and the card says to write in the chat |
| Loading | Grey bars in the shape of the content |
| Session ended | "Sign in to upgrade", with the basic rewrite as the other choice. What is saved on the device stays |
| Offline | Upgrade uses the basic rewrite on the device and says so. Red sync dot |
| No credits | "Use the basic rewrite", when they come back, and a link to plans |
| Signed out | Basic rewrite, General notes only, sign-in where an account is needed |
| Locked mode | The slider pulls back. Letting go on it opens a sheet with the plan that has it and its cost |
| Saving takes a moment, or fails | The button says Saving, then Saved. If it fails, your text stays and the button says Try again |
| All 5 free notes used | A sheet says so before you write anything |
| Star can't be drawn | The panel works without it |

## Changes to how the live app behaves

These are more than looks. The user approved them with the design.

1. **A project uses only its own notes.** Today General notes are added with every project. In this design, General is a separate entry in the project list, and its notes are used only when General is chosen.
   - The rule is in `shared/context-rules.js`, so the approved Context panel in the chat changes with it.
   - Existing notes are not moved or deleted. People who rely on General notes in every project will notice, so the update needs a line in the release notes.
   - The cost: some reviewers wanted one client combined with a shared playbook. With this rule, the playbook has to be saved in each project.
2. **Upgrade can start from the panel.** Today it starts only from the button in the chat. That button stays. Signed out, Upgrade in the panel does the basic rewrite and says "Free, on this device" before you press it. Today it shows a sign-in error while AI is on.
3. **Two faults in the live extension are fixed on the way.** An upgrade that finishes after you changed account writes its credit balance into the new account's display. And a link to our website with `?token=` in it can sign the browser in to someone else's account; nothing on the website uses such links any more, so the extension stops reading them.
4. **"Clear history" tells the truth.** The live text says "from this device only", but when you are signed in it also clears the account. The new text says both.

## Motion

Three levels. Each movement belongs to one of them, and that sets its time.

| Level | What | Time |
|---|---|---|
| **Signature** | The star: waiting for an upgrade, its completion with the score, and its flight to the chat on Replace and Insert | 400–800 ms, now and then |
| **Spatial** | Tabs, pages, drawers, menus, rows that open or close | 200–320 ms, when something changes place |
| **Feedback** | Presses, switches, choices, ticks, changing numbers and labels | 100–200 ms, at once |

**Only one of them asks for attention at a time.**

- A signature movement waits for a spatial one to finish, and the other way round. After Replace: the star leaves, the button says Replaced, and then the page goes back.
- While the star fills the screen, nothing else moves except one line of plain facts.
- The greeting appears word by word once each time the panel opens, and not after that.
- Changing plan rolls the price and the credits and lets the letters of the other values change, all within 200 ms, so it reads as one change.
- Movement that follows a finger has no time of its own: the slider, the rows, the bin's lid and the arrow go where the finger goes.
- Pressing something else ends a movement at once. No action waits for one.
- With reduced motion nothing moves. Colours and texts still change.

Two things keep time of their own: the toggle, which is the old one (300–400 ms), and rings and the star, which turn only while there is something to wait for or, on Home, very slowly.

## Upgrades, credits and the chat

**An upgrade belongs to where it started.** When you press Upgrade, the extension stores a copy of the account, tab, conversation, project, chosen notes, message, strategy, tone and mode, before it sends anything. Nothing you change later reaches it.

| What changes while it runs | What happens |
|---|---|
| The message in the chat | The result is shown. Replace asks: "Your message changed" |
| The conversation or the tab | The result stays with its own chat. Replace says that chat isn't open here and offers **Go to that chat** and **Copy the text** |
| The project, its notes, or a note is deleted | The result uses, and names, the notes it started with. The new choice counts from the next upgrade |
| Strategy, tone or mode | The same: the result shows its own, the next one uses the new ones |
| The account, or signing out | The panel drops it from the screen at once. The result waits for the account that paid, and no other account sees it or gets its balance |
| The session ends | The session is renewed and the same request is sent again, without a second charge. If it can't be renewed, "Sign in to upgrade" |
| The tab or the panel is closed, or Chrome stops the extension's background part | It goes on or is picked up again |

**Leaving an upgrade** never replaces the message, reopens the result or changes the chat.

- If the request has not been sent, it stops and nothing is used: "Stopped."
- If it has been sent, it can't be called back. The panel says so with the real cost of the mode: "Still finishing. This may use 5 credits." (1 for Quick, 5 for Advanced, 10 for Max.)
- When it finishes, the result goes quietly into the History of the account that paid.
- Pressing Upgrade again with exactly the same message and choices goes back to the one that is running and doesn't pay twice.

**Credits.** The number shown is always the server's. It is not lowered in advance. After every upgrade that ends, fails or is left, the panel asks the server again and shows the answer only if the same account is still signed in. An upgrade that needed no change, or that failed, is given back by the server, as today.

**A failed AI upgrade is never turned into a basic rewrite without asking.** The panel says what went wrong and offers **Try again** and **Use the basic rewrite**.

**Changing the chat's message.** Replace, Insert, Add notes, Remove notes, Use an example and Undo all go through one function, which looks before it writes:

1. Is it still the same tab and conversation? If not, it changes nothing.
2. Is the text still exactly what we last read or wrote? If not, it changes nothing and the panel asks. **Keep my message** is the main button; **Replace anyway** or **Undo anyway** is the other.
3. Reading, comparing and writing happen in one step, so no key press fits between them.

Insert has one more rule: when the box already has a message, it always asks first, because that message was never shown beside the text being inserted.

"Anyway" accepts only the text that was in the box when the question was asked. If you type again, it asks again.

**Recovery.** The server keeps a paid result for about 10 minutes under the request's own number. After an interruption the extension asks for that number again. This needs one small read-only addition on the server, because sending a request again could start, and charge for, a new one if the first had been refunded. Until that addition is released, an upgrade you are still waiting for is sent again under the same number, and one you had left is not: the panel then says "We couldn't get this upgrade back" and shows the balance from the server.

## Pending work and accounts

**The service worker owns everything that is not finished yet**, and stores it before it starts. The panel only asks and shows. Closing the panel, or Chrome itself, loses nothing.

- **Deleting** hides the item at once and stores a pending delete with its account. Undo is offered for 6 seconds and the delete is sent after 7, so Undo can never come too late.
- If Chrome closes in that time, the delete is sent at the next start. Without a connection it waits and is tried again. If the server refuses it, the item comes back and the panel says so.
- A sync never brings back an item that is waiting to be deleted.
- **Every piece of pending work carries its account.** It is sent only with that account's session, checked again just before sending and before storing the answer. Another account never sees it, sends it or removes it.
- When you sign out in the panel, pending work is finished first. If that fails, the panel says what would be lost and asks. When you sign out on the website or another account signs in, it waits up to 30 days for its own account.
- Each Chrome window has its own panel, tied to that window's open chat. All windows share one account and one list of pending work.

## Sign-in and first use

| Case | What happens |
|---|---|
| First installation | Welcome: sign in, or use it without an account. Then what an upgrade does, which can be skipped, and what leaves your device, which is one press |
| Returning, signed in | Straight to Home. No welcome |
| Returning, without an account | Straight to Home, with a quiet Sign in where an account is needed |
| Signing in | Our website opens in a new tab. The panel says "Finish signing in" and continues by itself |
| Success | The panel moves on. The website's tab stays open, and a button takes you back to your chat |
| Cancelled, or the tab is closed | Back to where you were. Nothing is changed |
| 10 minutes without an answer | "Sign-in took too long", with Try again and Use without an account |
| Signing in after cancelling or waiting too long | It still counts, because you are signed in on our website. The panel updates and interrupts nothing |
| Session ended | Your items stay. Upgrade becomes "Sign in to upgrade", with the basic rewrite as the other choice |
| Another account signs in | The panel starts again from Home. Nothing of the first account stays on screen |

**Who owns what a guest makes:** as today, history, prompts and notes made without an account go to the first account that signs in on that device. The panel says how many were added. What was made while signed in stays with that account, also after its session has ended.

**The first upgrade is the goal of first use.** On Home, one line under Upgrade says what to do next: write something, or **Use an example**; then press Upgrade. It can be hidden, and it goes away after the first upgrade that works. Without an account the first upgrade is the free basic rewrite.

## Ideas taken from Apple and other apps

- Undo for common actions, and a question first only for the ones that can't be undone, as [Apple's alert guidance](https://developer.apple.com/design/human-interface-guidelines/alerts) says.
- [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets) for one small task at a time. They close by dragging down, Escape, the ✕, or a press outside.
- Grouped lists, large titles and a bottom bar, so everything is where an iPhone user looks for it.

## The shortlisted components

No library component is used as it comes (user's decision, 27 December). Its source is copied into the panel and changed until it matches the prototype. We keep what is hard to get right: dragging, focus, keyboard, and motion that can be interrupted. We replace what is seen: colours, sizes, corners, shadows, timing and text. The working versions are in [parts.js](2026-12-27-side-panel/parts.js).

| beUI component | Where | What we changed |
|---|---|---|
| `range-slider` + `range-slider-fluid` | AI mode, on Home | Joined into one, like ChatGPT's model selector. Three stops with our emojis, grain in place of colour, pulls back from a mode the plan doesn't have |
| `dropdown-menu` | The mode list, every "…", and choices inside a drawer, such as a note's project | Grows from the button that opened it. Type a letter to find a line. No motion when opened by keyboard |
| `tabs` | Bottom bar | Icons are always there and the chosen one opens into its name, as in the old popup |
| `bottom-sheet` + `morphing-modal` | Every drawer, with project and tone among them | Our own sheet. It glides to a new height when its content changes, and has a way back |
| `swipeable-list` | History, Library, notes | Left to delete, right to put in the chat. The row and the action are two rounded pieces. The bin's lid and the arrow follow the finger. Undo in place of a question. Also on right-click and the Delete key |
| `action-swap-cascade` | Mode title, button texts, and in Plans every value except price and credits | Letters change once, in 200 ms however long the text is, then become plain text |
| `button-stateful` + `status-icon` | Save, Replace, Sync, and Insert and Copy in the Library | One line icon that turns from a ring into a tick. No colour except for an error |
| `send-button` | Replace message, and every Insert in the Library | The star flies from the button towards the chat. The message is replaced at once and doesn't wait for it |
| `number-ticker` | Cost, credits, and in Plans the price and credits a month | Only the digits that change roll |
| `animated-number` | Prompt score | The prototype's own count-up stays |
| `collapsible` | Mode slider, "Used 2 notes" | Folded content can't be reached with Tab |
| `text-reveal` | The greeting on Home, and the lines while an upgrade runs | Word by word. The greeting does it once |
| `chromatic-text-reveal` | Waiting for an upgrade | Greys only. One line at a time says what is being used: notes, strategy, mode |
| `context-meter` | "What ChatGPT gets" | Shows the real limits of an upgrade: 10 notes, 4,000 characters each, 12,000 in all |
| `heat-calendar` | Activity, in Profile | 13 weeks in greys. A press opens that day in History |
| `pull-to-refresh` | History, Library, Context | Our star turns as you pull |
| `sound-kit` | Switches, slider, finished upgrade | Quieter, made on the device, off until turned on in Profile |

**These fit only partly:**

- **Context meter.** Most notes use about 1% of the limit, so a meter on the Context screen would always look empty. It is only in the preview sheet, with a warning when a note is too long.
- **Pull to refresh.** It feels natural with a finger or a touchpad. With a mouse you have to drag the page down, which few people try, so there is also **Sync now** in Profile or in History's "…" menu.
- **Heat calendar.** The server sends the extension only the newest 50 upgrades, too few for 13 weeks. It needs one added field from the server, and stays hidden until that is released.

The toggle and the three-part switch come from the old design, because they have to look as they did. The word comparison behind **Changes** is our own small function. beUI needs Tailwind 4, so its components can't go into the web dashboard until that moves from Tailwind 3.4.

## Room for what comes next

- **Save to project** (design approved). The prototype shows the saved pill by the selected text, and the source line on a note.
- **Check reply** (later). Tick "Later features" in the prototype: a **Rules** row in a project, checked only when you press the button, with the exact words that broke a rule. It is not part of this build.
- The ideas in `docs/research/roadmap-later.md` stay out.

## What the build needs

- **Manifest:** the `sidePanel` permission and `side_panel.default_path`; remove `default_popup`; open the panel from the toolbar icon with [`openPanelOnActionClick`](https://developer.chrome.com/docs/extensions/reference/api/sidePanel). Chrome shows no warning for this permission. Minimum Chrome version: 116.
- **Following the tab:** the panel outlives tab changes, so it has to update when the active tab, its address or the stored data changes. The popup does this work once, when it opens.
- **New messages with the chat page:** read the current message and its score, say whether notes are attached, add and remove notes, replace the message. Today the page accepts only `INJECT_TEMPLATE` from the popup.
- **One rewrite path:** the panel uses the same request, limits and error rules as the button in the chat. No credits or the wrong plan never turns silently into a basic rewrite: the button says which one you get before you press it.
- **Leaving, replacing and Undo:** as in "Upgrades, credits and the chat".
- **The state of an upgrade:** one read-only answer from the server for a request's number: running, done with its result, or unknown. It reads an existing table. It needs its own release, like the activity field below, and the panel works without it.
- **Quick changes** (Shorter and the others) are new rewrites, as in the chat today, so each uses credits. The panel shows the cost.
- **History:** an upgrade made in the panel is saved by the service worker when it arrives, because it has been paid for. In the chat it is still saved when it is applied.
- **Activity:** the sync answer needs one added field, the times of the upgrades from the last 13 weeks. It is a small change to the web app and needs its own release.
- **Files:** fonts, the star and the grain image are packaged with the extension; nothing is loaded from the network. The star's image is prepared once, before release: preparing it at every start cost about 300 ms.
- **Accessibility:** full keyboard use, focus returns to where it was, reduced motion, 4.5:1 text contrast, widths from 320 px and heights from 480 px.

**Structure:** the service worker is the only part that calls the server or changes account data. The panel shows things and sends requests. File and message names are in the build plan.

## Performance

**Order of work:** first the screens and the parts you touch, then the decoration. Every screen is finished and tested with a still picture of the star. The moving star, the grain, the changing letters, the flight and the sounds come after that, in a task of their own.

**The panel does its whole job without the decoration.** The star is loaded after the first screen can be used. If there is no WebGL, or loading fails, the still picture stays. When Chrome draws without the graphics card, the star is smaller inside and moves 15 times a second, which takes about half a processor core. On Home the star moves only while it is in view, and comes to rest after 20 seconds without activity. The prototype doesn't rest yet.

**Measured in the real extension**, on this computer, five times each, and written down with the result:

| What | First target |
|---|---|
| Cold start: Chrome just started, first opening, until Upgrade can be pressed | 600 ms |
| Warm start: opened again | 250 ms |
| First drawing of each screen | 100 ms |
| Scrolling 50 rows of History | 95% of frames within 17 ms |
| Memory after ten minutes and 50 tab changes | Under 25 MB of script memory, and not still growing |
| At rest for a minute, star at rest or hidden | Under 1% of one processor core |

These targets are ours, not measured yet. If one is missed, we look for the cause first and bring the numbers to the user before changing the target or the design.

## How it was tested

The prototype was run in Chrome at 320, 380 and 480 px, in ten states: every flow above, leaving an upgrade, writing in the chat during and after one, changing chat, account and project while it runs, keyboard use, text contrast, clipped text and button size. The slider was tested with and without reduced motion. The slider, swiping and pulling were tested with a mouse and a simulated finger, and the last two also with simulated touchpad scrolling.

On this computer's graphics card, half of all frames took 7 ms or less, and few took over 35 ms. The first time a freshly started browser draws a screen it can pause longer. With the grain as a packaged image the longest such pause was 0.08 s; when the browser had to draw the grain itself it was 0.33 s. The build has to measure this in the real panel.

**Not tested:** a real Chrome side panel, real chat pages, a real account, and a screen reader. The rewrites and the scores while typing are samples.

For the build: the existing scripts in `scripts/` have to pass, `test-context-rules.js` has to change with the General rule, `test-popup-context.js` has to follow the code to the panel, and each supported site needs a manual check.
