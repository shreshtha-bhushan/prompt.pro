"use client"

import { useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Go } from "@/components/workspace/Go"
import { Empty } from "@/components/workspace/List"
import { useNow } from "@/components/workspace/now"
import { Spark } from "@/components/workspace/Spark"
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
          <button type="button" role="switch" className="cmp" aria-checked={compare} disabled={!can} onClick={() => setChosen(!compare)}><span>{can ? `Show the ${DAYS[range]} days before` : "No earlier period kept"}</span><SwitchFace /></button>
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
  const line = numbers.series.flatMap((b) => (b.score ? [b.score.after] : []))
  const scores = data.isAdmin || data.tier !== "free"
  const partly = !data.complete && (data.facts.at(-1)?.at ?? 0) > (numbers.series[0].from)
  return <>
    <div className="kpi">
      <Figure name="Upgrades" now={numbers.upgrades} before={previous?.upgrades} chart={<Spark as="bars" values={numbers.series.map((b) => b.upgrades)} />}><Ticker value={numbers.upgrades} /></Figure>
      <Figure name={numbers.estimated ? "Credits, estimated" : "Credits"} now={numbers.credits} before={previous?.credits} chart={<Spark as="area" values={numbers.series.map((b) => b.credits)} />}><Ticker value={numbers.credits} /></Figure>
      {scores && <Figure name="Average score" now={numbers.score?.after} before={previous?.score?.after} chart={line.length > 1 && <Spark as="area" good values={line} />}>{numbers.score ? <>{numbers.score.after} <s>from {numbers.score.before}</s></> : "–"}</Figure>}
      <Figure name="Active days" now={numbers.activeDays} before={previous?.activeDays} chart={<div className="mini days" aria-hidden="true"><i style={{ width: `${(numbers.activeDays / numbers.days) * 100}%` }} /></div>}><Ticker value={numbers.activeDays} /> <s>of {numbers.days}</s></Figure>
    </div>
    {numbers.days > data.kept && <p className="why">Upgrades are kept for {data.kept} days.</p>}
    {partly && <p className="why">Only your newest 10,000 upgrades are counted.</p>}
    <Charts data={data} numbers={numbers} range={range} compare={compare} scores={scores} />
    {!numbers.estimated && <p className="why foot-note">Credits and modes are counted by UTC days, everything else by yours.</p>}
  </>
}
function Figure({ name, now, before, chart, children }: { name: string; now?: number; before?: number; chart: ReactNode; children: ReactNode }) {
  const by = now === undefined || before === undefined ? null : change(now, before)
  return (
    <div className="stat">
      <span className="hd">{name}{by !== null && by !== 0 && <em className={by > 0 ? "up" : undefined}>{by > 0 ? "+" : "−"}{Math.abs(by).toLocaleString("en")}%</em>}</span>
      <b>{children}</b>
      <span className="note">{now === undefined || before === undefined ? "\u00a0" : now === before ? "Same as before" : `${before.toLocaleString("en")} before`}</span>
      {chart}
    </div>
  )
}

const Loading = () => (
  <div role="status" aria-label="Loading">
    <div className="kpi">{Array.from({ length: 4 }, (_, i) => <div key={i} className="stat"><div className="bone" /><div className="bone" /></div>)}</div>
    <div className="chs"><div className="ch full wait" /><div className="ch wait" /><div className="ch wait" /></div>
  </div>
)
