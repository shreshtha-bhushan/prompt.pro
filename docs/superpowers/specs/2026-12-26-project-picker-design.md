# Project picker: design

Date: 26 December 2026. Status: **approved** by Shreshtha on 26 December 2026. No code has been written. Updated the same day for the approved [direction](../../research/2026-12-26-direction.md): client context first. Section 13 lists what changed.

"Decided" marks what Shreshtha chose. "My call" marks what Claude filled in; the main ones are listed in section 12.

## 1. Why

Freelancers, consultants and small agencies with several clients keep re-explaining the same background to each AI tool: brand voice, rules, past decisions. The project picker lets them save it once per client and add it to a message in ChatGPT, Claude, Gemini or Perplexity with one click.

A project is usually one client. The product still says "project", because some people will use it for a product or a campaign. Blocks shared by every project are where people keep **playbooks**, such as "How we write newsletters". Combining one client with one playbook is something one AI Context Flow reviewer asked for in detail, and another agreed.

It is also a test. It should show whether beta testers come back to their saved context on several days and on more than one AI site.

**Goals**

- Group context blocks into projects, saved to the account (decided).
- Add a project's context to a message without AI, credits or a rewrite.
- Let the user see and edit attached context before it is sent, and see which blocks Upgrade uses.
- Keep the same project selected on all four sites.

**Not in this version**

- Automatic choice of context, or reading conversations and AI replies.
- Sharing, teams, or files as context.
- Saved prompts inside projects.
- Levels below a project. Someone with a brand and three products uses one block per product and ticks the one they need.
- Saving text from a chat into a project, and checking replies against a client's rules. Both come later, in that order.
- New prices or plan limits.
- The rebrand.

**It has failed if** one client's context ends up in another client's message, a user loses saved context without being told, or attaching damages what the user already typed.

## 2. What the user sees

### On the AI site

A small button sits next to Upgrade and shows the current project and how many blocks are ticked.

```
 [ Message box…                          ]
 [▣ Acme Co · 3 ▾]           [✨ Upgrade]

 ┌─────────────────────────────────────┐
 │ Project   Acme Co               ▾   │
 │                                     │
 │ ACME CO                             │
 │ ☑ Brand voice                       │
 │ ☑ Decisions so far                  │
 │ ☐ Spring campaign                   │
 │                                     │
 │ ALL PROJECTS                        │
 │ Playbooks and notes for any client  │
 │ ☑ Newsletter playbook               │
 │ ☐ About me                          │
 │                                     │
 │ 1,240 characters          [Attach]  │
 │ Once per chat is enough.            │
 │ Manage projects ↗                   │
 └─────────────────────────────────────┘
```

- The number counts every ticked block, including "All projects" ones, so a playbook left on from the last client is noticeable.
- With no project chosen, the button says "Context", plus the number if any "All projects" blocks are ticked. On a narrow message box it shows only its icon and the number.
- Choosing a project or ticking a block saves immediately and applies on all four sites, in every open tab.
- **Attach** adds the ticked blocks above the user's text, then closes the panel. It is disabled when nothing is ticked.
- While that context is still in the message box, the button reads "Attached" and does nothing, so it can't be added twice.
- If the user then picks another project or other ticks, the button reads "Replace" and swaps the attached context for the new one. Two clients' context never stack up unnoticed.
- "Manage projects" opens the dashboard's Library page. Creating and editing happen there or in the popup, not in this panel.
- The panel works with the keyboard: Tab, Space to tick, Enter on Attach, Escape to close.

Attached text looks like this:

```
Context: Acme Co

Brand voice
Warm, short sentences. Never say "synergy".

Decisions so far
Launch is in March. No discounts.

Newsletter playbook
One idea per email. Under 200 words. End with one link.

---

Write this month's newsletter about the new menu.
```

If only "All projects" blocks are ticked, the first line is just "Context".

### In the popup's Context tab

- A project menu at the top: "No project", each project, and "New project…". It is the same setting as on the AI site.
- Below it, the blocks of that project, then the "All projects" blocks. Each can be ticked, edited, moved or deleted.
- New blocks go into the current project unless the user picks another.
- The current project has Rename and Delete.

### On the dashboard's Library page

