import { describe, expect, it } from 'vitest';
import { ago, count, groupOf, greeting, resets, shortDate } from '../format';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();

describe('format', () => {
  it('counts', () => {
    expect([count(1, 'note'), count(0, 'note'), count(1500, 'credit')]).toEqual(['1 note', '0 notes', '1,500 credits']);
  });
  it('greets by the time of day', () => {
    expect([4, 5, 11, 12, 17, 18, 23].map((h) => greeting(at(2026, 12, 28, h)))).toEqual(['Good Morning', 'Good Morning', 'Good Morning', 'Good Afternoon', 'Good Afternoon', 'Good Evening', 'Good Evening']);
  });
  it('writes dates short, with the year when it is another one', () => {
    expect(shortDate(at(2026, 12, 26), at(2026, 12, 28))).toBe('26 Dec');
    expect(shortDate(at(2025, 12, 26), at(2026, 12, 28))).toBe('26 Dec 2025');
  });
  it('groups by day of the calendar, then by month', () => {
    const now = at(2026, 12, 28);
    expect([at(2026, 12, 28), at(2026, 12, 27), at(2026, 12, 26), at(2026, 12, 21), at(2026, 12, 20), at(2026, 11, 28), at(2026, 11, 27), at(2025, 12, 28)].map((t) => groupOf(t, now)))
      .toEqual(['Today', 'Yesterday', 'Previous 7 days', 'Previous 7 days', 'Previous 30 days', 'Previous 30 days', 'November', 'December 2025']);
  });
  it('says how long ago', () => {
    const now = at(2026, 12, 28);
    expect([0.2, 5, 59, 60, 200, 1440 * 2].map((m) => ago(now - m * 6e4, now))).toEqual(['just now', '5 min ago', '59 min ago', '1 h ago', '3 h ago', '26 Dec']);
  });
  it('says when credits come back, by days of the calendar', () => {
    const now = at(2026, 12, 28, 23);
    expect(resets(new Date(at(2027, 1, 9)).toISOString(), now)).toBe('in 12 days');
    expect(resets(new Date(at(2026, 12, 29, 1)).toISOString(), now)).toBe('tomorrow');
    expect(resets(new Date(at(2026, 12, 28, 23)).toISOString(), now)).toBe('today');
    expect(resets(null, now)).toBe('');
    expect(resets(new Date(at(2026, 12, 1)).toISOString(), now)).toBe('');
  });
});
