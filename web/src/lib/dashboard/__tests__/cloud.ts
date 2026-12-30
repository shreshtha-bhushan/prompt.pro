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
}

export async function openCloud(): Promise<Cloud> {
  const cloud = (await startCloud()) as Cloud;
  cloud.as = (userId) => createClient(SUPABASE, "anon", {
    accessToken: async () => sign(userId),
    global: {
      fetch: async (input, init) => {
        const request = new Request(input, init);
        const answer = await cloud.ask({ method: request.method, url: request.url, headers: Object.fromEntries(request.headers), body: await request.text() });
        return new Response(answer.body || null, { status: answer.status, headers: answer.headers });
      },
    },
  });
  return cloud;
}
