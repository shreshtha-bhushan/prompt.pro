"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRefreshNumbers, useSidebarData } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { Go } from "@/components/workspace/Go"
import { Empty, FindBar, focusRow, ListRow, listShows, Older, useListKeys } from "@/components/workspace/List"
import { useNow } from "@/components/workspace/now"
import { Split } from "@/components/workspace/Split"
import { Tool, Toolbar, Tools } from "@/components/workspace/Toolbar"
import { Bones } from "@/components/workspace/Waiting"
import { setAddress } from "@/lib/dashboard/address"
import { putDraft } from "@/lib/dashboard/draft"
import { readLastProject } from "@/lib/dashboard/last-project"
import { clearUpgrades, dayRange, deleteUpgrade, mergeRows, nextPage, oneUpgrade, PAGE_ROWS, renew, SITES, siteName, strategyName, type Page, type Upgrade } from "@/lib/dashboard/rows"
import { savePrompt, unsavePrompt } from "@/lib/dashboard/save-prompt"
import { useSettled } from "@/lib/dashboard/settled"
import { headline, suggestTitle, withoutDirective } from "@/lib/dashboard/titles"
import { useUndoDelete } from "@/lib/dashboard/undo"
import type { FirstRows } from "@/lib/history-rows"
import { historyKeptDays, planLabel } from "@/lib/plans"
import { takeServerAnswer } from "@/lib/server-answer"
import { Changes } from "@/ui/Changes"
import { copyText, CopyButton } from "@/ui/CopyButton"
import { Icon } from "@/ui/icons"
import { ago, count, daysBetween, groupOf, shortDate, timeOf } from "@/ui/lib/format"
import { Menu, useMenu, type MenuItem } from "@/ui/Menu"
import { Segments } from "@/ui/Segments"
import { StateButton, useAction } from "@/ui/StateButton"
import { useSheet } from "@/ui/surfaces"
import { useToast } from "@/ui/Toast"

type Sort = "new" | "jump"
type View = "new" | "diff" | "old"
/** `key`: the question these rows answer. `first`: the upgrade that is open while the address names none. */
type Listed = Page<Upgrade> & { key: string; first: string | null }

const nameOf = (row: Upgrade) => headline(row.original_prompt, row.upgraded_prompt)
const originalOf = (row: Upgrade) => withoutDirective(row.original_prompt ?? "")

