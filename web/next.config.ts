import type { NextConfig } from "next";
import path from "path";
import { contentSecurityPolicy } from "./src/lib/csp";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(__dirname),
  },
  // PostHog's addresses end with a slash. A redirect would lose events that are sent as a page closes.
  skipTrailingSlashRedirect: true,
  async redirects() {
    const moved = [
      // Before the dashboard had its own addresses. Anything after ? is kept.
      ...["history", "library", "optimization", "settings"].map((page) => ({ source: `/${page}`, destination: `/dashboard/${page}`, permanent: false })),
      { source: "/prompt-data", destination: "/dashboard/analytics", permanent: false },
      // The product's own website tells what PromptPro is
      ...["about", "demo"].map((page) => ({ source: `/${page}`, destination: "https://promptpro.one", permanent: false })),
    ];
    // Clerk's live keys work only on promptpro.one, so with them nobody could sign in at the old address.
    // Its /api and /ingest stay, for extensions that have not been updated yet.
    if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_live_")) return moved;
    return [
      ...moved,
      {
        source: "/:path((?!api/|ingest/|_next/).*)",
        has: [{ type: "host", value: "prompt-pro-liart.vercel.app" }],
        destination: "https://app.promptpro.one/:path",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return [
      // PostHog ingestion reverse proxy — bypasses ad blockers and keeps
      // extension CSP pointing at our own domain, not posthog.com
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/ingest/array/:path*",
        destination: "https://us-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  async headers() {
    return [
      {
        // Global Security Headers applied to all application routes
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
