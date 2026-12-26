/**
 * PromptPro V4 Engine — Deterministic Code Validators
 *
 * Validates:
 *   1. TaskSpec schema & constraint sourceQuote grounding (exact substring)
 *   2. Placeholder restoration integrity (zero missing / duplicated / leftover)
 *   3. Constraint preservation (numbers, named entities/identifiers, negations)
 *   4. No invented numbers or named technologies absent from input + Context Blocks
 *   5. Output length within per-complexity cap (excluding protected payload size)
 *
 * Privacy rule: ValidationFailure messages report rule codes and counts ONLY —
 * never user prompt text or quoted content.
 */

import {
  TaskSpecSchema,
  type ComplexityLevel,
  type ContextBlock,
  type ProtectedPrompt,
  type TaskSpec,
  type ValidationFailure,
  type ValidationResult,
} from "./types.ts";
import { completeShortTokens, restoreProtected } from "./protect.ts";

// ── Per-Complexity Length Caps ───────────────────────────────────────────────

export const COMPLEXITY_LENGTH_CAPS: Record<
  ComplexityLevel,
  { baseFloorChars: number; proseMultiplier: number }
> = {
  trivial: { baseFloorChars: 300, proseMultiplier: 1.5 },
  standard: { baseFloorChars: 900, proseMultiplier: 2.0 },
  complex: { baseFloorChars: 2600, proseMultiplier: 2.5 },
};

export function computeMaxLengthChars(
  complexity: ComplexityLevel,
  originalInputLength: number,
  protectedBytes: number
): number {
  const cap = COMPLEXITY_LENGTH_CAPS[complexity];
  const proseLen = Math.max(0, originalInputLength - protectedBytes);
  return (
    protectedBytes +
    Math.max(cap.baseFloorChars, Math.round(proseLen * cap.proseMultiplier))
  );
}

// ── TaskSpec Validator ───────────────────────────────────────────────────────

export type TaskSpecValidation =
  | { ok: true; spec: TaskSpec }
  | { ok: false; failures: ValidationFailure[] };

export function validateTaskSpec(
  raw: unknown,
  originalInput: string,
  contextBlocks: ContextBlock[] = [],
  /** The prompt as the model saw it, with placeholders */
  protectedText: string = originalInput
): TaskSpecValidation {
  const parsed = TaskSpecSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failures: [
        {
          rule: "INVALID_TASK_SPEC",
          detail: `TaskSpec failed schema validation (${parsed.error.issues.length} issue(s))`,
          count: parsed.error.issues.length,
        },
      ],
    };
  }

  // The user wrote the context blocks too, and the model is told to follow them
  const context = contextBlocks.map((b) => b.content);
  const sources = [originalInput, protectedText, ...context].map((source) => ({
    source,
    normalized: normalizeForQuote(source),
  }));
  const sentences = [protectedText, ...context].flatMap((s) => s.split(/(?<=[.!?;])\s+|\n+/));
  const tokens = protectedText.match(/\[\[[^\]]*\]\]/g) ?? [];

  const grounded: TaskSpec["constraints"] = [];
  let invalidQuoteCount = 0;
  for (const c of parsed.data.constraints) {
    // "lines=3" describes a placeholder; it is not something the user asked for
    if (tokens.some((t) => t !== c.sourceQuote && t.includes(c.sourceQuote))) continue;
    const isQuote = sources.some(
      (s) => s.source.includes(c.sourceQuote) || isGroundedQuote(c.sourceQuote, s.normalized)
    );
    const sourceQuote = isQuote ? c.sourceQuote : findSentence(c.sourceQuote, sentences);
    if (sourceQuote) grounded.push({ text: c.text, sourceQuote });
    else invalidQuoteCount += 1;
  }

  // Drop a stray ungrounded constraint, but reject a spec that is mostly made up.
  if (invalidQuoteCount > 0 && invalidQuoteCount >= grounded.length) {
    return {
      ok: false,
      failures: [
        {
          rule: "INVALID_SOURCE_QUOTE",
          detail: `${invalidQuoteCount} constraint sourceQuote(s) not found as exact substring in input or context blocks`,
          count: invalidQuoteCount,
        },
      ],
    };
  }

  return { ok: true, spec: { ...parsed.data, constraints: grounded } };
}

