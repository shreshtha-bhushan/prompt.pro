/** Quick changes are sent as a directive below the text. That line is not something the user wrote. */
export const withoutDirective = (text: string) => text.replace(/\n\n\[Refinement Directive: [^\]]*\]$/, "");

/** The first line that has text. As in shared/save-rules.js, which the extension uses. */
export function suggestTitle(text: string): string {
  const line = text.split("\n").map((l) => l.trim()).find(Boolean) ?? "";
  return line.slice(0, 60).replace(/[\uD800-\uDBFF]$/, "").trimEnd(); // not half an emoji
}

/** What an upgrade is called: the first line of the message it began with, as in the side panel. */
export function headline(original: string | null, upgraded: string | null): string {
  const line = suggestTitle(withoutDirective(original || upgraded || ""));
  return line.charAt(0).toUpperCase() + line.slice(1);
}
