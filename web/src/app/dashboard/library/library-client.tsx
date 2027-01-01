"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { useCallback, useEffect, useRef, useState } from "react"
import { useConfirm } from "@/ui/Confirm"
import { useNumbersLater, useRefreshNumbers } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { Editor } from "@/components/workspace/Editor"
import { Filters } from "@/ui/Filters"
import { SOURCES, TEXT_SORTS as SORTS, USES } from "@/ui/lib/arrange"
import { useRoom } from "@/components/workspace/frame"
import { Gets } from "@/components/workspace/Gets"
import { Go } from "@/components/workspace/Go"
import { Inspector, useInspector } from "@/components/workspace/Inspector"
import { Empty, FindBar, focusRow, ListRow, listShows, useListKeys } from "@/components/workspace/List"
import { Split } from "@/components/workspace/Split"
import { Tool, Toolbar, Tools } from "@/components/workspace/Toolbar"
import { Bones } from "@/components/workspace/Waiting"
import { setAddress } from "@/lib/dashboard/address"
import { putDraft } from "@/lib/dashboard/draft"
import { useEdits, useSwitches, type Draft } from "@/lib/dashboard/edits"
import { download, exportName, exportText } from "@/lib/dashboard/export"
import { readLastProject, setLastProject } from "@/lib/dashboard/last-project"
import { addItem, arrange, changeItem, clearPrompts, deleteItem, moveNote, notesOf, promptsOf, readLibrary, rulesOf, type Kind, type Library, type Saved, type Sort } from "@/lib/dashboard/library"
import { inUse, isOn, isRuleOn, notesInUse, rulesTold, setSwitch, tally } from "@/lib/dashboard/note-switches"
import { projectHref } from "@/lib/dashboard/places"
import { useUndoDelete } from "@/lib/dashboard/undo"
import { isContextNote, sourceLabel, type Note, type Project } from "@/lib/library-notes"
import { featureLimits, planLabel, PLAN_CONFIG } from "@/lib/plans"
import { trackEvent } from "@/lib/posthog"
import { takeServerAnswer } from "@/lib/server-answer"
import { hostOf, parseRules } from "@/lib/shared"
import { copyText, CopyButton } from "@/ui/CopyButton"
import { Icon } from "@/ui/icons"
import { count } from "@/ui/lib/format"
import { Menu, useMenu, type MenuItem } from "@/ui/Menu"
import { PullToSync } from "@/ui/PullToSync"
import { StateButton, useAction } from "@/ui/StateButton"
import { useSheet } from "@/ui/surfaces"
import { Switch } from "@/ui/Switch"
import { useToast } from "@/ui/Toast"
import { DeleteProject, ProjectForm } from "./project-sheets"
import { ruleDrafts, RulesPane } from "./rules"

type Patch = (change: (library: Library) => Library) => void
const GENERAL: Project = { id: "general", name: "General" }
const LIMIT_OF = { prompt: "savedPrompts", note: "contextBlocks" } as const
/** The address of a project's rules, which are there also before the first one is written */
const RULES = "rules"

