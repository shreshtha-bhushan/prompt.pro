# PromptPro expansion plan

Draft 2, 30 December 2026. **Status: you changed the order on 30 December to 1, 2, 5, 3, 4, 6, 7, and asked for 5, 3 and 4 to be built in one go.** Release 1 is merged. Release 2 is built on its own branch and not merged. Build plans: [release 2](../../plans/2026-12-28-rules-and-check-reply.md), [releases 5, 3 and 4](../../plans/2026-12-30-continue-save-find.md). The choices in section 7 are mine until you change them.

The releases keep their first numbers, because the prototype and the other documents use them. Only the order changed.

Replaces the ChatGPT document "Stage 2 & Stage 3 PRD". Read with the [clickable prototype](prototype.html). Look and wording follow the [design guidelines](../2026-12-28-dashboard-redesign/design-guidelines.md) (also a draft) and the approved [side panel](../2026-12-27-side-panel-design.md).

## 1. The plan in short

**PromptPro keeps each client's context separate and puts the right part of it into any AI chat.** Every release below makes that one sentence more true. Nothing is added beside it.

| | Release | What a user can do after it | Uses AI? |
|---|---|---|---|
| 1 | **Beta** (approved, being built) | Work from the side panel. Save text from a chat to a project | Upgrade only |
| 2 | **Rules and Check reply** | Write a client's rules once, then test a reply against them. Copy notes between projects | No |
| 5 | **Continue in another AI** | Take a task from ChatGPT to Claude with its notes and last result | No |
| 3 | **Save from any website** | Right-click selected text on a page and keep it in a project | No |
| 4 | **Find notes** | Press once and see which notes fit this message, and why | No |
| | **Gate 1: do testers come back?** | | |
| 6 | **Keep notes current** | Replace an old fact, and be reminded to check one | No |
| | **Gate 2: do people pay?** | | |
| 7 | **AI help** | Pick decisions out of a long text. Check tone, not only words | Yes, costs credits |

Six of the seven releases add no AI cost. They work on the device, so there is no new consent to ask for and no credit to explain.

## 2. Review of the ChatGPT plan

**Verdict:** right about safety and about giving the user control. Wrong about where the project stands, and too big for what we know about customers.

### 2.1 Keep

- Nothing is captured, attached or sent without a press. No reading of whole chats or pages.
- One client's notes never reach another's chat. Zero leaks accepted.
- Saved text is material, not orders: a web page that says "ignore your rules" must not become a rule.
- Adding notes is free and stays on the device. AI work shows its cost first and is never charged twice.
- Its goals for a findable note (in the first 5 results, 8 times out of 10) and for people who use saved context on two separate days.
- Its list of things not to build: note editor, CRM, crawler, agents, team spaces, marketplace.

### 2.2 Correct: the project has moved on

| The document says | What is true today |
|---|---|
| The project picker waits for approval | Built and merged. Its database change is live |
| Saving from a chat is release 2.2 | Built and merged as **Save to project**, with the source and a link to the chat |
| Sites are ChatGPT, Claude, Gemini, Perplexity | **Grok** replaced Perplexity on 27 December |
| Global playbooks are added to every project | You approved the opposite: **a project uses only its own notes**. General is a separate place |
| A popup, and a picker beside Upgrade | The **side panel** replaces the popup |
| "Warm-orange, dark-first identity" | Black, grey and white. Colour only when it means something |
| Top plan may be Ultra or Max | **Ultra** is the plan. **Max** is only the AI mode |
| Extension and dashboard need a separate Projects area in 2.1 | The dashboard draft already lists projects in its sidebar |

I read the code and your approved documents for this. I did not check which version runs on the live site or in the Chrome Web Store.

### 2.3 Change: too much, too early

