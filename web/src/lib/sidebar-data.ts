/**
 * The numbers beside the dashboard's pages.
 *
 * The layout sends them after the page, and /api/sidebar gives new ones after a click
 * inside the dashboard, when the layout stays on screen.
 */

import { getCurrentUser } from "@/lib/current-user"
import { getEntitlement } from "@/lib/entitlement"
import { createClient } from "@/lib/supabase/server"
import { nameFor } from "./dashboard/name"
import { countThings, type Counts } from "./dashboard/sidebar-counts"

/** What could not be read is missing, never 0 */
export interface SidebarData extends Counts {
  name: string | null
  creditsBalance?: number
  monthlyCredits?: number
  planTier?: string
  creditsResetAt?: string | null
  isAdmin?: boolean
  planStatus?: string
}

export async function getSidebarData(userId: string | null): Promise<SidebarData | null> {
  if (!userId) return null
  const [counts, entitlement, user] = await Promise.all([
    createClient().then((client) => countThings(client, userId)).catch((): Counts => ({})),
    getEntitlement().catch(() => null),
    getCurrentUser().catch(() => null),
  ])
  return {
    ...counts,
    name: user && nameFor({ fullName: user.fullName || user.firstName, username: user.username, email: user.primaryEmailAddress?.emailAddress }),
    // Without a profile row, 50 credits on Free would be a guess
    ...(entitlement && (entitlement.found || entitlement.isAdmin) && {
      creditsBalance: entitlement.creditsBalance,
      monthlyCredits: entitlement.limits.monthlyCredits,
      planTier: entitlement.tier,
      creditsResetAt: entitlement.creditsResetAt,
      isAdmin: entitlement.isAdmin,
      planStatus: entitlement.planStatus,
    }),
  }
}
