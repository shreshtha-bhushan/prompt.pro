"use client"

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { useConfirm } from "@/ui/Confirm"
import { useDb } from "@/components/workspace/db"
import { Go } from "@/components/workspace/Go"
import { useEdits, useSwitches } from "@/lib/dashboard/edits"
import { changeRules, findRule, isRules, type Library } from "@/lib/dashboard/library"
import { isOn, isRuleOn, readSwitches, setRuleSwitch, setSwitch } from "@/lib/dashboard/note-switches"
import type { Note, Project } from "@/lib/library-notes"
import { howChecked, parseRules } from "@/lib/shared"
import { Icon } from "@/ui/icons"
import { StateButton, useAction } from "@/ui/StateButton"
import { Switch } from "@/ui/Switch"
import { useToast } from "@/ui/Toast"

const LONGEST = 200 // as in the side panel
const FAILED = { state: "failed" as const, message: "Couldn’t save. Check your connection and try again." }
/** One line, without the dash that a list starts with */
const clean = (text: string) => parseRules(text.replace(/\s+/g, " "))[0] ?? ""

/** Under these names the unsaved words of a project's rules are kept: of a new one, and of the one that is being changed. */
export const ruleDrafts = (projectId: string): [adding: string, changing: string] => [`rules:${projectId}`, `rule:${projectId}`]

interface Props {
  project: Project
  row: Note | null
  /** Set when the plan has no room for the note that holds the rules */
  limit: { title: string; says: string } | null
  patch: (change: (library: Library) => Library) => void
}

