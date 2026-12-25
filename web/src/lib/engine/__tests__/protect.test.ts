import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { protectPrompt, restoreProtected } from "../protect.ts";

describe("protectPrompt & restoreProtected", () => {
  it("protects and restores fenced code blocks with language and line count", () => {
    const code = "```typescript\nconst a = '$&';\nconst b = '$1 $$';\nreturn a + b;\n```";
    const input = `Fix this bug:\n${code}\nPlease keep it fast.`;

    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].type, "code_block");
    assert.equal(p.entries[0].language, "typescript");
    assert.equal(p.entries[0].lineCount, 5);
    assert.match(p.entries[0].token, /code_block \| lang=typescript \| lines=5/);
    assert.ok(!p.protectedText.includes("const a ="));

    // Byte-for-byte restore including $&, $1, $$ special replace chars
    const r = restoreProtected(p.protectedText, p);
    assert.equal(r.restoredText, input);
    assert.deepEqual(r.missingTokens, []);
    assert.deepEqual(r.duplicatedTokens, []);
    assert.deepEqual(r.leftoverTokens, []);
  });

  const quotesIn = (input: string) => {
    const p = protectPrompt(input);
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
    return p.entries.filter((e) => e.type === "quoted_string").map((e) => e.original);
  };

  it("does not pair inch marks", () => {
    const input = 'Order a 6" pipe, list five suppliers, then compare a 4" one';
    assert.equal(protectPrompt(input).protectedText, input);
    assert.deepEqual(quotesIn('Compare a 6" pipe with the "Pro" and the 4" one'), ['"Pro"']);
  });

  it("keeps quote pairs right around inline code", () => {
    const input = 'Replace "run `npm test` first" with something clear, then add "Done"';
    const p = protectPrompt(input);
    assert.ok(p.protectedText.includes("with something clear, then add"));
    assert.deepEqual(quotesIn(input), ['"Done"']);
  });

  it("protects quotes after spaces, brackets, colons and Chinese text", () => {
    assert.deepEqual(quotesIn('Say "hi", ("yes") or:"no". Key="v" and "two\nlines"!'), [
      '"hi"', '"yes"', '"no"', '"v"', '"two\nlines"',
    ]);
    assert.deepEqual(quotesIn('请写"你好"两个字'), ['"你好"']);
    assert.deepEqual(quotesIn('Use "a \\"b\\" c" here'), ['"a \\"b\\" c"']);
  });

  it("handles tilde fenced code blocks with no language (lang=plain)", () => {
    const input = "Review:\n~~~\nhello\nworld\n~~~";
    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].language, "plain");
    assert.equal(p.entries[0].lineCount, 4);
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("does not double-extract URLs or quotes inside fenced code blocks", () => {
    const input = [
      "Check this:",
      "```js",
      'const u = "https://example.com/api";',
      "```",
    ].join("\n");

    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].type, "code_block");
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("protects inline code, URLs (excluding trailing punctuation), and quoted strings", () => {
    const input =
      'Update `fetchUser()` to call https://api.example.com/v1/users, with message "Rate limit hit" and key \'x-api-key\'.';
    const p = protectPrompt(input);

    const types = p.entries.map((e) => e.type);
    assert.ok(types.includes("inline_code"));
    assert.ok(types.includes("url"));
    assert.ok(types.includes("quoted_string"));

    const urlEntry = p.entries.find((e) => e.type === "url");
    assert.equal(urlEntry?.original, "https://api.example.com/v1/users");
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("preserves English contractions without treating them as quoted strings", () => {
    const input = "Don't change it's behavior because the user's token won't expire.";
    const p = protectPrompt(input);
    assert.equal(p.entries.length, 0);
    assert.equal(p.protectedText, input);
  });

  it("protects multi-line JSON pasted data with format=json and line count", () => {
    const json = '{\n  "id": 1,\n  "status": "open",\n  "tags": ["a", "b"]\n}';
    const input = `Summarize this payload:\n${json}\nReturn bullets.`;

    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].type, "pasted_data");
    assert.equal(p.entries[0].format, "json");
    assert.equal(p.entries[0].lineCount, 5);
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("protects multi-line CSV data and stack traces", () => {
    const csv = "name,role,age\nAlice,eng,30\nBob,pm,34";
    const pCsv = protectPrompt(`Analyze:\n${csv}`);
    assert.equal(pCsv.entries.length, 1);
    assert.equal(pCsv.entries[0].type, "pasted_data");
    assert.equal(pCsv.entries[0].format, "csv");
    assert.equal(restoreProtected(pCsv.protectedText, pCsv).restoredText, `Analyze:\n${csv}`);

    const stack =
      "TypeError: Cannot read properties of undefined\n    at render (app.tsx:12:5)\n    at main (index.tsx:4:1)";
    const pStack = protectPrompt(`Debug:\n${stack}`);
    assert.equal(pStack.entries.length, 1);
    assert.equal(pStack.entries[0].type, "pasted_data");
    assert.equal(pStack.entries[0].format, "stacktrace");
    assert.equal(restoreProtected(pStack.protectedText, pStack).restoredText, `Debug:\n${stack}`);
  });

  it("avoids collision when input already contains [[PP_ tokens", () => {
    const input = 'Keep [[PP_1 | literal]] and fix `foo()`.';
    const p = protectPrompt(input);
    assert.notEqual(p.prefix, "PP_");
    assert.equal(p.entries.length, 1);
    const r = restoreProtected(p.protectedText, p);
    assert.equal(r.restoredText, input);
    assert.deepEqual(r.leftoverTokens, []);
  });

  it("reports missing, duplicated, and leftover placeholder tokens", () => {
    const input = "Check `alpha()` and `beta()`.";
    const p = protectPrompt(input);
    const [tok1, tok2] = p.entries.map((e) => e.token);

    const mangled = `Check ${tok1} and ${tok1} plus [[${p.prefix}99 | fake]].`;
    const r = restoreProtected(mangled, p);
    assert.deepEqual(r.missingTokens, [tok2]);
    assert.deepEqual(r.duplicatedTokens, [tok1]);
    assert.equal(r.leftoverTokens.length, 1);
  });

  it("preserves CRLF line endings byte-for-byte", () => {
    const input = "Fix:\r\n```py\r\nprint(1)\r\nprint(2)\r\n```\r\nDone.";
    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].lineCount, 4);
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("preserves balanced parentheses in URLs while stripping unmatched outer parens", () => {
    const input = "See (https://en.wikipedia.org/wiki/Bar_(baz)).";
    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].type, "url");
    assert.equal(p.entries[0].original, "https://en.wikipedia.org/wiki/Bar_(baz)");
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("protects indented fenced code blocks with trailing spaces on closing fence", () => {
    const input = "Steps:\n  ```bash  \n  echo hi\n  ```  \nDone.";
    const p = protectPrompt(input);
    assert.equal(p.entries.length, 1);
    assert.equal(p.entries[0].type, "code_block");
    assert.equal(p.entries[0].language, "bash");
    assert.equal(restoreProtected(p.protectedText, p).restoredText, input);
  });

  it("does not misclassify decade apostrophes as single-quoted strings", () => {
    const input = "Write about '90s music, it's timeless.";
    const p = protectPrompt(input);
    assert.equal(p.entries.length, 0);
    assert.equal(p.protectedText, input);
  });
});
