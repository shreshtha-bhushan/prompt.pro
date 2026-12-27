"use client"

import * as React from "react"
import { useState, useEffect, useCallback, useMemo } from "react"
import { takeServerAnswer } from "@/lib/server-answer"
import { useAuth } from "@clerk/nextjs"
import { createFreshTokenClient } from "@/lib/supabase/client"
import { supabaseTokenOptions } from "@/lib/clerk-env"
import { countProjectBlocks, filterNotes, isContextNote, saveErrorMessage, sourceLabel, type Note, type Project } from "@/lib/library-notes"
import { ProjectControls } from "./project-controls"
import {
  BookOpen,
  Plus,
  Search,
  Copy,
  Check,
  Trash2,
  FolderOpen,
  Pencil,
} from "lucide-react"
import { LibrarySkeleton } from "@/components/skeletons/LibrarySkeleton"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

const NOTE_CATEGORIES = [
  { id: "all", label: "All Notes" },
  { id: "snippet", label: "Snippets" },
  { id: "context", label: "Context Blocks" },
]

const MAX_CONTENT_LENGTH = 20000

/** Shown until something is saved. It isn't in the database, so it can only be copied. */
const EXAMPLE_NOTE: Note = {
  id: "example",
  title: "Example: Senior Review",
  content: "Review this code for edge cases and efficiency. Ensure it follows modern standards.",
  type: "snippet",
  created_at: "2026-06-10T10:00:00Z",
}

type NoteForm = { id?: string; title: string; content: string; type: string; projectId: string | null }

