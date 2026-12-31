"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useNumbersLater, useRefreshNumbers } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { useRoom, useShortcut } from "@/components/workspace/frame"
import { Gets } from "@/components/workspace/Gets"
import { Go } from "@/components/workspace/Go"
import { Inspector, useInspector } from "@/components/workspace/Inspector"
import { Tool, Toolbar, Tools } from "@/components/workspace/Toolbar"
import { useSaveToLibrary } from "@/components/workspace/useSaveToLibrary"
import { takeDraft } from "@/lib/dashboard/draft"
import { useSwitches } from "@/lib/dashboard/edits"
import { readLastProject } from "@/lib/dashboard/last-project"
import { notesOf, readLibrary, rulesOf, type Library } from "@/lib/dashboard/library"
import { inUse, isOn, notesInUse, rulesTold, setSwitch, tally } from "@/lib/dashboard/note-switches"
import { isBusy, useStudio, type StudioState, type Run, type UpgradeBody } from "@/lib/dashboard/studio"
import { headline, suggestTitle } from "@/lib/dashboard/titles"
import { canUseMode, CREDIT_COSTS, type PlanTier } from "@/lib/plans"
import { fits } from "@/lib/shared"
import { takeServerAnswer } from "@/lib/server-answer"
import { Changes } from "@/ui/Changes"
import { CopyButton } from "@/ui/CopyButton"
import { Icon } from "@/ui/icons"
import { count, shortDate } from "@/ui/lib/format"
import { useOnline } from "@/ui/lib/hooks"
import { MODE_KEYS, MODES } from "@/ui/lib/modes"
import { STRATEGIES } from "@/ui/lib/strategies"
import { TONES } from "@/ui/lib/tones"
import { Menu } from "@/ui/Menu"
import { Segments } from "@/ui/Segments"
import { LogoShader } from "@/ui/logo-shader"
import { StateButton, useAction } from "@/ui/StateButton"
import { SwitchRow } from "@/ui/Switch"
import { useToast } from "@/ui/Toast"
import { FindNotes } from "./find-notes"
import { ModeChoice } from "./mode-choice"

