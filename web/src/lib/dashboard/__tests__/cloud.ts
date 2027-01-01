/** The real Supabase client against the stand-in database of scripts/lib/dashboard-cloud.js, with the real tables and row-level rules. */
import { createRequire } from "node:module";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const { startCloud, sign, SUPABASE } = createRequire(import.meta.url)("../../../../../scripts/lib/dashboard-cloud.js");

type Asked = { method: string; path: string; search: string; body: Record<string, unknown> | null };
export interface Cloud {
  db: { query<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: T[] }> };
  requests: Asked[];
  mostRows: number;
  failing: (asked: Asked) => number;
  ask: (request: { method: string; url: string; headers: Record<string, string>; body: string }) => Promise<{ status: number; headers: Record<string, string>; body: string }>;
  close: () => Promise<void>;
  /** The browser's client, signed in as this user */
  as: (userId: string) => SupabaseClient;
  /** The server's client, with the service key */
  server: () => SupabaseClient;
  addUser: (id: string, options?: { plan?: string; role?: string }) => Promise<unknown>;
}

export async function openCloud(): Promise<Cloud> {
  const cloud = (await startCloud()) as Cloud;
  const client = (token: () => string) => createClient(SUPABASE, "anon", {
    accessToken: async () => token(),
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const answer = await cloud.ask({ method: request.method, url: request.url, headers: Object.fromEntries(request.headers), body: await request.text() });
        return new Response(answer.body || null, { status: answer.status, headers: answer.headers });
      },
    },
  });
  cloud.as = (userId) => client(() => sign(userId));
  cloud.server = () => client(() => "service");
  return cloud;
}
