import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js'
import { supabaseTokenOptions } from '@/lib/clerk-env'

type ClerkBrowser = {
  session?: { getToken: (options?: { template?: string }) => Promise<string | null> } | null
}

/**
 * Session tokens last about a minute, so ask Clerk for a current one on each
 * request. The token the page was rendered with covers the time before Clerk loads.
 */
async function currentToken(initialToken: string | null): Promise<string | null> {
  const clerk =
    typeof window === 'undefined' ? undefined : (window as unknown as { Clerk?: ClerkBrowser }).Clerk
  const fresh = await clerk?.session?.getToken(supabaseTokenOptions()).catch(() => null)
  return fresh ?? initialToken
}

/**
 * Token-keyed singleton cache.
 * Reuses the same SupabaseClient instance for the same Clerk JWT token,
 * which prevents multiple GoTrueClient instances from being created in
 * the same browser context when multiple components mount simultaneously.
 *
 * The cache is intentionally module-level (not component-level) so it
 * persists across re-renders. It is keyed by token so a new client is
 * created automatically when the user's session rotates.
 */
let _cachedToken: string | null = undefined as unknown as string | null
let _cachedClient: SupabaseClient | null = null

export function createClerkSupabaseClient(clerkToken: string | null): SupabaseClient {
  // Return the cached instance if the token hasn't changed
  if (_cachedClient && clerkToken === _cachedToken) {
    return _cachedClient
  }

  _cachedToken = clerkToken
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key'

  _cachedClient = createSupabaseClient(
    url,
    anonKey,
    {
      accessToken: () => currentToken(clerkToken),
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  )

  return _cachedClient
}

/** A client that asks for the token on every request, for pages that stay open longer than a token lives. */
export function createFreshTokenClient(getToken: () => Promise<string | null>): SupabaseClient {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key',
    { accessToken: getToken }
  )
}