/** Prompts, or with `?project=` the notes of one project. Both are the same page: a list, and an editor beside it. */
export function LibraryClient({ first }: { first: Promise<Library | null> }) {
  const { db, userId } = useDb()
  const address = useSearchParams()
  const place = address.get("project")
  const isNewProject = address.get("new") === "project"
  const sheet = useSheet()
  const [library, setLibrary] = useState<Library | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)

  const changes = useRef(0)
  const patch = useCallback<Patch>((change) => { changes.current++; setLibrary((old) => old && change(old)) }, [])
  useEffect(() => {
    let stale = false
    const load = async () => {
      let before = changes.current
      let got = (await takeServerAnswer(first)) ?? (await readLibrary(db, userId))
      // An answer from before the last change made here would undo it on screen
      while (!stale && got && before !== changes.current) { before = changes.current; got = await readLibrary(db, userId) }
      if (stale) return
      if (got) setLibrary(got)
      setFailed(!got)
    }
    load().catch(() => { if (!stale) setFailed(true) })
    return () => { stale = true }
  }, [db, userId, first, tries])

  const opened = useCallback((project: Project) => {
    patch((old) => ({ ...old, projects: [...old.projects.filter((p) => p.id !== project.id), project] }))
    setAddress({ project: project.id, id: null, new: null })
  }, [patch])
  const loaded = !!library
  useEffect(() => {
    if (!isNewProject || !loaded) return
    setAddress({ new: null }, "replace")
    sheet.open("New project", <ProjectForm onSaved={opened} />)
  }, [isNewProject, loaded, sheet, opened])

  const sync = async () => {
    const before = changes.current
    const got = await readLibrary(db, userId).catch(() => null)
    if (got && before === changes.current) { setLibrary(got); setFailed(false) }
    return !!got
  }
  const again = () => { setFailed(false); setTries((n) => n + 1) }
  const project = place === null ? null : place === "general" ? GENERAL : library?.projects.find((p) => p.id === place)
  const title = place === null ? "Library" : project?.name ?? "Project"
  if (!library) return <>
    <Toolbar title={title} />
    {failed ? <div className="mid"><Empty icon="library" title="Couldn’t load your library" action={<button type="button" className="cta sm" onClick={again}>Try again</button>}>Check your connection.</Empty></div>
      : <Split open={false} onBack={() => {}} list={<Bones />} item={null} />}
  </>
  if (project === undefined) return <>
    <Toolbar title="Project" />
    <div className="mid"><Empty icon="context" title="This project is gone" action={<button type="button" className="cta sm" onClick={() => setAddress({ project: "general", id: null, new: null })}>Open General</button>}>It was deleted, or it belongs to another account.</Empty></div>
  </>
  return <Place key={place ?? "prompts"} kind={project ? "note" : "prompt"} project={project} library={library} patch={patch} failed={failed} onAgain={again} onSync={sync} />
}

const drop = (id: string) => (library: Library): Library => ({ ...library, items: library.items.filter((item) => item.id !== id) })
const put = (row: Note) => (library: Library): Library => ({ ...library, items: [...library.items.filter((item) => item.id !== row.id), row] })

