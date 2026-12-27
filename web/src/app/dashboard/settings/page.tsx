import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { getSupabaseToken } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import { SettingsClient } from "./settings-client"

export const metadata: Metadata = {
  title: "Account Settings | PromptPro",
  description:
    "Manage your PromptPro profile preferences, Chrome extension integration tokens, and workspace defaults.",
  robots: {
    index: false,
    follow: false,
  },
}

export default async function SettingsPage() {
  const { userId } = await auth()

  if (!userId) {
    redirect("/login")
  }
  
  const token = await getSupabaseToken()

  return (
    <div className="w-full p-6 md:p-8 max-w-full overflow-x-hidden">
      <SettingsClient userId={userId} clerkToken={token} />
    </div>
  )
}
