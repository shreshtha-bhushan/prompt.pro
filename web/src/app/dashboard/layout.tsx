import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import type { ReactNode } from "react"
import { DashboardSync } from "@/components/dashboard-sync"
import { Shell } from "@/components/workspace/Shell"
import { getSidebarData } from "@/lib/sidebar-data"
import "@/ui/tokens.css"
import "@/ui/ui.css"
import "@/components/workspace/workspace.css"

export const metadata: Metadata = {
  title: "Dashboard | PromptPro",
  description:
    "PromptPro workspace dashboard for real-time prompt engineering metrics, credit balances, and quick optimizations.",
  robots: {
    index: false,
    follow: false,
  },
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { userId } = await auth()
  if (!userId) redirect("/login")

  // Not awaited: the window and the page are sent at once, and the numbers follow
  const sidebar = getSidebarData(userId).catch((error) => {
    console.error("[dashboard] The sidebar's numbers could not be read:", error)
    return null
  })

  return (
    // Another account starts anew: nothing of the one before may stay on the page
    <Shell key={userId} userId={userId} sidebar={sidebar}>
      <DashboardSync userId={userId} />
      {children}
    </Shell>
  )
}
