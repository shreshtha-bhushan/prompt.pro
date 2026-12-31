import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { getCorsHeaders } from "../cors.ts";

const env = process.env as Record<string, string | undefined>;
const before = { mode: env.NODE_ENV, app: env.NEXT_PUBLIC_APP_URL };
const put = (key: string, value: string | undefined) => { if (value === undefined) delete env[key]; else env[key] = value; };
const allowed = (origin: string) => getCorsHeaders(new Request("https://app.promptpro.one/api/upgrade", { headers: { origin } }))["Access-Control-Allow-Origin"];

describe("which other addresses may read our answers", () => {
  afterEach(() => { put("NODE_ENV", before.mode); put("NEXT_PUBLIC_APP_URL", before.app); });

  it("the app and extensions, always", () => {
    put("NEXT_PUBLIC_APP_URL", undefined);
    for (const mode of ["production", "development"]) {
      put("NODE_ENV", mode);
      for (const origin of ["https://app.promptpro.one", "chrome-extension://abc"]) assert.equal(allowed(origin), origin);
    }
  });

  it("a page on this computer only while developing", () => {
    for (const origin of ["http://localhost:3000", "http://127.0.0.1:3000"]) {
      put("NODE_ENV", "development"); assert.equal(allowed(origin), origin);
      put("NODE_ENV", "production"); assert.equal(allowed(origin), undefined);
    }
  });

  it("no other site, and no look-alike", () => {
    put("NODE_ENV", "development");
    for (const origin of ["https://evil.example", "https://app.promptpro.one.evil.example", "http://localhost.evil.example:80", "null"]) assert.equal(allowed(origin), undefined);
  });
});