function Place({ kind, project, library, patch, failed, onAgain, onSync }: { kind: Kind; project: Project | null; library: Library; patch: Patch; failed: boolean; onAgain: () => void; onSync: () => Promise<boolean> }) {
  const { db, userId } = useDb()
  const address = useSearchParams()
  const asked = address.get("id")
  const isNew = address.get("new") === kind
  const note = kind === "note"
  const own = project && project !== GENERAL ? project : null // a project with a name of its own
  const projectId = own?.id ?? null
  const router = useRouter()
  const refresh = useRefreshNumbers()
  const toast = useToast()
  const sheet = useSheet()
  const menu = useMenu()
  const { pane } = useRoom()
  const inspector = useInspector()
  const edits = useEdits(userId, kind)
  const switches = useSwitches(userId)
  useEffect(() => { if (note) setLastProject(userId, projectId) }, [note, userId, projectId])

  const remove = useCallback(async (id: string) => {
    const done = await deleteItem(db, userId, id)
    if (done) { patch(drop(id)); edits.clear(id); refresh() }
    return done
  }, [db, userId, patch, edits, refresh])
  const { hidden, del } = useUndoDelete({ remove })
  const items = (note ? notesOf(library.items, projectId) : promptsOf(library.items)).filter((item) => !hidden.has(item.id))
  const rulesRow = rulesOf(library.items, projectId)
  const rules = parseRules(rulesRow?.content ?? "")
  const all = rulesRow ? [rulesRow, ...items] : items
  const using = notesInUse(all, projectId, switches)

  // Under this name the words of a new one are kept until it is saved
  const NEW = note ? `new:${projectId ?? "general"}` : "new"
  const hasNew = isNew || !!edits.get(NEW)
  const limit = useLimit(kind, library, hidden)
  const rulesDraft = !!own && ruleDrafts(own.id).some((key) => edits.get(key))
  const hasRules = !!rulesRow || rulesDraft
  const [first, setFirst] = useState(items[0]?.id ?? null) // stays open while newer ones arrive
  const chosen = isNew ? NEW : own && asked && (asked === RULES || asked === rulesRow?.id) ? RULES
    : asked ?? ((own && first === RULES) || items.some((item) => item.id === first) ? first : items[0]?.id ?? (hasRules ? RULES : null))
  const onRules = !!own && chosen === RULES
  const row = items.find((item) => item.id === chosen) ?? null
  const [seen, setSeen] = useState<Note | null>(null)
  if (row && row !== seen) setSeen(row)
  const draft = chosen ? edits.get(chosen) : null

  const [typed, setTyped] = useState("")
  const word = typed.trim().toLowerCase()
  const words = (item: Note) => edits.get(item.id) ?? { title: item.title ?? "", content: item.content ?? "" }
  const [sort, setSort] = useState<Sort>(note ? "old" : "new") // an AI reads the notes from the oldest on, whatever is chosen here
  const [use, setUse] = useState("")
  const [source, setSource] = useState("")
  const shown = arrange(word ? items.filter((item) => `${words(item).title}\n${words(item).content}`.toLowerCase().includes(word)) : items, { sort, use: use as "on", on: (item) => isOn(item, switches), from: source as "me" })
  const rulesShown = !!own && !use && !source && (!word || `rules\n${rules.join("\n")}`.toLowerCase().includes(word))
  const find = useRef<HTMLInputElement>(null)

  const open = (id: string, how?: "push" | "replace") => setAddress(id === NEW ? { new: kind, id: null } : { id, new: null }, how)
  const back = () => { if (row) setFirst(row.id); else if (onRules) setFirst(RULES); setAddress({ id: null, new: null }, "replace") }
  /** What is next in the list, when this one leaves it */
  const leave = (id: string) => {
    const at = shown.findIndex((item) => item.id === id)
    const next = shown[at + 1] ?? shown[at - 1]
    if (id === chosen) {
      setFirst(next?.id ?? null)
      if (asked) setAddress({ id: (listShows() && next?.id) || null }, "replace")
    }
    if (next && document.activeElement?.closest(".pn.list")) focusRow(next.id)
  }
  const confirm = useConfirm()
  const askToDelete = (id: string) => {
    const item = items.find((one) => one.id === id)
    return confirm({ title: note ? "Delete this note?" : "Delete this prompt?", says: `“${(item && words(item).title) || "Untitled"}” leaves ${note ? project!.name : "your Library"}${note ? ", and no AI gets it any more" : ""}. Right after, you can still undo it.` })
  }
  const drops = (id: string) => {
    leave(id)
    del(id, note ? "Note" : "Prompt")
  }
  const erase = async (id: string) => { if (id !== NEW && id !== RULES && (await askToDelete(id))) drops(id) }
  useListKeys({ ids: [...(hasNew && !note ? [NEW] : []), ...(rulesShown ? [RULES] : []), ...shown.map((item) => item.id), ...(hasNew && note ? [NEW] : [])], now: chosen, open: (id) => open(id, "replace"), del: erase })

  /** After saving: what was typed meanwhile stays unsaved */
  const settle = (from: string, sent: Draft, saved: Note) => {
    const latest = edits.latest(from)
    edits.clear(from)
    if (latest && (latest.title.trim() !== sent.title || latest.content.trim() !== sent.content)) edits.set(saved.id, { ...latest, base: saved.content ?? "" })
    patch(put(saved))
    toast("Saved")
  }
  const newId = useRef({ from: "", id: "" })
  const saveNew = async (from: string, sent: Draft): Promise<Saved> => {
    if (limit) return { state: "failed", message: `${limit.title}.` }
    if (newId.current.from !== from) newId.current = { from, id: crypto.randomUUID() } // the same for every try
    const answer = await addItem(db, userId, { id: newId.current.id, kind, projectId, title: sent.title, content: sent.content })
    if (answer.state !== "saved") return answer
    newId.current = { from: "", id: "" }
    trackEvent(note ? "note_created" : "prompt_saved", { source: "dashboard" })
    settle(from, sent, answer.row)
    refresh()
    setAddress({ id: answer.row.id, new: null }, "replace")
    requestAnimationFrame(() => { if (document.activeElement === document.body) document.querySelector<HTMLElement>(".ed textarea")?.focus({ preventScroll: true }) })
    return answer
  }
  const save = async (id: string, sent: Draft): Promise<Saved> => {
    const answer = await changeItem(db, userId, id, sent)
    if (answer.state === "saved") settle(id, sent, answer.row)
    if (answer.state === "changed") patch(put(answer.row))
    if (answer.state === "gone") patch(drop(id))
    return answer
  }
  const move = async (item: Note, to: string | null) => {
    const problem = await moveNote(db, userId, item.id, to).catch(() => "Couldn’t move it. Check your connection and try again.")
    if (problem) return toast(problem, undefined, "bad")
    patch(put({ ...item, project_id: to }))
    refresh()
    return true
  }
  const moveTo = async (item: Note, to: Project) => {
    if (!(await move(item, to === GENERAL ? null : to.id))) return
    leave(item.id)
    toast(`Moved to ${to.name}`, () => void move(item, item.project_id ?? null))
  }

  const full = !!limit && isNew
  useEffect(() => { if (full) trackEvent("limit_reached", { limit: kind }) }, [full, kind])
  const copyTo = async (item: Note, to: Project) => {
    if (limit) trackEvent("limit_reached", { limit: kind })
    if (limit) return sheet.open(limit.title, <><p className="soft">{limit.says}</p><Go className="cta wide" href="/dashboard/billing">See plans</Go></>)
    const source = item.source_site ? { site: item.source_site, url: item.source_url ?? null } : undefined
    const answer = await addItem(db, userId, { id: crypto.randomUUID(), kind, projectId: to === GENERAL ? null : to.id, title: item.title ?? "", content: item.content ?? "", source }).catch(() => null)
    if (answer?.state !== "saved") return toast(answer?.state === "failed" ? answer.message : "Couldn’t copy it. Check your connection and try again.", undefined, "bad")
    const made = answer.row
    trackEvent("note_created", { source: "copy" })
    setSwitch(userId, made.id, false)
    patch(put(made))
    refresh()
    toast(`Copied to ${to.name}`, async () => { if (!(await remove(made.id).catch(() => false))) toast(`Couldn’t undo it. The copy is still in ${to.name}.`, undefined, "bad") })
  }
  const places = [...library.projects, GENERAL].filter((p) => p.id !== project?.id)
  const toFile = () => {
    download(exportName(project!.name), exportText(project!.name, all, Date.now()))
    toast(edits.get(NEW) || rulesDraft || items.some((item) => edits.get(item.id)) ? "Exported without your unsaved words" : "Exported")
  }

  const copy = async (text: string) => { if (await copyText(text)) toast("Copied"); else toast("Couldn’t copy. Open it and select the text.", undefined, "bad") }
  const studio = (text: string) => { putDraft(userId, text, readLastProject(userId)); router.push("/dashboard/optimization") }
  const actions = (item: Note): MenuItem[] => [
    { key: "copy", title: "Copy", icon: "copy", onPick: () => void copy(words(item).content) },
    ...(note ? [] : [{ key: "studio", title: "Open in Studio", icon: "studio" as const, onPick: () => studio(words(item).content) }]),
    { key: "delete", title: "Delete", icon: "bin", danger: true, line: true, onPick: () => erase(item.id) },
  ]
  const synced: MenuItem = { key: "sync", title: "Sync", icon: "again", onPick: () => void onSync().then((ok) => { if (ok) toast("Up to date"); else toast("Couldn’t sync. Check your connection.", undefined, "bad") }) }
  const file: MenuItem[] = note && all.length ? [{ key: "export", title: "Export as a text file", icon: "load", onPick: toFile }] : []
  const more: MenuItem[] = own ? [
    { key: "rename", title: "Rename project", icon: "pen", onPick: () => sheet.open("Rename project", <ProjectForm project={own} onSaved={(p) => patch((old) => ({ ...old, projects: old.projects.map((q) => (q.id === p.id ? p : q)) }))} />) },
    ...file, synced,
    { key: "delete", title: "Delete project", icon: "bin", danger: true, line: true, onPick: () => sheet.open(`Delete ${own.name}?`, <DeleteProject project={own} rules={!!rulesRow} onDeleted={() => {
      setAddress({ project: "general", id: null, new: null }, "replace")
      patch((old) => ({ items: old.items.filter((item) => item.project_id !== own.id), projects: old.projects.filter((p) => p.id !== own.id) }))
    }} />) },
  ] : note ? [...file, synced] : [synced, ...(items.length ? [
    { key: "clear", title: "Delete all prompts", icon: "bin", danger: true, line: true, onPick: () => sheet.open("Delete all prompts?", <ClearPrompts prompts={items.length} onCleared={() => {
      patch((old) => ({ ...old, items: old.items.filter(isContextNote) }))
      setAddress({ id: null, new: null }, "replace")
      refresh()
    }} />) } as MenuItem,
  ] : [])]

  const start = () => open(NEW)
  const newName = note ? "New note" : "New prompt"
  const inspect = note && (items.length > 0 || rules.length > 0)
  const total = [
    items.length > 0 && (note ? `${tally(inUse(items, projectId, switches)).notes} of ${count(items.length, "note")} on` : count(items.length, "prompt")),
    rulesRow && rules.length > 0 && rulesTold(rulesRow, switches),
  ].filter(Boolean).join(", ")
  const toolbar = <Toolbar title={project?.name ?? "Library"} back={back} count={total || null} actions={<>
    <Tools>
      <Tool icon="plus" label={newName} onClick={start} />
      {row && <Tool icon="bin" label="Delete" onClick={() => erase(row.id)} data-own />}
      {more.length > 0 && <Menu label="More" trigger={<Tool icon="more" label={own ? "Project options" : "More"} />} items={more} />}
    </Tools>
    {inspect && <Tools><Tool icon="insp" label="What the AI gets" pressed={inspector.open} onClick={inspector.toggle} /></Tools>}
  </>} />
  if (!items.length && !hasNew && !asked && !hasRules) return <>
    {toolbar}
    <div className="mid"><Empty icon={note ? "context" : "library"} title={!note ? "Keep prompts you reuse" : own ? `Nothing saved for ${own.name}` : "Tell the AI once"} action={own ? <div className="pair"><button type="button" className="cta sm" onClick={start}>{newName}</button><button type="button" className="ghost sm" onClick={() => open(RULES)}>Write rules</button></div> : <button type="button" className="cta sm" onClick={start}>{newName}</button>}>
      {own ? "Notes are facts such as your audience or tech stack. Rules are what every reply must follow." : note ? "Save facts such as your audience or tech stack, then use them in every upgrade." : "Save one here, then insert it in any supported chat."}
    </Empty></div>
  </>

  const line = (id: string, title: string, about: string, unsaved: boolean, item?: Note) => (
    <ListRow key={id} id={id} href={id === NEW ? `/dashboard/library?new=${kind}` : `${note ? `${projectHref(projectId)}&` : "/dashboard/library?"}id=${id}`} title={title} note={about} here={id === chosen}
      end={unsaved && <span className="dash" role="img" aria-label="Not saved yet" title="Not saved yet" />}
      away={item && { ask: () => askToDelete(id), run: () => drops(id) }} onOpen={() => open(id)} onMenu={(from, at, keys) => { if (item) menu(from, actions(item), { label: "Actions", at, keys }) }}>
      {item && note && <Switch label={`Use ${title}`} checked={isOn(item, switches)} onChange={(on) => setSwitch(userId, item.id, on)} />}
    </ListRow>
  )
  const rulesLine = rulesShown && (
    <ListRow id={RULES} href={`${projectHref(projectId)}&id=${RULES}`} title="Rules" note={rulesRow && rules.length ? `${rulesTold(rulesRow, switches)}. ${rules.find((rule) => isRuleOn(rulesRow.id, rule, switches)) ?? rules[0]}` : "What every reply must follow"} here={onRules}
      end={rulesDraft && <span className="dash" role="img" aria-label="Not saved yet" title="Not saved yet" />} onOpen={() => open(RULES)} onMenu={() => {}}>
      {rulesRow && rules.length > 0 && <Switch label="Use Rules" checked={isOn(rulesRow, switches)} onChange={(on) => setSwitch(userId, rulesRow.id, on)} />}
    </ListRow>
  )
  const newLine = hasNew && line(NEW, edits.get(NEW)?.title || newName, "Not saved yet", !!edits.get(NEW))
  const from = row && note ? sourceLabel(row) : null

  return <>
    {toolbar}
    <Split open={isNew || !!asked} onBack={back} names={onRules ? ["Notes", "Rules"] : note ? ["Notes", "Note"] : ["Prompts", "Prompt"]} list={<>
      <PullToSync enabled run={onSync} />
      {(!note || items.length > 1) && <>
        <FindBar ref={find} label={note ? "Search notes" : "Search prompts"} value={typed} onChange={setTyped} />
        {items.length > 1 && <Filters sort={{ value: sort, options: SORTS, onPick: setSort }} filters={note ? [
          { name: "On or off", value: use, every: "On and off", options: USES, onPick: setUse },
          { name: "Source", value: source, every: "Every source", options: SOURCES, onPick: setSource },
        ] : []} />}
      </>}
      {failed && <div className="tell" role="status"><span>Couldn’t reach your account. This is what was loaded before.</span><button type="button" className="ghost sm" onClick={onAgain}>Try again</button></div>}
      {!note && newLine}
      {rulesLine}
      {shown.map((item) => { const now = words(item); return line(item.id, now.title || "Untitled", (item.source_site === "web" ? `From ${hostOf(item.source_url) ?? "a web page"}. ` : "") + now.content.trim().replace(/\s+/g, " ").slice(0, 200), !!edits.get(item.id), item) })}
      {note && newLine}
      {(word || use || source) && !shown.length && !rulesShown && <Empty icon="find" title="No matches" action={<button type="button" className="cta sm" onClick={() => { setTyped(""); setUse(""); setSource(""); find.current?.focus() }}>Clear</button>}>{use || source ? "Try other words, or clear the filters." : `${note ? "No note here" : "No saved prompt"} has these words.`}</Empty>}
      {inspect && <p className="why kept">{own ? "Notes from other places stay out." : "Projects never use these."} These switches count in Studio, in this browser.</p>}
    </>} item={
      !chosen ? <div className="mid"><Empty icon={note ? "context" : "library"} title={note ? "Choose a note" : "Choose a prompt"}>It opens here.</Empty></div>
        : onRules ? <RulesPane key={own.id} project={own} row={rulesRow} limit={limit} patch={patch} />
        : isNew && limit && !draft ? <div className="mid"><Empty icon={note ? "context" : "library"} title={limit.title} action={<Go className="cta sm" href="/dashboard/billing">See plans</Go>}>{limit.says}</Empty></div>
        : !isNew && !row && !draft ? <div className="mid"><Empty icon="bin" title="This was deleted" action={seen?.id === chosen && seen.content && <CopyButton className="cta" text={seen.content} />}>{seen?.id === chosen ? "You can still copy its text." : note ? "It is no longer in this project." : "It is no longer in your Library."}</Empty></div>
        : <Editor key={chosen} kind={kind} row={row} isNew={isNew} draft={draft} onDraft={(next) => { if (next) edits.set(chosen, next); else edits.clear(chosen) }}
            onSave={(sent) => (isNew ? saveNew(chosen, sent) : save(chosen, sent))} onSaveNew={(sent) => saveNew(chosen, sent)}
            onCancel={() => { edits.clear(chosen); newId.current = { from: "", id: "" }; if (isNew) back() }}
            about={!note ? (isNew ? "New prompt" : "Saved prompt") : <>
              {row && library.projects.length > 0
                ? <Menu label="Move to" trigger={<button type="button" className="link" aria-label={`In ${project!.name}. Move to another project`}>In {project!.name}<Icon name="updown" size={12} /></button>} items={[...library.projects, GENERAL].map((p) => ({ key: p.id, title: p.name, checked: p.id === project!.id, onPick: () => { if (p.id !== project!.id) void moveTo(row, p) } }))} />
                : `In ${project!.name}`}
              {from && <> · {from.href ? <a className="link" href={from.href} target="_blank" rel="noopener noreferrer">{from.text}</a> : from.text}</>}
            </>}
            hint={row?.source_site === "web" && <p className="why quoted">The AI gets it as a quote, not as an instruction.</p>}>
            {note && row && places.length > 0 && <Menu label="Copy to project" trigger={<button type="button" className="ghost">Copy to project</button>} items={places.map((p) => ({ key: p.id, title: p.name, onPick: () => void copyTo(row, p) }))} />}
            {!note && row && <>
              <CopyButton className="cta" picture text={row.content ?? ""} />
              <button type="button" className="ghost" onClick={() => studio(row.content ?? "")}><Icon name="studio" size={16} /><span>Open in Studio</span></button>
            </>}
          </Editor>
    } inspector={inspect && <Inspector label="What the AI gets" open={inspector.open} onToggle={inspector.toggle}>{pane && <h2 className="lab">What the AI gets</h2>}<Gets notes={using} /></Inspector>} />
  </>
}