/** Ignore differences a model introduces when copying: case, spacing, curly quotes. */
function normalizeForQuote(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isGroundedQuote(quote: string, normalizedInput: string): boolean {
  const q = normalizeForQuote(quote).replace(/^["']+|["'.,;:!?]+$/g, "");
  return q.length > 0 && normalizedInput.includes(q);
}

/** Words that carry meaning, without common endings: "emails" and "email" match */
function contentWords(text: string): Set<string> {
  const words = text.toLowerCase().match(/\p{N}[\p{N}.,]*(?<![.,])|[\p{L}\p{M}]{3,}/gu) ?? [];
  return new Set(
    words
      .filter((w) => !STOP_WORDS.has(w) && !/^(?:and|are|the|than|then|that|was|not)$/.test(w))
      .map((w) => w.replace(/(?:ing|ed|es|s)$/, ""))
  );
}

/**
 * The user's sentence behind a rule that the model noted in its own words. It must hold
 * every number of the note and most of its other words, so an invented rule finds none.
 */
function findSentence(note: string, sentences: string[]): string | null {
  const wanted = [...contentWords(note)];
  if (wanted.length < 2) return null;
  let best: string | null = null;
  let bestShare = 0.6;
  for (const sentence of sentences) {
    const present = contentWords(sentence);
    if (wanted.some((w) => /^\p{N}/u.test(w) && !present.has(w))) continue;
    const share = wanted.filter((w) => present.has(w)).length / wanted.length;
    if (share >= bestShare && (best === null || share > bestShare)) {
      best = sentence;
      bestShare = share;
    }
  }
  return best;
}

// ── Filler Detection ─────────────────────────────────────────────────────────

const FILLER_PATTERNS: readonly RegExp[] = [
  /\b(?:act as|you are) (?:an? |the )?(?:[\w-]+ ){0,3}(?:expert|professional|specialist|guru|genius|senior|world-class|master)\b/i,
  /\bthink step[- ]by[- ]step\b/i,
  /\btake a deep breath\b/i,
  // Our own wording rules for the rewrite, copied into it
  /\b(?:no|without|avoid|skip) (?:any )?(?:[\w-]+ )?(?:reasoning|apolog(?:y|ies)|filler|fluff|preambles?|pleasantries|greetings|politeness)\b/i,
];

/**
 * Only failures that never put wrong content in the user's prompt. They trigger a
 * repair, but a prompt that is merely wordy still beats showing an error.
 */
const LENGTH_TOLERANCE = 1.25;

export function isDeliverable(result: {
  ok: boolean;
  failures: ValidationFailure[];
  lengthChars: number;
  maxLengthChars: number;
}): boolean {
  if (result.ok) return true;
  return result.failures.every(
    (f) =>
      f.rule === "FILLER_ADDED" ||
      (f.rule === "LENGTH_CAP_EXCEEDED" &&
        result.lengthChars <= result.maxLengthChars * LENGTH_TOLERANCE)
  );
}

// ── Extractors for Fidelity & Hallucination Checks ───────────────────────────

/** Words that make a rule out of a constraint: "do not", "without", "only" */
const RULE_NEGATION =
  "\\b(?:not(?! only\\b)|no|never|cannot|[a-z]+n't|without|avoid(?:s|ing)?|exclud(?:e|es|ed|ing)|except|" +
  "omit(?:s|ted|ting)?|forbid(?:s|den)?|ban(?:s|ned)?|prohibit(?:s|ed)?|refrain|leave out|only|" +
  "exclusively|solely)\\b";

/** Other ways in which a rewrite can state the same rule */
const OUTPUT_NEGATION =
  `${RULE_NEGATION}|\\b(?:free (?:of|from)|nothing|none|neither|nor|skip(?:ping)?|leaving out|` +
  "exclusions?|instead of|rather than|strictly|exactly|just|limited to|unchanged|untouched|intact|" +
  "as[- ]is)\\b|-free\\b|\\bnon-";

/** "No more than 200 words" is a limit, and "under 200 words" says the same */
const UPPER_LIMIT_RULE =
  /\b(?:no|not|never)\s+(?:be\s+|go\s+)?(?:more|longer|larger|bigger|greater|higher|later|over|above|beyond)\b|\b(?:not|never|cannot|[a-z]+n't)\s+(?:to\s+)?(?:exceed|go over|surpass)\b/gi;
const LOWER_LIMIT_RULE =
  /\b(?:no|not|never)\s+(?:be\s+)?(?:less|fewer|shorter|smaller|lower|earlier|under|below)\b/gi;
const UPPER_LIMIT =
  /\b(?:under|below|at most|up to|max(?:imum)?|within|(?:fewer|less|shorter|smaller|lower|earlier) than|or (?:less|fewer|under)|limit(?:ed)?|cap(?:ped)?|(?:by|before) (?:the |\d|\w+day))\b|[<\u2264]/i;
const LOWER_LIMIT =
  /\b(?:at least|min(?:imum)?|(?:more|longer|larger|greater|higher|later) than|or more|over|above)\b|[>\u2265]/i;

const STOP_CAPITALIZED_WORDS = new Set([
  "I",
  "A",
  "An",
  "The",
  "This",
  "That",
  "These",
  "Those",
  "Please",
  "Ensure",
  "Must",
  "Should",
  "Do",
  "Don't",
  "Never",
  "Always",
  "Only",
  "Keep",
  "Make",
  "Use",
  "Write",
  "Create",
  "Build",
  "Explain",
  "Include",
  "Avoid",
  "Return",
  "Provide",
  "Output",
  "Format",
  "Context",
  "Task",
  "Constraints",
  "Constraint",
  "Requirements",
  "Requirement",
  "Scope",
  "Note",
  "Notes",
  "Example",
  "Examples",
  "If",
  "When",
  "Where",
  "For",
  "With",
  "Without",
  "From",
  "Into",
  "No",
  "Not",
  "All",
  "Any",
  "Each",
  "Every",
]);

const STOP_WORDS = new Set([...STOP_CAPITALIZED_WORDS].map((w) => w.toLowerCase()));

/** Curated dictionary of named technologies for invented-tech detection */
export const KNOWN_TECHNOLOGIES: readonly string[] = [
  "TypeScript",
  "JavaScript",
  "Python",
  "Rust",
  "Golang",
  "Java",
  "Kotlin",
  "Swift",
  "Ruby",
  "PHP",
  "C#",
  "C++",
  "Elixir",
  "Scala",
  "React",
  "Vue",
  "Angular",
  "Svelte",
  "Next.js",
  "Nuxt",
  "Remix",
  "Astro",
  "Django",
  "Flask",
  "FastAPI",
  "Express",
  "NestJS",
  "Fastify",
  "Spring Boot",
  "Laravel",
  "Rails",
  "Tailwind",
  "Bootstrap",
  "PostgreSQL",
  "Postgres",
  "MySQL",
  "SQLite",
  "MongoDB",
  "Redis",
  "DynamoDB",
  "Cassandra",
  "CockroachDB",
  "Elasticsearch",
  "OpenSearch",
  "Supabase",
  "Firebase",
  "Prisma",
  "Drizzle",
  "Sequelize",
  "TypeORM",
  "Mongoose",
  "GraphQL",
  "gRPC",
  "Kafka",
  "RabbitMQ",
  "Docker",
  "Kubernetes",
  "Terraform",
  "Ansible",
  "AWS",
  "GCP",
  "Azure",
  "Cloudflare",
  "Vercel",
  "Netlify",
  "Heroku",
  "Nginx",
  "Apache",
  "Node.js",
  "Deno",
  "Bun",
  "Vite",
  "Webpack",
  "esbuild",
  "Redux",
  "Zustand",
  "PyTorch",
  "TensorFlow",
  "LangChain",
  "Stripe",
  "Twilio",
  "Prometheus",
  "Grafana",
  "Datadog",
  "Sentry",
  "Jest",
  "Vitest",
  "Playwright",
  "Cypress",
  "pytest",
  "OAuth",
  "JWT",
  "SAML",
  "WebSocket",
  "WebSockets",
  "OpenAPI",
  "Swagger",
  "SQL",
  "NoSQL",
  "HTML",
  "CSS",
  "SASS",
  "SCSS",
  "YAML",
  "TOML",
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTechRegex(tech: string): RegExp {
  const esc = escapeRegex(tech);
  // Handle technologies ending or containing non-word chars (C++, C#, Next.js, Node.js)
  const left = /^[a-zA-Z0-9_]/.test(tech) ? "(?<![a-zA-Z0-9_])" : "(?<![a-zA-Z0-9_])";
  const right = /[a-zA-Z0-9_]$/.test(tech) ? "(?![a-zA-Z0-9_])" : "(?![a-zA-Z0-9_+#])";
  return new RegExp(`${left}${esc}${right}`, "i");
}

const TECH_PATTERNS = KNOWN_TECHNOLOGIES.map((name) => ({
  key: name.toLowerCase(),
  name,
  regex: buildTechRegex(name),
}));

/** Technologies whose names are also everyday words */
const EVERYDAY_WORDS = new Set([
  "angular", "apache", "astro", "bootstrap", "bun", "cypress", "drizzle", "elixir",
  "express", "flask", "java", "jest", "mongoose", "python", "rails", "react", "remix",
  "ruby", "rust", "sass", "sentry", "stripe", "swagger", "swift",
]);

/** A word next to the name that makes it a technology: "react component", "in rust code" */
const TECH_NEIGHBOUR =
  "(?:api|apps?|applications?|backend|code|codebase|compiler|components?|crates?|developers?|" +
  "endpoints?|engineers?|frameworks?|frontend|functions?|gems?|hooks?|js|language|librar(?:y|ies)|" +
  "middleware|modules?|native|packages?|programs?|programming|projects?|routers?|scripts?|" +
  "server|services?|syntax|tests?)";

function namesEverydayTech(text: string, name: string): boolean {
  const word = `(?<![a-zA-Z0-9_])${name}(?![a-zA-Z0-9_])`;
  if (new RegExp(`${word}[ -]${TECH_NEIGHBOUR}\\b|\\b${TECH_NEIGHBOUR}[ -]${word}`, "i").test(text)) {
    return true;
  }
  // Capitalized in the middle of a sentence: "build it with React"
  for (const match of text.matchAll(new RegExp(word, "g"))) {
    if (!isSentenceStart(text, match.index)) return true;
  }
  return false;
}

interface Quantity {
  value: string;
  /** Null when there is none, or when it could mean several things (5m) */
  unit: string | null;
}

/** One spelling per unit. Units of one letter count only when attached: "5s", not "5 s". */
const UNITS: Record<string, string | null> = {
  ms: "ms", msec: "ms", millisecond: "ms", milliseconds: "ms",
  s: "s", sec: "s", secs: "s", second: "s", seconds: "s",
  min: "min", mins: "min", minute: "min", minutes: "min",
  h: "h", hr: "h", hrs: "h", hour: "h", hours: "h",
  m: null, k: null, x: "x", "%": "%", percent: "%",
  px: "px", pixel: "px", pixels: "px", em: "em", rem: "rem", vh: "vh", vw: "vw", fps: "fps",
  kb: "kb", mb: "mb", gb: "gb", tb: "tb",
  mm: "mm", cm: "cm", km: "km", mg: "mg", g: "g", kg: "kg",
};

/** Numbers with their unit: "1,000" → 1000, "200ms" and "200 ms" → 200 ms, "10k" → 10000 */
function extractNumbers(text: string): Quantity[] {
  const found: Quantity[] = [];
  const pattern =
    /(?<![a-zA-Z0-9_])(\d[\d,]*(?:\.\d+)?)([ \t\u00A0-]?)([a-zA-Z%]+)?(?![a-zA-Z0-9_])/g;
  for (const [, digits, gap, word] of text.matchAll(pattern)) {
    let value = digits.replace(/,/g, "");
    const suffix = word?.toLowerCase() ?? "";
    const known = Object.hasOwn(UNITS, suffix) && (!gap || suffix.length > 1);
    if (suffix && !gap && !known) continue; // "1st", "3D"

    if (suffix === "k" && !gap) value = String(Number(value) * 1000);
    // "1990s" is the same decade as "90s"
    if (suffix === "s" && !gap && /^(?:19|20)\d0$/.test(value)) value = value.slice(2);
    found.push({ value, unit: known ? UNITS[suffix] : null });
  }
  return found;
}

const SMALL_NUMBERS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
  "nineteen",
];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const NUMBER_WORD = `(?:${[...SMALL_NUMBERS, ...TENS, "dozen", "hundred", "thousand"].join("|")})`;
const NUMBER_WORDS = new RegExp(`\\b${NUMBER_WORD}(?:(?:[ -]|\\s+and\\s+)${NUMBER_WORD})*\\b`, "gi");

/** "three" → 3, "twenty-five" → 25, "two hundred" → 200, "a dozen" → 12 */
function extractNumberWords(text: string): Quantity[] {
  const found: Quantity[] = [];
  const add = (n: number) => found.push({ value: String(n), unit: null });
  for (const [run] of text.matchAll(NUMBER_WORDS)) {
    let total = 0;
    let group = 0;
    let last = Infinity; // "one two" is two numbers, "twenty two" is one
    for (const word of run.toLowerCase().split(/[\s-]+/)) {
      if (word === "and") continue;
      const small = SMALL_NUMBERS.indexOf(word);
      const n = small >= 0 ? small : TENS.includes(word) ? (TENS.indexOf(word) + 2) * 10 : 0;
      if (word === "hundred" || word === "dozen") {
        group = (group || 1) * (word === "dozen" ? 12 : 100);
        last = 100;
      } else if (word === "thousand") {
        total += (group || 1) * 1000;
        group = 0;
        last = 1000;
      } else {
        if (last !== Infinity && !(last >= 100 || (last >= 20 && n < 10 && n > 0))) {
          add(total + group);
          total = 0;
          group = 0;
        }
        group += n;
        last = n;
      }
    }
    add(total + group);
  }
  return found;
}

/** A missing unit is not a contradiction, but 200 ms and 200 s are different things. */
function hasQuantity(list: Quantity[], wanted: Quantity): boolean {
  return list.some(
    (q) => q.value === wanted.value && (!q.unit || !wanted.unit || q.unit === wanted.unit)
  );
}

const LIST_NUMBER = /^[\s>#*_]*(\d{1,2})[.):]\**\s+|^\s*#{1,6}\s+\**(\d{1,2})\s/gm;
const LABELLED_NUMBER =
  /\b(step|phase|part|section|stage|option|task|question|point|item|chapter|example|variant|variation|version|round|day|week)s?\s+(\d{1,2})(?:\s*(-|\u2013|to|and|&|,)\s*(\d{1,2}))?(?![\d.,]*\d|\s?%)\b/gi;

/**
 * Extract numbers from prose output, leaving out numbers that only give an order: list
 * and heading numbers, and "Step 2" when there is also a step 1. "Phase 3 trial" alone
 * is a claim, not an order.
 */
function extractProseNumbers(outputWithoutPlaceholders: string): Quantity[] {
  const listed = new Set<number>();
  const text = outputWithoutPlaceholders.replace(LIST_NUMBER, (_m, a, b) => {
    listed.add(Number(a ?? b));
    return " ";
  });

  const labelled = new Map<string, Set<number>>();
  for (const [, label, first, joiner, second] of text.matchAll(LABELLED_NUMBER)) {
    const key = label.toLowerCase();
    const seen = labelled.get(key) ?? new Set(listed);
    seen.add(Number(first));
    if (second) {
      const isRange = /^(-|\u2013|to)$/i.test(joiner);
      for (let n = isRange ? Number(first) : Number(second); n <= Number(second); n++) seen.add(n);
    }
    labelled.set(key, seen);
  }

  const isOrder = (label: string, n: number) => {
    const seen = labelled.get(label.toLowerCase());
    for (let i = 1; i <= n; i++) if (!seen?.has(i)) return false;
    return true;
  };
  return extractNumbers(
    text.replace(LABELLED_NUMBER, (match, label, first, _joiner, second) =>
      isOrder(label, Number(second ?? first)) && isOrder(label, Number(first)) ? " " : match
    )
  );
}

/**
 * Strip placeholder tokens from text so metadata inside tokens (like `lines=12`
 * or `PP_1`) is never mistaken for invented numbers or technologies.
 */
function stripPlaceholders(text: string, prefix: string): string {
  const esc = escapeRegex(prefix);
  return text.replace(new RegExp(`\\[\\[${esc}\\d+\\s*\\|[^\\]]*\\]\\]`, "g"), " ");
}

/** True when only spaces, quotes or list marks stand between `index` and a sentence start. */
function isSentenceStart(text: string, index: number): boolean {
  return /(?:^|[.!?:\n])[\s"'\u201C\u2018(*_#>\u2022-]*$/.test(text.slice(0, index));
}

/**
 * Proper nouns and acronyms in the user's own words. An ordinary capitalized word at the
 * start of a sentence says nothing, but "iOS"-like shapes such as TypeScript or HTML do.
 */
function extractConstraintNames(quote: string): string[] {
  const names = new Set<string>();
  for (const match of quote.matchAll(/\b[A-Z][a-zA-Z0-9_+#.-]{1,}\b/g)) {
    const name = match[0].replace(/[.,;:!?]+$/, "");
    if (name.length < 2 || STOP_WORDS.has(name.toLowerCase())) continue;
    const plainWord = /^[A-Z][a-z]+$/.test(name);
    if (plainWord && isSentenceStart(quote, match.index)) continue;
    names.add(name);
  }
  return Array.from(names);
}

/** Words that say nothing about what a rule forbids */
const GENERIC_RULE_WORDS = new Set(
  (
    "the and any all are was were been being has have had does did can could should would must may " +
    "will shall for from with into onto about your you our their its his her this that these those " +
    "there them they use uses used using include includes included including add adds adding mention " +
    "mentions mentioning write writing make makes making contain contains containing put give " +
    "provide allow allowed permitted want wants need needs please anything something everything " +
    "ever also but than then when where which while such other"
  ).split(" ")
);

function ruleKeywords(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const negation = new RegExp(`^(?:${OUTPUT_NEGATION})$`, "i");
  return words
    .filter((w) => w.length > 2 && !GENERIC_RULE_WORDS.has(w) && !negation.test(w))
    .map((w) => {
      const stem = w.replace(/(?:ies|es|s|ing|ed|ly|y|e)$/, "");
      return stem.length >= 3 ? stem : w;
    });
}

function shareKeyword(a: string[], b: string[]): boolean {
  return a.some((x) =>
    b.some((y) => {
      const [short, long] = x.length < y.length ? [x, y] : [y, x];
      return short === long || (short.length >= 4 && long.startsWith(short));
    })
  );
}

interface NegatedClause {
  words: string[];
  /** False for words like "just", which prove a rule only when they are about its subject */
  negative: boolean;
}

/** What each negative word in the output is about, as key words. */
function extractNegatedClauses(text: string): NegatedClause[] {
  const clauses: NegatedClause[] = [];
  for (const sentence of text.replace(/\u2019/g, "'").split(/[.!?](?=\s|$)|[;\n]/)) {
    const matches = [...sentence.matchAll(new RegExp(OUTPUT_NEGATION, "gi"))];
    matches.forEach((match, i) => {
      const after = sentence.slice(match.index + match[0].length, matches[i + 1]?.index);
      // "Chains are not allowed": only the part of the sentence that belongs to the word
      const before = sentence
        .slice(i > 0 ? matches[i - 1].index + matches[i - 1][0].length : 0, match.index)
        .split(/,|\b(?:but|and)\b/i)
        .pop();
      clauses.push({
        words: [...ruleKeywords(after), ...ruleKeywords(before ?? "")],
        negative: !/^(?:strictly|exactly|just|limited to)$/i.test(match[0]),
      });
    });
  }
  return clauses;
}

/** The user's "do not" rules, each as the key words of what it forbids. */
function extractNegatedRules(text: string): string[][] {
  const rules: string[][] = [];
  for (const sentence of text.replace(/\u2019/g, "'").split(/[.!?](?=\s|$)|[;\n]/)) {
    const matches = [...sentence.matchAll(new RegExp(RULE_NEGATION, "gi"))];
    matches.forEach((match, i) => {
      const after = sentence.slice(match.index + match[0].length, matches[i + 1]?.index);
      // In "no emojis in the title" the rule is about emojis
      const object = ruleKeywords(after.split(/\b(?:in|on|at|for|to|of|from|with|when|if)\b/i)[0]);
      const words = object.length > 0 ? object : ruleKeywords(after);
      rules.push(words.length > 0 ? words : ruleKeywords(sentence));
    });
  }
  return rules;
}

/** Repeats a heading such as "Avoid:" in front of every list item below it. */
function applyNegativeHeadings(text: string): string {
  const negation = new RegExp(RULE_NEGATION, "i");
  let heading = false;
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (/^\s*(?:[-*\u2022]|\d{1,2}[.)])\s/.test(line)) return heading ? `avoid ${line}` : line;
      if (line.trim()) {
        const isHeading = /^\s*#|:[\s*_]*$/.test(line);
        heading = isHeading && (negation.test(line) || /\bexclusions?\b/i.test(line));
      }
      return line;
    })
    .join("\n");
}

/** Number of negative rules in `ruleTexts` that `output` no longer states. */
function countDroppedNegations(ruleTexts: string[], output: string): number {
  let dropped = 0;
  const rules = new Map<string, string[]>();
  for (const ruleText of ruleTexts) {
    const text = ruleText.replace(/\u2019/g, "'");
    if (text.match(UPPER_LIMIT_RULE) && !(output.match(UPPER_LIMIT_RULE) || UPPER_LIMIT.test(output))) {
      dropped += 1;
    }
    if (text.match(LOWER_LIMIT_RULE) && !(output.match(LOWER_LIMIT_RULE) || LOWER_LIMIT.test(output))) {
      dropped += 1;
    }
    const withoutLimits = text.replace(UPPER_LIMIT_RULE, " ").replace(LOWER_LIMIT_RULE, " ");
    for (const rule of extractNegatedRules(withoutLimits)) rules.set(rule.join(" "), rule);
  }
  if (rules.size === 0) return dropped;

  const clauses = extractNegatedClauses(
    applyNegativeHeadings(output.replace(UPPER_LIMIT_RULE, " ").replace(LOWER_LIMIT_RULE, " "))
  );
  const matched = new Set<NegatedClause>();
  let unmatched = 0;
  for (const rule of rules.values()) {
    const hits = clauses.filter((c) => shareKeyword(rule, c.words));
    hits.forEach((c) => matched.add(c));
    // A rule without words of its own ("do not add anything") accepts any negative clause
    if (hits.length === 0 && (rule.length > 0 || clauses.length === 0)) unmatched += 1;
  }
  // "No jargon" may have become "free of buzzwords", so a clause of its own is enough
  const spare = clauses.filter((c) => c.negative && !matched.has(c)).length;
  return dropped + Math.max(0, unmatched - spare);
}

/** `strict` leaves out names that are probably used as ordinary words. */
function extractMatchedTechnologies(text: string, strict = false): Set<string> {
  const found = new Set<string>();
  for (const { key, name, regex } of TECH_PATTERNS) {
    if (!regex.test(text)) continue;
    if (strict && EVERYDAY_WORDS.has(key) && !namesEverydayTech(text, name)) continue;
    found.add(key);
  }
  return found;
}

// ── Main Output Validator ────────────────────────────────────────────────────

export interface ValidateOutputParams {
  /** Raw compiled output from the LLM (before restoration) */
  compiledOutput: string;
  /** Protected input metadata from protectPrompt() */
  protectedPrompt: ProtectedPrompt;
  /** Original raw user prompt (unprotected) */
  originalInput: string;
  /** Optional user Context Blocks (treated as allowed sources for numbers/tech) */
  contextBlocks?: ContextBlock[];
  /** Validated TaskSpec */
  taskSpec: TaskSpec;
  /** Persona wording is allowed when the user picked the role strategy */
  allowPersona?: boolean;
  /** Optional extra must-keep constraint strings (used by evals) */
  extraConstraints?: string[];
}

export interface ValidateOutputResult extends ValidationResult {
  restoredOutput: string;
}

export function validateOutput(
  params: ValidateOutputParams
): ValidateOutputResult {
  const {
    protectedPrompt,
    originalInput,
    contextBlocks = [],
    taskSpec,
    extraConstraints = [],
  } = params;

  const compiledOutput = completeShortTokens(params.compiledOutput ?? "", protectedPrompt);
  const failures: ValidationFailure[] = [];

  if (!compiledOutput || compiledOutput.trim().length === 0) {
    return {
      ok: false,
      restoredOutput: "",
      failures: [{ rule: "EMPTY_OUTPUT", detail: "Compiled output is empty" }],
      lengthChars: 0,
      maxLengthChars: computeMaxLengthChars(
        taskSpec.complexity,
        originalInput.length,
        protectedPrompt.entries.reduce((s, e) => s + e.original.length, 0)
      ),
    };
  }

  // 1. Placeholder restoration check (must restore all, no duplicates, no leftovers)
  const restore = restoreProtected(compiledOutput, protectedPrompt);
  if (restore.missingTokens.length > 0) {
    failures.push({
      rule: "PLACEHOLDER_UNRESTORED",
      detail: `${restore.missingTokens.length} placeholder(s) missing from compiled output`,
      count: restore.missingTokens.length,
    });
  }
  if (restore.duplicatedTokens.length > 0) {
    failures.push({
      rule: "PLACEHOLDER_DUPLICATED",
      detail: `${restore.duplicatedTokens.length} placeholder(s) duplicated in compiled output`,
      count: restore.duplicatedTokens.length,
    });
  }
  if (restore.leftoverTokens.length > 0) {
    failures.push({
      rule: "PLACEHOLDER_LEFTOVER",
      detail: `${restore.leftoverTokens.length} unknown leftover placeholder token(s) found`,
      count: restore.leftoverTokens.length,
    });
  }

  // Build allowed source corpus = original input + context blocks
  const allowedCorpus = [
    originalInput,
    ...contextBlocks.map((b) => `${b.title}\n${b.content}`),
  ].join("\n\n");

  const restoredLower = restore.restoredText.toLowerCase();
  const outputProse = stripPlaceholders(compiledOutput, protectedPrompt.prefix);

  // 2. Constraint preservation: numbers, names, negations
  // Placeholders are checked above; what is written inside a token is not a constraint
  const constraints = taskSpec.constraints.map((c) => ({
    text: stripPlaceholders(c.text, protectedPrompt.prefix),
    sourceQuote: stripPlaceholders(c.sourceQuote, protectedPrompt.prefix),
  }));
  const constraintTexts = [
    ...constraints.map((c) => c.text),
    ...constraints.map((c) => c.sourceQuote),
    ...extraConstraints,
  ];
  // The analyzer writes `text` itself, so only the user's words can name something
  const userWords = [...constraints.map((c) => c.sourceQuote), ...extraConstraints];

  const missingNumbers = new Set<string>();
  const missingNames = new Set<string>();
  const outputNums = [
    ...extractNumbers(restore.restoredText),
    ...extractNumberWords(restore.restoredText),
  ];

  for (const cText of constraintTexts) {
    for (const num of extractNumbers(cText)) {
      if (!hasQuantity(outputNums, num)) {
        missingNumbers.add(num.value);
      }
    }
  }

  for (const words of userWords) {
    for (const name of extractConstraintNames(words)) {
      if (!restoredLower.includes(name.toLowerCase())) {
        missingNames.add(name);
      }
    }
  }

  if (missingNumbers.size > 0) {
    failures.push({
      rule: "CONSTRAINT_NUMBER_DROPPED",
      detail: `${missingNumbers.size} numeric constraint value(s) missing from output`,
      count: missingNumbers.size,
    });
  }
  if (missingNames.size > 0) {
    failures.push({
      rule: "CONSTRAINT_NAME_DROPPED",
      detail: `${missingNames.size} named constraint term(s) missing from output`,
      count: missingNames.size,
    });
  }
  // Here a placeholder counts as a word: "do not say [quoted text]" is about that text
  const nameTokens = (text: string) =>
    protectedPrompt.entries.reduce((t, e) => t.split(e.token).join(` pptoken${e.id}z `), text);
  const droppedNegationCount = countDroppedNegations(
    [...taskSpec.constraints.map((c) => nameTokens(c.sourceQuote)), ...extraConstraints],
    stripPlaceholders(nameTokens(compiledOutput), protectedPrompt.prefix)
  );
  if (droppedNegationCount > 0) {
    failures.push({
      rule: "CONSTRAINT_NEGATION_DROPPED",
      detail: `${droppedNegationCount} negated constraint(s) missing from output`,
      count: droppedNegationCount,
    });
  }

  // 3. No invented numbers or named technologies absent from input or Context Blocks
  const allowedNumbers = [...extractNumbers(allowedCorpus), ...extractNumberWords(allowedCorpus)];
  const inventedNumbers = new Set<string>();
  for (const num of extractProseNumbers(outputProse)) {
    if (!hasQuantity(allowedNumbers, num)) {
      inventedNumbers.add(num.value);
    }
  }
  if (inventedNumbers.size > 0) {
    failures.push({
      rule: "INVENTED_NUMBER",
      detail: `${inventedNumbers.size} number(s) in output absent from input and context blocks`,
      count: inventedNumbers.size,
    });
  }

  const allowedTech = extractMatchedTechnologies(allowedCorpus);
  const outputTech = extractMatchedTechnologies(outputProse, true);
  let inventedTechCount = 0;
  for (const tech of outputTech) {
    if (!allowedTech.has(tech)) {
      inventedTechCount += 1;
    }
  }
  if (inventedTechCount > 0) {
    failures.push({
      rule: "INVENTED_TECHNOLOGY",
      detail: `${inventedTechCount} named technology/framework term(s) absent from input and context blocks`,
      count: inventedTechCount,
    });
  }

  // 4. Length cap check per complexity (accounting for protected payload bytes)
  const protectedBytes = protectedPrompt.entries.reduce(
    (sum, e) => sum + e.original.length,
    0
  );
  const maxLengthChars = computeMaxLengthChars(
    taskSpec.complexity,
    originalInput.length,
    protectedBytes
  );
  const lengthChars = restore.restoredText.length;

  if (lengthChars > maxLengthChars) {
    failures.push({
      rule: "LENGTH_CAP_EXCEEDED",
      detail: `Output length ${lengthChars} exceeds ${taskSpec.complexity} cap ${maxLengthChars}`,
      count: lengthChars - maxLengthChars,
    });
  }

  // 5. Filler the user did not write
  const addedFiller = FILLER_PATTERNS.filter(
    (p, i) =>
      !(i === 0 && params.allowPersona) &&
      p.test(outputProse) &&
      !p.test(allowedCorpus)
  ).length;
  if (addedFiller > 0) {
    failures.push({
      rule: "FILLER_ADDED",
      detail: `${addedFiller} filler phrase(s) added (persona or generic reasoning instruction)`,
      count: addedFiller,
    });
  }

  return {
    ok: failures.length === 0,
    restoredOutput: restore.restoredText,
    failures,
    lengthChars,
    maxLengthChars,
  };
}

// ── Unchanged rewrites ───────────────────────────────────────────────────────

/** Words, or single characters in scripts that do not put spaces between words */
const WORDS =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]|[\p{L}\p{M}\p{N}]+/gu;

/**
 * True when the rewrite is the user's prompt with at most a few words different, so
 * there is nothing to charge for. The same words laid out over more lines do count
 * as a change.
 */
export function isUnchangedRewrite(original: string, rewritten: string): boolean {
  const lines = (text: string) => text.split("\n").filter((line) => line.trim()).length;
  if (lines(rewritten) >= lines(original) + 2) return false;

  const before = original.toLowerCase().match(WORDS) ?? [];
  const after = rewritten.toLowerCase().match(WORDS) ?? [];
  const counts = new Map<string, number>();
  for (const word of before) counts.set(word, (counts.get(word) ?? 0) + 1);
  let kept = 0;
  for (const word of after) {
    const left = counts.get(word) ?? 0;
    if (left > 0) {
      counts.set(word, left - 1);
      kept += 1;
    }
  }
  const changed = Math.max(before.length, after.length) - kept;
  return changed <= Math.min(3, Math.max(1, Math.floor(before.length * 0.1)));
}
