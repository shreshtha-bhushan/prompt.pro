"use client"

import { useRouter, useSearchParams } from "next/navigation"
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useConfirm } from "@/ui/Confirm"
import { useRefreshNumbers, useSidebarData } from "@/components/workspace/data"
import { useDb } from "@/components/workspace/db"
import { Filters } from "@/ui/Filters"
import { DATES, UPGRADE_SORTS as SORTS } from "@/ui/lib/arrange"
import { Go } from "@/components/workspace/Go"
import { Empty, FindBar, focusRow, ListRow, listShows, Older, Score, useListKeys } from "@/components/workspace/List"
import { useNow } from "@/components/workspace/now"
import { Split } from "@/components/workspace/Split"
import { useSaveToLibrary } from "@/components/workspace/useSaveToLibrary"
import { Tool, Toolbar, Tools } from "@/components/workspace/Toolbar"
import { Bones } from "@/components/workspace/Waiting"
import { setAddress } from "@/lib/dashboard/address"
import { putDraft } from "@/lib/dashboard/draft"
import { readLastProject } from "@/lib/dashboard/last-project"
import { clearUpgrades, dayRange, deleteUpgrade, lastDays, mergeRows, nextPage, oneUpgrade, PAGE_ROWS, renew, SITES, siteName, strategyName, type Page, type Sort, type Upgrade } from "@/lib/dashboard/rows"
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
import { STRATEGIES } from "@/ui/lib/strategies"
import { Menu, useMenu, type MenuItem } from "@/ui/Menu"
import { PullToSync } from "@/ui/PullToSync"
import { Segments } from "@/ui/Segments"
import { StateButton, useAction } from "@/ui/StateButton"
import { useSheet } from "@/ui/surfaces"
import { useToast } from "@/ui/Toast"

