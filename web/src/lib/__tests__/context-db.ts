/** An in-process Postgres (PGlite) with the snippets table as it is today, plus the projects, source, kind, web source and plan limit migrations. */
import { readFileSync } from "node:fs";
import { PGlite, type Transaction } from "@electric-sql/pglite";

const migration = (name: string) =>
  readFileSync(new URL(`../../../../supabase/migrations/${name}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** The snippets policies and grants from the real hardening migration, without the other tables it covers. */
function snippetsRules(): string {
  const sql = migration("20260818130000_rls_hardening.sql");
  const from = sql.indexOf("ALTER TABLE public.snippets ENABLE ROW LEVEL SECURITY");
  const to = sql.indexOf("-- 6. Role Grants Hardening");
  const grants = sql.match(/^(REVOKE|GRANT) .* ON TABLE public\.snippets .*;$/gm);
  if (from < 0 || to < 0 || grants?.length !== 2) throw new Error("snippets rules not found in the hardening migration");
  return sql.slice(from, to) + "\n" + grants.join("\n");
}

export async function createContextDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    grant usage on schema auth to authenticated;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
    create table snippets (
      id uuid primary key default gen_random_uuid(),
      user_id text, title text, content text, type text default 'snippet',
      created_at timestamptz default now()
    );
    create table profiles (clerk_id text unique, plan_tier text not null default 'free');
  `);
  await db.exec(snippetsRules());
  await db.exec(migration("20261227074240_projects.sql"));
  await db.exec(migration("20261227074245_snippet_source.sql"));
  await db.exec(migration("20261230130524_snippet_kind.sql"));
  await db.exec(migration("20261230130533_snippet_web_source.sql"));
  await db.exec(migration("20270101160503_plan_item_limits.sql"));
  return db;
}

/** Runs `fn` the way the dashboard does: as a signed-in user, with row-level security on. */
export function asUser<T>(db: PGlite, userId: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId })]);
    await tx.exec("set local role authenticated");
    return fn(tx);
  });
}
