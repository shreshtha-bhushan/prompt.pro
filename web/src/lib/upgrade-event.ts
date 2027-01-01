/** What PostHog hears about an upgrade in the dashboard. The extension tells of its own. Never its text. */
import type { UpgradeReply } from "./metered-upgrade.ts";
import type { OptimizationMode } from "./plans.ts";

/** Not an upgrade of its own: the same request was sent again */
const AGAIN = new Set(["REQUEST_IN_PROGRESS", "REQUEST_ALREADY_COMPLETED", "REQUEST_ID_REUSED"]);

export function upgradeEvent(
  asked: { userId: string; requestId: string; mode: OptimizationMode; strategy: string },
  reply: UpgradeReply
) {
  const { userId, requestId, mode } = asked;
  const code = String(reply.body.code ?? "");
  if (reply.replayed || AGAIN.has(code)) return null;
  // The server takes any text as a strategy
  const strategy = /^[a-z][a-z0-9_-]{0,31}$/i.test(asked.strategy) ? asked.strategy : "other";
  const ok = reply.status === 200;
  return {
    distinctId: userId,
    event: ok ? "optimization_run" : "optimization_failed",
    properties: {
      source: "dashboard",
      mode,
      strategy,
      requestId,
      ...(ok ? { is_local: false, cost: reply.cost } : { error_type: code }),
    } as Record<string, string | number | boolean>,
  };
}
