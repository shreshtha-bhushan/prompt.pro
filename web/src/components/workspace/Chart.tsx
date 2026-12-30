'use client';
import { useCallback, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { count } from '@/ui/lib/format';

const H = 220;
const X0 = 32;
const Y0 = H - 24;
/** So much room for one word on the axis */
const TICK = 74;

/** The width it really has: letters in a drawing that is scaled would be scaled too. */
function useWidth() {
  const [width, setWidth] = useState(600);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const watch = new ResizeObserver((all) => setWidth(Math.max(240, Math.round(all.at(-1)!.contentRect.width))));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A card with a chart, and the same numbers as a table */
export function ChartCard({ title, legend, head, rows, full, children }: { title: string; legend?: ReactNode; head: string[]; rows: (string | number)[][]; full?: boolean; children: ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <section className={`ch${full ? ' full' : ''}`} aria-label={title}>
      <header><h2>{title}</h2>{!table && legend}<button type="button" className="ghost sm" onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button></header>
      {!table ? children : (
        <div className="scr" tabIndex={0} role="group" aria-label={`${title}, table`}>
          <table className="tbl">
            <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
            <tbody>{rows.map(([name, ...cells]) => <tr key={name}><th scope="row">{name}</th>{cells.map((c, i) => <td key={i}>{typeof c === 'number' ? c.toLocaleString('en') : c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export const Legend = ({ items, line }: { items: [string, string][]; line?: boolean }) => <span className="lgd">{items.map(([name, color]) => <span key={name}><i className={line ? 'ln' : undefined} style={{ '--c': color } as CSSProperties} />{name}</span>)}</span>;

/** One place on the axis: what stands there, and what is said about it */
interface Spot { key: string; left: number; width: number; label: string; big: string; small: string }

/** The drawing, and over it a place for each mark that answers to the pointer, a finger and the arrow keys. */
function Plot({ width, label, spots, children }: { width: number; label: string; spots: Spot[]; children: ReactNode }) {
  const [at, setAt] = useState<string | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const shown = spots.find((s) => s.key === at);
  const tab = spots.some((s) => s.key === stop) ? stop : spots.at(-1)?.key;
  const move = (e: KeyboardEvent<SVGElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const all = [...e.currentTarget.querySelectorAll<SVGElement>('.h')];
    const i = all.indexOf(document.activeElement as unknown as SVGElement);
    const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: all.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    all[Math.min(all.length - 1, Math.max(0, to))].focus({ preventScroll: true });
  };
  const leave = (e: PointerEvent | FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setAt(null); };
  return <>
    <svg className="plot" viewBox={`0 0 ${width} ${H}`} height={H} role="group" aria-label={`${label} Arrow keys move along it.`} onKeyDown={move} onPointerLeave={leave} onBlur={leave}>
      {children}
      {spots.map((s) => <rect key={s.key} className="h" x={s.left} y={0} width={s.width} height={Y0} rx={6} tabIndex={s.key === tab ? 0 : -1} role="img" aria-label={s.label}
        onPointerEnter={() => setAt(s.key)} onPointerDown={() => setAt(s.key)} onFocus={() => { setAt(s.key); setStop(s.key); }} />)}
    </svg>
    {shown && <div className="tip" aria-hidden="true" style={{ '--x': (shown.left + shown.width / 2) / width } as CSSProperties}><b>{shown.big}</b><small>{shown.small}</small></div>}
  </>;
}

const Grid = ({ width, lines }: { width: number; lines: { y: number; name: number }[] }) => lines.map(({ y, name }) => <g key={name}><line className="g" x1={X0} x2={width} y1={y} y2={y} /><text x={X0 - 8} y={y + 4} textAnchor="end">{name.toLocaleString('en')}</text></g>);
/** The last one always has its name; the others as far as there is room */
const Ticks = ({ width, names, at }: { width: number; names: string[]; at: (i: number) => number }) => {
  const every = Math.ceil((names.length * TICK) / (width - X0));
  return names.map((name, i) => ((names.length - 1 - i) % every ? null : <text key={i} x={Math.min(width - 18, at(i))} y={H - 4} textAnchor="middle">{name}</text>));
};

/** At most four steps, in round numbers */
function scale(most: number) {
  let step = 1;
  for (const by of [2, 2.5, 2]) if (most / step > 4) step *= by;
  while (most / step > 4) for (const by of [2, 2.5, 2]) if (most / step > 4) step *= by;
  step = Math.ceil(step);
  return { step, top: Math.max(step, Math.ceil(most / step) * step) };
}

export interface Bar { label: string; tick: string; value: number; before?: number }
export function Bars({ bars, label }: { bars: Bar[]; label: string }) {
  const [ref, width] = useWidth();
  const compare = bars.some((b) => b.before !== undefined);
  const { step, top } = scale(Math.max(1, ...bars.flatMap((b) => [b.value, b.before ?? 0])));
  const slot = (width - X0) / bars.length;
  const wide = Math.min(24, slot * (compare ? 0.36 : 0.62));
  const y = (v: number) => Y0 - (v / top) * (Y0 - 8);
  const bar = (x: number, v: number, className: string) => { const r = Math.min(4, wide / 2, Y0 - y(v)); return v > 0 && <path className={className} d={`M${x} ${Y0}V${y(v) + r}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}V${Y0}z`} />; };
  return (
    <div ref={ref}>
      <Plot width={width} label={label} spots={bars.map((b, i) => ({ key: b.label, left: X0 + slot * i, width: slot, big: count(b.value, 'upgrade'), small: b.label + (compare ? `, ${b.before} before` : ''), label: `${b.label}: ${count(b.value, 'upgrade')}${compare ? `, ${b.before} before` : ''}` }))}>
        <Grid width={width} lines={Array.from({ length: top / step + 1 }, (_, i) => ({ y: y(i * step), name: i * step }))} />
        {bars.map((b, i) => { const x = X0 + slot * i + (slot - (compare ? wide * 2 + 2 : wide)) / 2; return <g key={b.label}>{compare && bar(x, b.before ?? 0, 'was')}{bar(compare ? x + wide + 2 : x, b.value, 'is')}</g>; })}
        <Ticks width={width} names={bars.map((b) => b.tick)} at={(i) => X0 + slot * (i + 0.5)} />
      </Plot>
    </div>
  );
}

export interface Point { label: string; tick: string; score: { before: number; after: number } | null }
/** From 0 to 100. A day without a score has no point, and the line goes on to the next. */
export function Lines({ points, label }: { points: Point[]; label: string }) {
  const [ref, width] = useWidth();
  const x = (i: number) => X0 + 8 + (width - X0 - 16) * (points.length > 1 ? i / (points.length - 1) : 0.5);
  const y = (v: number) => Y0 - (v / 100) * (Y0 - 8);
  const own = points.flatMap((p, i) => (p.score ? [{ ...p, score: p.score, x: x(i) }] : []));
  const line = (key: 'before' | 'after') => own.length > 0 && <g className={key}><path className="l" d={own.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${y(p.score[key]).toFixed(1)}`).join('')} /><circle cx={own.at(-1)!.x} cy={y(own.at(-1)!.score[key])} r={5} /></g>;
  return (
    <div ref={ref}>
      <Plot width={width} label={label} spots={own.map((p, i) => {
        const left = i ? (own[i - 1].x + p.x) / 2 : X0;
        const right = i < own.length - 1 ? (own[i + 1].x + p.x) / 2 : width;
        return { key: p.label, left, width: right - left, big: `${p.score.before} to ${p.score.after}`, small: p.label, label: `${p.label}: ${p.score.before} before, ${p.score.after} after` };
      })}>
        <Grid width={width} lines={[0, 25, 50, 75, 100].map((v) => ({ y: y(v), name: v }))} />
        {line('before')}{line('after')}
        <Ticks width={width} names={points.map((p) => p.tick)} at={x} />
      </Plot>
    </div>
  );
}

/** Names with a bar and their share. The numbers stand beside the bars, so nothing has to be pointed at. */
export function Shares({ rows }: { rows: [string, number][] }) {
  const most = Math.max(1, ...rows.map(([, n]) => n));
  const all = rows.reduce((sum, [, n]) => sum + n, 0) || 1;
  return <div className="hb">{rows.map(([name, n]) => <div key={name}><span>{name}</span><i><i style={{ width: `${(n / most) * 100}%` }} /></i><b>{n.toLocaleString('en')} <small>{Math.round((n / all) * 100)}%</small></b></div>)}</div>;
}