const NO_FILTERS = JSON.stringify(["", "", "", "new", null])
type View = "new" | "diff" | "old"
/** `key`: the question these rows answer. `first`: the upgrade that is open while the address names none. `read`: the rows of the last answer; one further down may have been deleted since. */
type Listed = Page<Upgrade> & { key: string; first: string | null; read: ReadonlySet<string> }

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text)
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
  const [strategy, setStrategy] = useState("")
  const [last, setLast] = useState("")
  const [sort, setSort] = useState<Sort>("new")
  const today = now === null ? null : new Date(now).setHours(0, 0, 0, 0)
  // A day comes from the calendar on Home, in the address; the last days are chosen here
  const range = useMemo(() => dayRange(day) ?? (last && today !== null ? lastDays(Number(last), today) : null), [day, last, today])
  const key = JSON.stringify([query, site, strategy, sort, range])
  const all = key === NO_FILTERS

  const [list, setList] = useState<Listed | null>(null)
  const [failed, setFailed] = useState<"" | "list" | "older">("")
  const [tries, setTries] = useState(0)
  const length = useRef(0)
  const latest = useRef(key)
  useEffect(() => { length.current = list?.key === key ? list.rows.length : 0; latest.current = key }, [list, key])

  /** Sorted in another way than by the newest, a new upgrade can belong anywhere, so everything that is shown is asked for again */
  const ask = useCallback((stop?: AbortSignal) => nextPage(db, userId, { query, site, strategy, sort, day: range, size: sort === "new" ? PAGE_ROWS : Math.max(PAGE_ROWS, length.current) }, stop), [db, userId, query, site, strategy, sort, range])
  const take = useCallback((page: Page<Upgrade>) => {
    const read = new Set(page.rows.map((r) => r.id))
    setList((old) => (old?.key === key ? { ...(sort === "new" ? renew(old, page) : page), key, first: old.first, read } : { ...page, key, first: page.rows[0]?.id ?? null, read }))
    setFailed("")
  }, [key, sort])

  // For the first rows, for other words or filters, and whenever something changed: then the server sends the page again
  useEffect(() => {
    const stop = new AbortController()
    const load = async () => {
      const sent = all ? await takeServerAnswer(firstRows) : null
      if (stop.signal.aborted) return
      const page = sent ?? (await ask(stop.signal))
      if (!stop.signal.aborted) take(page)
    }
    load().catch(() => { if (!stop.signal.aborted) setFailed("list") })
    return () => stop.abort()
  }, [all, ask, take, firstRows, tries])
  const sync = async () => {
    const page = await ask().catch(() => null)
    // With other words or filters by now, the page for them is on its way
    if (page && latest.current === key) take(page)
    if (page) refresh()
    return !!page
  }

  const loading = useRef("")
  const older = async () => {
    const after = list?.rows.at(-1)
    if (!list?.more || !after || loading.current === list.key + after.id) return
    loading.current = list.key + after.id
    try {
      const page = await nextPage(db, userId, { query, site, strategy, sort, day: range, after })
      // Not onto a list that has changed below in the meantime
      setList((old) => (old?.key === list.key && old.rows.at(-1)?.id === after.id ? { ...old, rows: [...old.rows, ...page.rows], more: page.more, read: new Set([...old.read, ...page.rows.map((r) => r.id)]) } : old))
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
  const drop = useCallback((id: string) => setList((old) => (old?.rows.some((r) => r.id === id) ? { ...old, rows: old.rows.filter((r) => r.id !== id) } : old)), [])
  const opened = useOpened(chosen, rows, list, hidden, drop)
  const row = opened.row && !opened.gone ? opened.row : null

  const open = (id: string, how?: "push" | "replace") => setAddress({ id }, how)
  const back = () => {
    if (chosen) setList((old) => old && { ...old, first: chosen })
    setAddress({ id: null }, "replace")
  }
  const confirm = useConfirm()
  const askToDelete = (id: string) => {
    const r = rows.find((one) => one.id === id)
    return confirm({ title: "Delete this upgrade?", says: `${r ? `“${short(nameOf(r))}”` : "It"} leaves your history. Right after, you can still undo it.` })
  }
  const erase = async (id: string) => { if (await askToDelete(id)) drops(id) }
  const drops = (id: string) => {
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
  const noFilters = () => { setTyped(""); setSite(""); setStrategy(""); setLast("") }
  const clearFilters = () => { noFilters(); setAddress({ day: null }, "replace"); find.current?.focus() }
  const toast = useToast()
  const sheet = useSheet()
  const askToClear = () => sheet.open("Clear all history?", <Suspense><Clear shown={all && !list?.more ? rows.length : undefined} onCleared={() => {
    noFilters(); setSort("new")
    setAddress({ id: null, day: null }, "replace")
    setList({ rows: [], more: false, key: NO_FILTERS, first: null, read: new Set() })
    refresh()
  }} /></Suspense>)

  const waiting = !list || now === null
  const empty = !!list && all && list.key === key && !list.more && !rows.length
  // Until the answer comes, the list is still in the order it was asked for in
  const order: Sort = list ? JSON.parse(list.key)[3] : sort
  const byDay = order === "new" || order === "old"
  const groups: { name: string; rows: Upgrade[] }[] = []
  if (now !== null) for (const r of rows) {
    const name = byDay ? groupOf(r.created_at, now) : SORTS.find((s) => s.value === order)!.title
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
          { key: "sync", title: "Sync", icon: "again" as const, line: !!row, onPick: () => void sync().then((ok) => { if (ok) toast("Up to date"); else toast("Couldn’t sync. Check your connection.", undefined, "bad") }) },
          { key: "clear", title: "Clear history", icon: "bin", danger: true, line: true, onPick: askToClear },
        ]} />
      </Tools>
    )} />
    <Split open={!!asked} onBack={back} names={["Upgrades", "Upgrade"]} list={waiting ? <Bones rows={8} /> : <>
      <PullToSync enabled run={sync} />
      <FindBar ref={find} label="Search history" value={typed} onChange={setTyped} />
      <Filters sort={{ value: sort, options: SORTS, onPick: setSort }} filters={[
        { name: "Site", value: site, every: "Every site", options: SITES.map((s) => ({ value: s.value, title: s.label })), onPick: setSite },
        { name: "Strategy", value: strategy, every: "Every strategy", options: STRATEGIES.map((s) => ({ value: s.value, title: s.label })), onPick: setStrategy },
        { name: "Date", value: day && range ? day : last, title: day && range ? shortDate(range.from, now) : undefined, every: "Any time", options: DATES, onPick: (value) => { setLast(value); if (day) setAddress({ day: null }, "replace") } },
      ]} />
      {failed === "list" && <div className="tell" role="status"><span>Couldn’t reach your account. This is what was loaded before.</span><button type="button" className="ghost sm" onClick={() => setTries((n) => n + 1)}>Try again</button></div>}
      {!rows.length && !list.more ? (
        <Empty icon="find" title="No matches" action={<button type="button" className="cta sm" onClick={clearFilters}>Clear</button>}>Try other words, or clear the filters.</Empty>
      ) : <div aria-busy={list.key !== key || undefined}>
        {groups.map((group) => (
          <section key={group.name} aria-label={group.name}>
            <h2 className="day">{group.name}</h2>
            {order === "jump" && list.since && <p className="why">From the last {count(daysBetween(list.since, now) + 1, "day")}. Upgrades without a score are left out.</p>}
            {group.rows.map((r) => (
              <ListRow key={r.id} id={r.id} href={`/dashboard/history?id=${r.id}`} title={nameOf(r)} here={r.id === chosen}
                note={[siteName(r.site), byDay && daysBetween(r.created_at, now) === 1 ? timeOf(r.created_at) : ago(r.created_at, now)].filter(Boolean).join(" · ")}
                end={<Score before={r.score_before} after={r.score_after} />}
                away={{ ask: () => askToDelete(r.id), run: () => drops(r.id) }} onOpen={() => open(r.id)} onMenu={(from, at, keys) => menu(from, actions(r), { label: "Actions", at, keys })} />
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
function useOpened(id: string | null, rows: Upgrade[], list: Listed | null, hidden: ReadonlySet<string>, drop: (id: string) => void) {
  const { db, userId } = useDb()
  const [tries, setTries] = useState(0)
  const [alone, setAlone] = useState<{ id: string; row: Upgrade | null | "failed" } | null>(null)
  const [seen, setSeen] = useState<Upgrade | null>(null)
  const listed = rows.find((r) => r.id === id)
  const found = listed ?? (alone?.id === id && alone?.row !== "failed" ? alone?.row : null)
  if (found && found !== seen) setSeen(found)
  const away = !!id && hidden.has(id)
  const ask = !!id && !!list && !away && !(listed && list.read.has(id))

  useEffect(() => {
    if (!ask) return
    let stale = false
    oneUpgrade(db, userId, id).then((row) => { if (!stale) { setAlone({ id, row }); if (!row) drop(id) } }, () => { if (!stale) setAlone({ id, row: "failed" }) })
    return () => { stale = true }
  }, [db, userId, id, ask, list, tries, drop])

  const row = found ?? (seen?.id === id ? seen : null)
  const answer = alone?.id === id ? alone.row : undefined
  const gone = away || (ask && answer === null)
  const state = !id || listed || gone || row ? "" : answer === "failed" ? "failed" : "asking"
  return { row, gone, state, again: () => { setAlone(null); setTries((n) => n + 1) } }
}

type Acts = ReturnType<typeof useActs>
/** What can be done with an upgrade, from its page and from its menu */
function useActs() {
  const { userId } = useDb()
  const router = useRouter()
  const toast = useToast()
  const save = useSaveToLibrary()
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set())
  return {
    saved,
    async copy(text: string) {
      if (await copyText(text)) toast("Copied"); else toast("Couldn’t copy. Open it and select the text.", undefined, "bad")
    },
    save: (row: Upgrade) => save(suggestTitle(nameOf(row)), row.upgraded_prompt ?? "", (on) =>
      setSaved((old) => { const next = new Set(old); if (on) next.add(row.id); else next.delete(row.id); return next })),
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
      <StateButton className="ghost red" icon={<Icon name="bin" size={18} />} state={state} words={{ busy: "Clearing", ok: "Cleared", bad: "Try again" }} onClick={clear}>Clear history</StateButton>
    </div>
  </>
}
