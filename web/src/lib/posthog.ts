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
 *   - Recordings and click tracking hide all text; addresses lose their query (tracking-privacy.ts)
 *
 * Loading:
 *   PostHog is downloaded only after the visitor accepts it, and only once the page is
 *   idle. Calls made in between wait for it in order; calls without consent are dropped.
 */

import type { PostHog } from "posthog-js"
import { readConsent } from "./consent"
import { bareAddress, maskAttribute, withBareAddresses } from "./tracking-privacy"

type Action = (posthog: PostHog) => void

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY
/** False without a key, while developing, and after a failed download: the app works without analytics */
let available = Boolean(KEY) && KEY !== "phc_placeholder" && process.env.NODE_ENV !== "development"

let client: PostHog | null = null
let loading = false
let waiting: Action[] = []
/** Who the visitor is. Kept from before consent, because it is only told to us once. */
let identity: Action | null = null

const hasConsent = () => readConsent() === "accepted"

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
        // We fire pageviews manually via PageviewTracker (App Router requires it)
        capture_pageview: false,
        capture_pageleave: true,
        // Not used here, and its request carries the whole first address, query and all
        advanced_disable_feature_flags: true,
        // The screen shows prompts, notes and project names, so none of its text leaves the browser
        mask_all_text: true,
        mask_all_element_attributes: true,
        session_recording: {
          maskAllInputs: true,
          maskTextSelector: "*",
          maskAttributeFn: maskAttribute,
          maskCapturedNetworkRequestFn: (request) => ({ ...request, name: request.name && bareAddress(request.name) }),
        },
        before_send: (event) =>
          event && event.event !== "$snapshot"
            ? { ...event, properties: withBareAddresses(event.properties), ...(event.$set && { $set: withBareAddresses(event.$set) }), ...(event.$set_once && { $set_once: withBareAddresses(event.$set_once) }) }
            : event,
      })
      resume(posthog)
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

/** PostHog remembers an earlier Decline by itself. This is only called with consent. */
const resume: Action = (posthog) => {
  if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false })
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

/**
 * Forget the account after signing out. A visitor who never signed in stays the same person:
 * otherwise nobody who comes from the landing page could be followed to the sign-up.
 */
export function resetUser(): void {
  identity = null
  withPostHog((posthog) => {
    if (posthog.get_distinct_id().startsWith("user_")) posthog.reset()
  })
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

/** Consent given just now. Nothing was kept from before it, except who this is and the page that is open. */
export function optInCapturing(): void {
  withPostHog(resume)
  if (identity) withPostHog(identity)
  trackPageview(window.location.href, window.location.pathname)
}
