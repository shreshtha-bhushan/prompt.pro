/**
 * Settings that depend on which Clerk instance this deployment uses.
 * Production keys (pk_live_) only work on promptpro.one; local and preview
 * deployments use development keys and must not be tied to those origins.
 */
export function isClerkProduction(): boolean {
  return (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || "").startsWith("pk_live_");
}

/** Origins whose session tokens we accept. Undefined turns the check off (development keys). */
export function clerkAuthorizedParties(): string[] | undefined {
  return isClerkProduction()
    ? ["https://app.promptpro.one", "https://promptpro.one"]
    : undefined;
}

/**
 * getToken() options for Supabase. Production uses Clerk's native Supabase
 * integration (the plain session token); the development instance still uses
 * the older "supabase" JWT template.
 */
export function supabaseTokenOptions(): { template: string } | undefined {
  return isClerkProduction() ? undefined : { template: "supabase" };
}
