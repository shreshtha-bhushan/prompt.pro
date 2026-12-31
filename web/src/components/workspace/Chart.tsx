'use client';
import dynamic from 'next/dynamic';
import { useState, type CSSProperties, type ReactNode } from 'react';

export interface FlowOf { from: number; to: number; label: string; tick: string; value: number; before?: number }
export interface PointOf { from: number; to: number; label: string; tick: string; score: { before: number; after: number } | null }

// Their drawing is larger than the rest of the page, so the page comes first
export const Flow = dynamic(() => import('./graphs').then((m) => m.Flow), { ssr: false, loading: () => <div className="plot" /> });
export const Scores = dynamic(() => import('./graphs').then((m) => m.Scores), { ssr: false, loading: () => <div className="plot" /> });
export const Rings = dynamic(() => import('./graphs').then((m) => m.Rings), { ssr: false, loading: () => <div className="rings" /> });

/** A card with a chart, and the same numbers as a table. `side`: what belongs to both, at the right of the title. */
export function ChartCard({ title, note, legend, side, head, rows, className, children }: { title: string; note?: string; legend?: ReactNode; side?: ReactNode; head: string[]; rows: (string | number)[][]; className?: string; children: ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <section className={`ch${className ? ` ${className}` : ''}`} aria-label={title}>
      <header><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{!table && legend}{side}<button type="button" className="ghost sm" onClick={() => setTable(!table)}>{table ? 'Chart' : 'Table'}</button></header>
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

export const Legend = ({ items }: { items: [string, string][] }) => <span className="lgd">{items.map(([name, color]) => <span key={name}><i style={{ '--c': color } as CSSProperties} />{name}</span>)}</span>;

export interface PartOf { name: string; n: number; emoji?: string; note?: string; locked?: string }
/** A bar for each name, as long as its part of all */
export function Parts({ rows }: { rows: PartOf[] }) {
  const all = rows.reduce((sum, r) => sum + r.n, 0) || 1;
  return (
    <ul className="parts">{rows.map(({ name, n, emoji, note, locked }) => (
      <li key={name}>
        <p>{emoji && <span className="emo" aria-hidden="true">{emoji}</span>}<span>{name}{note && <small>{note}</small>}{locked && <em>{locked}</em>}</span><b>{n.toLocaleString('en')}</b><small>{Math.round((n / all) * 100)}%</small></p>
        <span className="share" aria-hidden="true"><i style={{ width: `${(n / all) * 100}%` }} /></span>
      </li>
    ))}</ul>
  );
}
