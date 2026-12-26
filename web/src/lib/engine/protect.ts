/**
 * PromptPro V4 Engine — Protect & Restore
 *
 * Replaces code blocks, pasted structured data, inline code, URLs, and quoted
 * strings with descriptive placeholders so the optimizer preserves fidelity
 * (type, language/format, line count) and restores every span byte-for-byte.
 *
 * Pure module: no I/O, deterministic given the input.
 */

import type {
  PlaceholderEntry,
  PlaceholderType,
  ProtectedPrompt,
  RestoreResult,
} from "./types.ts";

const BASE_PREFIX = "PP_";

function choosePrefix(input: string): string {
  let prefix = BASE_PREFIX;
  let attempt = 0;
  while (input.includes(`[[${prefix}`)) {
    attempt += 1;
    prefix = `PP${attempt}_`;
  }
  return prefix;
}

function countLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

function sanitizeMeta(value: string): string {
  return value.replace(/[^a-zA-Z0-9_+#.-]/g, "").slice(0, 24);
}

function buildDescription(
  type: PlaceholderType,
  lineCount: number,
  extra?: { language?: string; format?: string }
): string {
  const parts: string[] = [type];
  if (extra?.language) {
    const lang = sanitizeMeta(extra.language);
    if (lang) parts.push(`lang=${lang}`);
  }
  if (extra?.format) {
    const fmt = sanitizeMeta(extra.format);
    if (fmt) parts.push(`format=${fmt}`);
  }
  parts.push(`lines=${lineCount}`);
  return parts.join(" | ");
}

function makeToken(prefix: string, id: number, description: string): string {
  return `[[${prefix}${id} | ${description}]]`;
}

/**
 * Check if a range overlaps any already-protected token span in `text`
 * by splitting on existing placeholder tokens and only transforming gaps.
 */
function replaceOutsideTokens(
  input: string,
  prefix: string,
  transform: (segment: string) => string
): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tokenSplitter = new RegExp(`(\\[\\[${escaped}\\d+\\s*\\|[^\\]]*\\]\\])`, "g");
  const parts = input.split(tokenSplitter);
  for (let i = 0; i < parts.length; i++) {
    // Even indices are unprotected gaps; odd indices are existing placeholder tokens
    if (i % 2 === 0 && parts[i].length > 0) {
      parts[i] = transform(parts[i]);
    }
  }
  return parts.join("");
}

/**
 * Detect multi-line JSON objects/arrays that parse cleanly and return them as
 * pasted_data placeholders.
 */
function extractJsonBlocks(
  segment: string,
  register: (original: string, type: PlaceholderType, extra?: { format?: string }) => string
): string {
  let out = "";
  let i = 0;

  while (i < segment.length) {
    const ch = segment[i];
    if (ch !== "{" && ch !== "[") {
      out += ch;
      i += 1;
      continue;
    }

    const open = ch;
    const close = open === "{" ? "}" : "]";
    let depth = 0;
    let inStr = false;
    let escaped = false;
    let end = -1;

    for (let j = i; j < segment.length; j++) {
      const c = segment[j];
      if (inStr) {
        if (escaped) {
          escaped = false;
        } else if (c === "\\") {
          escaped = true;
        } else if (c === '"') {
          inStr = false;
        }
        continue;
      }
      if (c === '"') {
        inStr = true;
      } else if (c === open) {
        depth += 1;
      } else if (c === close) {
        depth -= 1;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }

    if (end !== -1) {
      const candidate = segment.slice(i, end + 1);
      const lines = countLines(candidate);
      const isSubstantial = lines >= 2 || candidate.length >= 40;
      if (isSubstantial) {
        try {
          const parsed: unknown = JSON.parse(candidate);
          if (parsed !== null && typeof parsed === "object") {
            out += register(candidate, "pasted_data", { format: "json" });
            i = end + 1;
            continue;
          }
        } catch {
          // Not valid JSON; keep scanning
        }
      }
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Detect multi-line CSV/TSV blocks (3+ consecutive lines with consistent >=2 delimiters).
 */
function extractTabularBlocks(
  segment: string,
  register: (original: string, type: PlaceholderType, extra?: { format?: string }) => string
): string {
  const lineRegex = /[^\r\n]*(?:\r\n|\r|\n|$)/g;
  const rawLines = segment.match(lineRegex) ?? [];
  // Remove trailing empty match produced by `$`
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }

  const out: string[] = [];
  let idx = 0;

  while (idx < rawLines.length) {
    const lineContent = rawLines[idx].replace(/[\r\n]+$/, "");
    const delimiter = detectTabularDelimiter(lineContent);
    if (!delimiter) {
      out.push(rawLines[idx]);
      idx += 1;
      continue;
    }

    const expectedCount = countChar(lineContent, delimiter);
    let end = idx + 1;
    while (end < rawLines.length) {
      const nextContent = rawLines[end].replace(/[\r\n]+$/, "");
      if (nextContent.trim().length === 0) break;
      if (countChar(nextContent, delimiter) !== expectedCount) break;
      end += 1;
    }

    if (end - idx >= 3) {
      const joined = rawLines.slice(idx, end).join("");
      const trailingNlMatch = joined.match(/(\r\n|\r|\n)$/);
      const trailingNl = trailingNlMatch ? trailingNlMatch[1] : "";
      const body = trailingNl ? joined.slice(0, -trailingNl.length) : joined;
      const fmt = delimiter === "\t" ? "tsv" : "csv";
      out.push(register(body, "pasted_data", { format: fmt }) + trailingNl);
      idx = end;
    } else {
      out.push(rawLines[idx]);
      idx += 1;
    }
  }

  return out.join("");
}

function countChar(s: string, ch: string): number {
  let count = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ch) count += 1;
  }
  return count;
}

function detectTabularDelimiter(line: string): "," | "\t" | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length < 3) return null;
  const tabCount = countChar(trimmed, "\t");
  if (tabCount >= 2) return "\t";
  const commaCount = countChar(trimmed, ",");
  // Avoid natural prose sentences with multiple commas by rejecting lines ending in period/question
  if (
    commaCount >= 2 &&
    !/[.!?]$/.test(trimmed) &&
    !trimmed.includes(" ")
  ) {
    return ",";
  }
  // Allow simple CSV headers/rows with short cells (e.g., "Name, Age, City")
  if (commaCount >= 2 && !/[.!?]$/.test(trimmed)) {
    const cells = trimmed.split(",").map((c) => c.trim());
    if (cells.every((c) => c.length > 0 && c.split(/\s+/).length <= 3)) {
      return ",";
    }
  }
  return null;
}