/** What every reply in a project must follow, one rule on each line. Changed in place. */
export function RulesPane({ project, row, limit, patch }: Props) {
  const { db, userId } = useDb()
  const toast = useToast()
  const confirm = useConfirm()
  const edits = useEdits(userId, "note")
  const switches = useSwitches(userId)
  const pane = useRef<HTMLDivElement>(null)
  const [adding, changing] = ruleDrafts(project.id)
  const rules = parseRules(row?.content ?? "")
  const fresh = edits.get(adding)?.content ?? ""
  const draft = edits.get(changing) // `title` is the place it had, `base` its words
  const at = draft ? findRule(rules, { text: draft.base, at: Number(draft.title) }) : -1
  const [problem, setProblem] = useState<{ where: string; text: string } | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  useEffect(() => {
    if (focus === null) return
    const all = [...pane.current!.querySelectorAll<HTMLElement>("[data-rule]")]
    ;(all.find((one) => one.dataset.rule === focus) ?? pane.current!.querySelector<HTMLElement>("input"))?.focus({ preventScroll: true })
    setFocus(null) // eslint-disable-line react-hooks/set-state-in-effect -- once for every change
  }, [focus])

  const newId = useRef("")
  const send = async (edit: (list: string[]) => string[] | null) => {
    newId.current ||= crypto.randomUUID() // the same for every try, so that a second one can't make a second note
    const answer = await changeRules(db, userId, project.id, edit, newId.current).catch(() => FAILED)
    if (answer.state === "saved") {
      if (answer.row?.id === newId.current) newId.current = ""
      patch((old) => ({ ...old, items: [...old.items.filter((item) => !(isRules(item) && item.project_id === project.id)), ...(answer.row ? [answer.row] : [])] }))
    }
    return answer
  }
  const trouble = (where: string, text: string) => { setProblem({ where, text }); return false as const }

  const [addState, add] = useAction(async (typed: string) => {
    setProblem(null)
    const rule = clean(typed)
    if (!rule) return trouble(adding, "Write the rule in words.")
    if (rules.includes(rule)) return trouble(adding, "This rule is in the list already.")
    const answer = await send((list) => (list.includes(rule) ? null : [...list, rule]))
    if (answer.state === "failed") return trouble(adding, answer.message)
    if (answer.row) setRuleSwitch(userId, answer.row.id, rule, true) // also one that was off before it was deleted
    if (edits.latest(adding)?.content === typed) edits.clear(adding)
    pane.current?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true })
  })
  const [saveState, save] = useAction(async () => {
    if (!draft) return
    setProblem(null)
    const rule = clean(draft.content)
    if (!rule) return trouble(changing, "Write the rule in words.")
    const was = { text: draft.base, at: Number(draft.title) }
    const answer = await send((list) => { const now = findRule(list, was); return now < 0 ? [...list, rule] : list[now] === rule ? null : list.with(now, rule) })
    if (answer.state === "failed") return trouble(changing, answer.message)
    if (answer.row && row) setRuleSwitch(userId, answer.row.id, rule, isRuleOn(row.id, draft.base, readSwitches(userId)))
    const latest = edits.latest(changing)
    if (latest?.base !== draft.base || latest.title !== draft.title) return // another one is open by now
    if (latest.content === draft.content) { edits.clear(changing); setFocus(rule) }
    else edits.set(changing, { title: String(findRule(parseRules(answer.row?.content ?? ""), { text: rule, at })), content: latest.content, base: rule }) // typed meanwhile
  })
  const change = (rule: string, i: number) => {
    if (draft && draft.content !== draft.base) {
      trouble(changing, "Save or cancel this rule first.")
      return pane.current?.querySelector<HTMLElement>(".rule-edit input")?.focus()
    }
    setProblem(null)
    edits.set(changing, { title: String(i), content: rule, base: rule })
  }
  const giveUp = () => { if (draft) setFocus(draft.base); setProblem(null); edits.clear(changing) }
  const [dropState, drop] = useAction(async () => {
    if (!draft) return
    setProblem(null)
    const was = { text: draft.base, at: Math.max(at, 0) }
    const on = !row || isOn(row, readSwitches(userId))
    const used = !row || isRuleOn(row.id, was.text, readSwitches(userId))
    const answer = await send((list) => { const now = findRule(list, was); return now < 0 ? null : list.toSpliced(now, 1) })
    if (answer.state === "failed") return trouble(changing, "Couldn’t delete it. Check your connection and try again.")
    edits.clear(changing)
    setFocus(rules[was.at + 1] ?? rules[was.at - 1] ?? "")
    const undo = async () => {
      const back = await send((list) => list.toSpliced(was.at, 0, was.text))
      if (back.state === "failed") toast("Couldn’t undo it. Check your connection.", () => void undo(), "bad")
      else if (back.row) {
        if (!on) setSwitch(userId, back.row.id, false)
        setRuleSwitch(userId, back.row.id, was.text, used)
      }
    }
    toast("Rule deleted", () => void undo())
  })

  const ask = async () => { if (draft && await confirm({ title: "Delete this rule?", says: `“${draft.base}” no longer counts in ${project.name}. Right after, you can still undo it.` })) void drop() }

  const says = (where: string) => problem?.where === where && <p className="why warn" role="alert">{problem.text}</p>
  const form = draft && (
    <form key="changing" className="rule-edit" onSubmit={(e: FormEvent) => { e.preventDefault(); void save() }}>
      <input name="rule" aria-label="Rule" maxLength={Math.max(LONGEST, draft.base.length)} autoComplete="off" autoFocus value={draft.content} onChange={(e) => edits.set(changing, { ...draft, content: e.target.value })}
        onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); giveUp() } }} />
      <p className="why">{at < 0 ? "This rule was deleted somewhere else. Saving adds it again." : howChecked(clean(draft.content) || draft.base)}</p>
      {says(changing)}
      <div className="rule-do">
        <StateButton type="submit" className="cta sm" state={saveState === "ok" ? "" : saveState} words={{ busy: "Saving", bad: "Try again" }}>Save rule</StateButton>
        <button type="button" className="ghost sm" onClick={giveUp}>Cancel</button>
        {at >= 0 && <StateButton className="ghost sm red" icon={<Icon name="bin" size={16} />} state={dropState === "ok" ? "" : dropState} words={{ busy: "Deleting", bad: "Try again" }} onClick={() => void ask()}>Delete</StateButton>}
      </div>
    </form>
  )
  const full = !row && limit
  return (
    <div ref={pane} className="rules in">
      <h2 className="title">Rules</h2>
      <p className="meta">In {project.name} · Added first, before the notes</p>
      {full ? <Full title={full.title}>{full.says}</Full> : (
        <form className="rule-new" onSubmit={(e) => { e.preventDefault(); void add(fresh) }}>
          <label><span>New rule</span><input name="new-rule" maxLength={LONGEST} autoComplete="off" placeholder="Never say “cheap”" value={fresh}
            onChange={(e) => { setProblem(null); if (e.target.value) edits.set(adding, { title: "", content: e.target.value, base: "" }); else edits.clear(adding) }} /></label>
          <StateButton type="submit" className={rules.length && !fresh ? "ghost" : "cta"} state={addState === "ok" ? "" : addState} disabled={!fresh.trim()} words={{ busy: "Saving", bad: "Try again" }}>Add rule</StateButton>
          <p className="why" role="status">{clean(fresh) ? howChecked(clean(fresh)) : "Put exact words in quotes, and we can look for them."}</p>
          {says(adding)}
        </form>
      )}
      {!full && !rules.length && !draft && <p className="soft rule-none">No rules yet. Write one in your own words, such as “No more than 60 words”.</p>}
      {(rules.length > 0 || draft) && <ul className="grp rule-list" aria-label="Rules">
        {rules.map((rule, i) => (
          <li key={`${i} ${rule}`}>{form && i === at ? form : <>
            <button type="button" className="row" data-rule={rule} aria-label={`Edit rule: ${rule}`} onClick={() => change(rule, i)}>
              <span className="tx wrap long"><b>{rule}</b><small>{howChecked(rule)}</small></span>
            </button>
            {row && <Switch label={`Use “${rule}”`} checked={isRuleOn(row.id, rule, switches)} onChange={(on) => setRuleSwitch(userId, row.id, rule, on)} />}
          </>}</li>
        ))}
        {form && at < 0 && <li>{form}</li>}
      </ul>}
      {rules.length > 0 && <p className="why">A rule that is off stays here, but the AI doesn’t get it. To check a reply against them, open PromptPro’s side panel beside the chat.</p>}
    </div>
  )
}

const Full = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="tell rule-full"><span><b>{title}</b><br />{children} Rules count as one note.</span><Go className="ghost sm" href="/dashboard/billing">See plans</Go></div>
)
