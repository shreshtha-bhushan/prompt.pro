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
  const letter = new RegExp(`[${LETTER}]`, 'u');
  const isLetter = (char) => !!char && letter.test(char);

  const END = '\\s*[.!]?$';
  const NEVER = /^(?:(?:never|don't|do not)\s+(?:say|use|mention|write|include)|no|avoid)\s+(?:the\s+)?(?:(?:words?|phrases?)\s+)?(?=[“"„«])/i;
  const ALWAYS = /^(?:(?:(?:always|must)\s+)?(?:mention|include)|(?:always|must)\s+(say|use|write))\s+(?:the\s+)?(?:(?:words?|phrases?)\s+)?(?=[“"„«])/i;
  // “No more than 60 words”, “Must not be over 60 words”, “Keep it under 60 words” and “60 words max”
  const REPLY = '(?:repl(?:y|ies)|answers?|responses?)';
  const COUNT = '(?<n>\\d{1,5})\\s+words';
  const PER = '(?:\\s+(?:per|an?|in each)\\s+(?<per>sentence|paragraph|reply))?';
  const ITS = `(?:(?:(?:the|your|each|every|all)\\s+)?${REPLY}\\s+)?`;
  const WORDS = [
    `^${ITS}(?:(?:must|should)\\s+be\\s+|keep\\s+(?:it|(?:(?:the|your)\\s+)?${REPLY})\\s+|(?:use|write)\\s+)?(?:no more than|no longer than|at most|maximum|max|up to|(?<below>under|fewer than|less than|below))\\s+${COUNT}${PER}${END}`,
    `^${ITS}(?:(?:must|should|can|do)\\s+not|(?:mustn|shouldn|can|don)'t|cannot|never|not)\\s+(?:exceed|(?:(?:be|write|use|have)\\s+)?(?:over|above|more than|longer than))\\s+${COUNT}${PER}${END}`,
    `^${COUNT}\\s+(?:max|maximum|at most|or less|or fewer)${END}`
  ].map((shape) => new RegExp(shape, 'i'));
  // One word without quotes, where it can only be the word itself: “Never say cheap”, but not “Never use jargon”
  const BARE = /^(?:(?:never|don't|do not)\s+(?:say|use|mention|write|include)|avoid)\s+(?<the>the\s+words?\s+)?(?<word>\p{L}[\p{L}\p{M}\p{N}'-]*)\s*[.!]?$/iu;
  const SAY = /^(?:never|don't|do not)\s+say\s/i;
  const VAGUE = /^(?:any|some|every|no)(?:thing|one|body)$|^(?:this|that|these|those|them|they|such|much|more|less|too|what|when|where|which|names?|words?)$/i;
  const NONE_OF = "^(?:no|never use|avoid|don't use|do not use)\\s+(?:any\\s+)?";
  const EMOJI = new RegExp(`${NONE_OF}emojis?${END}`, 'i');
  const BANG = new RegExp(`${NONE_OF}exclamation (?:marks?|points?)${END}`, 'i');

  // Same length as before, so that places in the text stay right
  const plain = (text) => String(text ?? '').replace(/[’‘ʼ]/g, "'").replace(/[\u2010\u2011]/g, '-');
  const BLANK = /[[\]{}<>…]|\.\.\./; // “Dear [name]”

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
    const count = WORDS.map((shape) => shape.exec(text)).find(Boolean)?.groups;
    if (count) return { kind: 'words', most: Number(count.n) - (count.below ? 1 : 0), per: (count.per || 'reply').toLowerCase() };
    const bare = BARE.exec(text)?.groups;
    if (bare?.the || (bare && SAY.test(text) && bare.word.length > 3 && !VAGUE.test(bare.word))) return { kind: 'never', words: [bare.word], any: false, maybe: false };
    for (const [kind, start] of [['never', NEVER], ['always', ALWAYS]]) {
      const begin = start.exec(text);
      const list = begin && quotes(text.slice(begin[0].length));
      if (!list) continue;
      if (list.words.some((w) => BLANK.test(w))) return null;
      if (kind === 'always' && list.joins.size > 1) return null; // “a” and “b” or “c” can be read in two ways
      // “Always say “guests”” can also mean: when you name them. Then a reply without it breaks nothing.
      return { kind, words: list.words, any: list.joins.has('or'), maybe: kind === 'always' && !!begin[1] };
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
    const beside = (char) => (isLetter(char) && !unspaced.test(char) ? `[${LETTER}]` : '');
    const one = (word) => {
      const before = beside(word[0]);
      const after = beside(word.at(-1));
      const safe = word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(/\s+/g, '\\s+');
      return `${before && `(?<!${before})`}${safe}${after && `(?!${after})`}`;
    };
    return new RegExp([...words].sort((a, b) => b.length - a.length).map(one).join('|'), 'giu');
  }

  const JOINS = /[-'.,_@/:&]/;

  /**
   * Whether a found place surely has the word itself, and not a part of something longer, such as “can” in “can't”,
   * “free” in “sugar-free” or “$5” in “$5.99”, or another word, such as “us” for “US”.
   */
  function surely(text, { from, to }, words) {
    const found = text.slice(from, to).replace(/\s+/g, ' ');
    const word = words.find((w) => w.replace(/\s+/g, ' ').toLowerCase() === found.toLowerCase());
    if (word && word !== word.toLowerCase() && word.replace(/\s+/g, ' ') !== found) return false;
    if (word === word?.toLowerCase() && found.length > 1 && found.length < 4 && found !== found.toLowerCase() && found === found.toUpperCase()) return false;
    const part = (edge, next, beyond) => (isLetter(edge) ? JOINS.test(next) && isLetter(beyond) : JOINS.test(edge) && isLetter(next));
    return !part(text[from], text[from - 1] ?? '', text[from - 2]) && !part(text[to - 1], text[to] ?? '', text[to + 1]);
  }

  /** The places that surely have one of the words, and whether there are others that only a person can judge */
  function look(text, words) {
    const all = places(text, anyOf(words));
    const spots = all.filter((spot) => surely(text, spot, words));
    return { spots, doubt: spots.length < all.length };
  }

  /**
   * Whether the text is in English. Most English text has some of these words. Words that are
   * common in another language too are left out, such as “is” (Dutch), “to” (Polish) and “are” (Romanian).
   * Rules are read in English, so in a reply in another language the words may be there as a translation.
   */
  const COMMON = /(?<![\p{L}\p{M}'-])(?:the|and|you|your|our|with|this|that|these|it|its|they|their|them|can|be|if|from|into|about|when|which|what|how|than|because|also|often|each|every|any)(?![\p{L}\p{M}'-])/giu;
  const isEnglish = (text) => places(text, COMMON).length * 20 >= countWords(text);

  /** `5! = 120` and `foo(bar!)` */
  const isCode = (text, { from, to }) => (/\d$/.test(text.slice(from - 1, from)) && /^\s*[=+*×÷]/.test(text.slice(to, to + 9)))
    || (text[to] === ')' && /[\p{L}\p{N}_]\([^()\s]*$/u.test(text.slice(Math.max(0, from - 60), from)));

  // “well-known” and “don't” are one word; a dash between spaces, a bullet or an emoji is none
  const countWords = (text) => text.split(/[\s—]+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const PARTS = { sentence: /(?<=[.!?…।॥؟۔](?:\[\d+\]|["”'»)\]])*)\s+|\n+/, paragraph: /\n\s*\n/ };
  // Where a part may end as well: after an emoji or a full stop without a space, and at the end of a line
  const SMALLER = { sentence: new RegExp(`${PARTS.sentence.source}|\\p{Extended_Pictographic}+|(?<=[.!?…])(?=\\p{Lu})`, 'u'), paragraph: /\n+/ };

  /** `ok` is null when only a person can tell. `spots` are the places in the reply that break the rule. */
  function check(rule, reply) {
    const r = read(rule);
    const text = plain(reply);
    const person = { ok: null, spots: [], say: '' };
    if (!r) return person;
    if (r.kind === 'words') {
      if (unspaced.test(text)) return person;
      const longest = (by) => (by ? text.split(by) : [text]).reduce((most, part) => Math.max(most, countWords(part)), 0);
      let most = longest(PARTS[r.per]);
      const ok = most <= r.most;
      if (!ok && SMALLER[r.per]) most = longest(SMALLER[r.per]);
      if (!ok && most <= r.most) return person;
      return { ok, spots: [], say: `${most} ${most === 1 ? 'word' : 'words'}${PARTS[r.per] ? ` in the longest ${r.per}` : ''}` };
    }
    if (r.kind === 'always') {
      const looks = r.words.map((w) => ({ w, ...look(text, [w]) }));
      const missing = looks.filter((l) => !l.spots.length && !l.doubt).map((l) => l.w);
      const there = looks.filter((l) => l.spots.length).length;
      const ok = r.any ? there > 0 : there === r.words.length;
      if (!ok && (r.maybe || !isEnglish(text) || (r.any ? missing.length < r.words.length : !missing.length))) return person;
      return { ok, spots: [], say: ok ? '' : `Missing: ${named(missing, r.any ? 'or' : 'and')}` };
    }
    let found;
    if (r.kind === 'emoji') found = { spots: places(text, new RegExp('\\p{RGI_Emoji}', 'gv')) };
    else if (r.kind === 'bang') {
      // Not the one of code, as in != and !important
      const all = places(text, /[!！]+(?=[\s"”')\]?？\p{Extended_Pictographic}]|$)/gu);
      const spots = all.filter((spot) => !isCode(text, spot));
      found = { spots, doubt: spots.length < all.length };
    } else found = look(text, r.words);
    if (!found.spots.length && found.doubt) return person;
    return { ok: !found.spots.length, spots: found.spots, say: '' };
  }

  globalThis.PromptProRules = { parse, format, how, check };
})();
