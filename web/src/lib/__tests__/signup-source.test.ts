import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signupSource } from "../signup-source.ts";

describe("signupSource", () => {
  it("keeps the place that was pressed and the campaign, and nothing else", () => {
    assert.deepEqual(
      signupSource({ from: "hero", utm_source: "reddit", utm_medium: "post", utm_campaign: "launch-1", redirect_url: "https://x.co", role: "admin" }),
      { from: "hero", utm_source: "reddit", utm_medium: "post", utm_campaign: "launch-1" }
    );
  });
  it("drops what somebody wrote by hand", () => {
    assert.deepEqual(signupSource({ from: "<script>", utm_source: "a@b.co", utm_medium: ["a", "b"], utm_campaign: "x".repeat(65) }), {});
    for (const nothing of [undefined, null, "hero", 4, []]) assert.deepEqual(signupSource(nothing), {});
  });
});
