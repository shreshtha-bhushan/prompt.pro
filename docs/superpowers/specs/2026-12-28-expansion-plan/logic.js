/** Two small rules files in one, for the prototype: finding notes by their words, and checking a reply. No AI, no network. */
const Logic = (() => {
  const STOP = new Set('another other also any all a an and are as at be been but by can could do does for from had has have how i if in into is it its just me more my no not of on or our out please should so some than that the their them then there these they this to up us want was we what when which who will with would write you your about make need new give tell short reply email'.split(' '));
  const stem = (w) => (w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/(ing|ed|es|s)$/, '') : w.length > 3 ? w.replace(/s$/, '') : w);
  const words = (t) => [...t.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ raw: m[0], w: stem(m[0].toLowerCase()), stop: STOP.has(m[0].toLowerCase()) }));
  const useful = (t) => new Set(words(t).filter((x) => !x.stop && x.w.length > 1).map((x) => x.w));

  /** Rare words count more. A hit in the title counts double. Returns at most `most` items that share a useful word. */
  function rank(query, items, most = 5) {
    const q = useful(query), docs = items.map((n) => ({ n, title: useful(n.t || ''), body: useful(n.b) }));
    const idf = (w) => Math.log(1 + docs.length / (1 + docs.filter((d) => d.title.has(w) || d.body.has(w)).length));
    const found = docs.map((d) => { const hits = [...q].filter((w) => d.title.has(w) || d.body.has(w)); return { n: d.n, hits, score: hits.reduce((s, w) => s + idf(w) * (d.title.has(w) ? 2 : 1), 0) }; })
      .filter((x) => x.hits.length).sort((a, b) => b.score - a.score);
    return found.filter((x) => x.score >= found[0].score * 0.3).slice(0, most);
  }
  /** The piece of text around the first matching words, as [text, isMatch] pairs. */
  function excerpt(text, hits, size = 90) {
    const first = words(text).length ? [...text.matchAll(/[\p{L}\p{N}]+/gu)].find((m) => hits.includes(stem(m[0].toLowerCase()))) : null;
    let from = first ? Math.max(0, first.index - 24) : 0; if (from) from = text.indexOf(' ', from) + 1;
    let to = from + size; if (to < text.length) to = Math.max(from + 1, text.lastIndexOf(' ', to));
    const cut = text.slice(from, to).replace(/\s+/g, ' ');
    const out = cut.split(/([\p{L}\p{N}]+)/u).filter(Boolean).map((p) => [p, hits.includes(stem(p.toLowerCase()))]);
    if (from) out.unshift(['… ', false]); if (to < text.length) out.push([' …', false]);
    return out;
  }
  /** For a note longer than an upgrade can read: the paragraphs that fit the message, in their own order. */
  function passages(query, text, room) {
    const all = text.split(/\n{2,}/), order = new Map(rank(query, all.map((b, i) => ({ i, b })), all.length).map((x, k) => [x.n.i, k]));
    if (!order.size) return null;
    const keep = []; let used = 0;
    for (const i of all.map((_, k) => k).filter((k) => order.has(k)).sort((a, b) => order.get(a) - order.get(b))) if (used + all[i].length + 2 <= room) { keep.push(i); used += all[i].length + 2; }
    return { text: keep.sort((a, b) => a - b).map((i) => all[i]).join('\n\n'), kept: keep.length, of: all.length };
  }
  /** How much of the shorter text's useful words the other one has, 0 to 1. */
  function alike(a, b) { const x = useful(a), y = useful(b), small = x.size < y.size ? x : y, big = small === x ? y : x; return small.size < 3 ? 0 : [...small].filter((w) => big.has(w)).length / small.size; }

  const quoted = (s) => [...s.matchAll(/[“"]([^”"]+)[”"]/g)].map((m) => m[1]);
  /** What a rule in plain words can be checked for. Anything with a condition is left to the person. */
  function read(rule) {
    const r = rule.toLowerCase(), q = quoted(rule); let m;
    if (/\b(unless|except|if|when|only|instead|rather)\b|, not\b/.test(r)) return { kind: 'you' };
    if ((m = r.match(/\b(no more than|at most|maximum|max|up to|under|fewer than|less than|below)\s+(\d+)\s+words\b(.*)/))) {
      const strict = /under|fewer|less|below/.test(m[1]), per = /paragraph|section/.test(m[3]) ? 'paragraph' : /sentence/.test(m[3]) ? 'sentence' : /\S/.test(m[3].replace(/[.!]/g, '')) ? null : 'reply';
      return per ? { kind: 'words', most: +m[2] - (strict ? 1 : 0), per } : { kind: 'you' };
    }
    const never = /^(no|never|avoid|don[’']t|do not|without)\b/.test(r);
    if (never && /^(no|never use|avoid|don[’']t use|do not use|without)\s+(any\s+)?emojis?[.!]?$/.test(r)) return { kind: 'emoji' };
    if (never && /exclamation (marks?|points?)[.!]?$/.test(r)) return { kind: 'bang' };
    if (never && q.length) return { kind: 'never', q };
    if (/^(always|must|mention|include|use|say)\b/.test(r) && q.length) return { kind: 'always', q, any: /[”"] or [“"]/.test(rule) };
    return { kind: 'you' };
  }
  const list = (q, w) => q.map((x) => `“${x}”`).join(` ${w} `);
  function how(rule) {
    const c = read(rule);
    return { words: `Counts the words in ${c.per === 'reply' ? 'the reply' : `each ${c.per}`}`, emoji: 'Looks for emojis', bang: 'Looks for exclamation marks', never: `Looks for ${c.q && list(c.q, 'and')}`, always: `Looks for ${c.q && list(c.q, c.any ? 'or' : 'and')}`, you: 'You check this one' }[c.kind];
  }
  const safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const at = (text, phrase) => { const m = new RegExp(`(?<![\\p{L}\\p{N}])${safe(phrase)}(?![\\p{L}\\p{N}])`, 'iu').exec(text); return m && { from: m.index, to: m.index + m[0].length }; };
  /** ok is true, false, or null when only a person can tell. `spots` are the places in the reply. */
  function check(rule, text) {
    const c = read(rule), t = text.trim();
    if (c.kind === 'you') return { ok: null };
    if (c.kind === 'words') {
      const parts = c.per === 'reply' ? [t] : c.per === 'paragraph' ? t.split(/\n+/) : t.split(/(?<=[.!?])\s+/), n = Math.max(...parts.map((p) => (p.match(/[\p{L}\p{N}][\p{L}\p{N}’'-]*/gu) || []).length));
      return { ok: n <= c.most, say: `${n} words${c.per === 'reply' ? '' : ` in the longest ${c.per}`}` };
    }
    if (c.kind === 'emoji' || c.kind === 'bang') { const spots = [...t.matchAll(c.kind === 'bang' ? /!/g : /\p{Extended_Pictographic}/gu)].filter((m) => !/[©®™]/.test(m[0])).map((m) => ({ from: m.index, to: m.index + m[0].length })); return { ok: !spots.length, spots }; }
    const hits = c.q.map((p) => at(t, p)).filter(Boolean);
    if (c.kind === 'never') return { ok: !hits.length, spots: hits };
    const missing = c.q.filter((p) => !at(t, p));
    return c.any ? { ok: hits.length > 0, say: hits.length ? '' : `Missing: ${list(c.q, 'or')}` } : { ok: !missing.length, say: missing.length ? `Missing: ${list(missing, 'and')}` : '' };
  }
  return { rank, excerpt, passages, alike, read, how, check, words };
})();
if (typeof module !== 'undefined') module.exports = Logic;