const PROMPT_MAX = 10_000
/** With more notes than these, the strategy below them would be out of sight */
const NOTES_SHOWN = 5
const SITE = "Dashboard (Manual)" // how History knows Studio
const wayOf = (strategy: string) => STRATEGIES.find((w) => w.value === strategy) ?? STRATEGIES[0]
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Your prompt, and beside it what became of it */
export function OptimizationClient({ first }: { first: Promise<Library | null> }) {
  const { db, userId } = useDb()
  const refresh = useRefreshNumbers()
  const numbers = useNumbersLater()
  const online = useOnline()
  const toast = useToast()
  const shortcut = useShortcut()
  const { pane } = useRoom()
  const inspector = useInspector()
  const switches = useSwitches(userId)
  const studio = useStudio(userId, { db, refresh })
  const { text, tone, noFluff, lowToken, run } = studio
  const { value: strategy } = wayOf(studio.strategy) // one that is no longer offered is Enhance
  const field = useRef<HTMLTextAreaElement>(null)
  const out = useRef<HTMLElement>(null)
  const { library, failed, again } = useLibrary(first)
  const [opened, setOpened] = useState<string | null>(null) // the project with its whole list

  // A text on its way from another page
  const { now, set, leave, restore } = studio
  /** Undo. What was written since can come back the same way. */
  const putBack = (old: StudioState) => {
    const since = now()
    restore(old)
    if (since.text.trim() && since.text !== old.text) toast("Your earlier prompt is back", () => putBack(since))
  }
  const tools = useRef({ now, set, leave, putBack, toast })
  useEffect(() => { tools.current = { now, set, leave, putBack, toast } })
  useEffect(() => {
    const handed = takeDraft(userId)
    if (!handed) return
    const { now, set, leave, putBack, toast } = tools.current
    const old = now()
    leave()
    set({ text: handed.text, projectId: handed.projectId })
    if (old.text.trim() && old.text !== handed.text && old.text.trim() !== old.run?.sent.text) toast("Your earlier prompt was replaced", () => putBack(old))
  }, [userId])

  const wanted = studio.projectId === undefined ? (library ? readLastProject(userId) : null) : studio.projectId
  const project = library?.projects.find((p) => p.id === wanted)
  const projectId = project?.id ?? null // one that was deleted is General
  const place = project?.name ?? "General"
  const where = projectId ?? "general"
  const using = library ? notesInUse(library.items, projectId, switches) : []
  const words = text.trim()
  const read = fits(words, using) // the same choice as in the extension
  const blocks = read.map((f) => ({ title: f.title.slice(0, 200), content: f.content })).filter((b) => b.content)
  const uses = library ? tally(inUse(library.items, projectId, switches).filter((_, i) => read[i].content)).words : ""
  const notes = library ? notesOf(library.items, projectId) : []
  const shown = notes.length > NOTES_SHOWN + 1 && opened !== where ? notes.slice(0, NOTES_SHOWN) : notes
  const rules = library && rulesOf(library.items, projectId)

  const admin = !!numbers?.isAdmin
  const tier = numbers?.planTier as PlanTier | undefined
  const last = !tier || admin ? "max" : MODE_KEYS.filter((m) => canUseMode(tier, m)).at(-1) ?? "quick"
  const mode = MODE_KEYS[Math.min(MODE_KEYS.indexOf(studio.mode), MODE_KEYS.indexOf(last))] ?? "quick" // the plan may have changed

  const body: UpgradeBody = { text: words, strategy, mode, tone, noFluff, lowTokenEnabled: lowToken, site: SITE, ...(blocks.length && { contextBlocks: blocks }) }
  const busy = isBusy(run)
  const fresh = run?.state === "done" && (same(run.sent, body) || (!library && run.sent.text === words)) // the notes may not be there yet

  const way = wayOf(strategy)
  const cost = CREDIT_COSTS[mode]
  const left = numbers?.creditsBalance
  const over = words.length - PROMPT_MAX
  const plans = <Go className="link" href="/dashboard/billing">See plans</Go>
  const blocked = !online ? "You’re offline. Your prompt stays here."
    : over > 0 ? `${count(over, "character")} too long.`
    : left !== undefined && !admin && left < cost ? <>{left ? `${MODES[mode].name} needs ${count(cost, "credit")} and you have ${left}.` : "No credits left."}{numbers?.creditsResetAt && ` More on ${shortDate(numbers.creditsResetAt)}.`} {plans}</>
    : null
  const waits = !library && !failed
  const can = !!words && !blocked && !busy && !waits

  const upgrade = () => {
    if (!can) return
    // The same words that did not come through keep their id, so nobody pays twice
    if (run?.failure?.retry && same(run.sent, body)) studio.retry()
    else studio.start(body, place, uses)
    if (out.current && field.current && out.current.offsetTop > field.current.offsetTop) out.current.scrollIntoView({ behavior: "smooth", block: "start" })
  }
  const latest = useRef(upgrade)
  useEffect(() => { latest.current = upgrade })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.repeat || document.querySelector("dialog[open]")) return
      e.preventDefault()
      latest.current()
    }
    addEventListener("keydown", key)
    return () => removeEventListener("keydown", key)
  }, [])

  const startNew = () => {
    const old = studio.now()
    studio.leave()
    studio.set({ text: "" })
    field.current?.focus()
    toast(busy ? "Started a new prompt. The other one goes to History." : "Started a new prompt", () => putBack(old))
  }

  const summary = [way.label, MODES[mode].name, `${tone} tone`, uses || "no notes"].join(", ")
  return <>
    <Toolbar title="Studio" actions={<>
      {(text || run) && <Tools><Tool icon="plus" label="Start a new prompt" onClick={startNew} /></Tools>}
      <Tools><Tool icon="insp" label="Settings for this upgrade" pressed={inspector.open} onClick={inspector.toggle} /></Tools>
    </>} />
    <div className="split studio">
      <section className="pn st1" aria-label="Your prompt">
        <div className="ph"><h2>Your prompt</h2><small className={over > 0 ? "warn" : undefined}>{text.length.toLocaleString("en")} of {PROMPT_MAX.toLocaleString("en")}</small></div>
        <textarea ref={field} className="write" name="prompt" aria-label="Your prompt" placeholder="Write or paste a prompt" value={text} onChange={(e) => studio.set({ text: e.target.value })} />
        <div className="pf">
          {!(pane && inspector.open) && <button type="button" className="link sum" onClick={inspector.toggle}>{summary}</button>}
          <button type="button" className={fresh || blocked ? "ghost" : "cta"} disabled={!words || !!blocked} aria-disabled={busy || waits || undefined} aria-busy={busy || undefined} onClick={upgrade}>
            <span>{busy ? "Upgrading" : "Upgrade"}</span>{!admin && <>{" "}<small>{count(cost, "credit")}</small></>}
          </button>
          {blocked ? <p className="why warn" role="status">{blocked}</p> : failed ? <p className="why warn">This upgrade uses no notes.</p> : <kbd>{shortcut("Enter")}</kbd>}
        </div>
      </section>
      <section ref={out} className={`pn st2${busy ? " busy" : ""}`} aria-label="Result">
        {busy ? <Waiting run={run!} /> : run?.state === "done" ? <Result key={run.requestId} run={run} fresh={fresh} onSaveAgain={studio.saveAgain} />
          : run ? <Failed run={run} onRetry={studio.retry} />
          : <><div className="ph"><h2>Result</h2></div><div className="mid"><p className="soft">Your upgraded prompt shows here, next to the original.</p></div></>}
      </section>
      <Inspector label="Settings for this upgrade" open={inspector.open} onToggle={inspector.toggle}>
        <h2 className="lab">Notes</h2>
        {failed ? <div className="tell"><span>Couldn’t load your notes.</span><button type="button" className="ghost sm" onClick={again}>Try again</button></div> : (
          <div className="grp">
            <Menu label="Project" trigger={<button type="button" className="row" disabled={!library} aria-label={`Project: ${place}. Change project`}><span className="tx"><b>{place}</b><small>{!library ? "Loading" : blocks.length ? `${uses}, ${blocks.reduce((n, b) => n + b.content.length, 0).toLocaleString("en")} characters` : "No notes on"}</small></span><span className="ico"><Icon name="updown" size={15} /></span></button>}
              items={[{ id: null, name: "General" }, ...(library?.projects ?? [])].map((p) => ({ key: p.id ?? "general", title: p.name, checked: p.id === projectId, onPick: () => studio.set({ projectId: p.id }) }))} />
            {rules && <SwitchRow label="Rules" note={rulesTold(rules, switches)} checked={isOn(rules, switches)} onChange={(on) => setSwitch(userId, rules.id, on)} />}
            {shown.map((n) => <SwitchRow key={n.id} label={n.title || "Untitled"} checked={isOn(n, switches)} onChange={(on) => setSwitch(userId, n.id, on)} />)}
            {shown.length < notes.length && <button type="button" className="row" onClick={() => setOpened(where)}><span className="tx"><b>Show all {notes.length} notes</b></span><span className="ico"><Icon name="down" size={16} /></span></button>}
          </div>
        )}
        {projectId && <FindNotes prompt={words} notes={notes} place={place} onOpen={() => { if (!pane) inspector.toggle() }} onDone={() => setOpened(where)} />}
        <h2 className="lab">Strategy</h2>
        <Segments label="Strategy" value={strategy} onChange={(value) => studio.set({ strategy: value })} options={STRATEGIES} />
        <p className="why">{way.about}</p>
        <ModeChoice mode={mode} last={last} onMode={(m) => studio.set({ mode: m })} />
        <h2 className="lab">Writing</h2>
        <div className="grp">
          <Menu label="Tone" trigger={<button type="button" className="row"><span className="tx"><b>Tone</b></span><span className="val">{TONES.find((t) => t.toLowerCase() === tone) ?? tone}<Icon name="updown" size={15} /></span></button>}
            items={TONES.map((t) => ({ key: t, title: t, checked: t.toLowerCase() === tone, onPick: () => studio.set({ tone: t.toLowerCase() }) }))} />
          <SwitchRow label="No filler" checked={noFluff} onChange={(on) => studio.set({ noFluff: on })} />
          <SwitchRow label="Low token mode" checked={lowToken} onChange={(on) => studio.set({ lowToken: on })} />
        </div>
        {read.some((f) => f.used < f.size) && <><h2 className="lab">What the AI gets</h2><Gets notes={using} query={words} /></>}
      </Inspector>
      <p className="sr" role="status">{run?.state === "done" ? "Your upgraded prompt is ready" : ""}</p>
    </div>
  </>
}

