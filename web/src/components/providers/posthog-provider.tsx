"use client"

import * as React from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { useUser } from "@clerk/nextjs"
import { identifyUser, resetUser, trackPageview } from "@/lib/posthog"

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
 * Also attaches plan_tier from Clerk public metadata when available.
 * Resets anonymous identity on sign-out.
 */
function UserIdentifier() {
  const { user, isLoaded, isSignedIn } = useUser()

  React.useEffect(() => {
    if (!isLoaded) return

    if (isSignedIn && user) {
      identifyUser(user.id, {
        email: user.primaryEmailAddress?.emailAddress,
        name: user.fullName || user.firstName,
        username: user.username,
        // plan_tier is stored in Clerk public metadata by the Whop webhook handler
        plan_tier: (user.publicMetadata as any)?.plan_tier ?? "free",
        role: (user.publicMetadata as any)?.role ?? "user",
        created_at: user.createdAt?.toISOString(),
      })
    } else if (isLoaded && !isSignedIn) {
      resetUser()
    }
  }, [isLoaded, isSignedIn, user])

  return null
}
