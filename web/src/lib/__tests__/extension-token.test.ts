import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EXTENSION_TOKEN_TTL_SECONDS,
  handleExtensionToken,
  issueExtensionToken,
  verifyExtensionToken,
  type ExtensionTokenDeps,
} from "../extension-token.ts";

const SECRET = "test-secret";
const CLAIMS = { userId: "user_1", sessionId: "sess_1" };

const deps = (over: Partial<ExtensionTokenDeps> = {}): ExtensionTokenDeps => ({
  secret: SECRET,
  verifySessionToken: async (t) => (t === "valid-jwt" ? CLAIMS : null),
  getSession: async () => ({ userId: "user_1", status: "active" }),
  createSessionToken: async () => "fresh-jwt",
  allow: async () => true,
  ...over,
});
const refresh = (over?: Partial<ExtensionTokenDeps>, token = issueExtensionToken(CLAIMS, SECRET)) =>
  handleExtensionToken({ bearerToken: null, refreshToken: token }, deps(over));

describe("extension refresh token", () => {
  it("round-trips, expires, and rejects tampering and other secrets", () => {
    const token = issueExtensionToken(CLAIMS, SECRET, 1000);
    assert.deepEqual(verifyExtensionToken(token, SECRET, 1001), CLAIMS);
    assert.equal(verifyExtensionToken(token, SECRET, 1000 + EXTENSION_TOKEN_TTL_SECONDS), null);
    assert.equal(verifyExtensionToken(token, "other", 1001), null);
    const forged = Buffer.from(
      JSON.stringify({ userId: "user_2", sessionId: "sess_1", exp: 9e9 })
    ).toString("base64url");
    assert.equal(verifyExtensionToken(`${forged}.${token.split(".")[1]}`, SECRET, 1001), null);
    for (const bad of ["", ".", "a.b", "a.b.c", token + ".x"]) {
      assert.equal(verifyExtensionToken(bad, SECRET, 1001), null);
    }
  });

  it("gives a refresh token only for a valid session token", async () => {
    const ok = await handleExtensionToken({ bearerToken: "valid-jwt", refreshToken: null }, deps());
    assert.equal(ok.status, 200);
    assert.deepEqual(
      verifyExtensionToken((ok.body as { refreshToken: string }).refreshToken, SECRET),
      CLAIMS
    );
    for (const bearerToken of [null, "expired-jwt"]) {
      const no = await handleExtensionToken({ bearerToken, refreshToken: null }, deps());
      assert.equal(no.status, 401);
    }
  });

  it("returns a new session token while the session is active", async () => {
    assert.deepEqual(await refresh(), { status: 200, body: { token: "fresh-jwt" } });
  });

  it("stops working when the session has ended or belongs to someone else", async () => {
    assert.equal((await refresh({ getSession: async () => null })).status, 401);
    assert.equal(
      (await refresh({ getSession: async () => ({ userId: "user_1", status: "ended" }) })).status,
      401
    );
    assert.equal(
      (await refresh({ getSession: async () => ({ userId: "user_2", status: "active" }) })).status,
      401
    );
  });

  it("does not report a Clerk outage as signed out, and honours the rate limit", async () => {
    const down = async () => {
      throw new Error("network");
    };
    assert.equal((await refresh({ getSession: down })).status, 503);
    assert.equal((await refresh({ allow: async () => false })).status, 429);
  });
});
