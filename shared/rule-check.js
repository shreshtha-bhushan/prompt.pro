/**
 * Reads a project's rules, one per line, and checks a reply against them, on the device and
 * without AI. Shared by the panel and the tests; it knows no page and no storage.
 * A rule is checked only if its whole line fits a known shape. All others are for a person to
 * check: a kept rule must never be reported as broken.
 */
(() => {
  const YOU = 'You check this one';
  // Scripts that write words without spaces between them
  const UNSPACED = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}';
  const LETTER = '\\p{L}\\p{M}\\p{N}';
  const unspaced = new RegExp(`[${UNSPACED}]`, 'u');

  const END = '\\s*[.!]?$';
  const NEVER = /^(?:(?:never|don't|do not)\s+(?:say|use|mention|write|include)|no|avoid)\s+(?:the\s+)?(?:(?:words?|phrases?)\s+)?(?=[“"„«])/i;
  const ALWAYS = /^(?:(?:always|must)\s+)?(?:say|use|mention|include|write)\s+(?:the\s+)?(?:(?:words?|phrases?)\s+)?(?=[“"„«])/i;
  const WORDS = new RegExp(`^(no more than|at most|maximum|max|up to|under|fewer than|less than|below)\\s+(\\d{1,5})\\s+words(?:\\s+(?:per|an?|in each)\\s+(sentence|paragraph|reply))?${END}`, 'i');
  const NONE_OF = "^(?:no|never use|avoid|don't use|do not use)\\s+(?:any\\s+)?";
  const EMOJI = new RegExp(`${NONE_OF}emojis?${END}`, 'i');
  const BANG = new RegExp(`${NONE_OF}exclamation (?:marks?|points?)${END}`, 'i');

  // Same length as before, so that places in the text stay right
  const plain = (text) => String(text ?? '').replace(/[’‘ʼ]/g, "'");

  const marker = /^(?:\s*(?:[-*]\s+|•\s*))+/;
  const parse = (content) => String(content ?? '').split(/\r?\n/).map((line) => line.replace(marker, '').trim()).filter(Boolean);
  const format = (rules) => parse(rules.join('\n')).map((rule) => `- ${rule}`).join('\n');

  /** The quoted words of a list such as “a”, “b” or “c”. Null when anything else is in it. */
  function quotes(text) {
    const words = [];
    const joins = new Set();
    const quote = /[“"„«]([^“”"„«»]+)[”"“»]/y;
    const join = /\s*,\s*(?:(or|and)\s+)?|\s+(or|and)\s+/iy;
    for (let at = 0; ;) {
      quote.lastIndex = at;
      const found = quote.exec(text);
      // "cheap," or "best.": the comma and the full stop belong to the sentence
      const word = found?.[1].trim().replace(/[.,]$/, '').trim();
      if (!word) return null;
      words.push(word);
      at = quote.lastIndex;
      if (/^\s*[.!]?$/.test(text.slice(at))) return { words, joins };
      join.lastIndex = at;
      const joined = join.exec(text);
      if (!joined) return null;
      const by = joined[1] || joined[2];
      if (by) joins.add(by.toLowerCase());
      at = join.lastIndex;
    }
  }

  /** What a rule can be checked for, or null when only a person can tell. */
  function read(rule) {
    const text = plain(rule).normalize('NFC').trim();
    if (EMOJI.test(text)) return { kind: 'emoji' };
    if (BANG.test(text)) return { kind: 'bang' };
    const count = WORDS.exec(text);
    if (count) {
      const below = /under|fewer|less|below/i.test(count[1]);
      return { kind: 'words', most: Number(count[2]) - (below ? 1 : 0), per: (count[3] || 'reply').toLowerCase() };
    }
    for (const [kind, start] of [['never', NEVER], ['always', ALWAYS]]) {
      const begin = start.exec(text);
      const list = begin && quotes(text.slice(begin[0].length));
      if (!list) continue;
      if (kind === 'always' && list.joins.size > 1) return null; // “a” and “b” or “c” can be read in two ways
      return { kind, words: list.words, any: list.joins.has('or') };
    }
    return null;
  }

  function named(words, by) {
    const quoted = words.map((w) => `“${w}”`);
    return quoted.length < 2 ? quoted.join('') : `${quoted.slice(0, -1).join(', ')} ${by} ${quoted.at(-1)}`;
  }

  function how(rule) {
    const r = read(rule);
    if (!r) return YOU;
    if (r.kind === 'words') return `Counts the words in ${r.per === 'reply' ? 'the reply' : `each ${r.per}`}`;
    if (r.kind === 'emoji') return 'Looks for emojis';
    if (r.kind === 'bang') return 'Looks for exclamation marks';
    return `Looks for ${named(r.words, r.kind === 'always' && r.any ? 'or' : 'and')}`;
  }

  const places = (text, pattern) => [...text.matchAll(pattern)].map((m) => ({ from: m.index, to: m.index + m[0].length }));

  /** Finds any of the words, whole. The longest is tried first, so “best kitchen” is one place and not “best”. */
  function anyOf(words) {
    const beside = (char) => (new RegExp(`[${LETTER}]`, 'u').test(char) && unspaced.test(char) ? '' : `[${LETTER}]`);
    const one = (word) => {
      const before = beside(word[0]);
      const after = beside(word.at(-1));
      const safe = word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/\s+/g, '\\s+');
      return `${before && `(?<!${before})`}${safe}${after && `(?!${after})`}`;
    };
    return new RegExp([...words].sort((a, b) => b.length - a.length).map(one).join('|'), 'giu');
  }

  // “well-known” and “don't” are one word; a dash between spaces, a bullet or an emoji is none
  const countWords = (text) => text.split(/[\s—]+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const PARTS = { reply: null, sentence: /(?<=[.!?…]["”'»)]*)\s+|\n+/, paragraph: /\n\s*\n/ };

  /** `ok` is null when only a person can tell. `spots` are the places in the reply that break the rule. */
  function check(rule, reply) {
    const r = read(rule);
    const text = plain(reply);
    const person = { ok: null, spots: [], say: '' };
    if (!r) return person;
    if (r.kind === 'words') {
      if (unspaced.test(text)) return person;
      const parts = PARTS[r.per] ? text.split(PARTS[r.per]) : [text];
      const most = Math.max(...parts.map(countWords));
      return { ok: most <= r.most, spots: [], say: `${most} ${most === 1 ? 'word' : 'words'}${PARTS[r.per] ? ` in the longest ${r.per}` : ''}` };
    }
    if (r.kind === 'always') {
      const missing = r.words.filter((w) => !anyOf([w]).test(text));
      const ok = r.any ? missing.length < r.words.length : !missing.length;
      return { ok, spots: [], say: ok ? '' : `Missing: ${named(missing, r.any ? 'or' : 'and')}` };
    }
    const pattern = r.kind === 'emoji' ? new RegExp('\\p{RGI_Emoji}', 'gv')
      // Not the one of code, as in != and !important
      : r.kind === 'bang' ? /[!！]+(?=[\s"”')\]?？\p{Extended_Pictographic}]|$)/gu
        : anyOf(r.words);
    const spots = places(text, pattern);
    return { ok: !spots.length, spots, say: '' };
  }

  globalThis.PromptProRules = { parse, format, how, check };
})();
