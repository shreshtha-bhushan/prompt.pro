# Save to project: design

Date: 26 December 2026. Status: **approved** by Shreshtha on 26 December 2026, with the "Enable as active context" checkbox added. No code has been written. Section 9 lists what changed.

Follows the [direction](../../research/2026-12-26-direction.md) and builds on the [project picker](2026-12-26-project-picker-design.md). "My call" marks what Claude filled in.

## 1. Why

A useful answer or decision in a chat is lost to the next chat and to every other AI site. This saves it to the right project, so the picker can attach it anywhere. It closes the beta loop: capture, save, reuse on another AI.

**Goals:** save selected text in a few seconds without leaving the chat; let the user trim it first; remember which chat it came from.

**Not in this version:** whole conversations, automatic extraction or summaries, images and files, websites other than the four AI sites, and separate types for decisions, instructions or references.

**It has failed if** text lands in the wrong client's project unnoticed, anything is saved without a click, or the button gets in the way of normal selecting and copying.

## 2. What the user sees

1. Select text in a chat message. A small **Save to project** button appears by the selection.
2. Clicking it opens a form:

```
 ┌─────────────────────────────────────┐
 │ Save to project                     │
 │ Project   Acme Co               ▾   │
 │ Save as   (•) Context  ( ) Prompt   │
 │ Title     Launch is in March…       │
 │ ┌─────────────────────────────────┐ │
 │ │ Launch is in March. No          │ │
 │ │ discounts before then.          │ │
 │ └─────────────────────────────────┘ │
 │ ☑ Enable as active context          │
 │   Included next time you attach     │
 │   this project.                     │
 │ 48 characters    [Cancel]  [Save]   │
 └─────────────────────────────────────┘
```

3. After saving: "Saved to Acme Co". The block is ready in the picker on all four sites.

Rules:

- The project starts as the current one. Choosing another here does **not** change the current project (my call).
- With no current project, it starts as "All projects".
- The title starts as the first line, cut to 60 characters.
- **Context** goes to the chosen project. **Prompt** goes to the prompt library and hides the project field, because saved prompts can't belong to a project yet.
- **Enable as active context** decides whether the new block starts ticked (decided). It starts on for a project and off for "All projects", where its second line reads "Included in every project you attach." Until the user touches it, it follows the chosen project; after that it stays as they set it. It is hidden for prompts.
- Above 4,000 characters the form says "Upgrade can use only the first 4,000." Above 20,000, Save is disabled.
- The button never appears for text selected in the message box, in PromptPro's own panels, or for fewer than 10 characters (my call). It disappears when the selection does. Escape closes the form.
- It works with the keyboard once the form is open.

| Situation | What the user sees |
|---|---|
| Signed out | The project field is replaced by "Sign in to use projects." Context is saved on this device and uploads after sign-in |
| Saving fails | "Couldn't save. Check your connection and try again." The text stays in the form |
| Project deleted elsewhere | "That project no longer exists. Choose another." The text stays |
| Plan limit reached | "You've used all 5 context blocks on Free." with a link to upgrade. The text stays |

## 3. Where it came from

Context blocks gain two optional fields: the site and the chat's link, without anything after `?` or `#`. The save date already exists. The dashboard Library shows "From ChatGPT, 26 Dec" linking to the chat.

- The source is set when the block is created and kept when it is edited.
- The link is saved only when the page is a specific chat. A new or temporary chat has no lasting address, so only the site is kept (my call).
- It is never attached to a message or sent to the AI.
- Saved prompts don't keep a source in this version. They use an older save path that has no place for it (my call).

## 4. How it fits the code

- **Page:** a new `content/save-selection.js`, with its form in the existing shadow root. It reads the selection only when the user finishes selecting, and sends nothing until Save.
- **Context:** the existing `CONTEXT_SAVE_BLOCK` message, plus optional `source: { site, url }`. Sign-in, retries and errors are already handled there. Blocks waiting to upload must keep their source.
- **Prompt:** the existing `SAVE_LIBRARY_ENTRY` message. It saves on the device; the account gets the prompt when the popup next opens, as its sync does today.
- **Database:** nullable `source_site` and `source_url` on `snippets`. Existing security rules cover them.
- **Server:** `saveBlock` accepts an optional source, writes it only on create, and returns it on read. Only `https` links to the four AI sites are accepted.
- **Limits:** the form checks the same saved plan data as the popup, for both blocks and prompts. The missing limits in that data were fixed on the picker branch. Server-side limits come before the paid launch.
- **Saving twice:** the form makes the block's id once, so trying again after a lost answer can't create a copy.
- No new browser permission.

## 5. Privacy

The policy currently says "we don't collect the AI's replies or your past conversations on those sites." **That stops being true for text the user saves.** Before release, change both copies to say PromptPro stores only the text the user chooses to save, plus the chat's link. They are `docs/legal/privacy-policy.md` and the shorter web page, `web/src/app/privacy/page.tsx`.

One event, under the existing opt-out: `selection_saved` with site, type and character count. Never the text, title, project name or link.

## 6. Free plan

Free allows 5 context blocks, so a few saves fill it. Give beta testers Plus and leave the limit alone until there is real use to look at.

## 7. Approaches considered

| Option | Trade-off |
|---|---|
| **Button on selection (chosen)** | Precise and works the same on every site, without depending on how each site marks up replies |
| Save button on every reply | One click for a whole answer, but breaks when a site changes its layout, and saves too much text |
| Right-click menu | Little page code, but easy to miss and needs a new permission |

## 8. Building it

Start after the picker is merged: both change the service worker and `manifest.json`. Order: database, server, service worker, page form, Library source line, privacy text and event. The live migration, deploy and extension release each need Shreshtha's go-ahead.

**Tests that must exist**

- Nothing is sent before Save.
- A failed save keeps the text.
- Saving to another project leaves the current project alone.
- With the checkbox off, the block is saved unticked and stays unticked after a refresh.
- Trying again after a lost answer leaves one copy.
- Switching accounts during a save never puts the text in the new account.
- Typing in the form never reaches the AI site.
- Editing a block keeps its source; a block saved signed out keeps its source after upload.
- The server refuses links to other sites.
- The button stays away from the message box and works on all four layouts.
- The event carries no text, names or links.

**Done when** a tester saves a decision from ChatGPT into a project, attaches it in Claude, and can open the original chat from the Library. The same is checked by hand on all four sites.

## 9. What changed on approval

- Added the "Enable as active context" checkbox, on by default for a project (Shreshtha's decision).
- The missing link on saved prompts is accepted for this version and listed in the [later roadmap](../../research/roadmap-later.md).
- Free stays at 5 context blocks for the private beta.
- The four AI sites are ChatGPT, Claude, Gemini and Grok. Grok replaced Perplexity on 27 December 2026.
- Added from reading the code: safe retries, the plan limits fix, and no link for new or temporary chats.
