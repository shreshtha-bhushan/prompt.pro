import type { Metadata } from "next"
import { HistoryClient } from "./history-client"
import { auth } from "@clerk/nextjs/server"
import { createClient, getSupabaseToken } from "@/lib/supabase/server"
import { HISTORY_LIMIT, HISTORY_PAGE_SIZE, type FirstHistoryRows } from "@/lib/history-rows"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Prompt History | PromptPro",
  description:
    "Searchable log of all optimized prompts with quality benchmark metrics, before-and-after comparisons, and platform breakdowns.",
  robots: {
    index: false,
    follow: false,
  },
}

/** What the page shows at first. Null if it could not be read; the browser then waits for the full list. */
async function getFirstRows(userId: string): Promise<FirstHistoryRows | null> {
  try {
    const supabase = await createClient()
    const { data, count, error } = await supabase
      .from("optimization_logs")
      .select("*", { count: "exact" })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_PAGE_SIZE)
    if (error || !data) return null
    return { rows: data, total: Math.min(count ?? data.length, HISTORY_LIMIT) }
  } catch {
    return null
  }
}

export default async function HistoryPage() {
  const { userId } = await auth()

  if (!userId) {
    redirect("/login")
  }
  
  // Not awaited: the page is sent at once and the rows follow
  const firstRows = getFirstRows(userId)
  const token = await getSupabaseToken()

  return (
    <div className="w-full p-6 md:p-8 max-w-full overflow-x-hidden">
      <HistoryClient userId={userId} clerkToken={token} firstRows={firstRows} />
    </div>
  )
}
