/** An in-process Postgres (PGlite) with the real billing migrations applied. */
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const migration = (name: string) =>
  readFileSync(new URL(`../../../../supabase/migrations/${name}`, import.meta.url), "utf8");

export async function createBillingDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create table profiles (id uuid primary key, full_name text, email text, created_at timestamptz default now());
    create table optimization_logs (id uuid primary key default gen_random_uuid(), user_id text, created_at timestamptz default now());
    create table snippets (id uuid primary key default gen_random_uuid(), user_id text, created_at timestamptz default now());
  `);
  for (const name of [
    "20260813_paywall_schema.sql",
    "20260818120000_function_security.sql",
    "20260824_credit_ledger_reasons.sql",
    "20261104_history_retention_180d.sql",
    "20261225162332_credit_reservations.sql",
    "20261225162350_whop_events_atomic.sql",
    "20261225162354_history_user_indexes.sql",
    "20261225_profiles_lockdown.sql",
    "20261228070000_history_retention_by_plan.sql",
  ]) {
    await db.exec(migration(name));
  }
  return db;
}
