/**
 * Reads the small part of Markdown that content/legal uses: headings, paragraphs, lists, tables,
 * bold text and links. Anything else throws, so a mistake in a legal text stops the build and
 * never reaches the page.
 */

export type Inline = { text: string; bold?: boolean; href?: string }
export type Block =
  | { kind: "h2" | "h3"; id: string; text: string }
  | { kind: "p"; parts: Inline[] }
  | { kind: "ul"; items: Inline[][] }
  | { kind: "table"; head: Inline[][]; rows: Inline[][][] }
export type LegalText = { title: string; updated: string; blocks: Block[] }

const EMAIL = /[a-z0-9.]+@[a-z0-9-]+\.[a-z]+/

export function readInline(text: string): Inline[] {
  const parts: Inline[] = []
  for (const [, bold, label, href, email, plain] of text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)]+)\)|([a-z0-9.]+@[a-z0-9-]+\.[a-z]+)|((?:(?!\*\*|\[|[a-z0-9.]+@[a-z0-9-]+\.[a-z]).)+|.)/g)) {
    if (bold) parts.push(EMAIL.test(bold) ? { text: bold, bold: true, href: `mailto:${bold}` } : { text: bold, bold: true })
    else if (href) parts.push({ text: label, href })
    else if (email) parts.push({ text: email, href: `mailto:${email}` })
    else parts.push({ text: plain })
  }
  if (parts.some((p) => !p.href && /\*\*|\]\(/.test(p.text))) throw new Error(`Cannot read this line: ${text}`)
  return parts
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
const cells = (row: string) => row.replace(/^\||\|$/g, "").split("|").map((cell) => readInline(cell.trim()))

export function readLegal(source: string): LegalText {
  const [first, second, ...rest] = source.replace(/\r/g, "").trim().split(/\n{2,}/)
  const title = first.match(/^# (.+)$/)?.[1], updated = second?.match(/^\*\*Last updated:\*\* (.+)$/)?.[1]
  if (!title || !updated) throw new Error("A legal text starts with its title and the day it was last updated")
  const blocks = rest.map((text): Block => {
    const lines = text.split("\n"), heading = text.match(/^(#{2,3}) (.+)$/)
    if (heading) return { kind: heading[1] === "##" ? "h2" : "h3", id: slug(heading[2]), text: heading[2] }
    if (lines.every((line) => line.startsWith("- "))) return { kind: "ul", items: lines.map((line) => readInline(line.slice(2))) }
    if (lines.length > 2 && lines.every((line) => line.startsWith("|"))) return { kind: "table", head: cells(lines[0]), rows: lines.slice(2).map(cells) }
    if (/^(#|- |\||>|\d+\. )/m.test(text)) throw new Error(`Cannot read this block: ${text.slice(0, 80)}`)
    return { kind: "p", parts: readInline(lines.join(" ")) }
  })
  return { title, updated, blocks }
}
