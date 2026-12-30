"use client"

import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Go } from "@/components/workspace/Go"
import { Empty } from "@/components/workspace/List"
import { useNow } from "@/components/workspace/now"
import { Toolbar } from "@/components/workspace/Toolbar"
import type { AnalyticsData } from "@/lib/analytics"
import { change, DAYS, summary, type Range } from "@/lib/dashboard/periods"
import { takeServerAnswer } from "@/lib/server-answer"
import { Segments } from "@/ui/Segments"
import { SwitchFace } from "@/ui/Switch"
import { Ticker } from "@/ui/Ticker"
import { Charts } from "./analytics-charts"

const RANGES: { value: Range; label: string }[] = [{ value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }, { value: "90d", label: "90 days" }, { value: "1y", label: "1 year" }]

export function AnalyticsDashboard({ initial }: { initial: Promise<AnalyticsData | null> }) {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    const stop = new AbortController()
    const load = async () => {
      const got = (await takeServerAnswer(initial)) ?? (await ask(stop.signal))
      if (!stop.signal.aborted) { setData(got); setFailed(false) }
    }
    load().catch(() => { if (!stop.signal.aborted) setFailed(true) })
    return () => stop.abort()
  }, [initial, tries])

  const [range, setRange] = useState<Range>("30d")
  const trends = useSearchParams().get("view") === "trends" // the address of the former page about trends
  const [chosen, setChosen] = useState<boolean>()
  const now = useNow()
  const numbers = useMemo(() => (data && now !== null ? summary(data.facts, data.charges, range, now, data.kept) : null), [data, range, now])
  const can = !numbers || !!numbers.previous
  const compare = can && (chosen ?? trends)

  return <>
    <Toolbar title="Analytics" />
    <div className="view"><div className="page">
      {failed && !data ? <Empty icon="analytics" title="Couldn’t load your numbers" action={<button type="button" className="cta sm" onClick={() => setTries((n) => n + 1)}>Try again</button>}>Check your connection.</Empty> : <>
        <div className="arow">
          <Segments label="Time range" value={range} onChange={setRange} options={RANGES} />
          <button type="button" role="switch" className="cmp" aria-checked={compare} disabled={!can} onClick={() => setChosen(!compare)}><span>{can ? `Compare with the ${DAYS[range]} days before` : "No earlier period kept"}</span><SwitchFace /></button>
        </div>
        {!data || !numbers ? <Loading /> : !numbers.upgrades && !numbers.credits ? (
          <Empty icon="analytics" title={data.facts.length ? "No upgrades in this period" : "Nothing to count yet"} action={<Go className="cta sm" href="/dashboard/optimization">Open Studio</Go>}>Upgrade a prompt and it shows here.</Empty>
        ) : <Numbers data={data} numbers={numbers} range={range} compare={compare} />}
      </>}
    </div></div>
  </>
}

async function ask(signal: AbortSignal): Promise<AnalyticsData> {
  const answer = await fetch("/api/analytics", { signal })
  if (!answer.ok) throw new Error(`Analytics ${answer.status}`)
  return answer.json()
}

function Numbers({ data, numbers, range, compare }: { data: AnalyticsData; numbers: ReturnType<typeof summary>; range: Range; compare: boolean }) {
  const { previous } = numbers
  const scores = data.isAdmin || data.tier !== "free"
  const was = (now: number, before: number | undefined) => {
    if (!compare || before === undefined) return null
    const by = change(now, before)
    return now === before ? "Same as before" : `${before.toLocaleString("en")} before${by === null ? "" : `, ${by > 0 ? "+" : "−"}${Math.abs(by)}%`}`
  }
  const partly = !data.complete && (data.facts.at(-1)?.at ?? 0) > (numbers.series[0].from)
  return <>
    <div className="grp kpi">
      <Figure name="Upgrades" note={was(numbers.upgrades, previous?.upgrades)}><Ticker value={numbers.upgrades} /></Figure>
      <Figure name={numbers.estimated ? "Credits, estimated" : "Credits"} note={was(numbers.credits, previous?.credits)}><Ticker value={numbers.credits} /></Figure>
      {scores && <Figure name="Average score" note={numbers.score && was(numbers.score.after, previous?.score?.after)}>{numbers.score ? <><s>{numbers.score.before} to</s> {numbers.score.after}</> : "–"}</Figure>}
      <Figure name="Active days" note={was(numbers.activeDays, previous?.activeDays)}><Ticker value={numbers.activeDays} /> <s>of {numbers.days}</s></Figure>
    </div>
    {numbers.days > data.kept && <p className="why">Upgrades are kept for {data.kept} days.</p>}
    {partly && <p className="why">Only your newest 10,000 upgrades are counted.</p>}
    {!numbers.estimated && <p className="why">Credits and modes are counted by UTC days, everything else by yours.</p>}
    <Charts numbers={numbers} range={range} compare={compare} scores={scores} />
  </>
}
const Figure = ({ name, note, children }: { name: string; note: string | null; children: ReactNode }) => <div><small>{name}</small><b>{children}</b>{note && <small>{note}</small>}</div>

const Loading = () => (
  <div role="status" aria-label="Loading">
    <div className="grp kpi">{Array.from({ length: 4 }, (_, i) => <div key={i}><div className="bone" /><div className="bone" /></div>)}</div>
    <div className="chs"><div className="ch full wait" /><div className="ch wait" /><div className="ch wait" /></div>
  </div>
)
