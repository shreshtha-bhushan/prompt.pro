import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import { getAnalytics } from "@/lib/analytics"
import { AnalyticsDashboard } from "./analytics-dashboard"

export const metadata: Metadata = { title: "Analytics | PromptPro", description: "Your upgrades, credits and prompt scores over time.", robots: { index: false, follow: false } }

export default async function AnalyticsPage() {
  const { userId } = await auth()
  if (!userId) redirect("/login")

  // Not awaited: the page is sent at once and the numbers follow. Null: the browser asks for them itself.
  return <AnalyticsDashboard initial={getAnalytics(userId).catch(() => null)} />
}