/** Notes and projects: the server's answer, or our own question when it had none */
function useLibrary(first: Promise<Library | null>) {
  const { db, userId } = useDb()
  const [library, setLibrary] = useState<Library | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let stale = false
    const load = async () => {
      const got = (await takeServerAnswer(first)) ?? (await readLibrary(db, userId))
      if (stale) return
      if (got) setLibrary(got)
      setFailed(!got)
    }
    load().catch(() => { if (!stale) setFailed(true) })
    return () => { stale = true }
  }, [db, userId, first, tries])
  const again = useCallback(() => { setFailed(false); setTries((n) => n + 1) }, [])
  return { library, failed: failed && !library, again }
}

function Waiting({ run: { sent, state, uses } }: { run: Run }) {
  return <>
    <LogoShader look="upgrade" />
    <p className="say">
      <span className="sweep" role="status">{state === "asking" ? "Looking for your upgrade" : "Upgrading your prompt"}</span>
      <span className="fact">{state === "asking" ? "The connection broke off. This can take a minute." : `${wayOf(sent.strategy).label}, ${MODES[sent.mode ?? "quick"].name}, ${sent.tone} tone${uses ? `, ${uses}` : ""}`}</span>
    </p>
  </>
}

function Failed({ run: { failure }, onRetry }: { run: Run; onRetry: () => void }) {
  if (!failure) return null
  return <>
    <div className="ph"><h2>Result</h2></div>
    <div className="mid"><div className="none" role="alert">
      <h3>{failure.title}</h3>
      <p>{failure.text}</p>
      {failure.retry ? <button type="button" className="ghost" onClick={onRetry}>Try again</button>
        : failure.code === "AUTH_REQUIRED" ? <Go className="ghost" href="/login?redirect_url=/dashboard/optimization">Sign in</Go>
        : ["INSUFFICIENT_CREDITS", "TIER_LOCKED", "SUBSCRIPTION_INACTIVE", "PROMPT_TOO_LONG"].includes(failure.code ?? "") && <Go className="ghost" href="/dashboard/billing">See plans</Go>}
    </div></div>
  </>
}