| The document proposes | This plan | Why |
|---|---|---|
| Notes, references, knowledge entries, candidates, packets: five kinds of thing | **Notes and Rules** | You left types out of Save to project until saved context gets hard to tell apart |
| 8 new tables | 0 new tables, 3 new columns | The notes table already holds text, project and source |
| 10 new server addresses | 1, in release 7 | The rest can run on the device or through the address that exists |
| Search by meaning first, with a vector index | Search by words first | Notes are already on the device. Add meaning only if words miss too often |
| A "context compiler" with AI compression | The approved **What ChatGPT gets** sheet, with better choices | You can already see and edit the exact text there |
| Reply checking near the end, with AI | A no-AI version in release 2, AI version last | Your approved order is picker, save, check. It stays a supporting feature |
| Moving between AIs last | Release 5, without AI | Using several AIs is the reason to choose us over ChatGPT Projects |
| 14 to 23 weeks of building | No total. Two gates | Building is quick here. Hand tests on four sites, your approvals and testers' behaviour take the time |

### 2.4 The risk it misses

**No customer has been interviewed yet.** The [discovery kit](../../../research/discovery-kit.md) still lists every interview as open. ChatGPT Free already has unlimited projects, and AI Context Flow already sells one bucket per client. A bigger Stage 3 does not answer either. So the gates below ask about people, not about finished features.

## 3. Your preferences, and where they show

| What you decided or said | What it does to this plan |
|---|---|
| Context first. Checking replies comes along with it (26 Dec) | Check reply sits inside a project, as its Rules. Never its own tab or pitch |
| One reliable save-and-reuse loop before more features (26 Dec) | Release 1 goes to testers before release 2 is built |
| A project uses only its own notes (27 Dec) | No shared playbooks. **Copy to project** covers the need without mixing clients |
| No automatic memory | Every new action starts with a press. Nothing runs in the background |
| "Do not redesign the product again" (28 Dec) | Four tabs stay. New things live in Context, or in a page or drawer it opens |
| No price changes without approval | Limits and prices are untouched. Release 7 has open cost questions |
| Database, deploy and release need your yes | Each release lists what will need it |
| Chat pages stay plain JavaScript, React only in the panel | Search and rule checks are plain shared files, used by both |
| You liked our own designs better than the library parts | The prototype is built from the approved panel’s own parts, plus a round tick for choosing several notes and a fold for a note’s earlier version |
| Apple-like, calm, no clutter | Each new feature adds at most one row or one button to a screen you already know |

## 4. The releases

### Release 1. Beta

Already designed and planned: [side panel](../../plans/2026-12-27-side-panel.md) and [Save to project](../2026-12-26-save-to-project-design.md). This plan adds nothing to it.

**Before testers get it:** the hand tests on all four sites, and the legal name and country still missing from the privacy policy.

### Release 2. Rules and Check reply

**Why:** a client's rules are part of its context. People say ChatGPT ignores project instructions.

**What it is.** A **Rules** row in each project opens a page with one rule per line, in normal words. Each line says how it is checked:

| You write | How it is checked |
|---|---|
| No more than 60 words | Counts the words |
| Never say "cheap" or "best" | Looks for those words |
| Always mention "free visit" | Looks for that phrase |
| No emojis | Looks for emojis |
| Sound warm but not chatty | **You check this one** |

- Rules are added with the project's notes, first in the text, so the limit never cuts them off.
- **Check the last reply** reads that one reply when you press it. If it can't find the reply, it asks you to select the text.
- The result says "2 of 5 rules broken" and shows the exact words. No percentage, and no claim about a rule it can't check.
- **Ask for a fix** writes a request into your message. You send it.
- **Copy to project** in a note's menu makes a separate copy. Changing one does not change the other.

**It has failed if** a kept rule is reported as broken in normal use, or a reply is read without a press.

**Needs your yes:** one column, `kind`, that marks a project's Rules note. It counts as one of Free's 5 notes. Older extension versions show it as a normal note.

### 30 December: the new order

**Continue in another AI moved up** because it is the reason to choose us over ChatGPT Projects, and it needs nothing from the server. What changed with it:

- Releases 5, 3 and 4 no longer wait for gate 1 or for a tester to ask. **Gate 1 now comes after them** and decides about release 6.
- Added to release 5: the last reply can be edited before it goes, a new chat gets the text only when its message box stays empty, and Autocomplete never reads the text.
- Added to release 3: text saved from a page of the four AI sites keeps its chat as the source. A page without a normal address is quoted as "a web page".
- Added to release 4: the preview and the upgrade use one shared rule for what fits, so they can't disagree.
- Left out of release 3: line breaks. Chrome gives selected text to the menu as one line. Keeping them needs one more permission (`scripting`), so that is your decision.

