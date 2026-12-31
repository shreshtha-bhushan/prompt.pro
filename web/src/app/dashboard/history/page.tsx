import type { Metadata } from "next"
import { HistoryClient } from "./history-client"
import { auth } from "@clerk/nextjs/server"
import { createClient } from "@/lib/supabase/server"
import { nextPage } from "@/lib/dashboard/rows"
import { FIRST_ROWS } from "@/lib/history-rows"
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

export default async function HistoryPage() {
  const { userId } = await auth()
  if (!userId) redirect("/login")

  // Not awaited: the page is sent at once and the rows follow
  const firstRows = createClient().then((client) => nextPage(client, userId, { size: FIRST_ROWS })).catch(() => null)
  return <HistoryClient firstRows={firstRows} />
}
