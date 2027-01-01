"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRefreshNumbers } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { deleteProject, saveProject } from "@/lib/dashboard/library"
import { trackEvent } from "@/lib/posthog"
import { countProjectBlocks, type Project } from "@/lib/library-notes"
import { Field, Form } from "@/ui/Form"
import { count } from "@/ui/lib/format"
import { Icon } from "@/ui/icons"
import { StateButton, useAction } from "@/ui/StateButton"
import { useSheet } from "@/ui/surfaces"
import { useToast } from "@/ui/Toast"

/** A new project, or another name for one */
export function ProjectForm({ project, onSaved }: { project?: Project; onSaved: (project: Project) => void }) {
  const { db, userId } = useDb()
  const sheet = useSheet()
  const refresh = useRefreshNumbers()
  const [id] = useState(() => project?.id ?? crypto.randomUUID()) // one for every try, so that a second one can't make a second project
  const saved = useRef<Project | null>(null)
  return (
    <Form focus button={project ? "Save name" : "Create project"} onSaved={() => { sheet.close(); if (saved.current) onSaved(saved.current) }} save={async ({ name }) => {
      const problem = await saveProject(db, userId, { id, name }, !project).catch(() => "Couldn’t save. Check your connection and try again.")
      if (problem) return { ok: false, code: "NOT_SAVED", message: problem }
      saved.current = { id, name }
      if (!project) trackEvent("project_created", { source: "dashboard" })
      refresh()
      return null
    }}>
      <Field label="Name" name="name" maxLength={60} placeholder="Acme website" defaultValue={project?.name} />
    </Form>
  )
}

/** The database deletes a project with its notes at once, so there is a question in place of Undo. It says how many notes go too, or does not offer it. */
export function DeleteProject({ project, rules, onDeleted }: { project: Project; rules: boolean; onDeleted: () => void }) {
  const { db, userId } = useDb()
  const sheet = useSheet()
  const toast = useToast()
  const refresh = useRefreshNumbers()
  const [notes, setNotes] = useState<number | null | undefined>() // null: could not be asked
  const ask = useCallback(() => countProjectBlocks(db, userId, project.id).catch(() => null), [db, userId, project.id])
  useEffect(() => {
    let away = false
    void ask().then((n) => { if (!away) setNotes(n) })
    return () => { away = true }
  }, [ask])
  const [state, run] = useAction(async () => {
    if (!(await deleteProject(db, userId, project.id).catch(() => false))) { toast("Couldn’t delete it. Check your connection and try again.", undefined, "bad"); return false }
    sheet.close()
    toast(`${project.name} deleted`)
    refresh()
    onDeleted()
  })
  const others = notes ? notes - (rules ? 1 : 0) : 0 // the rules are one of them
  const gone = [others > 0 && count(others, "note"), rules && notes ? (others > 0 ? "its rules" : "rules") : ""].filter(Boolean).join(" and ")
  return <>
    <p className="soft" role="status">{notes === undefined ? "Counting its notes…"
      : notes === null ? `Couldn’t check what is in ${project.name}, so nothing was deleted. Check your connection.`
      : `${!gone ? "It has no notes." : `Its ${gone} ${others === 1 && !rules ? "is" : "are"} deleted too.`} You can’t undo it.`}</p>
    <div className="two">
      <button type="button" className="ghost" onClick={sheet.close}>Keep project</button>
      {notes === null ? <button type="button" className="ghost" onClick={() => { setNotes(undefined); void ask().then(setNotes) }}>Try again</button>
        : <StateButton className="ghost red" icon={<Icon name="bin" size={18} />} state={state} disabled={notes === undefined} words={{ busy: "Deleting", bad: "Try again" }} onClick={() => void run()}>Delete project</StateButton>}
    </div>
  </>
}
