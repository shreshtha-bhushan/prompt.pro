/** Content-Security-Policy for every route. Clerk runs on accounts.dev with test keys and on our own domain with live ones. Whop's checkout runs in its own frames on cdn.whop.com. */
export const contentSecurityPolicy = `
  default-src 'self';
  script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.clerk.accounts.dev https://clerk.promptpro.one https://*.clerk.com https://*.protect.clerk.com https://challenges.cloudflare.com https://us-assets.i.posthog.com https://cdn.whop.com;
  style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  img-src 'self' data: blob: https://img.clerk.com https://images.clerk.dev https://*.supabase.co;
  font-src 'self' data: https://fonts.gstatic.com;
  connect-src 'self' https://*.clerk.accounts.dev https://clerk.promptpro.one https://*.clerk.com https://*.protect.clerk.com:* https://*.supabase.co wss://*.supabase.co https://us.i.posthog.com https://us-assets.i.posthog.com https://api.whop.com https://openrouter.ai;
  frame-src 'self' https://challenges.cloudflare.com https://*.clerk.accounts.dev https://clerk.promptpro.one https://*.protect.clerk.com https://cdn.whop.com;
  worker-src 'self' blob:;
  frame-ancestors 'none';
  base-uri 'self';
  form-action 'self';
`.replace(/\s{2,}/g, " ").trim();
