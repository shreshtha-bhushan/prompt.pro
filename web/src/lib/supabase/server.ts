import { cache } from 'react'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { auth } from '@clerk/nextjs/server'

/** Asked for once per page render and shared by the layout and the page */
export const getSupabaseToken = cache(async () => {
  const { getToken } = await auth()

  // The template name must match the one you create in Clerk Dashboard -> Integrations -> Supabase
  return getToken({ template: 'supabase' })
})

export const createClient = cache(async () => {
  const supabaseAccessToken = await getSupabaseToken()

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key'

  return createSupabaseClient(
    url,
    anonKey,
    {
      global: {
        headers: supabaseAccessToken ? { Authorization: `Bearer ${supabaseAccessToken}` } : undefined,
      },
    }
  )
})
