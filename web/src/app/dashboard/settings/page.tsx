import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import { SettingsClient } from "./settings-client"

export const metadata: Metadata = { title: "Settings | PromptPro", description: "How PromptPro works in your chats, and your account.", robots: { index: false, follow: false } }

export default async function SettingsPage() {
  const { userId } = await auth()
  if (!userId) redirect("/login")
  return <SettingsClient />
}