export function HistoryClient({ firstRows }: { firstRows: FirstRows }) {
  const { db, userId } = useDb()
  const now = useNow()
  const refresh = useRefreshNumbers()
  const address = useSearchParams()
  const day = address.get("day")
  const asked = address.get("id")

  const [typed, setTyped] = useState("")
  const query = useSettled(typed.trim())
  const [site, setSite] = useState("")
  const [sort, setSort] = useState<Sort>("new")
  const range = useMemo(() => dayRange(day), [day])
  const key = JSON.stringify([query, site, sort, range])
  const all = !query && !site && sort === "new" && !range

  const [list, setList] = useState<Listed | null>(null)
  const [failed, setFailed] = useState<"" | "list" | "older">("")
  const [tries, setTries] = useState(0)
  const length = useRef(0)
  useEffect(() => { length.current = list?.key === key ? list.rows.length : 0 }, [list, key])

  // For the first rows, for other words or filters, and whenever something changed: then the server sends the page again
  useEffect(() => {
    const stop = new AbortController()
    const load = async () => {
      const sent = all ? await takeServerAnswer(firstRows) : null
      if (stop.signal.aborted) return
      // By improvement a new upgrade can belong anywhere, so everything that is shown is asked for again
      const size = sort === "jump" ? Math.max(PAGE_ROWS, length.current) : PAGE_ROWS
      const page = sent ?? (await nextPage(db, userId, { query, site, sort, day: range, size }, stop.signal))
      if (stop.signal.aborted) return
      setList((old) => (old?.key === key ? { ...(sort === "jump" ? page : renew(old, page)), key, first: old.first } : { ...page, key, first: page.rows[0]?.id ?? null }))
      setFailed("")
    }
    load().catch(() => { if (!stop.signal.aborted) setFailed("list") })
    return () => stop.abort()
  }, [db, userId, key, all, query, site, sort, range, firstRows, tries])

  const loading = useRef("")
  const older = async () => {
    const after = list?.rows.at(-1)
    if (!list?.more || !after || loading.current === list.key + after.id) return
    loading.current = list.key + after.id
    try {
      const page = await nextPage(db, userId, { query, site, sort, day: range, after })
      // Not onto a list that has changed below in the meantime
      setList((old) => (old?.key === list.key && old.rows.at(-1)?.id === after.id ? { ...old, rows: [...old.rows, ...page.rows], more: page.more } : old))
      setFailed("")
    } catch {
      loading.current = ""
      setFailed("older")
    }
  }

  const remove = useCallback(async (id: string) => {
    const done = await deleteUpgrade(db, userId, id)
    if (done) refresh()
    return done
  }, [db, userId, refresh])
  const { hidden, del } = useUndoDelete({ remove })
  const rows = useMemo(() => mergeRows(list?.rows ?? [], [], hidden), [list, hidden])

  const chosen = asked ?? (list?.first && !hidden.has(list.first) ? list.first : rows[0]?.id ?? null)
  const opened = useOpened(chosen, rows, list, hidden)
  const row = opened.row && !opened.gone ? opened.row : null

  const open = (id: string, how?: "push" | "replace") => setAddress({ id }, how)
  const back = () => {
    if (chosen) setList((old) => old && { ...old, first: chosen })
    setAddress({ id: null }, "replace")
  }
  const erase = (id: string) => {
    const at = rows.findIndex((r) => r.id === id)
    const next = rows[at + 1] ?? rows[at - 1]
    if (id === chosen) {
      setList((old) => old && { ...old, first: next?.id ?? null })
      if (asked) setAddress({ id: (listShows() && next?.id) || null }, "replace")
    }
    if (next && document.activeElement?.closest(".pn.list")) focusRow(next.id)
    del(id, "Upgrade")
  }
  useListKeys({ ids: rows.map((r) => r.id), now: chosen, open: (id) => open(id, "replace"), del: erase })

  const acts = useActs()
  const menu = useMenu()
  const actions = (r: Upgrade): MenuItem[] => [
    { key: "copy", title: "Copy", icon: "copy", onPick: () => acts.copy(r.upgraded_prompt ?? "") },
    { key: "save", title: "Save to Library", icon: "save", onPick: () => acts.save(r) },
    { key: "studio", title: "Open in Studio", icon: "studio", onPick: () => acts.studio(r) },
    { key: "delete", title: "Delete", icon: "bin", danger: true, line: true, onPick: () => erase(r.id) },
  ]

  const find = useRef<HTMLInputElement>(null)
  const clearFilters = () => { setTyped(""); setSite(""); setAddress({ day: null }, "replace"); find.current?.focus() }
  const sheet = useSheet()
  const askToClear = () => sheet.open("Clear all history?", <Suspense><Clear shown={all && !list?.more ? rows.length : undefined} onCleared={() => {
    setTyped(""); setSite(""); setSort("new")
    setAddress({ id: null, day: null }, "replace")
    setList({ rows: [], more: false, key: JSON.stringify(["", "", "new", null]), first: null })
    refresh()
  }} /></Suspense>)

  const waiting = !list || now === null
  const empty = !!list && all && list.key === key && !list.more && !rows.length
  const narrowed = !!site || sort !== "new"
  const groups: { name: string; rows: Upgrade[] }[] = []
  if (now !== null) for (const r of rows) {
    const name = sort === "jump" ? "Biggest improvement" : groupOf(r.created_at, now)
    if (groups.at(-1)?.name !== name) groups.push({ name, rows: [] })
    groups.at(-1)!.rows.push(r)
  }
  const total = waiting || empty ? null : !all ? `${rows.length.toLocaleString("en")}${list.more ? "+" : ""} found` : list.more ? <Suspense><Total /></Suspense> : count(rows.length, "upgrade")

  if (!list && failed) return <>
    <Toolbar title="History" />
    <div className="mid"><Empty icon="history" title="Couldn’t load your history" action={<button type="button" className="cta sm" onClick={() => { setFailed(""); setTries((n) => n + 1) }}>Try again</button>}>Check your connection.</Empty></div>
  </>
  if (empty && !asked) return <>
    <Toolbar title="History" />
    <div className="mid"><Empty icon="history" title="No upgrades yet" action={<Go className="cta sm" href="/dashboard/optimization">Open Studio</Go>}>Prompts you upgrade in Studio or in a chat are kept here.</Empty></div>
  </>

  return <>
    <Toolbar title="History" count={total} back={back} actions={!waiting && (
      <Tools>
        {row && <Tool icon="bin" label="Delete" onClick={() => erase(row.id)} data-own />}
        <Menu label="More" trigger={<Tool icon="more" label="More" />} items={[
          ...(row && originalOf(row) ? [{ key: "original", title: "Copy original", icon: "copy" as const, onPick: () => acts.copy(originalOf(row)) }] : []),
          { key: "clear", title: "Clear history", icon: "bin", danger: true, line: !!row, onPick: askToClear },
        ]} />
      </Tools>
    )} />
    <Split open={!!asked} onBack={back} names={["Upgrades", "Upgrade"]} list={waiting ? <Bones rows={8} /> : <>
      <FindBar ref={find} label="Search history" value={typed} onChange={setTyped}>
        <Menu label="Filter and sort" trigger={<button type="button" className={`ib${narrowed ? " on" : ""}`} aria-label={`Filter and sort${narrowed ? ", in use" : ""}`} title="Filter and sort"><Icon name="filter" size={18} /></button>} items={[
          { key: "new", title: "Newest first", checked: sort === "new", onPick: () => setSort("new") },
          { key: "jump", title: "Biggest improvement", checked: sort === "jump", onPick: () => setSort("jump") },
          { key: "every", title: "Every site", checked: !site, line: true, onPick: () => setSite("") },
          ...SITES.map((s) => ({ key: s.value, title: s.label, checked: site === s.value, onPick: () => setSite(s.value) })),
        ]} />
      </FindBar>
      {(site || range) && <div className="chips">
        {site && <Chip name={siteName(site === "studio" ? "dashboard" : site)} onOff={() => { setSite(""); find.current?.focus() }} />}
        {range && <Chip name={shortDate(range.from, now)} onOff={() => { setAddress({ day: null }, "replace"); find.current?.focus() }} />}
      </div>}
      {failed === "list" && <div className="tell" role="status"><span>Couldn’t reach your account. This is what was loaded before.</span><button type="button" className="ghost sm" onClick={() => setTries((n) => n + 1)}>Try again</button></div>}
      {!rows.length && !list.more ? (
        <Empty icon="find" title="No matches" action={<button type="button" className="cta sm" onClick={clearFilters}>Clear</button>}>Try other words, or clear the filters.</Empty>
      ) : <div aria-busy={list.key !== key || undefined}>
        {groups.map((group) => (
          <section key={group.name} aria-label={group.name}>
            <h2 className="day">{group.name}</h2>
            {sort === "jump" && list.since && <p className="why">From the last {count(daysBetween(list.since, now) + 1, "day")}. Upgrades without a score are left out.</p>}
            {group.rows.map((r) => (
              <ListRow key={r.id} id={r.id} href={`/dashboard/history?id=${r.id}`} title={nameOf(r)} here={r.id === chosen}
                note={[siteName(r.site), sort === "new" && daysBetween(r.created_at, now) === 1 ? timeOf(r.created_at) : ago(r.created_at, now)].filter(Boolean).join(" · ")}
                end={hasScore(r) && <span className="score" role="img" aria-label={`Score ${r.score_before} before, ${r.score_after} after`}>{r.score_before}<Icon name="next" size={11} /><b>{r.score_after}</b></span>}
                onOpen={() => open(r.id)} onMenu={(from, at, keys) => menu(from, actions(r), { label: "Actions", at, keys })} />
            ))}
          </section>
        ))}
        {list.more ? <Older key={`${list.key}${list.rows.length}`} failed={failed === "older"} onMore={older}>Show older upgrades</Older> : all && <Suspense><Kept now={now} /></Suspense>}
      </div>}
    </>} item={
      waiting || opened.state === "asking" ? <div className="in"><Bones rows={2} label="Loading the upgrade" /></div>
        : opened.state === "failed" ? <div className="mid"><Empty icon="history" title="Couldn’t load this upgrade" action={<button type="button" className="cta sm" onClick={opened.again}>Try again</button>}>Check your connection.</Empty></div>
        : opened.gone ? <div className="mid"><Empty icon="bin" title="This was deleted" action={opened.row?.upgraded_prompt && <CopyButton className="cta" text={opened.row.upgraded_prompt} />}>{opened.row ? "It is no longer in your history. You can still copy its text." : "It is no longer in your history."}</Empty></div>
        : row ? <Record key={row.id} row={row} acts={acts} />
        : <div className="mid"><Empty icon="history" title="Choose an upgrade">It opens here.</Empty></div>
    } />
  </>
}

