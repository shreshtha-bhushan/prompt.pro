// Starts from beUI heat-calendar (beui.dev, MIT), taken 28 December 2026
import { useState, type CSSProperties, type KeyboardEvent } from 'react';
import { count, daysBetween, midnight } from './lib/format';

/** Whites of the star, from none to the most on one day */
const LEVELS = [0.07, 0.26, 0.48, 0.72, 0.95];
/** Our server sends no more than this */
const MOST = 1000;

interface Props {
  /** When the upgrades were, in ms */
  times: number[];
  /** How many days the plan keeps */
  days: number;
  /** Midnight of the pressed day here, and how many upgrades it has */
  onDay: (day: number, upgrades: number) => void;
  now?: number;
  /** The counted number, when `times` may be only the newest of them */
  total?: number;
  weeks?: number;
  title?: string;
}

const write = (t: number, how: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('en-GB', how);
const nameOf = (t: number, n: number, long: 'long' | 'short' = 'long') => `${write(t, { weekday: long })} ${write(t, { day: 'numeric', month: long })}, ${count(n, 'upgrade')}`;

/** Where there is no room for all weeks, they slide sideways, and today is in sight first */
const toNow = (weeks: HTMLElement | null) => { if (weeks) weeks.scrollLeft = weeks.scrollWidth; };

/** The upgrades of the last weeks, a square for each day, weeks from left to right. */
export function Activity({ times, days, onDay, now = Date.now(), total: counted, weeks: WEEKS = 13, title = 'Activity' }: Props) {
  const [said, setSaid] = useState('');
  const [at, setAt] = useState<number | null>(null);
  const today = new Date(now);
  const monday = today.getDate() - ((today.getDay() + 6) % 7) - (WEEKS - 1) * 7;
  const dayAt = (i: number) => new Date(today.getFullYear(), today.getMonth(), monday + i).getTime(); // also when the clocks change
  const kept = (t: number) => { const ago = daysBetween(t, now); return ago >= 0 && ago < days; };

  const byDay = new Map<number, number>();
  for (const t of times) if (t >= dayAt(0) && kept(t)) byDay.set(midnight(t), (byDay.get(midnight(t)) ?? 0) + 1);
  if (!byDay.size) return null;
  const most = Math.max(...byDay.values());
  const total = [...byDay.values()].reduce((a, b) => a + b);
  const short = days < WEEKS * 7 - 1; // the 90 days of Plus are 13 weeks but for one day
  const last = Math.max(...byDay.keys());
  const stop = at !== null && byDay.has(at) ? at : last;

  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const t = dayAt(i);
    const n = byDay.get(t) ?? 0;
    const light = n ? LEVELS[Math.ceil((n / most) * 4)] : t > now ? 0 : kept(t) ? LEVELS[0] : 0.03;
    const style = { '--a': light } as CSSProperties;
    return n
      ? <button key={t} type="button" style={style} data-day={t} tabIndex={t === stop ? 0 : -1} aria-label={nameOf(t, n)} onClick={() => onDay(t, n)}
          onFocus={() => { setAt(t); setSaid(nameOf(t, n, 'short')); }} onBlur={() => setSaid('')} onPointerEnter={() => setSaid(nameOf(t, n, 'short'))} onPointerLeave={() => setSaid('')} />
      : <span key={t} style={style} />;
  });

  // The name of a month goes over its first whole week, where there is room for it
  const months: { col: number; name: string }[] = [];
  let before = '';
  for (let col = 0; col < WEEKS; col++) {
    const name = write(dayAt(col * 7), { month: 'short' });
    if (name !== before && col < WEEKS - 1 && col >= (months.at(-1)?.col ?? -2) + 2 && write(dayAt(col * 7 + 7), { month: 'short' }) === name) months.push({ col, name });
    before = name;
  }

  const move = (e: KeyboardEvent<HTMLElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-day]')];
    const i = all.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1, Home: 0, End: all.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    all[Math.min(all.length - 1, Math.max(0, to))].focus({ preventScroll: true });
  };

  return <>
    <h2 className="lab">{title}</h2>
    <section className="grp cal" aria-label={title} style={{ '--weeks': WEEKS } as CSSProperties}>
      <p className="hd"><b>{(counted ?? total).toLocaleString('en')}{counted === undefined && times.length >= MOST && '+'}</b> {total === 1 ? 'upgrade' : 'upgrades'} in {short ? `${days} days` : `${WEEKS} weeks`}</p>
      <div className="wks" ref={toNow}>
        <div className="mo" aria-hidden="true">{months.map(({ col, name }) => <span key={col} style={{ gridColumn: col + 1 }}>{name}</span>)}</div>
        <div className="gd" role="group" aria-label="Upgrades by day. Arrow keys move between days." onKeyDown={move}>{cells}</div>
      </div>
      <p className="ft">
        <span>{said || (short ? `Your plan keeps ${days} days` : 'Press a day')}</span>
        <span className="wd" aria-hidden="true">Less</span>{LEVELS.map((a) => <i key={a} style={{ '--a': a } as CSSProperties} />)}<span className="wd" aria-hidden="true">More</span>
      </p>
    </section>
  </>;
}
