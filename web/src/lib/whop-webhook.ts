/**
 * Whop webhook helpers: signature check, event names, plan lookup, dedupe key.
 * Pure module so every branch can be tested without a database.
 */

import crypto from "node:crypto";

export const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;

function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Accepts the Standard Webhooks format used by Whop's current API
 * (webhook-id, webhook-timestamp, webhook-signature: "v1,<base64>") and the older
 * x-whop-signature HMAC of the raw body.
 */
export function verifyWhopSignature(
  body: string,
  headers: Headers,
  secret: string | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (!secret) return false;

  const id = headers.get("webhook-id") ?? headers.get("svix-id");
  const timestamp = headers.get("webhook-timestamp") ?? headers.get("svix-timestamp");
  const standard = headers.get("webhook-signature") ?? headers.get("svix-signature");

  if (id && timestamp && standard) {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > WEBHOOK_TOLERANCE_SECONDS) return false;
    const keys = [Buffer.from(secret, "utf8")];
    if (secret.startsWith("whsec_")) keys.push(Buffer.from(secret.slice(6), "base64"));
    return standard.split(" ").some((part) => {
      const [version, signature] = part.split(",");
      if (version !== "v1" || !signature) return false;
      const given = Buffer.from(signature, "base64");
      return keys.some((key) =>
        safeEqual(
          crypto.createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest(),
          given
        )
      );
    });
  }

  const legacy = headers.get("x-whop-signature");
  if (!legacy) return false;
  const hex = legacy.trim().replace(/^sha256=/, "");
  if (!/^[0-9a-f]{64}$/i.test(hex)) return false;
  return safeEqual(
    crypto.createHmac("sha256", secret).update(body).digest(),
    Buffer.from(hex, "hex")
  );
}

export type WhopEventKind = "activate" | "deactivate" | "payment_failed" | "ignore";

/**
 * Whop has used dots and underscores for the same events across API versions.
 * Its current API reports the end of a membership as membership.updated.
 */
export function classifyWhopEvent(type: string, data: Record<string, unknown> = {}): WhopEventKind {
  switch (type.toLowerCase().replace(/[._]/g, "_")) {
    case "membership_activated":
    case "membership_went_valid":
    case "payment_succeeded":
      return "activate";
    case "membership_deactivated":
    case "membership_went_invalid":
      return "deactivate";
    case "membership_updated":
      // "active" is ignored: it also covers a cancellation that is only scheduled
      return data.status === "canceled" || data.status === "expired" ? "deactivate" : "ignore";
    case "payment_failed":
      // A declined first payment belongs to no membership, so it cannot end one
      return webhookMembershipId(data) ? "payment_failed" : "ignore";
    default:
      return "ignore";
  }
}

/** Every plan or product ID in the payload, so either kind of env mapping matches. */
export function candidatePlanIds(data: Record<string, unknown>): string[] {
  const plan = data.plan as Record<string, unknown> | string | undefined;
  const product = data.product as Record<string, unknown> | string | undefined;
  return [
    data.variant_id,
    data.plan_id,
    typeof plan === "string" ? plan : plan?.id,
    data.product_id,
    typeof product === "string" ? product : product?.id,
  ].filter((v): v is string => typeof v === "string" && v.length > 0);
}

/**
 * On membership events `data` is the membership. On payment events `data` is the
 * payment, and the membership is nested inside it.
 */
export function webhookMembershipId(data: Record<string, unknown>): string | null {
  const nested = data.membership as Record<string, unknown> | string | null | undefined;
  const id = [
    typeof nested === "string" ? nested : nested?.id,
    data.membership_id,
    data.id,
  ].find((v): v is string => typeof v === "string" && v.length > 0);
  return id && !id.startsWith("pay") ? id : null;
}

/** When the event happened, as ISO 8601. Used to ignore events that arrive late. */
export function webhookEventTime(event: Record<string, unknown>, headers: Headers): string | null {
  const seconds = Number(headers.get("webhook-timestamp") ?? headers.get("svix-timestamp"));
  const candidates = [
    typeof event.timestamp === "string" ? Date.parse(event.timestamp) : NaN,
    seconds > 0 ? seconds * 1000 : NaN,
  ];
  const ms = candidates.find((n) => Number.isFinite(n));
  return ms === undefined ? null : new Date(ms).toISOString();
}

/**
 * Retries resend the same body, so hashing it dedupes them. Hashing only the
 * membership ID would also swallow a real re-activation after a cancellation.
 */
export function webhookEventId(headers: Headers, body: string): string {
  const explicit =
    headers.get("webhook-id") ?? headers.get("svix-id") ?? headers.get("x-whop-event-id");
  if (explicit?.trim()) return explicit.trim();
  return crypto.createHash("sha256").update(body).digest("hex").slice(0, 36);
}
