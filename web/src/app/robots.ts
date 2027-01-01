import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://app.promptpro.one";

  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/upgrade",
          "/terms",
          "/privacy",
          "/refunds",
          "/acceptable-use",
          "/data-retention",
          "/security",
          "/cookies",
          "/login",
          "/sign-up",
        ],
        disallow: [
          "/dashboard",
          "/dashboard/",
          "/admin",
          "/admin/",
          "/extension-linked",
          "/signout",
          "/unauthorized",
          "/api/",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
