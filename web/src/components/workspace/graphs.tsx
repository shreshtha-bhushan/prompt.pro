'use client';
// The drawing itself is bklit's (components/charts, MIT). Here are our numbers, words and greys. Chart.tsx loads this file late.
import { useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { AreaChart, Area } from '@/components/charts/area-chart';
import { Grid } from '@/components/charts/grid';
import { Ring } from '@/components/charts/ring';
import { RingCenter } from '@/components/charts/ring-center';
import { RingChart } from '@/components/charts/ring-chart';
import { ChartTooltip } from '@/components/charts/tooltip/chart-tooltip';
import { XAxis } from '@/components/charts/x-axis';
import { YAxis } from '@/components/charts/y-axis';
import { count } from '@/ui/lib/format';
import type { FlowOf, PointOf } from './Chart';
import { usePhone } from './frame';

const NOW = 'var(--chart-1)';
const WAS = 'var(--chart-4)';
const BETTER = 'var(--ok)';
const GREYS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'];
const MARGIN = { top: 16, right: 22, bottom: 34, left: 38 };
const whole = (v: number) => (Number.isInteger(v) ? v.toLocaleString('en') : '');

type Line = { name: string; value: string; color: string };
const Tip = ({ title, lines }: { title: string; lines: Line[] }) => <div className="gtip"><b>{title}</b>{lines.map((l) => <span key={l.name}><i style={{ background: l.color }} />{l.name}<em>{l.value}</em></span>)}</div>;

/** One number over time, as a line with light under it. The period before is a dashed line behind it. */
export function Flow({ points, name, compare }: { points: FlowOf[]; name: string; compare: boolean }) {
  const still = !!useReducedMotion();
  const phone = usePhone();
  const data = points.map((p) => ({ date: new Date((p.from + p.to) / 2), label: p.label, now: p.value, was: p.before ?? 0 }));
  const ticks = points.map((p) => p.tick);
  return (
    <AreaChart data={data} xDataKey="date" aspectRatio="auto" className="plot" margin={MARGIN} animationDuration={still ? 0 : 1100}
      accessibility={{ label: `Chart of your ${name.toLowerCase()}`, names: { now: name, was: 'Before' }, rowKey: 'label', rowLabel: 'Date' }}>
      <Grid horizontal numTicksRows={4} />
      {compare && <Area animate={!still} dataKey="was" fill={WAS} stroke="var(--chart-3)" fillOpacity={0.06} strokeWidth={2} dashFromIndex={0} dashArray="5,5" />}
      <Area animate={!still} dataKey="now" fill={NOW} stroke={NOW} fillOpacity={0.34} strokeWidth={2.5} />
      <YAxis numTicks={4} formatValue={whole} />
      <XAxis labels={ticks} numTicks={Math.min(points.length, phone ? 4 : 8)} />
      <ChartTooltip showDatePill={false} dateLabels={ticks} content={({ point }) => <Tip title={String(point.label)} lines={[{ name: compare ? 'This period' : name, value: Number(point.now).toLocaleString('en'), color: NOW }, ...(compare ? [{ name: 'Before', value: Number(point.was).toLocaleString('en'), color: 'var(--chart-3)' }] : [])]} />} />
    </AreaChart>
  );
}

/** From 0 to 100. A day without a score has no point, and the line goes on to the next. */
export function Scores({ points: all }: { points: PointOf[] }) {
  const still = !!useReducedMotion();
  // Only from the first score to the last: a month can have them on a few days at its end
  const points = all.slice(all.findIndex((p) => p.score), all.findLastIndex((p) => p.score) + 1);
  const data = points.map((p) => ({ date: new Date((p.from + p.to) / 2), label: p.label, before: p.score?.before ?? null, after: p.score?.after ?? null }));
  const few = points.filter((p) => p.score).length < 9;
  return (
    <AreaChart data={data} xDataKey="date" aspectRatio="auto" className="plot" margin={MARGIN} animationDuration={still ? 0 : 1100}
      accessibility={{ label: 'Chart of the average score before and after', names: { before: 'Before', after: 'After' }, rowKey: 'label', rowLabel: 'Date' }}>
      <Grid horizontal rowTickValues={[0, 20, 40, 60, 80, 100]} />
      <Area animate={!still} dataKey="after" fill={BETTER} stroke={BETTER} fillOpacity={0.3} strokeWidth={2.5} showMarkers={few} />
      <Area animate={!still} dataKey="before" fill="var(--chart-3)" stroke="var(--chart-3)" fillOpacity={0.05} strokeWidth={2} dashFromIndex={0} dashArray="5,5" showMarkers={few} />
      <YAxis numTicks={5} formatValue={whole} />
      <XAxis labels={points.map((p) => p.tick)} numTicks={Math.min(points.length, 5)} />
      <ChartTooltip showDatePill={false} dateLabels={points.map((p) => p.tick)} content={({ point }) => <Tip title={String(point.label)} lines={point.after === null ? [{ name: 'No scores', value: '', color: 'transparent' }] : [{ name: 'After', value: String(point.after), color: BETTER }, { name: 'Before', value: String(point.before), color: 'var(--chart-3)' }]} />} />
    </AreaChart>
  );
}

/** One ring for each name, as long as its part of all. The list beside it says the same in words. */
export function Rings({ rows, noun }: { rows: [string, number][]; noun: string }) {
  const still = !!useReducedMotion();
  const [at, setAt] = useState<number | null>(null);
  const all = rows.reduce((sum, [, n]) => sum + n, 0);
  const shown = rows.length > GREYS.length ? [...rows.slice(0, GREYS.length - 1), ['Other', rows.slice(GREYS.length - 1).reduce((sum, [, n]) => sum + n, 0)] as [string, number]] : rows;
  return (
    <div className="rings">
      <RingChart size={208} strokeWidth={11} ringGap={5} baseInnerRadius={98 - shown.length * 16} padding={5} hoveredIndex={at} onHoverChange={setAt} accessibility={false}
        data={shown.map(([label, value], i) => ({ label, value, maxValue: all, color: GREYS[i] }))}>
        {shown.map(([name], i) => <Ring animate={!still} key={name} index={i} showGlow={false} />)}
        <RingCenter>{({ value, isHovered }) => <span className="mid"><b>{isHovered ? `${Math.round((value / all) * 100)}%` : all.toLocaleString('en')}</b>{shown.length < 4 && !isHovered && <small>{count(all, noun).replace(/^[\d,]+ /, '')}</small>}</span>}</RingCenter>
      </RingChart>
      <ul>{shown.map(([name, n], i) => (
        <li key={name} className={at !== null && at !== i ? 'dim' : undefined} onPointerEnter={() => setAt(i)} onPointerLeave={() => setAt(null)}>
          <i style={{ background: GREYS[i] }} /><span>{name}</span><b>{n.toLocaleString('en')}</b><small>{Math.round((n / all) * 100)}%</small>
        </li>
      ))}</ul>
    </div>
  );
}
