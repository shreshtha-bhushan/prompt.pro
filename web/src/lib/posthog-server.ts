import { PostHog } from "posthog-node";

let _client: PostHog | null = null;

function getClient(): PostHog {
  if (!_client) {
    const apiKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    // What we do while developing, or on a preview of a branch, must not be counted with real customers
    const practice = process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview";
    if (!apiKey || apiKey === "phc_placeholder" || practice) {
      // Return a no-op stub when key is not configured yet
      return {
        capture: () => {},
        identify: () => {},
        flush: async () => {},
      } as unknown as PostHog;
    }
    _client = new PostHog(apiKey, {
      // Server-side calls go directly to PostHog, not through the /ingest proxy
      host: "https://us.i.posthog.com",
      // Disable batching in serverless — events must flush before function terminates
      flushAt: 1,
      flushInterval: 0,
    });
  }
  return _client;
}

// Reuse the SDK transport across warm requests. A request must never close
// another request's client or change the outcome of an accepted payment.
export const posthogServer = {
  capture(event: Parameters<PostHog["capture"]>[0]) {
    try {
      getClient().capture(event);
    } catch {
      console.warn("Telemetry capture failed");
    }
  },
};

export function getPostHogClient() {
  return posthogServer;
}

export async function flushPosthog() {
  try {
    await _client?.flush();
  } catch {
    console.warn("Telemetry flush failed");
  }
}
