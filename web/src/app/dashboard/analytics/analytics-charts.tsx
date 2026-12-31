"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { ChartCard, Flow, Legend, Parts, Rings, Scores } from "@/components/workspace/Chart"
import { useSidebarData } from "@/components/workspace/data"
import { Go } from "@/components/workspace/Go"
import { useNow } from "@/components/workspace/now"
import type { AnalyticsData } from "@/lib/analytics"
import { dayOf } from "@/lib/dashboard/home"
import { insights, pace } from "@/lib/dashboard/insights"
import type { Fact, Range, Summary } from "@/lib/dashboard/periods"
import { strategyName } from "@/lib/dashboard/rows"
import { canUseMode } from "@/lib/plans"
import { Activity } from "@/ui/Activity"
import { Mark } from "@/ui/icons"
import { resets, shortDate } from "@/ui/lib/format"
import { MODE_KEYS, MODES } from "@/ui/lib/modes"
import { Segments } from "@/ui/Segments"
import { Ticker } from "@/ui/Ticker"

const STEP: Record<Range, string> = { "7d": "day", "30d": "day", "90d": "week", "1y": "month" }
const tally = (facts: Fact[], name: (fact: Fact) => string) => {
  const all = new Map<string, number>()
  for (const fact of facts) all.set(name(fact), (all.get(name(fact)) ?? 0) + 1)
  return [...all].sort((a, b) => b[1] - a[1])
}

export function Charts({ data, numbers, range, compare, scores }: { data: AnalyticsData; numbers: Summary; range: Range; compare: boolean; scores: boolean }) {
  const { series, modes, score } = numbers
  const scored = series.filter((b) => b.score)
  const gain = score ? score.after - score.before : 0
  const sites = tally(numbers.current, (f) => f.site)
  const ways = tally(numbers.current, (f) => strategyName(f.strategy) || "Other")
  return (
    <div className="chs">
      <OverTime numbers={numbers} range={range} compare={compare} />
      {!scores ? (
        <section className="ch ask" aria-label="Prompt score"><header><div><h2>Prompt score</h2><p>See how much each upgrade improves your prompts over time. Included in Plus and Ultra.</p></div></header><Go className="ghost sm" href="/dashboard/billing">See plans</Go></section>
      ) : score && (
        <ChartCard title="Prompt score" note="Before and after each upgrade" side={gain > 0 && <span className="gain">+{gain} points on average</span>} head={["Date", "Before", "After"]} rows={scored.map((b) => [b.label, b.score!.before, b.score!.after])}>
          <Scores points={series} />
          <Legend items={[["After", "var(--ok)"], ["Before", "var(--chart-3)"]]} />
        </ChartCard>
      )}
      {modes && (
        <ChartCard title="Modes" note="Paid upgrades in each mode" head={["Mode", "Paid upgrades"]} rows={MODE_KEYS.map((mode) => [MODES[mode].name, modes[mode]])}>
          <Parts rows={MODE_KEYS.map((mode) => ({ name: MODES[mode].name, n: modes[mode], emoji: MODES[mode].emoji, note: MODES[mode].cost === 1 ? "1 credit" : `${MODES[mode].cost} credits`, locked: data.isAdmin || canUseMode(data.tier, mode) ? undefined : canUseMode("plus", mode) ? "Plus" : "Ultra" }))} />
        </ChartCard>
      )}
      {sites.length > 0 && <ChartCard title="Where you use it" note="Upgrades on each site" head={["Site", "Upgrades"]} rows={sites}><Parts rows={sites.map(([name, n]) => ({ name, n }))} /></ChartCard>}
      {ways.length > 0 && <ChartCard title="Strategies" note="Upgrades with each strategy" head={["Strategy", "Upgrades"]} rows={ways}><Rings rows={ways} noun="upgrade" /></ChartCard>}
      <Year data={data} />
      <Money data={data} />
      <Said facts={numbers.current} />
    </div>
  )
}

