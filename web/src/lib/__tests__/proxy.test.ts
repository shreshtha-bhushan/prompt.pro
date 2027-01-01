/** Which addresses pass through the sign-in guard of src/proxy.ts */
import { it } from "node:test";
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";

const stubs: Record<string, string> = {
  "@clerk/nextjs/server": "export const clerkMiddleware = (handler) => handler; export const createRouteMatcher = () => () => false;",
  "@/lib/clerk-env": "export const bearerAuthorizedParties = () => [];",
};
registerHooks({
  resolve(specifier, context, next) {
    const stub = stubs[specifier];
    return stub ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true } : next(specifier, context);
  },
});
const { unstable_doesMiddlewareMatch: guards } = createRequire(import.meta.url)("next/experimental/testing/server");
const { config } = await import("../../proxy.ts");
const guarded = (url: string): boolean => guards({ config, nextConfig: {}, url });

it("lets events through to PostHog without an account", () => {
  for (const url of ["/ingest/batch/", "/ingest/batch", "/ingest/e/", "/ingest/flags/", "/ingest/static/array.js"]) assert.equal(guarded(url), false, url);
});
it("still guards everything else", () => {
  for (const url of ["/", "/dashboard", "/dashboard/library", "/login", "/ingested", "/api/upgrade", "/api/ingest/x"]) assert.equal(guarded(url), true, url);
});
