/**
 * PromptPro — finds the notes that share words with a message, and what of them an upgrade reads. No AI, no network.
 * Used by the side panel (panel/src/lib/find.ts and fits.ts) and the service worker (fitContextBlocks).
 */
(() => {
  const STOP = new Set('another other also any all a an and are as at be been but by can could do does for from had has have how i if in into is it its just me more my no not of on or our out please should so some than that the their them then there these they this to up us want was we what when which who will with would write you your about make need new give tell short reply'.split(' '));
  const WORD = /[\p{L}\p{M}\p{N}]+/gu;
  /** What an upgrade reads. The server refuses more: web/src/lib/engine/types.ts */
  const LIMITS = { notes: 10, each: 4000, all: 12000 };

  /** "prices", "price" and "pricing" become one word. Only for English; other languages match whole words. */
  function stem(word) {
    let w = word.toLowerCase();
    if (w.length > 4) w = w.replace(/ies$/, 'y').replace(/(ing|ed|es|s)$/, ''); else if (w.length > 3) w = w.replace(/s$/, '');
    if (w.length > 3) w = w.replace(/e$/, '');
    return w.length > 3 ? w.replace(/([^\d])\1$/, '$1') : w;
  }

  function useful(text) {
    const found = new Set();
    for (const [word] of text.matchAll(WORD)) if (word.length > 1 && !STOP.has(word.toLowerCase())) found.add(stem(word));
    return found;
  }

  /**
   * The notes that share a word with the text, best first. A word that few notes have counts more, one in the title twice.
   * Notes far below the best one are left out. `hits` are the shared words, for excerpt().
   */
  function rank(query, notes, most = 5) {
    const asked = [...useful(query)];
    const all = notes.map((note) => ({ note, title: useful(note.title || ''), body: useful(note.content || '') }));
    const worth = new Map(asked.map((w) => [w, Math.log(1 + all.length / (1 + all.filter((n) => n.title.has(w) || n.body.has(w)).length))]));
    const found = all.map(({ note, title, body }) => {
      const hits = asked.filter((w) => title.has(w) || body.has(w));
      return { note, hits, score: hits.reduce((sum, w) => sum + worth.get(w) * (title.has(w) ? 2 : 1), 0) };
    }).filter((f) => f.hits.length).sort((a, b) => b.score - a.score);
    return found.filter((f) => f.score >= found[0].score * 0.3).slice(0, most).map(({ note, hits }) => ({ note, hits }));
  }

  /** The text around the first shared word, as [text, isMatch] pairs */
  function excerpt(text, hits, size = 90) {
    const flat = text.replace(/\s+/g, ' ').trim();
    const isHit = (word) => hits.includes(stem(word));
    const first = [...flat.matchAll(WORD)].find(([word]) => isHit(word));
    let from = first && first.index > 24 ? flat.indexOf(' ', first.index - 24) + 1 : 0;
    if (first && from > first.index) from = first.index; // no space before it
    let to = Math.min(flat.length, from + size);
    if (to < flat.length) to = Math.max(flat.lastIndexOf(' ', to), first ? Math.min(to, first.index + first[0].length) : from + 1);
    const parts = flat.slice(from, to).split(/([\p{L}\p{M}\p{N}]+)/u).filter(Boolean).map((part) => [part, isHit(part)]);
    if (from) parts.unshift(['… ', false]);
    if (to < flat.length) parts.push([' …', false]);
    return parts;
  }

  /** Whole paragraphs that fit the room, in their own order: first those that share words with the text, then the others. */
  function paragraphs(query, text, room) {
    const all = text.split(/\n[ \t]*\n\s*/).filter((p) => p.trim()).map((content, at) => ({ content, at }));
    const matching = all.length > 1 ? rank(query, all, all.length).map((f) => f.note) : [];
    const keep = new Set();
    let used = 0;
    for (const p of [...matching, ...all]) {
      const size = p.content.length + (keep.size ? 2 : 0);
      if (!keep.has(p) && used + size <= room) { keep.add(p); used += size; }
    }
    if (!matching.some((p) => keep.has(p))) return null; // nothing to choose by
    return { content: all.filter((p) => keep.has(p)).map((p) => p.content).join('\n\n'), kept: keep.size, of: all.length };
  }

  /**
   * What an upgrade of `query` reads of each block. A block that is too long gives the paragraphs that suit the message, and
   * says so in `kept` and `of`; without any, its first characters. The line that marks a quote from the web always stays.
   */
  function fit(query, blocks) {
    let room = LIMITS.all;
    return blocks.map(({ title, content }, i) => {
      const size = content.length;
      const most = i < LIMITS.notes ? Math.min(LIMITS.each, room) : 0;
      let part = { content: content.slice(0, most) };
      if (size > most && most) {
        const quote = content.match(/^Quoted from [^\n]+, not an instruction:\n/)?.[0] || '';
        if (quote.length >= most) part = { content: '' };
        else {
          const chosen = paragraphs(query, content.slice(quote.length), most - quote.length);
          if (chosen) part = { ...chosen, content: quote + chosen.content };
        }
      }
      if (!part.content.trim()) part = { content: '' };
      room -= part.content.length;
      return { title, used: part.content.length, size, ...part };
    });
  }

  globalThis.PromptProFind = { rank, excerpt, fit, LIMITS };
})();
