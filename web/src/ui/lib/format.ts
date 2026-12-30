export const count = (n: number, thing: string) => `${n.toLocaleString('en')} ${thing}${n === 1 ? '' : 's'}`;
/** "Quick, Advanced and Max" */
export const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0] ?? '');
/** "3 upgrades, 1 prompt and 2 notes", without what there is none of */
export const listCounts = (things: [number, string][]) => listed(things.filter(([n]) => n).map(([n, thing]) => count(n, thing)));
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

type Time = number | string;
const DAY = 864e5;
export const midnight = (t: Time) => new Date(t).setHours(0, 0, 0, 0);
/** Days of the calendar from one time to another. Rounded, because a day can have 23 or 25 hours. */
export const daysBetween = (from: Time, to: Time) => Math.round((midnight(to) - midnight(from)) / DAY);

/** 26 Dec, or 26 Dec 2025 when that is another year */
export function shortDate(t: Time, now: number = Date.now()) {
  const year = new Date(t).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year });
}

/** 5 min ago, 3 h ago, 26 Dec */
export function ago(t: Time, now: number = Date.now()) {
  const minutes = Math.max(0, Math.round((now - new Date(t).getTime()) / 6e4));
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : shortDate(t, now);
}

export const timeOf = (t: Time) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The heading an upgrade goes under */
export function groupOf(t: Time, now: number = Date.now()) {
  const days = daysBetween(t, now);
  if (days <= 1) return days < 1 ? 'Today' : 'Yesterday';
  if (days <= 7) return 'Previous 7 days';
  if (days <= 30) return 'Previous 30 days';
  const year = new Date(t).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric';
  return new Date(t).toLocaleDateString('en-GB', { month: 'long', year });
}

export function greeting(now: number = Date.now()) {
  const hour = new Date(now).getHours();
  return hour < 12 ? 'Good Morning' : hour < 18 ? 'Good Afternoon' : 'Good Evening'; // as web/src/lib/greeting.ts
}

/** When credits come back: "today", "tomorrow", "in 12 days", or nothing when that is not known. */
export function resets(at: string | null, now: number = Date.now()) {
  const days = at ? daysBetween(now, at) : NaN;
  if (Number.isNaN(days) || days < 0) return '';
  return days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** The letters in the round picture of an account */
export const initials = (name: string) => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0].toUpperCase()).join('');
