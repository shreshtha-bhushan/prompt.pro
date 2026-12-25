import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Backstop so a stalled database call cannot use up a whole function's time */
const REQUEST_TIMEOUT_MS = 8_000;

const fetchWithTimeout: typeof fetch = (input, init) => {
  const limit = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return fetch(input, {
    ...init,
    signal: init?.signal ? AbortSignal.any([init.signal, limit]) : limit,
  });
};

let adminClient: SupabaseClient | null = null;

/**
 * Returns a lazy singleton Supabase admin client using the service role key.
 * Safe for server-side environments and build-time module evaluation when
 * environment variables might be absent.
 */
export function getAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key";

  if (!adminClient) {
    adminClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
      global: { fetch: fetchWithTimeout },
    });
  }

  return adminClient;
}
