/** What someone is called in the dashboard. An account needs neither a name nor a username, but it has an email. */
export function nameFor({ fullName, username, email }: { fullName?: string | null; username?: string | null; email?: string | null }): string | null {
  return fullName?.trim() || username?.trim() || email?.split("@")[0].trim() || null;
}
