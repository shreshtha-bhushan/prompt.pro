"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { createClerkSupabaseClient } from "@/lib/supabase/client"
import { useAuth } from "@clerk/nextjs"

export function DashboardSync({ userId }: { userId: string }) {
  const router = useRouter()
  const { getToken } = useAuth()

  useEffect(() => {
    if (!userId) return

    // Several things can change at once. The page asks at most once a second, and never misses the last change.
    let timer: ReturnType<typeof setTimeout> | undefined
    let again = false
    const refresh = () => {
      if (timer) { again = true; return }
      router.refresh()
      timer = setTimeout(() => {
        timer = undefined
        if (again) { again = false; refresh() }
      }, 1000)
    }

    let channel: any;

    const setupSync = async () => {
      const token = await getToken()
      const supabase = createClerkSupabaseClient(token)

      // Subscribe to cloud changes in Supabase (unique channel name to prevent Strict Mode errors)
      channel = supabase
        .channel(`dashboard-sync-${Date.now()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "optimization_logs", filter: `user_id=eq.${userId}` },
          refresh
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "snippets", filter: `user_id=eq.${userId}` },
          refresh
        )
        .subscribe()
    }

    setupSync()

    // Subscribe to local changes sent from the extension via window messages
    const handleMessage = (event: MessageEvent) => {
      // If the extension pushes a local update or triggers a sync
      if (
        event.data?.type === "PROMPTPRO_SYNC" || 
        event.data?.type === "PROMPT_UPGRADED" || 
        event.data?.type === "LIBRARY_UPDATED" ||
        event.data?.type === "HISTORY_UPDATED"
      ) {
        refresh()
      }
    }
    
    window.addEventListener("message", handleMessage)
    // A deletion in another tab may not be told, so whoever comes back gets the news then
    window.addEventListener("focus", refresh)

    return () => {
      clearTimeout(timer)
      if (channel) channel.unsubscribe()
      window.removeEventListener("message", handleMessage)
      window.removeEventListener("focus", refresh)
    }
  }, [userId, router, getToken])

  return null
}
