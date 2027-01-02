import { auth } from "@clerk/nextjs/server"
import { NextResponse, type NextRequest } from "next/server"
import { getAdminClient } from "@/lib/supabase/admin"
import { manageLink } from "@/lib/whop-manage"

export const dynamic = "force-dynamic"

/** Sends the signed-in customer to their own membership on Whop. The id comes from their profile, never from the address. */
export async function GET(request: NextRequest) {
  const { userId } = await auth()
  if (!userId) return NextResponse.redirect(new URL("/login", request.url))

  const { data, error } = await getAdminClient()
    .from("profiles")
    .select("whop_membership_id")
    .eq("clerk_id", userId)
    .maybeSingle()
  if (error) console.error("[billing] The membership could not be looked up:", error)

  const link = await manageLink(data?.whop_membership_id, async (id) => {
    const { whop } = await import("@/lib/whop")
    return whop.memberships.retrieve(id, { timeout: 4_000, maxRetries: 0 })
  })
  return NextResponse.redirect(link, { headers: { "Cache-Control": "private, no-store" } })
}
