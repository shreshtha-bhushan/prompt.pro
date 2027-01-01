/**
 * Find or create the profile row for a Clerk user.
 *
 * Never overwrites an existing row: a failed read is an error, not a missing
 * profile, and the insert does nothing on conflict. Two first requests, or a first
 * request racing a payment webhook, both end up with the same row.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export interface ClerkIdentity {
  email: string | null;
  fullName: string;
}

/**
 * Copies to the profile whether someone is an admin, which only Clerk knows, so that the database gives admins no limits.
 * Writes only when it changed. Before the migration that adds the column this fails, and nothing depends on it.
 */
export async function syncAdmin(supabase: SupabaseClient, profile: { clerk_id: string; is_admin?: boolean } | null, isAdmin: boolean): Promise<void> {
  if (!profile || (profile.is_admin ?? false) === isAdmin) return;
  const { error } = await supabase.from("profiles").update({ is_admin: isAdmin }).eq("clerk_id", profile.clerk_id);
  if (error) console.error("[syncAdmin] Error:", error.message);
}

export async function findOrCreateProfile(
  supabase: SupabaseClient,
  userId: string,
  getIdentity: () => Promise<ClerkIdentity>,
  /** Called once for each new account */
  onCreated?: () => void
): Promise<any> {
  const read = async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("clerk_id", userId)
      .maybeSingle();
    if (error) throw new Error(`profile read failed: ${error.message}`);
    return data;
  };

  const existing = await read();
  if (existing) return existing;

  const { email, fullName } = await getIdentity().catch(() => ({ email: null, fullName: "" }));

  // profiles.id references auth.users, so each profile needs a shadow user there.
  // Create first: listing users returns one page and gets slower with every signup.
  // If the email is taken, fall back to an address unique to this Clerk ID.
  const createAuthUser = async (address: string) => {
    const { data } = await supabase.auth.admin
      .createUser({
        email: address,
        email_confirm: true,
        user_metadata: { clerk_id: userId, full_name: fullName },
      })
      .catch(() => ({ data: null }));
    return data?.user?.id ?? null;
  };
  const authUserId =
    (await createAuthUser(email ?? `${userId}@promptpro.internal`)) ??
    (await createAuthUser(`${userId}_${Date.now()}@promptpro.internal`));

  if (!authUserId) {
    // A simultaneous request may have finished creating the profile meanwhile
    const created = await read();
    if (created) return created;
    throw new Error("could not create an auth user");
  }

  const { data: inserted, error } = await supabase
    .from("profiles")
    .upsert(
      {
        id: authUserId,
        clerk_id: userId,
        email,
        full_name: fullName || null,
        plan_tier: "free",
        plan_status: "none",
        credits_balance: 50,
      },
      { onConflict: "clerk_id", ignoreDuplicates: true }
    )
    .select()
    .maybeSingle();
  if (error) throw new Error(`profile insert failed: ${error.message}`);
  if (inserted) {
    onCreated?.();
    return inserted;
  }

  // Lost the race. Use the winner's row and remove the shadow user made above.
  const winner = await read();
  if (winner && winner.id !== authUserId) {
    await supabase.auth.admin.deleteUser(authUserId).catch(() => {});
  }
  return winner;
}