- A project filter above the notes, and the project's name on each context block.
- A project field in the note form, shown only for context blocks. Existing notes can be edited.
- Create, rename and delete projects.
- Decide what is a context block by its saved type only. The page also guesses from words in the title today, which would show a project field on saved prompts that can't have one.
- "Clear all" already deletes context blocks as well as saved prompts. Its warning must say so: "including context blocks in every project". Projects themselves stay.
- The on/off switch goes away. It has never saved, because the database has no such column. On/off is chosen where the block is used.

### Empty and error states

| Situation | What the user sees |
|---|---|
| Signed out | "Sign in to use projects." Blocks saved on this device still work. |
| No blocks yet | "Save your brand voice, rules or decisions once, then add them to any chat." with a link to create one |
| Project has no blocks | "No context in Acme Co yet." with the same link |
| Saving fails | "Couldn't save. Check your connection and try again." The typed text stays in the form. |
| Name already used | "You already have a project called Acme Co." |
| Project was deleted elsewhere while saving | "That project no longer exists. Choose another." The typed text stays in the form. |
| Refresh fails | The last saved copy stays usable, with "Couldn't refresh" in small text |

## 3. Rules

1. **One current project per browser**, shared by all four sites.
2. **Blocks in use** are the ticked blocks of the current project plus the ticked "All projects" blocks. Blocks of any other project are never used, even if ticked.
3. **Ticks and the current project stay on the device.** Projects and blocks are saved to the account.
4. **New ticks:** a block in a project starts ticked. A block without a project starts unticked. Moving a block into a project ticks it, and moving it to "All projects" unticks it.
5. **Deleting a project deletes its blocks.** The confirmation says how many: "Delete Acme Co and its 4 blocks? This can't be undone. Move blocks first to keep them." Turning them into "All projects" blocks would offer one client's text in every other project.
6. **Names** are 1 to 60 characters after trimming, and unique per account, ignoring capitals.
7. **Existing blocks** become "All projects" blocks and keep their current ticks.
8. **Signing out or switching accounts** clears projects, blocks, ticks and the current project from the device. If unsaved blocks can't be uploaded, today's warning appears first.
9. **Order:** the current project's blocks first, then "All projects", each oldest first.

## 4. Attach and Upgrade together

- **Attach** inserts at the start of the message box. It must not retype or reformat the user's text, or remove attached files.
- **Upgrade without attached context** works as today, using the blocks in use (rule 2). The existing limits stay: 10 blocks, 4,000 characters each, 12,000 in total, with the existing notice when something is cut.
- **The Upgrade panel names what it used**, for example "Using Acme Co: Brand voice, Decisions so far, Newsletter playbook". Today it sends every switched-on block without naming them. With none in use, the line is hidden. If a block was cut to fit the limits, the existing notice still appears.
- **Upgrade with attached context** sends only the user's own text to be rewritten, plus the blocks. **Apply** replaces the user's text and leaves the attached context above it unchanged.
- **If the user edited the attached context**, treat the whole message as their text, and don't separately send any block whose full content is still in it. The button goes back to "Attach".
- **If there is attached context but no text from the user**, Upgrade behaves as it does today with an empty message.
- Remember what was attached per tab, in memory. Compare it with line breaks and spaces normalised, because each site's editor changes them.
- The panel's character count is for Attach, which has no PromptPro limit. Above 12,000 it adds "Upgrade can use only the first 12,000."
- Text like `{{name}}` in a block is attached as written.

The backslash menu keeps inserting single blocks. It lists only blocks from the current project and "All projects".

## 5. Data

One new table and one new column. The SQL below was run in an in-memory Postgres on 26 December. Another account could not see a project, create one for someone else, or point a block at one. Duplicate names and saved prompts in projects were refused, and deleting a project removed its blocks. It has not been run on the live database.

```sql
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index projects_user_name_idx
  on public.projects (user_id, lower(btrim(name)));

alter table public.projects enable row level security;
create policy projects_own on public.projects for all to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'))
  with check (user_id = (select auth.jwt() ->> 'sub'));
revoke all on table public.projects from anon;
grant select, insert, update, delete on table public.projects
  to authenticated, service_role;

alter table public.snippets
  add column project_id uuid,
  add constraint snippets_project_context_only
    check (project_id is null or type = 'context'),
  add constraint snippets_project_fk
    foreign key (user_id, project_id)
    references public.projects (user_id, id) on delete cascade;
create index snippets_user_project_idx
  on public.snippets (user_id, project_id) where project_id is not null;
```

