import { describe, expect, it } from 'vitest';
import { arrangeTexts, arrangeUpgrades } from './arrange';

const NOW = new Date(2026, 11, 30, 15).getTime();
const DAY = 864e5;
const up = (id: string, days: number, more = {}) => ({ id, text: id, timestamp: NOW - days * DAY, site: 'chatgpt', strategy: 'enhance', ...more });
const ids = (list: { id: string }[]) => list.map((h) => h.id).join(' ');

describe('arrangeUpgrades', () => {
  const list = [up('a', 0, { scoreBefore: 60, score: 70 }), up('b', 2, { site: 'claude', scoreBefore: 20, score: 65 }), up('c', 6, { strategy: 'role' }), up('d', 7, { scoreBefore: 80, score: 95 })];
  it('keeps the newest first', () => {
    expect(ids(arrangeUpgrades([...list].reverse(), { sort: 'new' }, NOW))).toBe('a b c d');
    expect(ids(arrangeUpgrades(list, { sort: 'old' }, NOW))).toBe('d c b a');
  });
  it('sorts by how much a prompt gained, and by its new score; what has none is last', () => {
    expect(ids(arrangeUpgrades(list, { sort: 'jump' }, NOW))).toBe('b d a c');
    expect(ids(arrangeUpgrades(list, { sort: 'score' }, NOW))).toBe('d a b c');
  });
  it('takes a score before of 0 as a score', () => {
    expect(ids(arrangeUpgrades([up('x', 0, { scoreBefore: 50, score: 60 }), up('y', 1, { scoreBefore: 0, score: 60 })], { sort: 'jump' }, NOW))).toBe('y x');
  });
  it('lets through one site, one strategy and some days, together', () => {
    expect(ids(arrangeUpgrades(list, { sort: 'new', site: 'claude' }, NOW))).toBe('b');
    expect(ids(arrangeUpgrades(list, { sort: 'new', strategy: 'role' }, NOW))).toBe('c');
    expect(ids(arrangeUpgrades(list, { sort: 'new', days: '1' }, NOW))).toBe('a');
    expect(ids(arrangeUpgrades(list, { sort: 'new', days: '7' }, NOW))).toBe('a b c'); // today and the 6 days before
    expect(ids(arrangeUpgrades(list, { sort: 'new', days: '7', site: 'chatgpt', strategy: 'enhance' }, NOW))).toBe('a');
  });
  it('leaves the list of the store as it was', () => {
    const own = [...list];
    arrangeUpgrades(own, { sort: 'old' }, NOW);
    expect(own).toEqual(list);
  });
});

describe('arrangeTexts', () => {
  const list = [{ id: '1', title: 'Note 10', text: 'aa' }, { id: '2', title: 'note 9', text: 'aaaa' }, { id: '3', title: 'Älter', text: 'a' }];
  it('sorts by name as people do, and by length', () => {
    expect(ids(arrangeTexts(list, 'name', 'new'))).toBe('3 2 1');
    expect(ids(arrangeTexts(list, 'long', 'new'))).toBe('2 1 3');
  });
  it('knows which end of the stored list is the newest', () => {
    expect(ids(arrangeTexts(list, 'new', 'new'))).toBe('1 2 3');
    expect(ids(arrangeTexts(list, 'old', 'new'))).toBe('3 2 1');
    expect(ids(arrangeTexts(list, 'old', 'old'))).toBe('1 2 3');
    expect(ids(arrangeTexts(list, 'new', 'old'))).toBe('3 2 1');
  });
});
