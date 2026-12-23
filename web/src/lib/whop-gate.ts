/**
 * PromptPro — Shared Whop Subscription Gate Helper
 *
 * Mirrors /api/optimize's secondary live Whop check so canceled subscribers
 * cannot retain paid access while the DB profile still holds an old tier.
 */

export interface WhopGateOptions {
  userId: string;
  isAdmin: boolean;
  whopCustomerId: string | null | undefined;
  checkAccess: (whopCustomerId: string) => Promise<boolean>;
  downgradeProfile: (userId: string) => Promise<unknown>;
  onInactive?: () => Promise<void> | void;
}

export type WhopGateResult =
  | { allowed: true }
  | { allowed: false; code: "SUBSCRIPTION_INACTIVE" };

export async function enforceWhopSubscription(
  options: WhopGateOptions
): Promise<WhopGateResult> {
  const { userId, isAdmin, whopCustomerId, checkAccess, downgradeProfile, onInactive } =
    options;

  if (isAdmin || !whopCustomerId) {
    return { allowed: true };
  }

  const hasAccess = await checkAccess(whopCustomerId);
  if (hasAccess) {
    return { allowed: true };
  }

  await downgradeProfile(userId);
  if (onInactive) {
    await onInactive();
  }

  return { allowed: false, code: "SUBSCRIPTION_INACTIVE" };
}
