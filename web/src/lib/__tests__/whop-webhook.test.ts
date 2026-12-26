import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { candidatePlanIds, classifyWhopEvent, verifyWhopSignature, webhookEventId, webhookEventTime, webhookMembershipId } from "../whop-webhook.ts";

const secret = "ws_test_secret";
const body = '{"type":"membership.activated"}';
const now = 1_800_000_000;
const sign = (b = body, ts = now, key = secret) =>
  "v1," + crypto.createHmac("sha256", key).update(`msg_1.${ts}.${b}`).digest("base64");
const std = (signature: string, ts = now) =>
  new Headers({ "webhook-id": "msg_1", "webhook-timestamp": String(ts), "webhook-signature": signature });

describe("Whop webhook", () => {
  it("accepts a valid Standard Webhooks signature, including among several", () => {
    assert.equal(verifyWhopSignature(body, std(sign()), secret, now), true);
    assert.equal(verifyWhopSignature(body, std(`v1,AAAA ${sign()}`), secret, now), true);
  });
  it("rejects a changed body, wrong key, replay, missing secret and missing headers", () => {
    assert.equal(verifyWhopSignature(body + " ", std(sign()), secret, now), false);
    assert.equal(verifyWhopSignature(body, std(sign(body, now, "other")), secret, now), false);
    assert.equal(verifyWhopSignature(body, std(sign(body, now - 600), now - 600), secret, now), false);
    assert.equal(verifyWhopSignature(body, std(sign()), undefined, now), false);
    assert.equal(verifyWhopSignature(body, new Headers(), secret, now), false);
  });
  it("still accepts the older hex signature", () => {
    const hex = crypto.createHmac("sha256", secret).update(body).digest("hex");
    assert.equal(verifyWhopSignature(body, new Headers({ "x-whop-signature": `sha256=${hex}` }), secret), true);
    assert.equal(verifyWhopSignature(body, new Headers({ "x-whop-signature": "zz" }), secret), false);
  });
  it("recognizes dot and underscore event names", () => {
    assert.equal(classifyWhopEvent("membership.activated"), "activate");
    assert.equal(classifyWhopEvent("membership_activated"), "activate");
    assert.equal(classifyWhopEvent("membership.deactivated"), "deactivate");
    assert.equal(classifyWhopEvent("payment.failed", { membership_id: "mem_1" }), "payment_failed");
    assert.equal(classifyWhopEvent("refund.created"), "ignore");
  });
  it("offers both plan and product IDs for matching", () => {
    assert.deepEqual(candidatePlanIds({ plan: { id: "plan_1" }, product: { id: "prod_1" } }), ["plan_1", "prod_1"]);
  });
  it("dedupes identical retries but not a later re-activation", () => {
    const h = new Headers();
    assert.equal(webhookEventId(h, body), webhookEventId(h, body));
    assert.notEqual(webhookEventId(h, body), webhookEventId(h, '{"type":"membership.activated","t":2}'));
  });
  it("finds the membership on both membership and payment events", () => {
    assert.equal(webhookMembershipId({ id: "mem_1" }), "mem_1");
    assert.equal(webhookMembershipId({ id: "pay_1", membership: { id: "mem_1" } }), "mem_1");
    assert.equal(webhookMembershipId({ id: "pay_1", membership: null }), null);
    assert.equal(webhookMembershipId({}), null);
  });
  it("reads the event time from the body, then the header", () => {
    const h = new Headers({ "webhook-timestamp": "1800000000" });
    assert.equal(webhookEventTime({ timestamp: "2026-12-25T10:00:00Z" }, h), "2026-12-25T10:00:00.000Z");
    assert.equal(webhookEventTime({}, h), new Date(1_800_000_000_000).toISOString());
    assert.equal(webhookEventTime({ timestamp: "nonsense" }, new Headers()), null);
  });
});