The foreign key includes `user_id` on purpose. A plain reference to `projects(id)` would let one account attach a block to another account's project, because row-level security does not check foreign keys.

No code uses the older `ContextBlock` table. It holds 2 old rows and is left alone. The live `snippets` table holds 6 context blocks today, all with an owner, so the new column needs no data clean-up.

## 6. Server

A new route, `/api/extension/context`, with the same sign-in, CORS, validation and rate limit (`sync`) as `/api/extension/sync`. A separate route avoids loading prompt history each time. The old route stays as it is for older extension versions.

**GET** returns `{ projects: [{ id, name, createdAt }], blocks: [{ id, title, content, projectId, createdAt }], complete }`.

- If either read fails, return 503. **Never return an empty list on an error**, because the extension would take it to mean everything was deleted. The old route does return empty lists on errors, so don't copy that part.
- Return up to 1,000 blocks. If there are more, set `complete: false`.

**POST** takes one action:

| Action | Fields | Notes |
|---|---|---|
| `saveProject` | `id`, `name` | Creates or renames |
| `deleteProject` | `id` | Also deletes its blocks |
| `saveBlock` | `id`, `title`, `content`, `projectId` or null | Creates, edits or moves |
| `deleteBlock` | `id` | Succeeds if already gone |

- The extension makes the ids (`crypto.randomUUID()`), so a retry after a lost response can't create a duplicate.
- The server uses the admin database client, which bypasses row-level security, so **every query must filter by `user_id`**. Save by updating where `id` and `user_id` match, then inserting if nothing matched. Don't use a plain upsert on `id`: it could overwrite another account's row. The block actions must also match `type = 'context'`, so they can't change a saved prompt.
- Saving an edit to a block that was deleted elsewhere creates it again. Losing the user's edit would be worse.
- Return 409 `NAME_TAKEN` for a duplicate name, `PROJECT_GONE` when the project no longer exists, and `ID_TAKEN` when the id can't be used.
- Titles are up to 200 characters and content up to 20,000, as today.

The dashboard keeps writing straight to Supabase under row-level security, as the Library page does now.

## 7. Extension

**The service worker becomes the only owner of context.** Today both the popup and the service worker write it, which is how the on/off bug happened. The popup and the in-page panel now send messages to the service worker, which handles changes one at a time: server first, then the device copy.

- **Device copy:** `promptDb.contextBlocks` stays and gains `projectId` and `pending`. New keys: `projects` and `currentProjectId`. These sit outside `promptDb`, because the popup still rewrites that when it merges history and saved prompts. That merge must leave `contextBlocks` untouched.
- **Refresh** when the popup opens, when the panel opens and the copy is over a minute old, and after sign-in. Show the saved copy at once and update it when the answer arrives.
- **Applying a refresh:** the server's list replaces the device's, keeping ticks by id. Blocks marked `pending` are uploaded first. Other blocks missing from the server's list are removed, but only when `complete` is true.
- **Before signing out**, upload only `pending` blocks. Today's sign-out uploads every block, which would bring back old versions of edited ones.
- **If the current project no longer exists**, switch to "No project".
- **Signed out:** new blocks are saved on the device as `pending`, without a project, and uploaded after sign-in.
- **First run after the update:** old blocks with a `ctx_` id are matched to the server by title and content and take over the server's id and their tick. Unmatched ones become `pending` with a new id.
- **Example blocks:** stop adding "React Stack" and "Brand Tone" to new installs, since they use 2 of the Free plan's 5 blocks. Remove the matching fake context examples from the dashboard.

This also fixes two existing problems. Blocks deleted on the dashboard come back when the popup next opens (reproduced on 26 December). From reading the code, a block deleted in the popup right after it was added comes back too.

People still on the old extension can keep bringing back old copies of edited or deleted blocks, so testers must all update.

**The button** goes inside the existing PromptPro container next to Upgrade, so it uses the same placement and clean-up code. The panel goes in the existing shadow root, like the Upgrade panel.

## 8. Privacy and measurement

