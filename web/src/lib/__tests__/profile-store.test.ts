import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { findOrCreateProfile, syncAdmin } from "../profile-store.ts";

type Row = Record<string, unknown>;

/** The real supabase-js client over a tiny fake of the Supabase HTTP API. */
function fakeSupabase(opts: { rows?: Row[]; readStatus?: number; onCreateUser?: (rows: Row[]) => void } = {}) {
  const rows = opts.rows ?? [];
  const log: string[] = [];
  let users = 0;
  // supabase-js refuses IDs that are not UUIDs
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

  const client = createClient("http://fake.test", "key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input instanceof Request ? input.url : input));
        const method = init?.method ?? "GET";
        const headers = new Headers(init?.headers);
        if (url.pathname.startsWith("/auth/")) {
          log.push(`${method} auth user`);
          if (method === "DELETE") return json({});
          const id = `00000000-0000-4000-8000-00000000000${++users}`;
          opts.onCreateUser?.(rows);
          return json({ id, email: "x@y.z" });
        }
        if (method === "GET") {
          log.push("read");
          return opts.readStatus ? json({ message: "db down" }, opts.readStatus) : json(rows);
        }
        log.push(`insert ${headers.get("prefer")?.match(/resolution=[\w-]+/)?.[0]}`);
        const row = [JSON.parse(String(init?.body))].flat()[0];
        if (rows.some((r) => r.clerk_id === row.clerk_id)) return json([]);
        rows.push(row);
        return json([row], 201);
      },
    },
  });
  return { client, rows, log };
}

const identity = async () => ({ email: "a@b.c", fullName: "A B" });
const paid = { id: "u1", clerk_id: "user_1", plan_tier: "max", credits_balance: 1800 };

describe("findOrCreateProfile", () => {
  it("returns the existing row without writing", async () => {
    const f = fakeSupabase({ rows: [{ ...paid }] });
    assert.deepEqual(await findOrCreateProfile(f.client, "user_1", identity), paid);
    assert.deepEqual(f.log, ["read"]);
  });

  it("writes nothing when the read fails", async () => {
    const f = fakeSupabase({ rows: [{ ...paid }], readStatus: 400 });
    await assert.rejects(findOrCreateProfile(f.client, "user_1", identity), /profile read failed/);
    assert.ok(!f.log.some((l) => l !== "read"), f.log.join());
    assert.deepEqual(f.rows, [paid]);
  });

  it("creates a Free profile for a new user, even if Clerk cannot be reached", async () => {
    const f = fakeSupabase();
    const row = await findOrCreateProfile(f.client, "user_1", async () => { throw new Error("clerk down"); });
    assert.equal(row.plan_tier, "free");
    assert.equal(row.email, null);
    assert.equal(f.rows.length, 1);
  });

  it("keeps a paid row created by a webhook at the same moment", async () => {
    const f = fakeSupabase({ onCreateUser: (rows) => rows.length || rows.push({ ...paid }) });
    assert.deepEqual(await findOrCreateProfile(f.client, "user_1", identity), paid);
    assert.deepEqual(f.rows, [paid]);
    assert.deepEqual(f.log, [
      "read", "POST auth user", "insert resolution=ignore-duplicates", "read",
      "GET auth user", "DELETE auth user", // the library reads a user before it deletes one
    ]);
  });
});

describe("syncAdmin", () => {
  const changes = async (profile: Parameters<typeof syncAdmin>[1], isAdmin: boolean, status = 204) => {
    const sent: unknown[] = [];
    const client = createClient("http://fake.test", "key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: async (input, init) => { sent.push([init?.method, new URL(String(input)).search, JSON.parse(String(init?.body))]); return new Response(status === 204 ? null : "{}", { status }); } },
    });
    await syncAdmin(client, profile, isAdmin);
    return sent;
  };
  it("writes who is an admin only when it changed, both ways", async () => {
    assert.deepEqual(await changes({ ...paid, is_admin: false }, true), [["PATCH", "?clerk_id=eq.user_1", { is_admin: true }]]);
    assert.deepEqual(await changes({ ...paid, is_admin: true }, false), [["PATCH", "?clerk_id=eq.user_1", { is_admin: false }]]);
    for (const [row, now] of [[{ ...paid, is_admin: true }, true], [{ ...paid, is_admin: false }, false], [paid, false], [null, true]] as const) assert.deepEqual(await changes(row, now), []);
  });
  it("never stops a page when it fails", async (t) => {
    t.mock.method(console, "error", () => {});
    await changes({ ...paid, is_admin: false }, true, 400);
  });
});

describe("onCreated", () => {
  it("is called once for a new account, and never for one that exists", async () => {
    let created = 0;
    const f = fakeSupabase();
    await findOrCreateProfile(f.client, "user_1", identity, () => { created++; });
    await findOrCreateProfile(f.client, "user_1", identity, () => { created++; });
    assert.equal(created, 1);
  });

  it("is not called for the request that loses the race", async () => {
    let created = 0;
    const f = fakeSupabase({ onCreateUser: (rows) => { if (!rows.length) rows.push({ ...paid }); } });
    await findOrCreateProfile(f.client, "user_1", identity, () => { created++; });
    assert.equal(created, 0);
  });
});
