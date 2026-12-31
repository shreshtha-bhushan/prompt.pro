import type { Metadata } from "next"
import { OptimizationClient } from "./optimization-client"
import { auth } from "@clerk/nextjs/server"
import { readLibrary } from "@/lib/dashboard/library"
import { createClient } from "@/lib/supabase/server"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Prompt Optimizer | PromptPro",
  description:
    "Interactive prompt optimization workspace with multi-strategy decomposition, chain-of-thought, and token minimization.",
  robots: {
    index: false,
    follow: false,
  },
}

export default async function OptimizationPage() {
  const { userId } = await auth()

  if (!userId) {
    redirect("/login")
  }

  // Not awaited: the page is sent at once and the notes follow. Null: the browser asks for itself.
  const first = createClient().then((client) => readLibrary(client, userId)).catch(() => null)
  return <OptimizationClient first={first} />
}