const hasScore = (row: Upgrade) => row.score_before !== null && row.score_after !== null
const Chip = ({ name, onOff }: { name: string; onOff: () => void }) => <button type="button" className="sm" aria-pressed="true" aria-label={`Only ${name}. Show all`} onClick={onOff}>{name} <span aria-hidden="true">✕</span></button>

function Total() {
  const total = useSidebarData()?.historyCount
  return total === undefined ? null : count(total, "upgrade")
}
function Kept({ now }: { now: number }) {
  const tier = useSidebarData()?.planTier
  return tier ? <p className="why kept">{planLabel(tier)} keeps upgrades for {historyKeptDays(tier, null, new Date(now))} days</p> : null
}

/**
 * The upgrade that is open. When it is not in the list, because it is older or doesn't match, it is asked for by its id. When it
 * is gone, `row` is still what was last seen of it.
 */
function useOpened(id: string | null, rows: Upgrade[], list: Listed | null, hidden: ReadonlySet<string>) {
  const { db, userId } = useDb()
  const [tries, setTries] = useState(0)
  const [alone, setAlone] = useState<{ id: string; row: Upgrade | null | "failed" } | null>(null)
  const [seen, setSeen] = useState<Upgrade | null>(null)
  const listed = rows.find((r) => r.id === id)
  const found = listed ?? (alone?.id === id && alone?.row !== "failed" ? alone?.row : null)
  if (found && found !== seen) setSeen(found)
  const away = !!id && hidden.has(id)
  const ask = !!id && !!list && !listed && !away

  useEffect(() => {
    if (!ask) return
    let stale = false
    oneUpgrade(db, userId, id).then((row) => { if (!stale) setAlone({ id, row }) }, () => { if (!stale) setAlone({ id, row: "failed" }) })
    return () => { stale = true }
  }, [db, userId, id, ask, list, tries])

  const row = found ?? (seen?.id === id ? seen : null)
  const answer = alone?.id === id ? alone.row : undefined
  const gone = away || (ask && answer === null)
  const state = !id || listed || gone || row ? "" : answer === "failed" ? "failed" : "asking"
  return { row, gone, state, again: () => { setAlone(null); setTries((n) => n + 1) } }
}

