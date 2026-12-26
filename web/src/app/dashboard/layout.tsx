import type { Metadata } from "next"
import { AppSidebar } from "@/components/app-sidebar"
import { SidebarProvider } from "@/components/ui/sidebar"
import { auth } from "@clerk/nextjs/server"
import { DashboardSync } from "@/components/dashboard-sync"
import { DashboardScroll } from "@/components/layout/DashboardScroll"
import { TopCommandBar } from "@/components/layout/TopCommandBar"
import { HeatmapLoadingScreen } from "@/components/shared/HeatmapLoadingScreen"
import { getSidebarData } from "@/lib/sidebar-data"
import * as React from "react"

export const metadata: Metadata = {
  title: "Dashboard | PromptPro",
  description:
    "PromptPro workspace dashboard for real-time prompt engineering metrics, credit balances, and quick optimizations.",
  robots: {
    index: false,
    follow: false,
  },
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { userId } = await auth()

  const sidebar = await getSidebarData(userId)

  return (
    <SidebarProvider>
      {/* ─── Surface 0 Deep Background (#111111) ─── */}
      <div
        className="fixed inset-0 z-0"
        style={{ background: '#111111' }}
      />

      {/* ─── Native macOS Application Workspace Shell ─── */}
      <div className="relative z-10 flex h-screen w-full p-3 gap-3 overflow-hidden">
        {/* ─── Sidebar Panel (#151515 / Surface 1) ─── */}
        <div
          className="flex-shrink-0 h-full flex flex-col overflow-hidden"
          style={{
            borderRadius: "24px",
            background: "#151515",
            border: "1px solid rgba(255,255,255,0.05)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
          }}
        >
          <AppSidebar data={sidebar} />
        </div>

        {/* ─── Primary Workspace Window (#151515 / Surface 1) ─── */}
        <div
          className="flex-1 min-w-0 flex flex-col overflow-hidden relative"
          style={{
            borderRadius: "24px",
            background: "#151515",
            border: "1px solid rgba(255,255,255,0.05)",
            boxShadow: "0 8px 32px rgba(0,0,0,0.4)",
          }}
        >
          {/* Subtle White Glow from Top Bar downwards gradient mix with bg */}
          <div
            className="absolute inset-x-0 top-0 h-[320px] pointer-events-none z-0"
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.015) 45%, rgba(21,21,21,0) 100%)",
            }}
          />
          <div
            className="absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[160px] pointer-events-none z-0 opacity-40 blur-[90px]"
            style={{
              background:
                "radial-gradient(ellipse at top, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 70%)",
            }}
          />

          <div className="relative z-10 flex flex-col flex-1 min-h-0">
            <TopCommandBar />

            <DashboardScroll>
              {userId && <DashboardSync userId={userId} />}
              {children}
            </DashboardScroll>
          </div>
        </div>
      </div>
    </SidebarProvider>
  )
}
