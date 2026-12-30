"use client"

import { Bars, ChartCard, Legend, Lines, Shares } from "@/components/workspace/Chart"
import { Go } from "@/components/workspace/Go"
import type { Fact, Range, Summary } from "@/lib/dashboard/periods"
import { strategyName } from "@/lib/dashboard/rows"
import { MODE_KEYS, MODES } from "@/ui/lib/modes"

const STEP: Record<Range, string> = { "7d": "day", "30d": "day", "90d": "week", "1y": "month" }
const tally = (facts: Fact[], name: (fact: Fact) => string) => {
  const all = new Map<string, number>()
  for (const fact of facts) all.set(name(fact), (all.get(name(fact)) ?? 0) + 1)
  return [...all].sort((a, b) => b[1] - a[1])
}

export function Charts({ numbers, range, compare, scores }: { numbers: Summary; range: Range; compare: boolean; scores: boolean }) {
  const { series, previous, modes } = numbers
  const before = compare && previous ? previous.series : null
  const scored = series.filter((b) => b.score)
  const sites = tally(numbers.current, (f) => f.site)
  const ways = tally(numbers.current, (f) => strategyName(f.strategy) || "Other")
  const used = modes && MODE_KEYS.map((mode): [string, number] => [MODES[mode].name, modes[mode]]).filter(([, n]) => n > 0)
  return (
    <div className="chs">
      <ChartCard full title={`Upgrades by ${STEP[range]}`} legend={before && <Legend items={[["This period", "var(--bar)"], ["Before", "var(--bar-was)"]]} />}
        head={before ? ["Date", "This period", "Before"] : ["Date", "Upgrades"]} rows={series.map((b, i) => [b.label, b.upgrades, ...(before ? [before[i]] : [])])}>
        <Bars label="Bar chart of your upgrades." bars={series.map((b, i) => ({ label: b.label, tick: b.tick, value: b.upgrades, before: before?.[i] }))} />
      </ChartCard>
      {!scores ? (
        <section className="ch full" aria-label="Prompt score"><header><h2>Prompt score</h2></header><p className="soft">See how much each upgrade improves your prompts over time. Included in Plus and Ultra.</p><Go className="ghost sm" href="/dashboard/billing">See plans</Go></section>
      ) : scored.length > 0 && (
        <ChartCard full title="Prompt score" legend={<Legend line items={[["After", "var(--ok)"], ["Before", "var(--soft)"]]} />} head={["Date", "Before", "After"]} rows={scored.map((b) => [b.label, b.score!.before, b.score!.after])}>
          <Lines label="Line chart of the average score before and after." points={series} />
        </ChartCard>
      )}
      <ChartCard title="Where you use it" head={["Site", "Upgrades"]} rows={sites}><Shares rows={sites} /></ChartCard>
      <ChartCard title="Strategies" head={["Strategy", "Upgrades"]} rows={ways}><Shares rows={ways} /></ChartCard>
      {used && used.length > 0 && <ChartCard full title="Modes" head={["Mode", "Paid upgrades"]} rows={used}><Shares rows={used} /></ChartCard>}
    </div>
  )
}