type Acts = ReturnType<typeof useActs>
/** What can be done with an upgrade, from its page and from its menu */
function useActs() {
  const { db, userId } = useDb()
  const router = useRouter()
  const toast = useToast()
  const refresh = useRefreshNumbers()
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())
  return {
    saved,
    async copy(text: string) {
      if (await copyText(text)) toast("Copied"); else toast("Couldn’t copy. Open it and select the text.", undefined, "bad")
    },
    async save(row: Upgrade) {
      const answer = await savePrompt(db, userId, suggestTitle(nameOf(row)), row.upgraded_prompt ?? "").catch(() => ({ state: "failed" as const }))
      if (answer.state === "failed") { toast("Couldn’t save it. Check your connection and try again.", undefined, "bad"); return false }
      const mark = (on: boolean) => setSaved((old) => { const next = new Set(old); if (on) next.add(row.id); else next.delete(row.id); return next })
      mark(true)
      if (answer.state === "there") toast("Already in your Library")
      else toast("Saved to Library", async () => {
        if (!(await unsavePrompt(db, userId, answer.id).catch(() => false))) return toast("Couldn’t undo it. It is still in your Library.", undefined, "bad")
        mark(false)
        refresh()
      })
      refresh()
      return true
    },
    studio(row: Upgrade) {
      putDraft(userId, originalOf(row) || (row.upgraded_prompt ?? ""), readLastProject(userId))
      router.push("/dashboard/optimization")
    },
  }
}

