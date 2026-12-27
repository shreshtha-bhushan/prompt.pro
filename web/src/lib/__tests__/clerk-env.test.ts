import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { clerkAuthorizedParties, supabaseTokenOptions } from "../clerk-env.ts";

describe("settings that follow the Clerk key", () => {
  const before = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  afterEach(() => {
    if (before === undefined) delete process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
    else process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = before;
  });

  it("with a test key uses the supabase template and accepts any origin, for localhost and previews", () => {
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_test_x";
    assert.deepEqual(supabaseTokenOptions(), { template: "supabase" });
    assert.equal(clerkAuthorizedParties(), undefined);
  });

  it("with a live key uses the plain session token and accepts only our own sites", () => {
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_x";
    assert.equal(supabaseTokenOptions(), undefined);
    assert.deepEqual(clerkAuthorizedParties(), ["https://app.promptpro.one", "https://promptpro.one"]);
  });
});
