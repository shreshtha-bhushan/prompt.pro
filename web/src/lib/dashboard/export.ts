/** A project as a text file: its rules, and every note with where it is from. Only what is saved. */
import type { Note } from "../library-notes.ts";
import { isRules } from "./library.ts";

const LONGEST_NAME = 76;
/** Windows does not take these as the name of a file */
const TAKEN = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

export function exportText(name: string, items: Note[], now: number): string {
  const day = new Date(now).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const part = (item: Note) => [isRules(item) ? "RULES" : item.title?.trim() || "Untitled", ...(item.source_url ? [`From ${item.source_url}`] : []), (item.content ?? "").trim(), ""];
  return [name, `Exported from PromptPro on ${day}`, "", ...items.flatMap(part)].join("\n").replace(/\r\n?|\n/g, "\r\n");
}

export function exportName(name: string): string {
  const plain = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim();
  let short = "";
  for (const sign of plain) { if (short.length + sign.length > LONGEST_NAME) break; short += sign; }
  short = short.replace(/^\.+|[. ]+$/g, "").trim();
  return `${!short ? "PromptPro notes" : TAKEN.test(short) ? `${short} notes` : short}.txt`;
}

export function download(name: string, text: string) {
  const href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(href), 60_000); // the browser may still be reading it
}
