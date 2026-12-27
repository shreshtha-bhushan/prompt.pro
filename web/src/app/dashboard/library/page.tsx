import type { Metadata } from "next"
import { LibraryClient } from "./library-client"
import { auth } from "@clerk/nextjs/server"
import { createClient, getSupabaseToken } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import type { Note, Project } from "@/lib/library-notes"

export const metadata: Metadata = {
  title: "Snippet Library | PromptPro",
  description:
    "Organize, manage, and synchronize reusable prompt templates, role personas, and modular context blocks.",
  robots: {
    index: false,
    follow: false,
  },
}

/** Null if the notes or projects could not be read; the browser then asks for them itself */
async function getLibrary(userId: string): Promise<{ notes: Note[]; projects: Project[] } | null> {
  try {
    const supabase = await createClient()
    const [notes, projects] = await Promise.all([
      supabase.from("snippets").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("projects").select("id, name").eq("user_id", userId).order("created_at"),
    ])
    if (!notes.data || !projects.data) return null
    return { notes: notes.data, projects: projects.data }
  } catch {
    return null
  }
}

export default async function LibraryPage() {
  const { userId } = await auth()

  if (!userId) {
    redirect("/login")
  }
  
  // Not awaited: the page is sent at once and the notes and projects follow
  const initialLibrary = getLibrary(userId)
  const token = await getSupabaseToken()

  return (
    <div className="w-full p-6 md:p-8 max-w-full overflow-x-hidden">
      <LibraryClient userId={userId} clerkToken={token} initialLibrary={initialLibrary} />
    </div>
  )
}