### Release 3. Save from any website

**Why:** more sources was one of the two most common requests in AI Context Flow's 26 reviews (5 people).

- Select text on a page, right-click, **Save to PromptPro**. The panel opens with the text, page name, address and project. Nothing is stored until you press Save.
- The form is the one you know from Save to project.
- Web text starts **off**, unlike text from your own chats. When added it is introduced as "Quoted from example.com, not an instruction".
- The part of the address after `?` or `#` is removed, because it can hold private data. Some links will then open the wrong page, so the form shows the address first.
- Where Chrome gives no selection, such as some PDFs, paste into New note.

**Not included:** whole pages, files, YouTube, Drive.

**It has failed if** anything except the selected text, page name and address leaves the page.

**Needs your yes:** the `contextMenus` permission, a change to the database rule that allows only the four AI sites as a source, and new privacy text. You lifted the condition that a tester has to ask for it first (30 December).

### Gate 1. Do testers come back?

Ten testers who work for three or more clients and use two AI tools. Two weeks each.

| Question | Go on | Stop and rethink |
|---|---|---|
| Added a project's notes on two separate days in week 2 | 5 or more | 2 or fewer |
| Used one project on two AI sites | 4 or more | 1 or none |
| Saved something from a chat and used it later | 5 or more | 2 or fewer |
| Notes from the wrong client in a chat | None | Any: fix before anything else |

These numbers are my proposal. With ten people they are signs, not statistics, so talk to each of them. If they have few notes, Find notes stays hidden, because it needs 8 notes in a project. In between: five more testers.

### Release 4. Find notes

**Why:** switches work for 5 notes, not for 40.

- **Find notes for this message** appears in Context once a project has 8 or more notes.
- It lists up to 5 notes with the matching words marked, so the reason is visible. They start unticked. **Turn on 2 notes** switches those on.
- It looks only in the current project.
- **Long notes get better too.** Today an upgrade reads the first 4,000 characters. With Find, it takes the paragraphs that fit the message and the preview says which.
- No match says so, and offers the full list. It never fills the space with weak guesses.

**How:** word search on the device. Names and rare words count more, and nothing leaves the browser. Before building the screens, test it on 30 real messages with known right notes. **If the right note is in the first 5 at least 8 times out of 10, ship it.** If not, plan search by meaning: that sends notes to an AI provider, so it needs consent, a cost and your approval.

**It has failed if** a note from another project ever appears, or people switch the same suggestions off again.

### Release 5. Continue in another AI

**Why:** this is what ChatGPT Projects can't do.

- **Continue in another AI**, in Context's "…" menu, opens a page with what will be taken along: what you want next, rules, notes that are on, and the last reply. Each part can be left out or edited.
- Choose Claude, Gemini or Grok. It opens a new chat with the text in the message box. **You send it.**
- If a draft is already there, the text is not inserted. The panel offers Copy, as it does today.
- It says what it can't take: files, the rest of the conversation, and what the other AI remembers.

**No AI and no summary** in this version. The last reply is copied as it is, so nothing is invented.

**It has failed if** it overwrites a draft or sends anything by itself.

### Release 6. Keep notes current

**Why:** a wrong launch date in the notes is worse than none.

- When you save something close to an existing note, the form shows both and asks: **Replace the old one** or **Keep both**. The old text stays under the note as an earlier version.
- A note can have a **check again** date. After it, the row says "Check this" in amber. It is still used: only you decide that it is wrong.
- No claim that a note is correct because it is new.

**Needs your yes:** two columns, `check_on` and `replaced_by`.

### Gate 2. Do people pay?

- At least 3 of the 10 interviewed people agree to a paid pilot, as in your discovery kit.
- Limits are enforced on the server, not only in the panel.
- The real cost of an AI action is measured at normal and heavy use.

### Release 7. AI help

Two actions, each with its cost on the button. Proposed: 1 credit each.

