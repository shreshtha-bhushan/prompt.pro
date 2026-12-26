/**
 * PromptPro — The numbers in the dashboard sidebar.
 *
 * Read by the dashboard layout on a full page load, and by /api/sidebar after a
 * click inside the dashboard, when the layout stays on screen.
 */

import { getEntitlement } from "@/lib/entitlement"
import { createClient } from "@/lib/supabase/server"

export interface SidebarData {
  historyCount: number
  libraryCount: number
  streakCount: number
  creditsBalance?: number
  monthlyCredits?: number
  planTier?: string
  creditsResetAt?: string | null
  isAdmin?: boolean
  planStatus?: string
}

/** Days in a row with at least one upgrade. A day without one yet does not end the streak. */
function countStreak(createdAt: (string | null)[]): number {
  const days = new Set<string>()
  for (const at of createdAt) if (at) days.add(at.split("T")[0])

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  let streak = 0
  for (let i = 0; i < 365; i++) {
    const d = new Date()
    d.setDate(today.getDate() - i)
    if (days.has(d.toISOString().split("T")[0])) streak++
    else if (i > 0) break
  }
  return streak
}

async function getCounts(userId: string | null) {
  if (!userId) return { historyCount: 0, libraryCount: 0, streakCount: 0 }

  const supabase = await createClient()
  const [{ count: hc }, { count: lc }, { data: streakLogs }] = await Promise.all([
    supabase.from('optimization_logs').select('*', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('snippets').select('*', { count: 'exact', head: true }).eq('user_id', userId),
    supabase.from('optimization_logs').select('created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(365)
  ])
  return {
    historyCount: hc || 0,
    libraryCount: lc || 0,
    streakCount: countStreak((streakLogs ?? []).map((log) => log.created_at)),
  }
}

export async function getSidebarData(userId: string | null): Promise<SidebarData> {
  const [counts, entitlement] = await Promise.all([
    getCounts(userId),
    // Errors are swallowed so a Supabase hiccup never breaks the entire dashboard layout.
    getEntitlement().catch(() => null),
  ])

  return {
    ...counts,
    creditsBalance: entitlement?.creditsBalance,
    monthlyCredits: entitlement?.limits?.monthlyCredits,
    planTier: entitlement?.tier,
    creditsResetAt: entitlement?.creditsResetAt,
    isAdmin: entitlement?.isAdmin,
    planStatus: entitlement?.planStatus,
  }
}
