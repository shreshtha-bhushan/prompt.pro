"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { useNumbersLater } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { Go } from "@/components/workspace/Go"
import { Score } from "@/components/workspace/List"
import { useNow } from "@/components/workspace/now"
import { Toolbar } from "@/components/workspace/Toolbar"
import { Bones } from "@/components/workspace/Waiting"
import { useSwitches } from "@/lib/dashboard/edits"
import { calendarStart, dayOf, FIRST_TIMES, readHome, timesSince, type Home, type NotePlace } from "@/lib/dashboard/home"
import { isOn } from "@/lib/dashboard/note-switches"
import { isRules } from "@/lib/dashboard/library"
import { projectHref } from "@/lib/dashboard/places"
import { siteName, type Upgrade } from "@/lib/dashboard/rows"
import { headline } from "@/lib/dashboard/titles"
import { historyKeptDays } from "@/lib/plans"
import { takeServerAnswer } from "@/lib/server-answer"
import { Activity } from "@/ui/Activity"
import { Icon } from "@/ui/icons"
import { ago, count } from "@/ui/lib/format"
import { Figures, Hero } from "./overview"

const PROJECTS_SHOWN = 6
export function HomeClient({ first }: { first: Promise<Home | null> }) {
  const { home, again } = useHome(first)
  const all = useAllTimes(home?.times)
  const fresh = home?.recent?.length === 0
  return <>
    <Toolbar />
    <div className="view">
      <div className="page home">
        <Hero fresh={fresh} />
        {!fresh && <Figures home={home} times={all?.times ?? home?.times ?? null} />}
        <div>
          <Recent home={home} again={again} />
        </div>
        <div>
          {!home ? <><h2 className="lab">Activity</h2><div className="grp cal-gap" /></> : fresh ? <Extension /> : home.times && <Days times={all?.times ?? home.times} total={all?.total} />}
          <Projects notes={home?.notes ?? null} />
        </div>
      </div>
    </div>
  </>
}

/** The server's answer, or our own question when it had none */
function useHome(first: Promise<Home | null>) {
  const { db, userId } = useDb()
  const [home, setHome] = useState<Home | null>(null)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let stale = false
    const ask = () => readHome(db, userId, Date.now()).catch(() => null)
    const load = async () => {
      const got = (await takeServerAnswer(first)) ?? (await ask())
      if (!stale) setHome((old) => got ?? old ?? { recent: null, times: null, scores: null, notes: null })
    }
    void load()
    return () => { stale = true }
  }, [db, userId, first, tries])
  return { home, again: () => setTries((n) => n + 1) }
}

function Recent({ home, again }: { home: Home | null; again: () => void }) {
  const now = useNow()
  const rows = home?.recent
  return <>
    <h2 className="lab with">Recent upgrades{!!rows?.length && <Go className="link" href="/dashboard/history">All</Go>}</h2>
    {home && !rows ? <div className="tell"><span>Couldn’t load your upgrades.</span><button type="button" className="ghost sm" onClick={again}>Try again</button></div>
      : <div className="grp">{!rows ? <Bones rows={5} /> : rows.length ? rows.map((row) => <Line key={row.id} row={row} now={now} />)
        : <div className="row"><span className="tx wrap"><b>Nothing upgraded yet</b><small>Upgrades from Studio and from your chats show here.</small></span><Go className="ghost sm" href="/dashboard/optimization">Open Studio</Go></div>}</div>}
  </>
}
const Line = ({ row, now }: { row: Upgrade; now: number | null }) => (
  <Go className="row" href={`/dashboard/history?id=${row.id}`}>
    <span className="tx"><b>{headline(row.original_prompt, row.upgraded_prompt)}</b><small>{[siteName(row.site), now !== null && ago(Date.parse(row.created_at), now)].filter(Boolean).join(" · ")}</small></span>
    <Score before={row.score_before} after={row.score_after} />
  </Go>
)

/** With more upgrades than the first question gave, the counted number and the time of each */
function useAllTimes(times?: number[] | null) {
  const { db, userId } = useDb()
  const [all, setAll] = useState<{ of: number[]; total: number; times: number[] } | null>(null)
  useEffect(() => {
    if (!times || times.length < FIRST_TIMES) return
    let stale = false
    timesSince(db, userId, calendarStart(Date.now())).then((got) => { if (!stale && got) setAll({ of: times, ...got }) }, () => {})
    return () => { stale = true }
  }, [db, userId, times])
  return all?.of === times ? all : null
}

function Days({ times, total }: { times: number[]; total?: number }) {
  const now = useNow()
  const router = useRouter()
  const tier = useNumbersLater()?.planTier
  if (now === null) return <div className="grp cal-gap" />
  return <Activity times={times} total={total} days={historyKeptDays(tier ?? "free", null, new Date(now))} now={now} onDay={(day) => router.push(`/dashboard/history?day=${dayOf(day)}`)} />
}

const Extension = () => <>
  <h2 className="lab">Use it in your chats</h2>
  <div className="grp"><div className="row"><span className="tx wrap"><b>Add the extension</b><small>Upgrades messages in ChatGPT, Claude, Gemini and Grok.</small></span><a className="ghost sm" href="https://promptpro.one/#install" target="_blank" rel="noopener noreferrer">Get it</a></div></div>
</>

function Projects({ notes }: { notes: NotePlace[] | null }) {
  const { userId } = useDb()
  const switches = useSwitches(userId)
  const projects = useNumbersLater()?.projects
  const noted = (id: string | null) => {
    if (!notes) return "\u00a0"
    const all = notes.filter((n) => n.project_id === id)
    const own = all.filter((n) => !isRules(n))
    const rules = all.find(isRules)
    const on = own.filter((n) => isOn(n, switches)).length
    const ruled = rules && `ules ${isOn(rules, switches) ? "on" : "off"}`
    if (!own.length) return ruled ? `R${ruled}` : "No notes yet"
    return `${on ? `${on} of ${count(own.length, "note")} on` : "No notes on"}${ruled ? `, r${ruled}` : ""}`
  }
  return <>
    <h2 className="lab">Projects</h2>
    <div className="grp">
      {[{ id: null, name: "General" }, ...(projects ?? []).slice(0, PROJECTS_SHOWN)].map((p) => (
        <Go key={p.id ?? "general"} className="row" href={projectHref(p.id)}><span className="tx"><b>{p.name}</b><small>{noted(p.id)}</small></span><span className="ico"><Icon name="next" size={15} /></span></Go>
      ))}
      <Go className="row" href="/dashboard/library?new=project"><span className="tx"><b>New project</b>{projects?.length === 0 && <small>Facts the AI should know, kept together.</small>}</span><span className="ico"><Icon name="plus" size={17} /></span></Go>
    </div>
  </>
}
