'use client';
import dynamic from 'next/dynamic';

// The charts come after the page. Their places are kept free by .mini.
const Area = dynamic(() => import('@/components/charts/sparkline').then((m) => m.AreaSparkline<number>), { ssr: false });
const Bars = dynamic(() => import('@/components/charts/sparkline').then((m) => m.BarSparkline<number>), { ssr: false });
const same = (n: number) => n;

/** A small chart without axes. The number and the sentence beside it say the same, so screen readers skip it. */
export function Spark({ values, as, good, height = 44 }: { values: number[]; as: 'area' | 'bars'; good?: boolean; height?: number }) {
  const shared = { data: values, dataKey: same, height, interactive: false, accessibility: false, color: good ? 'var(--ok)' : 'var(--picked)' } as const;
  return (
    <div className="mini" aria-hidden="true" style={{ height }}>
      {as === 'area' ? <Area {...shared} yDomain={good ? [0, 100] : [0, Math.max(1, ...values)]} strokeWidth={2} endDot fillOpacity={0.28} padding={5} /> : <Bars {...shared} barGap={4} barRadius={3} yDomain={[0, Math.max(1, ...values)]} />}
    </div>
  );
}
