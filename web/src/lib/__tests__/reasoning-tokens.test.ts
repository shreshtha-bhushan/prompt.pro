import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { callOpenRouter, jsonFormat } from "../openrouter.ts";

const realFetch = globalThis.fetch;
const realKey = process.env.OPENROUTER_API_KEY;
let sent: Array<{ model: string; max_tokens: number; reasoning?: unknown; response_format?: unknown }> = [];
let statuses: number[] = [];

const call = (model: string, fallbackModel?: string) =>
  callOpenRouter(
    { model, messages: [{ role: "user", content: "hi" }], max_tokens: 1024 },
    "req-reasoning",
    { maxRetries: 0, fallbackModel }
  );

describe("reasoning does not eat the answer's tokens", () => {
  beforeEach(() => {
    sent = [];
    statuses = [];
    process.env.OPENROUTER_API_KEY = "test-key";
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)));
      const body = { choices: [{ finish_reason: "stop", message: { content: "ok" } }] };
      return new Response(JSON.stringify(body), { status: statuses.shift() ?? 200 });
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = realKey;
  });

  it("asks Sonnet for low effort and leaves room for it", async () => {
    await call("anthropic/claude-sonnet-5.6");
    assert.deepEqual(sent[0].reasoning, { effort: "low" });
    assert.equal(sent[0].max_tokens, 1024 + 2048);
  });

  it("does not send the first model's thinking level to the backup", async () => {
    statuses = [429, 200];
    await callOpenRouter(
      {
        model: "meta/muse-ember",
        messages: [{ role: "user", content: "hi" }],
        max_tokens: 1536,
        reasoning: { effort: "minimal" },
      },
      "req-slot",
      { maxRetries: 0, fallbackModel: "openai/gpt-6-luna" }
    );
    assert.deepEqual(sent.map((s) => [s.model, s.max_tokens, s.reasoning]), [
      ["meta/muse-ember", 1536, { effort: "minimal" }],
      ["openai/gpt-6-luna", 1536, { effort: "none" }],
    ]);
  });

  it("asks for strict JSON only from models known to support it", async () => {
    const response_format = jsonFormat("reply", { type: "object" });
    for (const model of ["meta/muse-ember", "openai/gpt-6-luna", "nvidia/nemotron-3.5-lightning:free"]) {
      await callOpenRouter({ model, messages: [], response_format }, "req-json", { maxRetries: 0 });
    }
    assert.deepEqual(sent.map((s) => s.response_format), [response_format, response_format, undefined]);
    assert.deepEqual(response_format, {
      type: "json_schema",
      json_schema: { name: "reply", strict: true, schema: { type: "object" } },
    });
  });

  it("turns reasoning off for the eval judge", async () => {
    await call("openai/gpt-5.6-terra");
    assert.deepEqual(sent[0].reasoning, { effort: "none" });
    assert.equal(sent[0].max_tokens, 1024);
  });

  it("uses the settings of the fallback model, not of the first one", async () => {
    statuses = [429, 200];
    await call("openai/gpt-4o", "anthropic/claude-sonnet-5.6");
    assert.equal(sent[0].reasoning, undefined);
    assert.equal(sent[0].max_tokens, 1024);
    assert.deepEqual(sent[1].reasoning, { effort: "low" });
    assert.equal(sent[1].max_tokens, 1024 + 2048);
  });
});
