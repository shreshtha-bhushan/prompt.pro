# Side panel: release notes and order of release

Draft. Nothing here is released. Each release below needs its own approval.

## For users

**PromptPro now opens beside your chat.** Click the PromptPro icon. The panel stays open while you work in ChatGPT, Claude, Gemini or Grok, and replaces the small window from before.

**Changed: General notes are no longer added with every project.** A project now uses only its own notes. General is a separate choice in the project list, and its notes are added only when you choose General. Your notes are all still there. If a project needs a General note, add that note to the project.

New in the panel:

- Upgrade the message in your chat, compare it with your own text, then replace, insert or copy it. Undo puts your text back. Inserting a saved prompt asks first when your chat already has a message.
- If you typed something in the meantime, PromptPro asks before it replaces your message.
- Close the panel during an upgrade, and the result is there when you open it again.
- Delete an upgrade, a prompt or a note, and undo it for a few seconds.
- See your credits, your plan and your last 13 weeks in your profile.

Good to know:

- PromptPro needs Chrome 116 or newer.
- Chrome may already have a chat open from before the update. The panel then asks you to reload that page. Copy an unsent message first.

## Order of release

1. **Website.** Two additions that only read: `GET /api/upgrade?requestId=…` (what became of an upgrade) and `activity` in the sync answer (for the calendar). They change no table. In the same files, clearing the history now reports a database error instead of success.
2. **Extension.** Raise `version` in `manifest.json`, run `node scripts/pack-extension.js`, and upload the content of `build/extension/`. The new permission is `sidePanel`.

The extension also works with the website as it is today. Until step 1 is out, the calendar stays hidden and a lost upgrade can't be looked up.

## Before the extension is released

- [ ] Try it by hand in your own Chrome: plan, Task 14, step 4. This has not been done.
- [ ] Update from the old version with real data, and see that nothing is asked again and nothing is missing.
- [ ] New pictures for the Chrome Web Store: the old ones show the popup.
