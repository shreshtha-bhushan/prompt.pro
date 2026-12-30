/** Which notes Studio uses. The choice stays in this browser; the extension has its own. */
import type { Note } from "../library-notes.ts";
import { keep } from "./kept.ts";
import { notesOf } from "./library.ts";

export type Switches = Record<string, boolean>;
export const switchStore = keep<Switches>("note_switches", "localStorage", {});
export const readSwitches = (userId: string): Switches => switchStore.read(userId);
export const setSwitch = (userId: string, noteId: string, on: boolean) => switchStore.write(userId, { ...switchStore.read(userId), [noteId]: on });

/** Without a choice a note is on in its project and off in General. */
export const isOn = (note: Note, switches: Switches) => switches[note.id] ?? !!note.project_id;
/** The notes of one place that are on, the oldest first. */
export const notesInUse = (notes: Note[], projectId: string | null, switches: Switches): { title: string; content: string }[] =>
  notesOf(notes, projectId).filter((note) => isOn(note, switches)).map((note) => ({ title: note.title ?? "", content: note.content ?? "" }));
