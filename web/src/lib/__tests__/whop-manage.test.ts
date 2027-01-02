import assert from "node:assert/strict";
import { test } from "node:test";
import { manageLink, WHOP_ORDERS_URL } from "../whop-manage.ts";

const own = "https://whop.com/billing/manage/mber_1/";
const whopSays = (manage_url: string | null) => async () => ({ manage_url });

test("opens the page of the customer's own membership", async () => {
  const asked: string[] = [];
  const link = await manageLink("mem_1", async (id) => {
    asked.push(id);
    return { manage_url: own };
  });
  assert.equal(link, own);
  assert.deepEqual(asked, ["mem_1"]);
});

test("without a membership it opens the customer's orders and does not ask Whop", async () => {
  const link = await manageLink(null, () => assert.fail("asked Whop"));
  assert.equal(link, WHOP_ORDERS_URL);
});

test("opens the customer's orders when Whop gives no link or fails", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal(await manageLink("mem_1", whopSays(null)), WHOP_ORDERS_URL);
  assert.equal(await manageLink("mem_1", async () => { throw new Error("down"); }), WHOP_ORDERS_URL);
});

test("never sends anyone to another website", async () => {
  for (const bad of ["https://whop.com.evil.example/x", "http://whop.com/x", "javascript:alert(1)", "nonsense"]) {
    assert.equal(await manageLink("mem_1", whopSays(bad)), WHOP_ORDERS_URL);
  }
  assert.equal(await manageLink("mem_1", whopSays("https://sandbox.whop.com/billing/manage/mber_1")), "https://sandbox.whop.com/billing/manage/mber_1");
});
