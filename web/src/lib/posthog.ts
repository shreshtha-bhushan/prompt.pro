/**
 * PromptPro — PostHog Client Event Helpers
 *
 * Convenience wrappers for firing named events from client components.
 * Import `trackEvent` anywhere in a client component or server action response handler.
 *
 * Event naming convention: snake_case, object_action order
 *   e.g. "optimization_run", NOT "run_optimization"
 *
 * Privacy rules:
 *   - NEVER include prompt text or generated output in event properties
 *   - Include only metadata: mode, platform, credit_cost, score deltas, tier
 *
 * Loading:
 *   PostHog is downloaded only after the visitor accepts it, and only once the page is
 *   idle. Calls made in between wait for it in order; calls without consent are dropped.
 */

import type { PostHog } from "posthog-js"

type Action = (posthog: PostHog) => void

const CONSENT_KEY = "promptpro_cookie_consent"
const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY
/** False without a key, and after a failed download: the app works without analytics */
let available = Boolean(KEY) && KEY !== "phc_placeholder"

let client: PostHog | null = null
let loading = false
let waiting: Action[] = []
/** Who the visitor is. Kept from before consent, because it is only told to us once. */
let identity: Action | null = null

const hasConsent = () => localStorage.getItem(CONSENT_KEY) === "accepted"

/** Runs the action now, or once PostHog has loaded. Without consent it is dropped. */
function withPostHog(action: Action): void {
  if (typeof window === "undefined" || !available) return
  if (client) {
    action(client)
  } else if (hasConsent()) {
    waiting.push(action)
    load()
  }
}

function load(): void {
  if (loading) return
  loading = true
  const start = async () => {
    try {
      const { default: posthog } = await import("posthog-js")
      posthog.init(KEY!, {
        // Route through our /ingest proxy to bypass ad blockers
        api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || "/ingest",
        // Only create person profiles for identified (signed-in) users
        person_profiles: "identified_only",
        // Strict Opt-In by Default (GDPR/ePrivacy compliant: zero telemetry until user accepts)
        opt_out_capturing_by_default: !hasConsent(),
        // We fire pageviews manually via PageviewTracker (App Router requires it)
        capture_pageview: false,
        capture_pageleave: true,
        session_recording: {
          // Prompts may contain sensitive text — mask everything by default
          maskAllInputs: true,
          maskTextSelector: "[data-ph-mask]",
        },
      })
      client = posthog
      const actions = waiting
      waiting = []
      for (const action of actions) action(posthog)
    } catch {
      available = false
      waiting = []
    }
  }
  if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 3000 })
  else setTimeout(start, 500)
}

/** Record a page view. App Router page changes do not reload, so this is called for each one. */
export function trackPageview(url: string, pathname: string): void {
  const timestamp = new Date()
  withPostHog((posthog) =>
    posthog.capture("$pageview", { $current_url: url, $pathname: pathname }, { timestamp })
  )
}

/**
 * Fire a named PostHog event from any client-side context.
 * No-ops silently without consent or when PostHog is not configured.
 */
export function trackEvent(
  event: string,
  properties?: Record<string, string | number | boolean | null | undefined>
): void {
  const timestamp = new Date()
  withPostHog((posthog) => posthog.capture(event, properties, { timestamp }))
}

/**
 * Explicitly identify the current user.
 * Typically handled automatically by UserIdentifier in PostHogProvider,
 * but can be called imperatively after a delayed auth resolution.
 */
export function identifyUser(
  userId: string,
  traits?: Record<string, string | number | boolean | null | undefined>
): void {
  setIdentity((posthog) => posthog.identify(userId, traits))
}

/** Reset analytics identity — call on sign-out. */
export function resetUser(): void {
  setIdentity((posthog) => posthog.reset())
}

function setIdentity(action: Action): void {
  identity = action
  withPostHog(action)
}

/** Opt the current user out of event capture (respects privacy toggle). */
export function optOutCapturing(): void {
  waiting = []
  if (client) client.opt_out_capturing()
}

/** Opt the current user back in to event capture. */
export function optInCapturing(): void {
  // Consent given just now: nothing was kept from before it, except who this is
  if (!client && !loading && identity) withPostHog(identity)
  withPostHog((posthog) => posthog.opt_in_capturing())
}

export const optInPostHog = optInCapturing
export const optOutPostHog = optOutCapturing

