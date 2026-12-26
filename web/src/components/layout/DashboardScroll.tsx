"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

/** The scrolling part of the dashboard. It stays on screen between pages, so each page starts it at the top. */
export function DashboardScroll({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null)
  const pathname = usePathname()

  React.useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0
  }, [pathname])

  return (
    <div ref={ref} className="flex-1 overflow-y-auto">
      {children}
    </div>
  )
}
