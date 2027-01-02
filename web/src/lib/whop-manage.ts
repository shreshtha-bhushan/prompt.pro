/**
 * Where a customer changes, cancels or looks up what they pay.
 * whop.com/hub is not that page: a seller who opens it lands in their own dashboard.
 */

/** The orders of whoever is signed in to Whop: https://docs.whop.com/memberships-and-access/cancellations-and-refunds/cancel-a-subscription */
export const WHOP_ORDERS_URL = "https://whop.com/@me/settings/orders/";

function onWhop(link: string): boolean {
  if (!URL.canParse(link)) return false;
  const { protocol, hostname } = new URL(link);
  return protocol === "https:" && (hostname === "whop.com" || hostname.endsWith(".whop.com"));
}

/** Whop's page for this one membership, or the customer's orders when there is no such link. */
export async function manageLink(
  membershipId: string | null | undefined,
  retrieve: (id: string) => Promise<{ manage_url: string | null }>
): Promise<string> {
  if (!membershipId) return WHOP_ORDERS_URL;
  try {
    const { manage_url } = await retrieve(membershipId);
    if (manage_url && onWhop(manage_url)) return manage_url;
    // Whop leaves it out when the key lacks the member:manage permission
    console.error("[billing] Whop gave no manage_url. Check that WHOP_API_KEY has the member:manage permission");
  } catch (err) {
    console.error("[billing] The membership could not be read from Whop:", err);
  }
  return WHOP_ORDERS_URL;
}
