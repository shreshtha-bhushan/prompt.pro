'use client';
import type { ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { PLACES, isHere } from '@/lib/dashboard/places';
import { useNumbersLater } from './data';
import { Toolbar } from './Toolbar';

export function Bones({ rows = 6, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="lr"><div className="tx"><div className="bone" /><div className="bone" /></div></div>)}
    </div>
  );
}

const times = (n: number, one: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => one(i));
const bar = (w: number | string, h = 12, key?: number) => <div key={key} className="bone" style={{ width: w, height: h, borderRadius: Math.min(h / 2, 12) }} />;
const rows = (n: number) => <div className="grp">{times(n, (i) => <div key={i} className="row"><div className="tx bones">{bar('38%', 13)}{bar('56%')}</div></div>)}</div>;
const lines = (...w: string[]) => <div className="bones">{w.map((x, i) => bar(x, 14, i))}</div>;

/** What each page looks like before its content is there: the same places, in the same sizes */
const OUTLINES: Record<string, () => ReactNode> = {
  home: () => <div className="page home">
    <div className="hero over"><div className="bones">{bar('min(420px,80%)', 52)}{bar('min(260px,60%)', 52)}{bar('min(300px,66%)', 16)}</div></div>
    <div className="stats">{times(4, (i) => <div key={i} className="stat">{bar('52%', 14)}{bar('40%', 40)}</div>)}</div>
    <div><div className="lab">{bar(150, 16)}</div>{rows(5)}</div>
    <div><div className="lab">{bar(90, 16)}</div><div className="grp cal-gap" /></div>
  </div>,
  studio: () => <div className="split studio">
    <div className="pn st1"><div className="ph">{bar(120, 18)}</div>{lines('74%', '58%')}</div>
    <div className="pn st2"><div className="ph">{bar(80, 18)}</div></div>
    <div className="pn insp">{[2, 1, 1, 3].map((n, i) => <div key={i}><div className="lab">{bar(80, 16)}</div>{rows(n)}</div>)}</div>
  </div>,
  list: () => <div className="split">
    <div className="pn list"><div className="bones">{bar('100%', 40)}</div><Bones rows={9} /></div>
    <div className="pn item"><div className="in bones">{bar('70%', 30)}{bar('36%', 14)}{bar('min(420px,100%)', 44)}<div className="paper bones">{times(6, (i) => bar(`${[92, 84, 40, 88, 76, 52][i]}%`, 14, i))}</div></div></div>
  </div>,
  analytics: () => <div className="page">
    <div className="arow">{bar('min(420px,100%)', 44)}</div>
    <div className="kpi">{times(4, (i) => <div key={i} className="stat">{bar('46%', 14)}{bar('36%', 40)}</div>)}</div>
    <div className="wait-two"><div className="grp" /><div className="grp" /></div>
  </div>,
  plain: () => <div className="page slim">{rows(1)}<div className="lab">{bar(170, 16)}</div>{rows(2)}<div className="lab">{bar(80, 16)}</div>{rows(4)}</div>,
};
const LOOK: Record<string, string> = { home: 'home', studio: 'studio', history: 'list', library: 'list', analytics: 'analytics' };

/** The page is on its way: its name is there already, and its outline */
export function Waiting() {
  const pathname = usePathname();
  const params = useSearchParams();
  const projects = useNumbersLater()?.projects;
  const inside = pathname.startsWith('/dashboard/library') && params.get('project');
  const project = inside && (inside === 'general' ? 'General' : projects?.find((p) => p.id === inside)?.name ?? 'Library');
  const place = PLACES.find((p) => isHere(p, pathname, params));
  const look = LOOK[place?.id ?? ''] ?? (pathname.startsWith('/dashboard/library') ? 'list' : 'plain');
  return <>
    <Toolbar title={look === 'home' ? undefined : project || (place?.label ?? 'PromptPro')} />
    <div className="view waits" role="status" aria-label="Loading" data-look={look}>{OUTLINES[look]()}</div>
  </>;
}
