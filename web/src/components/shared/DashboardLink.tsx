"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"

/** Always loaded in full, so checkout and plan changes start from a clean page */
const FULL_LOAD = ["/dashboard/billing"]

/**
 * A link between dashboard pages that swaps the page without reloading the app.
 * Clicking the page that is already open reloads it, which people use to refresh.
 * Pages are prefetched on hover, not on sight, to keep server requests down.
 */
export function DashboardLink({ href, onMouseEnter, ...props }: React.ComponentProps<"a"> & { href: string }) {
  const pathname = usePathname()
  const [hovered, setHovered] = React.useState(false)
  const path = href.split("?")[0]
  const fullLoad = path === pathname || FULL_LOAD.includes(path)

  return (
    <Link
      {...props}
      href={href}
      prefetch={hovered && !fullLoad ? null : false}
      onMouseEnter={(event) => {
        setHovered(true)
        onMouseEnter?.(event)
      }}
      onNavigate={(event) => {
        if (!fullLoad) return
        event.preventDefault()
        window.location.assign(href)
      }}
    />
  )
}
