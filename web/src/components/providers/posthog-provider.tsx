"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useUser } from "@clerk/nextjs"
import { identifyUser, resetUser, trackPageview } from "@/lib/posthog"

/** PostHog's own name for it. The reports leave these people out. */
const ours = (role: string) => (role === "admin" ? { $internal_or_test_user: true } : {})

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Wrapped in Suspense because useSearchParams() suspends */}
      <React.Suspense fallback={null}>
        <PageviewTracker />
      </React.Suspense>
      <UserIdentifier />
      {children}
    </>
  )
}

/**
 * Tracks pageviews on every App Router navigation.
 * Must be a client component with Suspense because useSearchParams() suspends.
 */
function PageviewTracker() {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  React.useEffect(() => {
    if (pathname) {
      let url = window.location.origin + pathname
      if (searchParams && searchParams.toString()) {
        url += `?${searchParams.toString()}`
      }
      trackPageview(url, pathname)
    }
  }, [pathname, searchParams])

  return null
}

/**
 * Identifies the signed-in Clerk user in PostHog.
 * Without name and email address: the account ID is enough. The server sets the plan.
 */
function UserIdentifier() {
  const { user, isLoaded, isSignedIn } = useUser()

  React.useEffect(() => {
    if (!isLoaded) return

    if (isSignedIn && user) {
      const role = String((user.publicMetadata as any)?.role ?? "user")
      identifyUser(user.id, {
        role,
        ...ours(role),
        created_at: user.createdAt?.toISOString(),
      })
    } else if (isLoaded && !isSignedIn) {
      resetUser()
    }
  }, [isLoaded, isSignedIn, user])

  return null
}