/** Longer than any normal quotation: probably two unrelated quote characters */
const MAX_QUOTE_CHARS = 2000;

/**
 * Protect code blocks, pasted structured data, inline code, URLs, and quoted
 * strings inside `input`.
 */
export function protectPrompt(input: string): ProtectedPrompt {
  const prefix = choosePrefix(input);
  const entries: PlaceholderEntry[] = [];

  const register = (
    original: string,
    type: PlaceholderType,
    extra?: { language?: string; format?: string }
  ): string => {
    const id = entries.length + 1;
    const lineCount = countLines(original);
    const description = buildDescription(type, lineCount, extra);
    const token = makeToken(prefix, id, description);
    entries.push({
      token,
      id,
      type,
      ...(extra?.language ? { language: sanitizeMeta(extra.language) } : {}),
      ...(extra?.format ? { format: sanitizeMeta(extra.format) } : {}),
      lineCount,
      charCount: original.length,
      description,
      original,
    });
    return token;
  };

  let text = input;

  // 1. Fenced code blocks (backticks or tildes, 3+ chars, optional 0-3 space indent on closing fence)
  text = replaceOutsideTokens(text, prefix, (seg) =>
    seg.replace(
      /(^|\r?\n)([ \t]{0,3}(`{3,}|~{3,}))([^\r\n]*)\r?\n([\s\S]*?)\r?\n[ \t]{0,3}\3[ \t]*(?=\r?\n|$)/g,
      (match, leading, _indentedFence, _fence, info) => {
        const hasLeading = leading.length > 0;
        const block = hasLeading ? match.slice(leading.length) : match;
        const lang = String(info || "").trim().split(/\s+/)[0] || "plain";
        return leading + register(block, "code_block", { language: lang });
      }
    )
  );

  // 2a. Multi-line JSON pasted data
  text = replaceOutsideTokens(text, prefix, (seg) =>
    extractJsonBlocks(seg, register)
  );

  // 2b. Multi-line stack traces (header or Error line + 2+ `at ...` frames)
  text = replaceOutsideTokens(text, prefix, (seg) =>
    seg.replace(
      /(?:^|\r?\n)(?:[\w.$]+Error:[^\r\n]*\r?\n)?(?:[ \t]+at [^\r\n]+(?:\r?\n|$)){2,}/g,
      (match) => {
        const leadingNl = match.startsWith("\r\n")
          ? "\r\n"
          : match.startsWith("\n")
            ? "\n"
            : "";
        const trailingNlMatch = match.match(/(\r\n|\r|\n)$/);
        const trailingNl = trailingNlMatch ? trailingNlMatch[1] : "";
        const body = match.slice(
          leadingNl.length,
          trailingNl ? match.length - trailingNl.length : match.length
        );
        return (
          leadingNl +
          register(body, "pasted_data", { format: "stacktrace" }) +
          trailingNl
        );
      }
    )
  );

  // 2c. Multi-line CSV/TSV pasted data
  text = replaceOutsideTokens(text, prefix, (seg) =>
    extractTabularBlocks(seg, register)
  );

  // 3. Inline code (single-line backticks)
  text = replaceOutsideTokens(text, prefix, (seg) =>
    seg.replace(/`([^`\r\n]+)`/g, (match) => register(match, "inline_code"))
  );

  // 4. URLs (preserve balanced parentheses like Wikipedia links; strip trailing punctuation)
  text = replaceOutsideTokens(text, prefix, (seg) =>
    seg.replace(/\b(?:https?:\/\/|www\.)[^\s<>]+/gi, (rawUrl) => {
      let url = rawUrl;
      let trailing = "";
      while (url.length > 0) {
        const last = url[url.length - 1];
        if (/[.,;:!?'"\]]/.test(last)) {
          trailing = last + trailing;
          url = url.slice(0, -1);
          continue;
        }
        if (last === ")") {
          const opens = countChar(url, "(");
          const closes = countChar(url, ")");
          if (closes > opens) {
            trailing = last + trailing;
            url = url.slice(0, -1);
            continue;
          }
        }
        break;
      }
      if (!url) return rawUrl;
      return register(url, "url") + trailing;
    })
  );

  // 5a. Double-quoted strings (skip empty ""). A quote opens only where a quotation can
  // start, so inch marks (6" pipe) never pair up. This runs on the whole text: a quotation
  // that holds a token is left alone, but its closing quote must not open the next one.
  text = text.replace(
    /(?<![A-Za-z0-9_"'.!?)\]}])"(?![ \t])([^"\\]*(?:\\.[^"\\]*)*)"(?![A-Za-z0-9_])/g,
    (match, inner) => {
      const quoted = String(inner);
      if (quoted.trim().length === 0 || quoted.length > MAX_QUOTE_CHARS) return match;
      if (quoted.includes(`[[${prefix}`)) return match;
      return register(match, "quoted_string");
    }
  );

  // 5b. Single-quoted strings (avoid contractions, decade apostrophes like '90s, and plural possessives like users')
  text = replaceOutsideTokens(text, prefix, (seg) =>
    seg.replace(
      /(^|[\s([{:;,])'([^'\r\n\\]*(?:\\.[^'\r\n\\]*)*)'(?=[\s)\]}:;,.\-!?]|$)/g,
      (match, leading, inner) => {
        const trimmed = String(inner).trim();
        if (trimmed.length === 0) return match;
        // Skip apostrophe-decade prefix bleeding into later possessive/quote (e.g. '90s music, it's)
        if (/^\d{2}s\b/i.test(trimmed)) return match;
        return leading + register(`'${inner}'`, "quoted_string");
      }
    )
  );

  return {
    protectedText: text,
    entries,
    prefix,
  };
}

/**
 * Models sometimes shorten a token to `[[PP_1]]`. The number alone says which text it
 * stands for, so write the full token back. Unknown numbers are left for the validator.
 */
export function completeShortTokens(text: string, protectedPrompt: ProtectedPrompt): string {
  const { entries, prefix } = protectedPrompt;
  return text.replace(
    new RegExp(`\\[\\[\\s*${prefix}(\\d+)\\s*(?:\\|[^\\]]*)?\\]\\]`, "g"),
    (match, id) => entries.find((e) => e.id === Number(id))?.token ?? match
  );
}

/**
 * Restore all placeholders byte-for-byte using callback replacement
 * (immune to `$&`, `$1`, `$$` special replacement sequences in code blocks).
 */
export function restoreProtected(
  text: string,
  protectedPrompt: ProtectedPrompt
): RestoreResult {
  const { entries, prefix } = protectedPrompt;
  const missingTokens: string[] = [];
  const duplicatedTokens: string[] = [];

  let restored = text;

  // Iterate in reverse ID order so higher-numbered placeholders restore cleanly first.
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    const occurrences = countOccurrences(restored, entry.token);
    if (occurrences === 0) {
      missingTokens.push(entry.token);
      continue;
    }
    if (occurrences > 1) {
      duplicatedTokens.push(entry.token);
    }
    restored = replaceAllLiteral(restored, entry.token, entry.original);
  }

  // Detect any leftover placeholder-like tokens with this run's prefix
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const leftoverRegex = new RegExp(`\\[\\[${escaped}[^\\]]*\\]\\]`, "g");
  const leftoverTokens = restored.match(leftoverRegex) ?? [];

  return {
    restoredText: restored,
    missingTokens,
    duplicatedTokens,
    leftoverTokens,
  };
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

function replaceAllLiteral(
  haystack: string,
  needle: string,
  replacement: string
): string {
  if (!needle) return haystack;
  return haystack.split(needle).join(replacement);
}
