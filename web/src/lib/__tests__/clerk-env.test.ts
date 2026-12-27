import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { bearerAuthorizedParties, clerkAuthorizedParties, supabaseTokenOptions } from "../clerk-env.ts";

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

  describe("tokens in the Authorization header, with a live key", () => {
    const ours = ["https://app.promptpro.one", "https://promptpro.one"];
    const jwt = (claims: object) =>
      ["{}", JSON.stringify(claims), "sig"].map((p) => Buffer.from(p).toString("base64url")).join(".");

    it("accepts one our server made for the extension, which names no site", () => {
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_x";
      assert.equal(bearerAuthorizedParties(`Bearer ${jwt({ sub: "user_1" })}`), undefined);
    });

    it("still checks one that names a site, even an empty or odd one", () => {
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_x";
      for (const azp of ["https://evil.example", "https://app.promptpro.one", "", null, 0]) {
        assert.deepEqual(bearerAuthorizedParties(`Bearer ${jwt({ sub: "user_1", azp })}`), ours);
      }
    });

    it("still checks when Clerk would read the cookie instead, or the token is unreadable", () => {
      process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_x";
      const token = jwt({ sub: "user_1" });
      for (const header of [null, "", "Bearer", "Bearer ", `bearer ${token}`, `Basic ${token}`, `Bearer  ${token}`, "Bearer a.b.c", "Bearer junk"]) {
        assert.deepEqual(bearerAuthorizedParties(header), ours, String(header));
      }
    });
  });
});
