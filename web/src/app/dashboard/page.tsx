import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import { readHome } from "@/lib/dashboard/home"
import { createClient } from "@/lib/supabase/server"
import { HomeClient } from "./home-client"

export const metadata: Metadata = { title: "Home | PromptPro", robots: { index: false, follow: false } }

export default async function DashboardHome() {
  const { userId } = await auth()
  if (!userId) redirect("/login")

  // Not awaited: the page is sent at once and the rows follow. Null: the browser asks for itself.
  const first = createClient().then((client) => readHome(client, userId, Date.now())).catch(() => null)
  return <HomeClient first={first} />
}