export function LibraryClient({
  userId,
  clerkToken,
  initialLibrary,
}: {
  userId: string
  clerkToken: string | null
  initialLibrary: Promise<{ notes: Note[]; projects: Project[] } | null>
}) {
  const { getToken } = useAuth()
  const supabase = useMemo(
    () =>
      createFreshTokenClient(async () => {
        // The client asks for a token as soon as it is made, also while the server renders the page, where Clerk's getToken throws
        if (typeof window === "undefined") return clerkToken
        return (await getToken(supabaseTokenOptions())) ?? clerkToken
      }),
    [getToken, clerkToken]
  )

  const [snippets, setSnippets] = useState<Note[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [activeCategory, setActiveCategory] = useState("all")
  const [activeProject, setActiveProject] = useState<string | null>("all")
  const [searchQuery, setSearchQuery] = useState("")

  // The open note form, for a new note or an existing one
  const [form, setForm] = useState<NoteForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    const fromServer = await takeServerAnswer(initialLibrary)
    if (fromServer) {
      setSnippets(fromServer.notes)
      setProjects(fromServer.projects)
      setLoadFailed(false)
    } else {
      const [notes, projectList] = await Promise.all([
        supabase.from("snippets").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
        supabase.from("projects").select("id, name").eq("user_id", userId).order("created_at"),
      ])
      setSnippets(notes.data ?? [])
      setProjects(projectList.data ?? [])
      setLoadFailed(!!(notes.error || projectList.error))
    }
    setLoading(false)
  }, [supabase, userId, initialLibrary])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const openForm = (note?: Note) => {
    setFormError(null)
    setForm(
      note
        ? {
            id: note.id,
            title: note.title || "",
            content: note.content || "",
            type: isContextNote(note) ? "context" : "snippet",
            projectId: note.project_id ?? null,
          }
        : {
            title: "",
            content: "",
            type: activeProject === "all" && activeCategory !== "context" ? "snippet" : "context",
            projectId: activeProject === "all" ? null : activeProject,
          }
    )
  }

  const handleSave = async () => {
    if (!form || !form.title.trim() || !form.content.trim() || saving) return
    if (form.content.trim().length > MAX_CONTENT_LENGTH) {
      setFormError(`Notes can be up to ${MAX_CONTENT_LENGTH.toLocaleString("en-US")} characters.`)
      return
    }

    const values = {
      title: form.title.trim(),
      content: form.content.trim(),
      type: form.type,
      // Only context blocks can belong to a project
      project_id: form.type === "context" ? form.projectId : null,
    }
    setSaving(true)
    // An edit to a note deleted elsewhere creates it again rather than losing the text
    const { data, error } = await supabase
      .from("snippets")
      .upsert({ ...(form.id ? { id: form.id } : {}), user_id: userId, ...values })
      .select()
    setSaving(false)

    if (error || !data?.[0]) {
      setFormError(saveErrorMessage(error ?? { message: "" }, ""))
      return
    }
    const saved: Note = data[0]
    setSnippets((prev) =>
      prev.some((n) => n.id === saved.id) ? prev.map((n) => (n.id === saved.id ? saved : n)) : [saved, ...prev]
    )
    setForm(null)
  }

  const handleDelete = async (id: string) => {
    const { error } = await supabase
      .from("snippets")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)

    setActionError(error ? "Couldn't delete. Check your connection and try again." : null)
    if (!error) {
      setSnippets((prev) => prev.filter((item) => item.id !== id))
    }
  }

  const handleClearAll = async () => {
    if (snippets.length === 0) return
    const { error } = await supabase
      .from("snippets")
      .delete()
      .eq("user_id", userId)

    setActionError(error ? "Couldn't delete. Check your connection and try again." : null)
    if (!error) {
      setSnippets([])
    }
  }

  const saveProject = async (name: string, id?: string) => {
    const query = id
      ? supabase.from("projects").update({ name }).eq("id", id).eq("user_id", userId)
      : supabase.from("projects").insert({ user_id: userId, name })
    const { data, error } = await query.select("id, name")
    if (error) return saveErrorMessage(error, name)
    if (!data?.[0]) return "That project no longer exists."
    const saved: Project = data[0]
    setProjects((prev) => (id ? prev.map((p) => (p.id === id ? saved : p)) : [...prev, saved]))
    setActiveProject(saved.id)
    return null
  }

  const deleteProject = async (id: string) => {
    const { error } = await supabase.from("projects").delete().eq("id", id).eq("user_id", userId)
    if (error) return "Couldn't delete. Check your connection and try again."
    setProjects((prev) => prev.filter((p) => p.id !== id))
    setSnippets((prev) => prev.filter((n) => n.project_id !== id))
    setActiveProject("all")
    return null
  }

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const shownNotes = snippets.length === 0 && !loadFailed ? [EXAMPLE_NOTE] : snippets
  const filteredSnippets = filterNotes(shownNotes, {
    category: activeCategory,
    projectId: activeProject,
    query: searchQuery,
  })
  const projectName = (id?: string | null) => projects.find((p) => p.id === id)?.name
  const emptyTitle = searchQuery.trim()
    ? "Nothing matches your search."
    : projectName(activeProject)
      ? `No context in ${projectName(activeProject)} yet.`
      : "Nothing saved yet."

  return (
    <div className="flex-1 pt-6 px-8 pb-12 max-w-[1440px] mx-auto">
      {/* Apple Notes Header & Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-white mb-1">
            Prompt Library
          </h1>
          <p className="text-[14px] text-white/50">
            Apple Notes-style visual library for your system contexts, brand voices, and templates.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-[240px]">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search library notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-[36px] pl-9 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.07] text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/20"
            />
          </div>

          {/* Monotone Bin Icon -> turns red on hover -> opens Shadcn AlertDialog */}
          {snippets.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  title="Clear all prompt notes"
                  className="w-[36px] h-[36px] rounded-xl bg-[#1A1A1C] border border-white/[0.08] text-white/50 hover:text-red-400 hover:border-red-500/40 hover:bg-red-500/10 flex items-center justify-center transition-all shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-[#1A1A1C] border border-white/[0.1] text-white rounded-2xl max-w-md">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-[18px] font-semibold text-white">
                    Clear All Saved Notes?
                  </AlertDialogTitle>
                  <AlertDialogDescription className="text-[13px] text-white/60">
                    This will permanently delete all your prompt library notes and templates, including context blocks in every project. Your projects stay. This can&apos;t be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="mt-4 gap-2">
                  <AlertDialogCancel className="rounded-xl bg-white/[0.06] border border-white/[0.08] text-white/80 hover:bg-white/[0.1] hover:text-white text-[13px] h-9 px-4">
                    Cancel
                  </AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleClearAll}
                    className="rounded-xl bg-red-500/80 hover:bg-red-500 text-white font-medium text-[13px] h-9 px-4"
                  >
                    Clear All Notes
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}

          <button
            type="button"
            onClick={() => openForm()}
            className="inline-flex items-center gap-2 h-[36px] px-4 rounded-xl bg-white text-[#111111] text-[13px] font-semibold hover:bg-white/90 transition-all shadow-[0_2px_12px_rgba(255,255,255,0.15)] shrink-0"
              >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>

          <Dialog open={!!form} onOpenChange={(isOpen) => !isOpen && setForm(null)}>
            <DialogContent aria-describedby={undefined} className="bg-[#1A1A1C] border border-white/[0.07] text-white sm:max-w-[540px] p-6 rounded-2xl">
              <DialogHeader>
                <DialogTitle className="text-[18px] font-semibold text-white">
                  {form?.id ? "Edit note" : "Save Reusable Prompt Note"}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 mt-2">
                <div>
                  <label className="text-[12px] font-mono text-white/50 uppercase mb-1.5 block">
                    Category
                  </label>
                  <select
                    aria-label="Category"
                    value={form?.type ?? "snippet"}
                    onChange={(e) => setForm((f) => f && { ...f, type: e.target.value })}
                    className="w-full h-[38px] px-3 rounded-xl bg-[#151515] border border-white/[0.08] text-[13px] text-white focus:outline-none"
                  >
                    <option value="snippet">Prompt Snippet</option>
                    <option value="context">Context Block</option>
                  </select>
                </div>

                {form?.type === "context" && (
                  <div>
                    <label className="text-[12px] font-mono text-white/50 uppercase mb-1.5 block">
                      Project
                    </label>
                    <select
                      aria-label="Project for this block"
                      value={form.projectId ?? ""}
                      onChange={(e) => setForm((f) => f && { ...f, projectId: e.target.value || null })}
                      className="w-full h-[38px] px-3 rounded-xl bg-[#151515] border border-white/[0.08] text-[13px] text-white focus:outline-none"
                    >
                      <option value="">General</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="text-[12px] font-mono text-white/50 uppercase mb-1.5 block">
                    Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Executive Summary Tone"
                    maxLength={200}
                    value={form?.title ?? ""}
                    onChange={(e) => setForm((f) => f && { ...f, title: e.target.value })}
                    className="w-full h-[38px] px-3 rounded-xl bg-[#151515] border border-white/[0.08] text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/20"
                  />
                </div>

                <div>
                  <label className="text-[12px] font-mono text-white/50 uppercase mb-1.5 block">
                    Prompt Context Content
                  </label>
                  <textarea
                    rows={6}
                    placeholder="Enter the reusable system prompt or context..."
                    value={form?.content ?? ""}
                    onChange={(e) => setForm((f) => f && { ...f, content: e.target.value })}
                    className="w-full p-3 rounded-xl bg-[#151515] border border-white/[0.08] text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/20 font-mono leading-relaxed"
                  />
                </div>

                {formError && <p role="alert" className="text-[12px] text-red-400">{formError}</p>}

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setForm(null)}
                    className="h-[36px] px-4 rounded-xl border border-white/[0.08] text-[13px] text-white/70 hover:bg-white/[0.05]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!form?.title.trim() || !form?.content.trim() || saving}
                    className="h-[36px] px-5 rounded-xl bg-white text-[#111111] text-[13px] font-semibold hover:bg-white/90 disabled:opacity-50"
                  >
                    Save Note
                  </button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Apple Notes Category Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 mb-4 no-scrollbar">
        {NOTE_CATEGORIES.map((cat) => {
          const active = activeCategory === cat.id
          return (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`h-[34px] px-4 rounded-full text-[13px] font-medium transition-all whitespace-nowrap ${
                active
                  ? "bg-white text-[#111111] font-semibold shadow-[0_1px_8px_rgba(255,255,255,0.15)]"
                  : "bg-white/[0.04] border border-white/[0.06] text-white/60 hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              {cat.label}
            </button>
          )
        })}
      </div>

      <ProjectControls
        projects={projects}
        selected={activeProject}
        onSelect={setActiveProject}
        countBlocks={(id) => countProjectBlocks(supabase, userId, id)}
        onSave={saveProject}
        onDelete={deleteProject}
      />

      {actionError && <p role="alert" className="text-[13px] text-red-400 mb-4">{actionError}</p>}

      {loading ? (
        <LibrarySkeleton />
      ) : loadFailed ? (
        <div role="alert" className="text-[14px] text-white/60 text-center py-14">
          <p className="mb-4">Couldn&apos;t load your library. Check your connection and try again.</p>
          <button
            type="button"
            onClick={fetchAll}
            className="h-[36px] px-4 rounded-xl border border-white/[0.08] text-[13px] text-white/70 hover:bg-white/[0.05]"
          >
            Try again
          </button>
        </div>
      ) : filteredSnippets.length === 0 ? (
        /* Apple-Grade Empty State */
        <div className="card p-14 border border-white/[0.06] bg-[#1A1A1C] text-center max-w-lg mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mx-auto mb-4 text-white/60">
            <FolderOpen className="w-6 h-6" />
          </div>
          <h3 className="text-[20px] font-semibold text-white mb-2">
            {emptyTitle}
          </h3>
          <p className="text-[14px] text-white/50 mb-6">
            {searchQuery.trim()
              ? "Try another word, or clear the search."
              : "Save your brand voice, rules or decisions once, then add them to any chat."}
          </p>
          <button
            type="button"
            onClick={() => openForm()}
            className="inline-flex items-center gap-2 h-[38px] px-5 rounded-xl bg-white text-[#111111] text-[13px] font-semibold hover:bg-white/90 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>New Note</span>
          </button>
        </div>
      ) : (
        /* Apple Notes Visual Card Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredSnippets.map((item) => {
            const isCopied = copiedId === item.id
            const isCtx = isContextNote(item)
            const isExample = item.id === EXAMPLE_NOTE.id
            const source = isCtx ? sourceLabel(item) : null
            return (
              <div
                key={item.id}
                className={`card p-6 border transition-all flex flex-col justify-between group h-[225px] ${
                  isCtx
                    ? "border-[#30d158]/35 bg-gradient-to-br from-[#30d158]/[0.06] to-[#1A1A1C] shadow-[0_4px_24px_rgba(48,209,88,0.06)]"
                    : "border-white/[0.06] bg-[#1A1A1C] hover:bg-white/[0.03] hover:border-white/[0.12]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className={`inline-flex shrink-0 items-center h-[22px] px-2.5 rounded-full text-[10px] font-mono font-semibold uppercase ${
                        isCtx
                          ? "bg-[#30d158]/15 border border-[#30d158]/30 text-[#30d158]"
                          : "bg-white/[0.05] border border-white/[0.06] text-white/70"
                      }`}
                    >
                      {isCtx ? "CONTEXT BLOCK" : "SNIPPET"}
                    </span>

                    <span className="text-[11px] font-mono text-white/40 truncate">
                      {isCtx
                        ? projectName(item.project_id) ?? "General"
                        : new Date(item.created_at || Date.now()).toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                          })}
                    </span>
                  </div>

                  <h3 className="text-[16px] font-semibold text-white truncate mb-2">
                    {item.title}
                  </h3>

                  {/* One line less of text when the source needs it: the card's height is fixed */}
                  <p className={`text-[13px] text-white/60 ${source ? "line-clamp-2" : "line-clamp-3"} font-mono leading-relaxed`}>
                    {item.content}
                  </p>

                  {source && (
                    <p className="mt-1 text-[11px] font-mono text-white/40 truncate">
                      {source.href ? (
                        <a href={source.href} target="_blank" rel="noopener noreferrer" className="underline hover:text-white">
                          {source.text}
                        </a>
                      ) : (
                        source.text
                      )}
                    </p>
                  )}
                </div>

                {/* Footer Toolbar */}
                <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, item.content || "")}
                      className="inline-flex items-center gap-1.5 h-[30px] px-3 rounded-lg bg-white/[0.04] border border-white/[0.06] text-[12px] font-medium text-white/70 hover:text-white hover:bg-white/[0.08] transition-all"
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#30d158]" />
                          <span className="text-[#30d158]">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Note</span>
                        </>
                      )}
                    </button>
                  </div>

                  {!isExample && (
                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => openForm(item)}
                        title="Edit note"
                        aria-label={`Edit ${item.title}`}
                        className="p-1.5 rounded-lg text-white/20 hover:text-white hover:bg-white/[0.04] transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        title="Delete note"
                        aria-label={`Delete ${item.title}`}
                        className="p-1.5 rounded-lg text-white/20 hover:text-[--danger] hover:bg-white/[0.04] transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
