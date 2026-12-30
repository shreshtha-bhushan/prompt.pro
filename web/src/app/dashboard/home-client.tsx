"use client"

import { useRouter } from "next/navigation"
import { useEffect, useState, useSyncExternalStore } from "react"
import { useNumbersLater } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { Go } from "@/components/workspace/Go"
import { Score } from "@/components/workspace/List"
import { useNow } from "@/components/workspace/now"
import { Toolbar } from "@/components/workspace/Toolbar"
import { Bones } from "@/components/workspace/Waiting"
import { putDraft } from "@/lib/dashboard/draft"
import { useSwitches } from "@/lib/dashboard/edits"
import { calendarStart, dayOf, FIRST_TIMES, readHome, timesSince, type Home, type NotePlace } from "@/lib/dashboard/home"
import { keep } from "@/lib/dashboard/kept"
import { readLastProject } from "@/lib/dashboard/last-project"
import { isOn } from "@/lib/dashboard/note-switches"
import { projectHref } from "@/lib/dashboard/places"
import { siteName, type Upgrade } from "@/lib/dashboard/rows"
import { headline } from "@/lib/dashboard/titles"
import { historyKeptDays } from "@/lib/plans"
import { takeServerAnswer } from "@/lib/server-answer"
import { Activity } from "@/ui/Activity"
import { Icon } from "@/ui/icons"
import { ago, count, greeting } from "@/ui/lib/format"
import { Menu } from "@/ui/Menu"
import { Star } from "@/ui/Star"

const PROMPT_MAX = 10_000
const PROJECTS_SHOWN = 6
const written = keep<{ text: string }>("home", "sessionStorage", { text: "" })

export function HomeClient({ first }: { first: Promise<Home | null> }) {
  const { home, again } = useHome(first)
  const fresh = home?.recent?.length === 0
  return <>
    <Toolbar />
    <div className="view">
      <div className="sky"><Star place="dashboard" ready={!!home} /></div>
      <div className="page home">
        <header className="hi">
          <Hello />
          <p>{fresh ? "Write a rough prompt. PromptPro makes it clear." : "What are you working on?"}</p>
        </header>
        <div>
          <Composer notes={home?.notes ?? null} />
          <Recent home={home} again={again} />
        </div>
        <div>
          {!home ? <><h2 className="lab">Activity</h2><div className="grp cal-gap" /></> : fresh ? <Extension /> : home.times && <Days key={home.times.length} times={home.times} />}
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
      if (!stale) setHome((old) => got ?? old ?? { recent: null, times: null, notes: null })
    }
    void load()
    return () => { stale = true }
  }, [db, userId, first, tries])
  return { home, again: () => setTries((n) => n + 1) }
}

/** The hour and the name are known only here, so the server sends the page's name in their place. */
function Hello() {
  const now = useNow()
  const numbers = useNumbersLater()
  if (now === null || numbers === undefined) return <h1><span className="sr">Home</span>&nbsp;</h1>
  const name = numbers?.name?.trim().split(/\s+/)[0]
  return <h1>{greeting(now).replace(/ \w/, (letter) => letter.toLowerCase())}{name && `, ${name}`}.</h1>
}

function Composer({ notes }: { notes: NotePlace[] | null }) {
  const { userId } = useDb()
  const router = useRouter()
  const projects = useNumbersLater()?.projects
  const switches = useSwitches(userId)
  const { text } = useSyncExternalStore(written.follow, () => written.read(userId), () => written.empty)
  const [picked, setPicked] = useState<string | null>()
  const wanted = picked === undefined ? (projects ? readLastProject(userId) : null) : picked
  const project = projects?.find((p) => p.id === wanted)
  const name = project?.name ?? "General"
  const using = notes?.filter((n) => n.project_id === (project?.id ?? null) && isOn(n, switches)).length
  const over = text.trim().length - PROMPT_MAX

  /** Nothing is upgraded and nothing is paid here. */
  const open = () => {
    if (over > 0) return
    if (text.trim()) {
      putDraft(userId, text.trim(), project?.id ?? null)
      written.write(userId, { text: "" })
    }
    router.push("/dashboard/optimization")
  }
  return (
    <div className="comp">
      <textarea name="prompt" aria-label="Your prompt" placeholder="Write a rough prompt" value={text} onChange={(e) => written.write(userId, { text: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && !e.repeat) { e.preventDefault(); open() } }} />
      {over > 0 && <p className="why warn" role="status">{count(over, "character")} too long.</p>}
      <div className="cb">
        <Menu label="Project" trigger={<button type="button" className="cap" aria-label={`Project: ${name}. Change project`}><Icon name="context" size={16} /><span>{name}</span>{using !== undefined && <small>{using ? count(using, "note") : "No notes on"}</small>}<Icon name="updown" size={13} /></button>}
          items={[{ id: null, name: "General" }, ...(projects ?? [])].map((p) => ({ key: p.id ?? "general", title: p.name, checked: p.id === (project?.id ?? null), onPick: () => setPicked(p.id) }))} />
        <button type="button" className="cta" disabled={over > 0} onClick={open}>Open in Studio</button>
      </div>
    </div>
  )
}

function Recent({ home, again }: { home: Home | null; again: () => void }) {
  const now = useNow()
  const rows = home?.recent
  return <>
    <h2 className="lab with">Recent upgrades{!!rows?.length && <Go className="link" href="/dashboard/history">All</Go>}</h2>
    {home && !rows ? <div className="tell"><span>Couldn’t load your upgrades.</span><button type="button" className="ghost sm" onClick={again}>Try again</button></div>
      : <div className="grp">{!rows ? <Bones rows={5} /> : rows.length ? rows.map((row) => <Line key={row.id} row={row} now={now} />)
        : <div className="row"><span className="tx wrap"><b>Nothing upgraded yet</b><small>Upgrades from Studio and from your chats show here.</small></span></div>}</div>}
  </>
}
const Line = ({ row, now }: { row: Upgrade; now: number | null }) => (
  <Go className="row" href={`/dashboard/history?id=${row.id}`}>
    <span className="tx"><b>{headline(row.original_prompt, row.upgraded_prompt)}</b><small>{[siteName(row.site), now !== null && ago(Date.parse(row.created_at), now)].filter(Boolean).join(" · ")}</small></span>
    <Score before={row.score_before} after={row.score_after} />
  </Go>
)

function Days({ times }: { times: number[] }) {
  const { db, userId } = useDb()
  const now = useNow()
  const router = useRouter()
  const tier = useNumbersLater()?.planTier
  const [all, setAll] = useState<{ total: number; times: number[] } | null>(null)
  useEffect(() => {
    if (times.length < FIRST_TIMES) return
    let stale = false
    timesSince(db, userId, calendarStart(Date.now())).then((got) => { if (!stale) setAll(got) }, () => {})
    return () => { stale = true }
  }, [db, userId, times])
  if (now === null) return <div className="grp cal-gap" />
  return <Activity times={all?.times ?? times} total={all?.total} days={historyKeptDays(tier ?? "free", null, new Date(now))} now={now} onDay={(day) => router.push(`/dashboard/history?day=${dayOf(day)}`)} />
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
    const own = notes?.filter((n) => n.project_id === id)
    const on = own?.filter((n) => isOn(n, switches)).length
    return !own ? "\u00a0" : !own.length ? "No notes yet" : on ? `${on} of ${count(own.length, "note")} on` : "No notes on"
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