function OverTime({ numbers, range, compare }: { numbers: Summary; range: Range; compare: boolean }) {
  const [of, setOf] = useState<"upgrades" | "credits">("upgrades")
  const { series, previous } = numbers
  const before = compare && previous ? (of === "upgrades" ? previous.series : previous.creditSeries) : null
  const name = of === "upgrades" ? "Upgrades" : "Credits"
  const top = series.reduce((most, b) => (b[of] > (most?.[of] ?? 1) ? b : most), null as (typeof series)[number] | null)
  return (
    <ChartCard className="full" title={`${name} by ${STEP[range]}`} note={top ? `Most on ${top.label}: ${top[of].toLocaleString("en")}` : undefined}
      legend={before && <Legend items={[["This period", "var(--chart-1)"], ["Before", "var(--chart-3)"]]} />}
      side={<Segments label="What the chart shows" value={of} onChange={setOf} options={[{ value: "upgrades", label: "Upgrades" }, { value: "credits", label: "Credits" }]} />}
      head={before ? ["Date", "This period", "Before"] : ["Date", name]} rows={series.map((b, i) => [b.label, b[of], ...(before ? [before[i]] : [])])}>
      {!series.some((b) => b[of]) && !before?.some(Boolean) ? <p className="none">{of === "credits" ? "No credits used in this period." : "No upgrades in this period."}</p> : <Flow key={of} name={name} compare={!!before} points={series.map((b, i) => ({ from: b.from, to: b.to, label: b.label, tick: b.tick, value: b[of], before: before?.[i] }))} />}
    </ChartCard>
  )
}

/** The whole year, whatever range is chosen above */
function Year({ data }: { data: AnalyticsData }) {
  const router = useRouter()
  const now = useNow()
  if (now === null || !data.facts.length) return null
  return <div className="ch full year"><Activity title="Your year" weeks={53} times={data.facts.map((f) => f.at)} total={data.facts.length} days={data.kept} now={now} onDay={(day) => router.push(`/dashboard/history?day=${dayOf(day)}`)} /></div>
}

function Money({ data }: { data: AnalyticsData }) {
  const account = useSidebarData()
  const now = useNow()
  if (account?.creditsBalance === undefined || now === null || account.isAdmin) return null
  const { creditsBalance: left, monthlyCredits: all, creditsResetAt } = account
  const share = all ? Math.min(1, Math.max(0, left / all)) : 0
  const when = resets(creditsResetAt ?? null, now)
  const speed = pace(data.charges, left, creditsResetAt ?? null, now)
  return (
    <section className="ch" aria-label="Your credits">
      <header><div><h2>Your credits</h2><p>What is left, and how long it lasts</p></div><Go className="ghost sm" href="/dashboard/billing">Plans</Go></header>
      <div className="money">
        <div className="two"><span><b><Ticker value={left} /></b>credits left</span><span>{all ? <>{all.toLocaleString("en")} each month<br /></> : null}{when && `Resets ${when}`}</span></div>
        <span className={`share${share <= 0.2 ? " low" : ""}`} aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></span>
        <div className="box">{!speed ? "After a week of use you see here how long your credits last." : <>
          <p><span>You use each day</span><b>{speed.perDay < 1 ? "less than 1 credit" : `about ${Math.round(speed.perDay).toLocaleString("en")} ${Math.round(speed.perDay) === 1 ? "credit" : "credits"}`}</b></p>
          {speed.emptyAt === null ? "At this pace they last until they are renewed." : left <= 0 ? "They are used up." : `At this pace they last until ${shortDate(speed.emptyAt, now)}.`}
        </>}</div>
      </div>
    </section>
  )
}

function Said({ facts }: { facts: Fact[] }) {
  const all = insights(facts)
  if (!all.length) return null
  return (
    <section className="ch" aria-label="In short">
      <header><div><h2>In short</h2><p>What stands out in this period</p></div></header>
      <ul className="said">{all.map((text) => <li key={text}><Mark size={14} />{text}</li>)}</ul>
    </section>
  )
}