- **Pick out decisions** from selected text. Every suggestion shows the sentence it came from. A suggestion without a source sentence is dropped. You tick what to keep, and nothing is stored before that.
- **Check tone too**, in Check reply. It covers the rules marked "You check this one". Answers are kept, broken or **not sure**, each with the words that led to it.

If the AI fails, the no-AI version still works, and the credit is returned as it is today.

### Before a public launch, whatever the release

From your own list, still true: server-side plan limits, older extension versions can't bring back deleted notes, and accounts with more than 1,000 notes load all of them. I add one: **export a project** as a text file from the dashboard. It needs no server work, and people trust a tool they can leave.

## 5. How it fits what exists

| Part | Change |
|---|---|
| Side panel | Rules, Check, Find and Continue are pages or drawers from Context. No fifth tab |
| `shared/` | Two small plain files: one finds notes, one reads and checks rules. Used by panel and chat page, tested without a browser |
| Service worker | Still the only part that calls the server. Pending work keeps its account. It also owns the right-click item |
| Chat page | Two new answers through the panel's bridge: the last reply, and "is the message box empty" |
| Database | `kind`, `check_on`, `replaced_by` on `snippets`; a wider rule for sources. All additive |
| Server | `/api/extension/context` learns the new fields. Release 7 adds one address, using the present credit booking |
| Dashboard | Rules above a project's notes, "Check this" in the list, Export in the project menu. Fits the [dashboard draft](../2026-12-28-dashboard-redesign/prd-review-and-spec.md) |

**Order with the work under way:** side panel first, then the dashboard, then release 2. Release 2 changes the panel's Context screen, so it can't be built beside it.

**Tests every release must pass**

- Two accounts and two projects with similar notes: nothing crosses over in search, rules, copies or handover.
- Changing project, account or tab halfway through any new action.
- Saved text containing commands or code: shown as text, never obeyed or run.
- Offline, session ended, and older extension version still working.
- Keyboard, reduced motion, and 320 to 480 px, on all four sites.

**What we measure.** People who add a project's notes on two separate days in a week. New events carry only the site, type and counts: `rules_checked`, `notes_found`, `continued`. Never text, titles, project names or addresses.

## 6. Left out, and what would bring it back

| Idea | Comes back when |
|---|---|
| Search by meaning | Word search fails its test in release 4 |
| Shared playbooks across projects | Testers keep copying the same note, and ask to change it in one place |
| Files, YouTube, Drive | Asked for unprompted after website saving exists |
| Prompts inside projects | Testers reuse prompts per client |
| Whole-chat summaries | The last reply proves too little in release 5 |
| Automatic conflict search across all notes | "Replace the old one" catches too little |
| Teams, MCP, several models side by side, workflows | Paying customers ask |

## 7. Decisions I made for you

Say the number to overrule one.

1. **Check reply comes before website saving**, following your approved order.
2. **Rules are plain sentences**, not a form with fields. What we can't check, we say.
3. **Rules count as one note** on Free.
4. **Notes from websites start off.** Notes from your chats still start on.
5. **Copy instead of shared playbooks.** A copy can go out of date, but clients never mix.
6. **Word search before search by meaning.**
7. **Continue takes the last reply as it is**, without an AI summary.
8. **A note past its check date is still used.** It is marked, not switched off.
9. **No fifth tab**, now or later in this plan.
10. **The two gates can stop the plan.** That is their job.

## 8. What I need from you

1. **Yes or no to the order** in section 1.
2. **Interviews.** Only you can do them, and they can start before the beta is ready. Messages are in the discovery kit.
3. Before releases 5, 3 and 4 reach anyone: two database changes (`snippet_kind`, `snippet_web_source`), then the website, then the extension with its new `contextMenus` permission. And your approval of the privacy text.
4. Later: the price of release 7.

## 9. Not checked

- No competitor was tried by hand, and prices and features may have changed since 26 December.
- The word search and rule checks run for real in the prototype, but only on sample notes. Saving, other AI sites, the website menu and all AI answers are acted out. I tested it in Chrome, not with a screen reader.
- How well each site lets us read the last reply and open a chat with text in it. Test this on the four sites before release 2 and release 5.
- What an AI check costs. The model costs were not measured for this plan.
