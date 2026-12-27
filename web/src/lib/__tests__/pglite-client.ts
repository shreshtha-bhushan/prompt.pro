/**
 * A small stand-in for the Supabase client that runs on PGlite, so tests meet the real
 * constraints. It covers only the calls context-store.ts makes. Like the real client it
 * returns errors instead of throwing, and like the real server it can cap the rows it returns.
 */
import type { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";

type Result = { data: Record<string, unknown>[] | null; error: { code?: string; message: string } | null; count: number | null };
type Options = { maxRows?: number; failTable?: string };

class Query implements PromiseLike<Result> {
  private verb: "select" | "insert" | "update" | "delete" = "select";
  private columns = "*";
  private returning = false;
  private wantCount = false;
  private values: Record<string, unknown> = {};
  private filters: [string, unknown][] = [];
  private orders: string[] = [];
  private max = Infinity;
  private readonly db: PGlite;
  private readonly table: string;
  private readonly options: Options;

  constructor(db: PGlite, table: string, options: Options) {
    this.db = db;
    this.table = table;
    this.options = options;
  }

  select(columns = "*", opts?: { count?: "exact" }) {
    this.columns = columns;
    this.wantCount = opts?.count === "exact";
    if (this.verb !== "select") this.returning = true;
    return this;
  }
  insert(values: Record<string, unknown>) { this.verb = "insert"; this.values = values; return this; }
  update(values: Record<string, unknown>) { this.verb = "update"; this.values = values; return this; }
  delete() { this.verb = "delete"; return this; }
  eq(column: string, value: unknown) { this.filters.push([column, value]); return this; }
  order(column: string, opts?: { ascending?: boolean }) {
    this.orders.push(`${column} ${opts?.ascending === false ? "desc" : "asc"}`);
    return this;
  }
  limit(n: number) { this.max = n; return this; }

  then<A, B>(ok?: ((r: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(ok, bad);
  }

  private async run(): Promise<Result> {
    if (this.options.failTable === this.table) return { data: null, error: { message: "connection lost" }, count: null };
    const params: unknown[] = [];
    const bind = (v: unknown) => `$${params.push(v)}`;
    const keys = Object.keys(this.values);
    let sql: string;
    if (this.verb === "insert") sql = `insert into ${this.table} (${keys}) values (${keys.map((k) => bind(this.values[k]))})`;
    else if (this.verb === "update") sql = `update ${this.table} set ${keys.map((k) => `${k} = ${bind(this.values[k])}`)}`;
    else if (this.verb === "delete") sql = `delete from ${this.table}`;
    else sql = `select ${this.columns}${this.wantCount ? ", count(*) over () as __count" : ""} from ${this.table}`;
    if (this.filters.length) sql += ` where ${this.filters.map(([c, v]) => `${c} = ${bind(v)}`).join(" and ")}`;
    if (this.returning) sql += ` returning ${this.columns}`;
    if (this.orders.length) sql += ` order by ${this.orders}`;
    const cap = Math.min(this.max, this.options.maxRows ?? 1000);
    if (this.verb === "select") sql += ` limit ${cap}`;
    try {
      const { rows } = await this.db.query<Record<string, unknown>>(sql, params);
      const count = this.wantCount ? Number(rows[0]?.__count ?? 0) : null;
      return { data: rows.map(({ __count: _, ...row }) => row), error: null, count };
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      return { data: null, error: { code, message }, count: null };
    }
  }
}

export const pgliteClient = (db: PGlite, options: Options = {}) =>
  ({ from: (table: string) => new Query(db, table, options) }) as unknown as Pick<SupabaseClient, "from">;