function Record({ row, acts }: { row: Upgrade; acts: Acts }) {
  const [view, setView] = useState<View>("new")
  const [state, save] = useAction(() => acts.save(row))
  const original = originalOf(row)
  const better = row.upgraded_prompt ?? ""
  const shown = view === "old" ? original : better
  const saved = acts.saved.has(row.id)
  return <>
    <div className="in">
      <h2 className="title">{nameOf(row)}</h2>
      <p className="meta">{[siteName(row.site), strategyName(row.strategy), `${shortDate(row.created_at)}, ${timeOf(row.created_at)}`].filter(Boolean).join(" · ")}</p>
      {hasScore(row) ? <div className="jump"><span>{row.score_before}</span><Icon name="next" size={18} /><b>{row.score_after}</b><small>prompt score</small></div> : <div className="gap" />}
      {original && <Segments label="Version" value={view} onChange={setView} options={[{ value: "new", label: "Upgraded" }, { value: "diff", label: "Changes" }, { value: "old", label: "Original" }]} />}
      {view === "diff" ? <Changes before={original} after={better} /> : <div className="paper">{shown}</div>}
    </div>
    <div className="foot"><div>
      <CopyButton className="cta" picture text={shown} />
      <StateButton className="ghost" state={saved ? "" : state} disabled={saved} words={{ busy: "Saving", bad: "Try again" }} icon={<Icon name={saved ? "saved" : "save"} size={16} />} onClick={save}>{saved ? "In your Library" : "Save to Library"}</StateButton>
      <button type="button" className="ghost" onClick={() => acts.studio(row)}><Icon name="studio" size={16} /><span>Open in Studio</span></button>
    </div></div>
  </>
}

/** `shown`: how many there are, when the list holds all of them */
function Clear({ shown, onCleared }: { shown?: number; onCleared: () => void }) {
  const { db, userId } = useDb()
  const sheet = useSheet()
  const toast = useToast()
  const counted = useSidebarData()?.historyCount
  const [total] = useState(shown ?? counted) // it stays as it was asked while the list empties behind it
  const [state, clear] = useAction(async () => {
    if (!(await clearUpgrades(db, userId).catch(() => false))) { toast("Couldn’t clear your history. Check your connection and try again.", undefined, "bad"); return false }
    sheet.close()
    onCleared()
    toast("History cleared")
  })
  return <>
    <p className="soft">This deletes {total === undefined ? "every upgrade" : count(total, "upgrade")} from your account. You can’t undo it. Saved prompts stay.</p>
    <div className="two">
      <button type="button" className="ghost" onClick={sheet.close}>Keep history</button>
      <StateButton className="ghost red" state={state} words={{ busy: "Clearing", ok: "Cleared", bad: "Try again" }} onClick={clear}>Clear history</StateButton>
    </div>
  </>
}