type View = "new" | "diff" | "old"
function Result({ run, fresh, onSaveAgain }: { run: Run; fresh: boolean; onSaveAgain: () => void }) {
  const [view, setView] = useState<View>("new")
  const [saved, setSaved] = useState(false)
  const keep = useSaveToLibrary()
  const original = run.sent.text
  const better = run.result ?? ""
  const shown = view === "old" ? original : better
  const [state, save] = useAction(() => keep(suggestTitle(headline(original, better)), better, setSaved))
  return <>
    <div className="ph"><h2>{fresh ? "Result" : "Last result"}</h2><small>{count(better.length, "character")}</small></div>
    <Segments label="Version" value={view} onChange={setView} options={[{ value: "new", label: "Upgraded" }, { value: "diff", label: "Changes" }, { value: "old", label: "Original" }]} />
    {view === "diff" ? <Changes before={original} after={better} /> : <div className="paper">{shown}</div>}
    {run.uses && <p className="why">Used {run.uses} from {run.from}.</p>}
    <div className="pf end">
      {run.logged === false && <div className="tell" role="alert"><span>This upgrade is not in your History.</span><button type="button" className="ghost sm" onClick={onSaveAgain}>Save again</button></div>}
      <CopyButton className={fresh ? "cta" : "ghost"} picture text={shown} />
      <StateButton className="ghost" state={saved ? "" : state} disabled={saved} words={{ busy: "Saving", bad: "Try again" }} icon={<Icon name={saved ? "saved" : "save"} size={16} />} onClick={() => void save()}>{saved ? "In your Library" : "Save to Library"}</StateButton>
    </div>
  </>
}
