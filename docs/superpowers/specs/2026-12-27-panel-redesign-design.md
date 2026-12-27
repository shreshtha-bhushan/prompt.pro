# Context panel and Save, redesigned

**Status:** approved 2026-12-27 as the clickable prototype ([prototype.html](2026-12-27-panel-redesign/prototype.html)).

## Why

The project picker and the Save form work, but they look like settings pages. The user called them confusing: a select, checkboxes, counts and four lines of small text for what is one decision, "give this chat what it should know". The goal is that a new user understands both at first sight, in the look of the brand: monotone, glass, calm.

Not goals: no change to what is stored or sent, to plan limits, to the text that is put in the message, or to the backslash menu and the Upgrade preview.

## Approaches

1. **Restyle the present panels.** Cheap, but the confusion is in the wording and the number of controls.
2. **One panel with tabs for Add and Save.** Fewer parts, but Save starts from selected text and Add from the message box, so one panel would sit far from one of them.
3. **Two small glass surfaces, each at the place where it is used** (chosen in the prototype). Notes have switches, a project is a page inside the panel, and saving takes one press.

## The message box: a capsule

- Left part: stack icon and the project's name, opens the panel. On a box narrower than 480 px only the icon shows.
- Right part: **+** adds the notes that are on, without the panel. It becomes **✓** while they are in the message, and then removes them. With nothing to add it opens the panel, which says why.
- ✓ must be true at any moment, so it goes back to + when the message is sent or the context is edited.

## The Context panel

- 340 px wide, radius 30. Above the whole message box when it fits there, else above or below the capsule. It grows out of the capsule.
- Title: the project's name with up/down chevrons, opens **Projects**. A round ↗ opens the Library.
- Notes in inset groups: title, one line of the text, a switch. The project's own notes first, then those under **General**.
- One button: "Add 2 notes", "Update message", "Remove from message", or disabled "Turn on a note to add it" / "Already in your message".
- **Projects** slides in inside the panel: name, number of notes, ✓ at the current one. General reads "Used with every project". Escape goes back, then closes.
- Small text appears only when there is something to say: long notes, edited context left in the message, context of another project, a failed refresh.

## Save

- By the selected text: **Save to Acme Co | ⋯**. One press saves it as a context note in the current project, with a title from its first line. The same place then shows **✓ Saved to Acme Co | Undo** for six seconds, longer while the pointer or focus is on it.
- ⋯ opens the form: Context/Prompt, title and text in one card, project, "Turn on after saving".
- When one press can't save (limit, no connection, project gone), the form opens with the text and the reason.

## Names

"All projects" and "No project" meant the same thing. Both are now **General**, in the panel, the form, the popup and the web Library.

## Look

Light and dark glass, `blur(36px) saturate(185%)`, a highlight along the edge, cells of radius 20. Black or white is the only accent. A spring on open and on the switches, a short fade on close, none of it with reduced motion. Solid background with reduced transparency or more contrast. Texts on glass keep a contrast of 4.5:1.

## Where this differs from the prototype

- The capsule is 32 px high, as the Upgrade button beside it. 36 px would stand out of the row on every site.
- Signed out, a save still works and stays on the device until sign-in, as today. The button says "Save on this device".
- When the notes changed after they were added, "Remove from message" stays available below "Update message".
- After Add the cursor goes to the message box, not to the capsule: the next thing a user does is write.
- The project in the form is a native select, for the keyboard and screen readers.
