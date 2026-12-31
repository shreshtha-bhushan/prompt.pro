/** Sorting and filtering for the eye: what is stored, and the order in which an upgrade reads notes, stay as they are. */
import type { TextSort, UpgradeSort } from '@ui/lib/arrange';
import { midnight } from '@ui/lib/format';
import type { Upgraded } from './chrome';

/** `days`: '7' is today and the 6 days before */
export function arrangeUpgrades<T extends Pick<Upgraded, 'timestamp' | 'site' | 'strategy' | 'score' | 'scoreBefore'>>(list: T[], { sort, site, strategy, days }: { sort: UpgradeSort; site?: string; strategy?: string; days?: string }, now = Date.now()): T[] {
  const today = new Date(midnight(now));
  const since = days ? new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1 - Number(days)).getTime() : 0;
  const left = list.filter((h) => h.timestamp >= since && (!site || h.site === site) && (!strategy || h.strategy === strategy));
  const newest = (a: T, b: T) => b.timestamp - a.timestamp;
  if (sort === 'old') return left.sort((a, b) => newest(b, a));
  if (sort === 'new') return left.sort(newest);
  const of = (h: T) => (h.score === undefined || h.scoreBefore === undefined ? -Infinity : sort === 'jump' ? h.score - h.scoreBefore : h.score);
  return left.sort((a, b) => (of(a) === of(b) ? newest(a, b) : of(b) - of(a)));
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
/** `first`: which of them the stored list begins with */
export function arrangeTexts<T extends { title: string; text?: string; content?: string }>(list: T[], sort: TextSort, first: 'new' | 'old'): T[] {
  const length = (one: T) => (one.text ?? one.content ?? '').length;
  if (sort === 'name') return [...list].sort((a, b) => byName.compare(a.title, b.title));
  if (sort === 'long') return [...list].sort((a, b) => length(b) - length(a));
  return sort === first ? [...list] : [...list].reverse();
}
