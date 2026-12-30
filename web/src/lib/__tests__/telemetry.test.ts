import { it } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

it("flushes concurrent events without closing a reused transport or losing the SDK receiver", async () => {
  const events: string[] = [];
  Object.assign(globalThis, {
    fakeTransport: class {
      #active = true;
      capture({ event }: { event: string }) {
        if (this.#active) events.push(event);
      }
      async flush() {
        await Promise.resolve();
      }
      async shutdown() {
        this.#active = false;
      }
    },
  });
  process.env.NEXT_PUBLIC_POSTHOG_KEY = "test-only";
  registerHooks({
    resolve(name, context, next) {
      if (name === "posthog-node")
        return {
          shortCircuit: true,
          url: "data:text/javascript,export const PostHog=globalThis.fakeTransport",
        };
      return next(name, context);
    },
  });
  const { posthogServer, flushPosthog } = await import("../posthog-server.ts");
  await Promise.all(
    ["a", "b"].map(async (id) => {
      posthogServer.capture({ distinctId: id, event: id });
      await flushPosthog();
    }),
  );
  posthogServer.capture({ distinctId: "c", event: "c" });
  assert.deepEqual(events, ["a", "b", "c"]);
});