- Attach works entirely on the device. The text goes to the AI site only when the user sends the message.
- Update the privacy policy, both `docs/legal/privacy-policy.md` and the web page: project names are stored, and attached context goes to the AI site the user is on.
- Three events through the existing analytics, under the existing opt-out: `project_created`, `project_selected` (site) and `context_attached` (site, number of blocks, number of characters). **Never send project names, titles or content.**
- `context_attached` answers both beta questions: how many days each tester used context, and on how many sites. The direction is reopened if testers use one site only, or stop after the first few days.

## 9. Plan limits

Unchanged: 5 blocks on Free, 50 on Plus, unlimited on Ultra, with no limit on projects. The popup keeps enforcing the block limit. The dashboard doesn't enforce it today and won't in this version. Five blocks is tight for several projects, so give beta testers Plus.

## 10. Approaches considered

| Decision | Options | Choice |
|---|---|---|
| Where projects are saved | **Account**; this device only (smaller, but lost on sign-out); a project name on each block (no new table, but renames touch many rows and empty projects can't exist) | Account (decided) |
| Where the picker sits | **Button next to Upgrade**; inside the Upgrade panel (hidden behind a rewrite); only in the backslash menu (few people would find it) | Button next to Upgrade |
| Where on/off is saved | **Device**; account (needs conflict rules between devices for little gain, since project blocks start ticked) | Device |

## 11. Building it

**Before starting**

Checked on the evening of 26 December:

- **Finish `fix/p0-concurrency`.** Another session has committed the open changes and merged `main` into it, but not pushed. Two older checks fail on it since that merge (see the plan).
- **Merge `10x/content-script`** when its session is done. It changes `content/main.js`, the file the button goes in. It combines cleanly.
- **`auth/extension-domain` no longer blocks this.** New calls use the existing address constant. The branch is up to date with `fix/p0-concurrency` locally and waits for the production Clerk keys.

The build plan is in [the plan](../plans/2026-12-26-project-picker.md).

Customer interviews run alongside the build. They decide details, such as wording and what comes next, and no longer hold it up.

**Order.** Each step works without the later ones, and nothing breaks for people on the old extension.

1. Database migration.
2. Server route.
3. Dashboard Library page.
4. Service worker ownership and the popup's Context tab.
5. In-page button and panel.
6. Attach and Upgrade together.
7. Privacy policy and events.

Steps 1 and 2 are released before the extension update. Running the migration on the live database needs Shreshtha's go-ahead at that point.

**Tests that must exist**

- Database: the checks listed in section 5, using the existing PGlite setup.
- Server: another account's id is refused for all four actions; a repeated create makes one row; a failed read gives 503.
- Service worker: ticks survive a refresh; a failed or incomplete answer removes nothing; blocks deleted on the dashboard stay deleted; a change made during a refresh is kept; switching accounts leaves nothing behind; first-run matching.
- Selection: blocks from another project are never attached or sent to Upgrade.
- The Upgrade panel names exactly the blocks that were sent, and the button's number matches the ticked blocks.
- In Chrome, on layouts of all four sites: the button is visible and clickable; attaching keeps existing text; the second attach is blocked; Apply keeps the attached context.
- By hand on the four live sites before release, including a message that has a file attached.

**Done when** a tester can create a project on the dashboard, attach it in ChatGPT, attach the same project in Claude without setting anything up again, sign out and back in, and still have it.

**Left to the builder:** visual styling within the existing look, file layout, message names, and how to insert text safely in each site's editor.

## 12. Calls to check

These are my calls that change what users experience:

1. Deleting a project deletes its blocks, after a warning.
2. The current project is the same on every AI site, rather than one per site.
3. Projects need a signed-in account.
4. Ticks don't follow the user to another device.
5. New installs no longer come with example context blocks.
6. The dashboard's on/off switch is removed.
7. Ticked "All projects" blocks stay ticked when you switch client. A playbook then carries over, which is handy for a run of newsletters and wrong for a one-off. The number on the button is the reminder.
8. The product says "project", not "client".
9. Building starts before the interviews finish.

## 13. What changed for the direction

- The audience is now people with several clients, and the examples show a client plus a playbook.
- "All projects" has a line explaining what it is for.
- The button shows how many blocks are ticked.
- The Upgrade panel names the blocks it used.
- Levels below a project, saving from a chat and checking replies are listed as not in this version.
- The interviews no longer hold up the build, and the list of things to finish first is up to date.

The data, server and sync design (sections 5 to 7) did not change.
