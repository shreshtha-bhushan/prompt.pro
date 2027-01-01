import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import test from "node:test"
import { readInline, readLegal } from "./markdown.ts"

const load = (name: string) => readFileSync(path.join(process.cwd(), "content/legal", name), "utf8")
const FILES = ["privacy-policy.md", "terms-of-service.md", "refund-and-cancellation-policy.md", "acceptable-use-policy.md", "data-retention-and-deletion-policy.md", "security-and-trust-policy.md", "cookie-policy.md"]

test("reads bold text, links and addresses", () => {
  assert.deepEqual(readInline("Email **a@b.one** or see [the terms](/terms)."), [
    { text: "Email " }, { text: "a@b.one", bold: true, href: "mailto:a@b.one" }, { text: " or see " }, { text: "the terms", href: "/terms" }, { text: "." },
  ])
  assert.deepEqual(readInline("Write to a@b.one, please"), [{ text: "Write to " }, { text: "a@b.one", href: "mailto:a@b.one" }, { text: ", please" }])
})

test("stops at Markdown it does not know", () => {
  assert.throws(() => readLegal("# T\n\n**Last updated:** today\n\n> a quote"))
  assert.throws(() => readLegal("# T\n\nNo date"))
})

test("every document is complete", () => {
  for (const name of FILES) {
    const source = load(name), { blocks } = readLegal(source)
    assert.doesNotMatch(source, /\[[A-Z][A-Z ]+\]/, `${name} still has a placeholder`)
    assert.match(source, /Shreshtha Bhushan/)
    assert.deepEqual([...new Set(source.match(/[a-z0-9.]+@[a-z0-9.-]+[a-z]/g))], ["support@promptpro.one"], `${name} has one contact address`)
    const ids = blocks.flatMap((b) => ("id" in b ? [b.id] : []))
    assert.equal(new Set(ids).size, ids.length, `${name} has two headings with one address`)
    const numbers = blocks.flatMap((b) => (b.kind === "h2" ? [Number.parseInt(b.text)] : [])).filter(Boolean)
    assert.deepEqual(numbers, numbers.map((_, i) => i + 1), `${name} numbers its sections in order`)
    for (const b of blocks) if (b.kind === "table") assert.ok(b.rows.every((row) => row.length === b.head.length), `${name} has a broken table row`)
  }
})

test("the terms name the plans that are sold", async () => {
  const { PLAN_CONFIG } = await import("../plans.ts"), terms = load("terms-of-service.md")
  for (const { name, price, monthlyCredits } of [PLAN_CONFIG.free, PLAN_CONFIG.plus, PLAN_CONFIG.max]) {
    const line = `| ${name} | $${price}${price ? " per month" : ""} | ${monthlyCredits.toLocaleString("en")} |`
    assert.ok(terms.includes(line), line)
  }
})

test("links between the documents lead to a page", () => {
  for (const name of FILES) for (const [, href] of load(name).matchAll(/\]\((\/[^)]*)\)/g)) {
    assert.ok(existsSync(path.join(process.cwd(), "src/app", href, "page.tsx")), `${name} links to ${href}`)
  }
})
