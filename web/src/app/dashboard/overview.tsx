"use client"

import type { ReactNode } from "react"
import { useNumbersLater } from "@/components/workspace/data"
import { Go } from "@/components/workspace/Go"
import { useNow } from "@/components/workspace/now"
import { Spark } from "@/components/workspace/Spark"
import type { Home } from "@/lib/dashboard/home"
import { overview } from "@/lib/dashboard/overview"
import { Icon, type IconName } from "@/ui/icons"
import { count, greeting } from "@/ui/lib/format"
import { LogoShader } from "@/ui/logo-shader"

/** The hour and the name are known only here, so the server sends the page's name in their place. */
export function Hero({ fresh }: { fresh: boolean }) {
  const now = useNow()
  const numbers = useNumbersLater()
  const name = numbers?.name?.trim().split(/\s+/)[0]
  return (
    <header className={`hero${fresh ? "" : " over"}`}>
      <div className="glow">{fresh ? <LogoShader look="dashboard" scale={2} y={0} /> : <LogoShader look="dashboard" />}</div>
      {now === null || numbers === undefined ? <h1><span className="sr">Home</span>&nbsp;<br />&nbsp;</h1>
        : <h1>{greeting(now).replace(/ .*/, (part) => part.toLowerCase())}{name && <>, <br />{name}</>}.</h1>}
      <p>{fresh ? "Write a rough prompt. PromptPro makes it clear." : "Ready to improve your next prompt?"}</p>
    </header>
  )
}

/** `times`: every one that is known, also those past the first question's thousand */
export function Figures({ home, times }: { home: Home | null; times: number[] | null }) {
  const now = useNow()
  const library = useNumbersLater()
  if (home && !times) return null // it could not be read, and the list below says so
  if (!times || now === null) return <div className="stats" role="status" aria-label="Loading your numbers">{Array.from({ length: 4 }, (_, i) => <div key={i} className="stat"><div className="bone" /><div className="bone" /></div>)}</div>
  const seen = overview(times, home?.scores ?? [], now)
  const more = seen.week - seen.weekBefore
  const notes = (library?.generalNotes ?? 0) + (library?.projects?.reduce((sum, p) => sum + (p.notes ?? 0), 0) ?? 0)
  return (
    <div className="stats">
      <Figure name="Upgrades this week" icon="studio" href="/dashboard/analytics" value={seen.week.toLocaleString("en")}
        note={!seen.week && !seen.weekBefore ? "None in the last 14 days" : more ? `${Math.abs(more).toLocaleString("en")} ${more > 0 ? "more" : "fewer"} than the week before` : "Same as the week before"}>
        <Spark as="bars" values={seen.days.slice(-14).map((d) => d.upgrades)} />
      </Figure>
      <Figure name="Average score" icon="analytics" href="/dashboard/analytics" value={seen.score ? seen.score.after : "–"} unit={seen.score ? "/ 100" : undefined}
        note={seen.score ? `${seen.score.after > seen.score.before ? "Up from" : seen.score.after < seen.score.before ? "Down from" : "The same as"} ${seen.score.before}, last 30 days` : "No scores in the last 30 days"}>
        {seen.score && seen.score.line.length > 1 && <Spark as="area" good values={seen.score.line} />}
      </Figure>
      <Figure name="Active days" icon="history" href="/dashboard/history" value={seen.active} unit="of 30" note={seen.inARow > 1 ? `${seen.inARow} days in a row` : seen.inARow ? "Active today or yesterday" : "None since yesterday"}>
        <Spark as="area" values={seen.days.map((d) => d.upgrades)} />
      </Figure>
      <Figure name="Library" icon="library" href="/dashboard/library" value={library?.libraryCount === undefined ? "–" : library.libraryCount.toLocaleString("en")} unit={library?.libraryCount === 1 ? "prompt" : "prompts"}
        note={library?.generalNotes === undefined ? "\u00a0" : notes ? `And ${count(notes, "note")} for the AI` : "No notes yet"}>
        <Shelf n={library?.libraryCount ?? 0} />
      </Figure>
    </div>
  )
}

function Figure({ name, icon, href, value, unit, note, children }: { name: string; icon: IconName; href: string; value: ReactNode; unit?: string; note: string; children?: ReactNode }) {
  return (
    <Go className="stat" href={href}>
      <span className="hd">{name}<Icon name={icon} size={18} /></span>
      <b>{value}{unit && <small> {unit}</small>}</b>
      <span className="note">{note}</span>
      {children}
    </Go>
  )
}

/** One spine for each saved prompt, as far as there is room */
const Shelf = ({ n }: { n: number }) => <div className="mini shelf" aria-hidden="true">{Array.from({ length: Math.min(n, 24) }, (_, i) => <i key={i} style={{ height: `${58 + ((i * 37) % 42)}%` }} />)}</div>
