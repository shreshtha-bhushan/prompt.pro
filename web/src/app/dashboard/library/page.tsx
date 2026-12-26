import type { Metadata } from "next"
import { LibraryClient } from "./library-client"
import { auth } from "@clerk/nextjs/server"
import { createClient, getSupabaseToken } from "@/lib/supabase/server"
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

/** Null if the snippets could not be read; the browser then asks for them itself */
async function getSnippets(userId: string): Promise<any[] | null> {
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from("snippets")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
    return data
  } catch {
    return null
  }
}

export default async function LibraryPage() {
  const { userId } = await auth()

  if (!userId) {
    redirect("/login")
  }
  
  // Not awaited: the page is sent at once and the snippets follow
  const initialSnippets = getSnippets(userId)
  const token = await getSupabaseToken()

  return (
    <div className="w-full p-6 md:p-8 max-w-full overflow-x-hidden">
      <LibraryClient userId={userId} clerkToken={token} initialSnippets={initialSnippets} />
    </div>
  )
}
