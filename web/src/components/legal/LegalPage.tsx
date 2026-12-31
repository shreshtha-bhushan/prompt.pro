import { readFile } from "node:fs/promises"
import path from "node:path"
import Link from "next/link"
import { SupportPageShell } from "@/components/support/SupportPageShell"
import { readLegal, type Block, type Inline } from "@/lib/legal/markdown"

const LINK = "text-white underline decoration-white/30 underline-offset-4 hover:decoration-white"

function Text({ parts }: { parts: Inline[] }) {
  return parts.map(({ text, bold, href }, i) => {
    const words = bold ? <strong className="font-semibold text-white">{text}</strong> : text
    if (!href) return <span key={i}>{words}</span>
    return href.startsWith("/") ? <Link key={i} href={href} className={LINK}>{words}</Link> : <a key={i} href={href} className={LINK}>{words}</a>
  })
}

function Part({ block }: { block: Block }) {
  switch (block.kind) {
    case "h2":
      return <h2 id={block.id} className="mt-16 mb-4 scroll-mt-8 text-[24px] leading-8 font-semibold tracking-[-0.02em] text-balance text-white">{block.text}</h2>
    case "h3":
      return <h3 id={block.id} className="mt-10 mb-3 scroll-mt-8 text-[18px] leading-7 font-semibold text-white">{block.text}</h3>
    case "p":
      return <p className="my-4"><Text parts={block.parts} /></p>
    case "ul":
      return <ul className="my-4 list-disc space-y-2 pl-5 marker:text-white/40">{block.items.map((item, i) => <li key={i} className="pl-1"><Text parts={item} /></li>)}</ul>
    case "table":
      return (
        <div className="my-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
          <table className="w-full min-w-[520px] border-collapse text-left [overflow-wrap:normal] text-[15px] leading-6">
            <thead><tr>{block.head.map((cell, i) => <th key={i} scope="col" className="border-b border-white/20 py-3 pr-6 font-medium text-[#aeaeb2]"><Text parts={cell} /></th>)}</tr></thead>
            <tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="border-b border-white/10 py-3 pr-6 align-top"><Text parts={cell} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      )
  }
}

/** A legal text from content/legal. The file is the only place where its words are written. */
export async function LegalPage({ file }: { file: "privacy-policy.md" | "terms-of-service.md" }) {
  const { title, updated, blocks } = readLegal(await readFile(path.join(process.cwd(), "content/legal", file), "utf8"))
  return (
    <SupportPageShell backHref="https://promptpro.one" backLabel="promptpro.one">
      <article className="w-full max-w-[720px] pb-16 text-[17px] leading-7 text-[#c7c7cc] [overflow-wrap:anywhere]">
        <h1 className="text-[40px] leading-[1.05] font-semibold tracking-[-0.035em] text-balance text-white sm:text-[56px]">{title.replace(/^PromptPro /, "")}</h1>
        <p className="mt-4 text-[15px] text-[#aeaeb2]">Last updated: {updated}</p>
        <div className="mt-10">{blocks.map((block, i) => <Part key={i} block={block} />)}</div>
      </article>
    </SupportPageShell>
  )
}