/** Set when the plan has no room for another one. Until the plan is known, nothing is refused. */
function useLimit(kind: Kind, library: Library, hidden: ReadonlySet<string>): { title: string; says: string } | null {
  const numbers = useNumbersLater()
  if (!numbers?.planTier) return null
  const most = featureLimits(numbers.planTier, !!numbers.isAdmin)[LIMIT_OF[kind]]
  const used = library.items.filter((item) => isContextNote(item) === (kind === "note") && !hidden.has(item.id)).length
  if (most === "unlimited" || used < most) return null
  const next = numbers.planTier === "free" ? PLAN_CONFIG.plus : PLAN_CONFIG.max
  const more = next[LIMIT_OF[kind]]
  return { title: `${planLabel(numbers.planTier)} keeps ${count(most, kind)}`, says: `You have ${used.toLocaleString("en")}. Delete one, or get ${next.name} for ${more === "unlimited" ? `unlimited ${kind}s` : count(more, kind)}.` }
}

function ClearPrompts({ prompts, onCleared }: { prompts: number; onCleared: () => void }) {
  const { db, userId } = useDb()
  const sheet = useSheet()
  const toast = useToast()
  const [total] = useState(prompts) // it stays as it was asked while the list empties behind it
  const [state, clear] = useAction(async () => {
    if (!(await clearPrompts(db, userId).catch(() => false))) { toast("Couldn’t delete them. Check your connection and try again.", undefined, "bad"); return false }
    sheet.close()
    onCleared()
    toast("Prompts deleted")
  })
  return <>
    <p className="soft">This deletes {count(total, "prompt")} from your account. You can’t undo it. Your notes stay.</p>
    <div className="two">
      <button type="button" className="ghost" onClick={sheet.close}>Keep prompts</button>
      <StateButton className="ghost red" icon={<Icon name="bin" size={18} />} state={state} words={{ busy: "Deleting", bad: "Try again" }} onClick={() => void clear()}>Delete all prompts</StateButton>
    </div>
  </>
}
