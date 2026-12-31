import type { Metadata } from "next"
import { LibraryClient } from "./library-client"
import { auth } from "@clerk/nextjs/server"
import { createClient } from "@/lib/supabase/server"
import { readLibrary } from "@/lib/dashboard/library"
import { redirect } from "next/navigation"

export const metadata: Metadata = {
  title: "Snippet Library | PromptPro",
  description:
    "Organize, manage, and synchronize reusable prompt templates, role personas, and modular context blocks.",
  robots: {
    index: false,
    follow: false,
  },
}

export default async function LibraryPage() {
  const { userId } = await auth()
  if (!userId) redirect("/login")

  // Not awaited: the page is sent at once and the notes and projects follow. Null: the browser asks for itself.
  const first = createClient().then((client) => readLibrary(client, userId)).catch(() => null)
  return <LibraryClient first={first} />
}
