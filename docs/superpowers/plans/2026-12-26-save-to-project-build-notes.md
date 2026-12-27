# Save to project: build notes

Built 27 December 2026 on `feat/save-to-project`, on top of `feat/project-picker` (98c9ac1). Not merged, not pushed, nothing released.

## Before release

1. Merge the project picker first. This branch is built on it.
2. Done on 27 December 2026: both database migrations are on the live database (`20261227074240_projects.sql`, `20261227074245_snippet_source.sql`). The files were renamed to the versions Supabase recorded, so older documents call them `20261227090000` and `20261228090000`.
3. Deploy the web app, with the new privacy text.
4. Test by hand (below) with the unpacked extension.
5. Release the extension. If it went out before the web app, chat links saved in between would be lost.

To undo: put the old web app back first, then drop the two source columns. That deletes the saved links.

Also check: the privacy policy still has `[LEGAL NAME]` and `[COUNTRY]`, and its contact email differs from the one on the web page. Both are older than this feature.

## Test by hand

On ChatGPT, Claude, Gemini and Grok, with a test account:

- [ ] Save a decision from a reply, attach it on a different site, use Upgrade, then open the original chat from the Library.
- [ ] Try a new chat, a temporary chat, and a reply that is still being written. In ChatGPT, check that a brand-new chat doesn't save an address that later leads nowhere.
- [ ] Save a prompt from a chat without ever opening the popup, then open the popup and check that it is there.
- [ ] Save something as one account, sign in as another on the same browser, and check that nothing crosses over.
- [ ] Select text in a side panel (Claude artifact, ChatGPT canvas).

## Older problems found, not fixed here

Fix these before a public release.

1. Upgrade history doesn't record whose it is. If the popup was never opened in between, one account's history can be sent as the next account's. Saved prompts had the same problem and are fixed.
2. A prompt deleted on the web dashboard comes back when the extension syncs, so "until you delete it" in the privacy text isn't fully true yet.
3. Deleting one history item in the popup never removes it from the account. The popup sends `deleteHistory`, which the server doesn't know, and the fake server in `test-popup-context.js` wrongly accepts it.
4. If the account changes while the popup is open and a prompt deletion is waiting, the deletion runs as the new account. It can only remove a prompt with exactly the same title and text.

## Decisions made during the build

Each with what it costs if it was wrong.

1. The branch starts from the picker's last commit, because the picker isn't merged. Cost: a rebase after the merge.
2. Live-site testing is left to Shreshtha. Cost: none, nothing ships before it.
3. Grok replaces Perplexity. Cost: one site name and one address in a migration not yet run.
4. Chat links over 500 characters aren't saved, because the server refuses them. Cost: those notes show only the site.
5. Grok project chats save no link, because their address only works with the part after `?`. Cost: the same.
6. Text started while signed out isn't saved to an account that signs in meanwhile without the user seeing it. Cost: one extra message.
7. Commits name the model that wrote them. Cost: a line of text.
8. The plan-limit link opens `/upgrade` through a new message, `OPEN_UPGRADE`. Cost: one small handler.
9. The save button also works for text beside the message box, such as side panels. Cost: a few lines.
10. The picker's own event list was left alone, because nothing is typed in the picker. Cost: none known.
11. The privacy paragraph differs from the plan, because the planned text wasn't true for prompts. Final: "It stays on your device and, when you're signed in, also syncs to your account, until you delete it." Cost: wording.
12. The policy's analytics row names the new event. Cost: wording.
13. Deleting a saved prompt in the popup never reached the account. Fixed here, in commits 68095b9 and 81bdbad, because the privacy text depends on it. Cost: two commits to drop.
14. The dashboard deletion problem and the history item problem are left for later. Cost: they stay as they are today.
15. Prompts now record whose they are. One saved signed out goes to whoever signs in next, as notes already do. Cost: on a shared browser, that prompt reaches the next person.
16. The history ownership problem is left for later. Cost: as today.
17. A prompt saved from a chat by one person, and never synced because they didn't open the popup, is dropped when someone else signs in. Losing it is better than giving it to the wrong person. Cost: a rare silent loss. Uploading prompts when they are saved would prevent it.
18. New message: "The project you chose first no longer exists. Save again to use this one." Cost: one sentence.
19. The waiting-deletion problem (number 4 above) is left for later. Cost: very rare.
20. `test-preview-clicks.js` now waits for the result, because it failed at random with the old code too (7 of 12 runs; 4 of 12 with this feature). It now passes 11 of 12. Cost: a slow menu under 3 seconds no longer fails the test.
21. The small points below are left. Cost: as described.

## Small points left

- Opening another PromptPro panel closes the form and loses edits. A click beside the form keeps it open.
- Text that starts within 16 px above the message box gets no button.
- Text wider than the message box and scrolled behind it can still show the button beside the box.
- Dragging text inside the form can be seen by the site.
- If the site removes our element while the form is open, the button is gone until a reload.
- After two projects are deleted while the form is open, the first is offered again.
- Scrolling costs about 13 ms per event on a very long reply (131,000 characters).
- The project list is redrawn on every key press, which can close it while open.
- A note saved signed out shows its upload date in the Library.
- The dashboard drops the chat link if it recreates a note deleted elsewhere.
- With more than 500 notes and prompts, an old prompt can be reported deleted but stay in the account.
- If the session ends while a deletion waits, the message blames the connection.
- The "on Free" message can show for a moment until the current plan arrives, and stays if that request fails.
- After signing out on the dashboard, prompts still show on the device until someone signs in. Older than this feature.
- No test saves a link of exactly 500 characters, and `context-store.ts` repeats the list of sites.
