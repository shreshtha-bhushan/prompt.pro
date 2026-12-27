"use client"

import { useRef, useState } from "react"
import { FolderPlus, Pencil, Trash2 } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { deleteProjectWarning, type Project } from "@/lib/library-notes"

const selectClass =
  "h-[34px] max-w-[260px] px-3 rounded-xl bg-[#151515] border border-white/[0.08] text-[13px] text-white focus:outline-none focus:border-white/20"
const iconButtonClass =
  "h-[34px] w-[34px] rounded-xl bg-white/[0.04] border border-white/[0.06] text-white/50 flex items-center justify-center transition-colors"

/** Picks which project's notes are shown, and creates, renames and deletes projects. */
export function ProjectControls({
  projects,
  selected,
  onSelect,
  countBlocks,
  onSave,
  onDelete,
}: {
  projects: Project[]
  /** "all", null for blocks shared by all projects, or a project's id */
  selected: string | null
  onSelect: (id: string | null) => void
  /** Resolves to null when the server can't be asked */
  countBlocks: (id: string) => Promise<number | null>
  /** Creates a project, or renames it when an id is given. Resolves to an error message, or null. */
  onSave: (name: string, id?: string) => Promise<string | null>
  onDelete: (id: string) => Promise<string | null>
}) {
  const [form, setForm] = useState<{ id?: string; name: string } | null>(null)
  const [deleting, setDeleting] = useState<Project | null>(null)
  const [blockCount, setBlockCount] = useState<number | null>(null) // null until the server has answered
  const deletingId = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const current = projects.find((p) => p.id === selected)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form || !form.name.trim() || busy) return
    setBusy(true)
    const problem = await onSave(form.name.trim(), form.id)
    setBusy(false)
    setError(problem)
    if (!problem) setForm(null)
  }

  /** Asks how many blocks go with it before offering to delete. */
  const openDelete = async (project: Project) => {
    setError(null)
    setBlockCount(null)
    setDeleting(project)
    deletingId.current = project.id
    const count = await countBlocks(project.id)
    if (deletingId.current !== project.id) return // closed, or another project's dialog is open
    setBlockCount(count)
    if (count === null) setError("Couldn't check this project's blocks. Check your connection and try again.")
  }

  const closeDelete = () => {
    deletingId.current = null
    setDeleting(null)
  }

  const confirmDelete = async (e: React.MouseEvent) => {
    e.preventDefault() // stay open until the server answers
    if (!deleting || blockCount === null || busy) return
    setBusy(true)
    const problem = await onDelete(deleting.id)
    setBusy(false)
    setError(problem)
    if (!problem) closeDelete()
  }

  const open = (next: { id?: string; name: string }) => {
    setError(null)
    setForm(next)
  }

  return (
    <div className="flex items-center gap-2 mb-8">
      <select
        aria-label="Project"
        value={selected ?? "shared"}
        onChange={(e) => onSelect(e.target.value === "shared" ? null : e.target.value)}
        className={selectClass}
      >
        <option value="all">Everything</option>
        <option value="shared">All projects (shared blocks)</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>

      {current && (
        <>
          <button
            type="button"
            title={`Rename ${current.name}`}
            aria-label={`Rename ${current.name}`}
            onClick={() => open({ id: current.id, name: current.name })}
            className={`${iconButtonClass} hover:text-white hover:bg-white/[0.08]`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title={`Delete ${current.name}`}
            aria-label={`Delete ${current.name}`}
            onClick={() => openDelete(current)}
            className={`${iconButtonClass} hover:text-red-400 hover:border-red-500/40 hover:bg-red-500/10`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => open({ name: "" })}
        className="inline-flex items-center gap-2 h-[34px] px-3 rounded-xl bg-white/[0.04] border border-white/[0.06] text-[13px] text-white/70 hover:text-white hover:bg-white/[0.08] transition-colors"
      >
        <FolderPlus className="w-3.5 h-3.5" />
        <span>New project</span>
      </button>

      <Dialog open={!!form} onOpenChange={(isOpen) => !isOpen && setForm(null)}>
        <DialogContent aria-describedby={undefined} className="bg-[#1A1A1C] border border-white/[0.07] text-white sm:max-w-[420px] p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-[18px] font-semibold text-white">
              {form?.id ? "Rename project" : "New project"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4 mt-2">
            <input
              type="text"
              aria-label="Project name"
              placeholder="e.g. a client's name"
              maxLength={60}
              value={form?.name ?? ""}
              onChange={(e) => setForm((f) => f && { ...f, name: e.target.value })}
              className="w-full h-[38px] px-3 rounded-xl bg-[#151515] border border-white/[0.08] text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/20"
            />
            {error && <p role="alert" className="text-[12px] text-red-400">{error}</p>}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="h-[36px] px-4 rounded-xl border border-white/[0.08] text-[13px] text-white/70 hover:bg-white/[0.05]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!form?.name.trim() || busy}
                className="h-[36px] px-5 rounded-xl bg-white text-[#111111] text-[13px] font-semibold hover:bg-white/90 disabled:opacity-50"
              >
                {form?.id ? "Rename" : "Create"}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(isOpen) => !isOpen && closeDelete()}>
        <AlertDialogContent className="bg-[#1A1A1C] border border-white/[0.1] text-white rounded-2xl max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[18px] font-semibold text-white">Delete project?</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] text-white/60">
              {deleting &&
                (blockCount !== null
                  ? deleteProjectWarning(deleting.name, blockCount)
                  : error
                    ? `${deleting.name} was not deleted.`
                    : `Checking what is in ${deleting.name}…`)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert" className="text-[12px] text-red-400">{error}</p>}
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel className="rounded-xl bg-white/[0.06] border border-white/[0.08] text-white/80 hover:bg-white/[0.1] hover:text-white text-[13px] h-9 px-4">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={blockCount === null || busy}
              className="rounded-xl bg-red-500/80 hover:bg-red-500 text-white font-medium text-[13px] h-9 px-4 disabled:opacity-50"
            >
              Delete project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
