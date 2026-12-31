import { expect, it } from 'vitest';
import parts from '@ui/ui.css?raw';
import styles from './styles.css?raw';

/** The old toggle, the rings, the star that turns, and the light over the words while an upgrade runs */
const OWN_TIME = ['.sw', '.st', '.ptr', '.sweep', '.logo-shader'];

it('nothing in the styles takes longer than 320 ms, but for what has a time of its own', () => {
  const css = (parts + styles).replace(/\/\*[\s\S]*?\*\//g, '');
  const slow: string[] = [];
  for (const [, selector, rules] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const [, value] of rules.matchAll(/(?:transition|animation)[a-z-]*:([^;]*)/g)) {
      const times = [...value.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)].map(([, n, unit]) => Number(n) * (unit === 's' ? 1000 : 1));
      if (Math.max(0, ...times) > 320) slow.push(selector.trim());
    }
  }
  expect(slow.filter((s) => !OWN_TIME.some((own) => s.startsWith(own)))).toEqual([]);
  expect(slow.length).toBeGreaterThan(0); // the search itself works
});
