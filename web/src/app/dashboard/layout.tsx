import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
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

  // Not awaited: the window and the page are sent at once, and the numbers follow
  const sidebar = getSidebarData(userId).catch((error) => {
    console.error("[dashboard] The sidebar's numbers could not be read:", error)
    return null
  })

  return (
    <Shell sidebar={sidebar}>
      {userId && <DashboardSync userId={userId} />}
      {children}
    </Shell>
  )
}
