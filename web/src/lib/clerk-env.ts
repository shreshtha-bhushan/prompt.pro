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
 * The same check for one token. Clerk names the site ("azp") only in tokens it gives to a
 * page. Those our server makes for the extension (/api/extension/token) have none, and
 * would always be refused. Reading the token before it is verified is safe: the caller
 * still verifies its signature, so nobody can take the claim out.
 *
 * Not for cookies, which a page on another subdomain could make a browser send.
 */
export function tokenAuthorizedParties(token: string): string[] | undefined {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    if (typeof claims.sub === "string" && !("azp" in claims)) return undefined;
  } catch {
    // Unreadable: Clerk will refuse it
  }
  return clerkAuthorizedParties();
}

/** For clerkMiddleware. Reads the header exactly as Clerk does, which else uses the cookie. */
export function bearerAuthorizedParties(authorization: string | null): string[] | undefined {
  const [scheme, token] = (authorization ?? "").split(" ", 2);
  return scheme === "Bearer" && token ? tokenAuthorizedParties(token) : clerkAuthorizedParties();
}

/**
 * getToken() options for Supabase. Production uses Clerk's native Supabase
 * integration (the plain session token); the development instance still uses
 * the older "supabase" JWT template.
 */
export function supabaseTokenOptions(): { template: string } | undefined {
  return isClerkProduction() ? undefined : { template: "supabase" };
}
