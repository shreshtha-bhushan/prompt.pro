export interface Change { kind: 'same' | 'added' | 'removed'; text: string }

/**
 * Which words changed, by the longest run of words both texts have. `same` and `added` together are exactly `after`.
 * `same` and `removed` have the words of `before`; the spaces between them are those of `after`.
 */
export function changes(before: string, after: string): Change[] {
  const old = before.match(/\S+/g) ?? [];
  // Each word with the space behind it
  const now = after.match(/^\s+|\S+\s*/g) ?? [];
  const lead = now[0] && !now[0].trim() ? now.shift()! : '';
  const words = now.map((w) => w.trimEnd());
  const wide = words.length + 1;
  const run = new Uint16Array((old.length + 1) * wide);
  for (let i = old.length - 1; i >= 0; i--) {
    for (let k = words.length - 1; k >= 0; k--) {
      run[i * wide + k] = old[i] === words[k] ? run[(i + 1) * wide + k + 1] + 1 : Math.max(run[(i + 1) * wide + k], run[i * wide + k + 1]);
    }
  }
  const out: Change[] = [];
  const add = (kind: Change['kind'], text: string) => {
    const last = out.at(-1);
    if (last?.kind === kind) last.text += text; else out.push({ kind, text });
  };
  if (lead) add('same', lead);
  let i = 0;
  let k = 0;
  while (i < old.length || k < words.length) {
    if (i < old.length && k < words.length && old[i] === words[k]) { add('same', now[k++]); i++; }
    else if (i < old.length && (k >= words.length || run[(i + 1) * wide + k] >= run[i * wide + k + 1])) {
      add('removed', `${out.length && !/\s$/.test(out.at(-1)!.text) ? ' ' : ''}${old[i++]} `);
    } else add('added', now[k++]);
  }
  return out;
}
