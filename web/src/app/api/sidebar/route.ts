/**
 * PromptPro — /api/sidebar — Current sidebar numbers for the signed-in user.
 *
 * A click inside the dashboard keeps the sidebar on screen, so it asks here for its
 * counts, credits and streak instead of getting them from a page reload.
 */

import { NextResponse } from "next/server"
import { auth } from "@clerk/nextjs/server"
import { getSidebarData } from "@/lib/sidebar-data"

export const dynamic = "force-dynamic"

const headers = { "Cache-Control": "private, no-store" }

export async function GET() {
  const { userId } = await auth()
  if (!userId) {
    return NextResponse.json({ error: "unauthorized", code: "AUTH_REQUIRED" }, { status: 401, headers })
  }
  return NextResponse.json(await getSidebarData(userId), { headers })
}
