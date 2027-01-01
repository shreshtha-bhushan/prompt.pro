"use client"

import { useClerk } from "@clerk/nextjs"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Go } from "@/components/workspace/Go"
import { useNumbersLater } from "@/components/workspace/data"
import { Toolbar } from "@/components/workspace/Toolbar"
import { askSettings, onExtension, saveSetting, type Settings as Real } from "@/lib/dashboard/settings-sync"
import { planLabel } from "@/lib/plans"
import { Icon } from "@/ui/icons"
import { STRATEGIES } from "@/ui/lib/strategies"
import { TONES as ALL } from "@/ui/lib/tones"
import { Menu } from "@/ui/Menu"
import { Row } from "@/ui/Row"
import { SwitchRow } from "@/ui/Switch"

const KEY = "promptpro_dashboard_settings"
const FIRST = { enabled: true, defaultStrategy: "enhance", defaultTone: "professional", lowTokenEnabled: false, noFluff: false, siteMemory: true, autocompleteEnabled: false }
type Settings = typeof FIRST
type Name = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]
const TONES = [{ value: "none", label: "None" }, ...ALL.map((label) => ({ value: label.toLowerCase(), label }))]

const stored = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const follow = (tell: () => void) => { addEventListener("storage", tell); return () => removeEventListener("storage", tell) }
const read = (text: string | null): Settings => { try { return { ...FIRST, ...JSON.parse(text ?? "{}") } } catch { return FIRST } }

const toPage = (real: Real): Settings => ({ ...real, defaultTone: real.defaultTone ?? "none" })

/**
 * An extension that answers shows here what is really set, and stores each change at once.
 * An older one takes all seven values together and never answers. For it there is one Save button, and no word that it has them.
 */
export function SettingsClient() {
  const { openUserProfile, signOut } = useClerk()
  const tier = useNumbersLater()?.planTier
  const text = useSyncExternalStore(follow, stored, () => null)
  const kept = useMemo(() => read(text), [text])
  const [draft, setDraft] = useState<Partial<Settings>>({})
  const [state, setState] = useState<"saved" | "failed" | null>(null)
  /** The extension's own. Null: none that answers. Missing until that is known. */
  const [real, setReal] = useState<Settings | null>()
  const running = useRef(0)
  const now = { ...(real ?? kept), ...draft }
  const changed = (Object.keys(draft) as (keyof Settings)[]).some((name) => draft[name] !== kept[name])

  const store = async (name: keyof Settings, value: string | boolean) => {
    running.current++
    setReal((old) => old && { ...old, [name]: value })
    setState(null)
    const ok = await saveSetting(name, name === "defaultTone" && value === "none" ? null : value)
    running.current--
    setState(ok ? "saved" : "failed")
    // Not stored: back to what the extension has
    if (!ok) { const had = await askSettings(); setReal((old) => (had ? toPage(had) : old && { ...old, [name]: now[name] })) }
  }
  const set = (change: Partial<Settings>) => {
    if (real) return Object.entries(change).forEach(([name, value]) => void store(name as keyof Settings, value))
    setDraft((old) => ({ ...old, ...change }))
    setState(null)
  }

  // Asked again when someone comes back from the panel, and when the extension comes later than the page
  const latest = useRef({ draft, store })
  useEffect(() => { latest.current = { draft, store } })
  useEffect(() => {
    let gone = false
    const ask = async (first = false) => {
      const got = running.current ? null : await askSettings()
      if (gone || running.current) return
      if (got) {
        setReal(toPage(got))
        const early = Object.entries(latest.current.draft) // chosen before the answer was there
        if (early.length) { setDraft({}); early.forEach(([name, value]) => void latest.current.store(name as keyof Settings, value)) }
      } else if (first) setReal(null)
    }
    void ask(true)
    const again = () => void ask()
    addEventListener("focus", again)
    const stop = onExtension(again)
    return () => { gone = true; removeEventListener("focus", again); stop() }
  }, [])

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { return setState("failed") }
    window.postMessage({ type: "PROMPTPRO_UPDATE_SETTINGS", payload: now }, location.origin)
    setDraft({})
    setState("saved")
  }

  const toggle = (name: Name, label: string, note: string) => <SwitchRow label={label} note={note} checked={now[name]} onChange={(on) => set({ [name]: on })} />
  const pick = (name: "defaultStrategy" | "defaultTone", label: string, choices: { value: string; label: string; about?: string }[]) => {
    const own = choices.find((c) => c.value === now[name])?.label ?? now[name]
    return <Menu label={label} items={choices.map((c) => ({ key: c.value, title: c.label, note: c.about, checked: c.value === now[name], onPick: () => set({ [name]: c.value }) }))}
      trigger={<button type="button" className="row"><span className="tx"><b>{label}</b></span><span className="val">{own}<Icon name="updown" size={15} /></span></button>} />
  }

  return <>
    <Toolbar title="Settings" />
    <div className="view"><div className="page slim">
      <div className="grp">{toggle("enabled", "PromptPro in your chats", "Shows the PromptPro button in ChatGPT, Claude, Gemini and Grok.")}</div>
      <h2 className="lab">New upgrades start with</h2>
      <div className="grp">{pick("defaultStrategy", "Strategy", STRATEGIES)}{pick("defaultTone", "Tone", TONES)}</div>
      <h2 className="lab">Writing</h2>
      <div className="grp">
        {toggle("autocompleteEnabled", "Autocomplete", "Suggests words as you type. Free AI models may keep this text and train on it.")}
        {toggle("noFluff", "No filler", "Removes words that add nothing.")}
        {toggle("lowTokenEnabled", "Low token mode", "Keeps upgraded prompts short.")}
      </div>
      <h2 className="lab">In chats</h2>
      <div className="grp">{toggle("siteMemory", "Remember each site", "Keeps a separate strategy and tone for each AI site.")}</div>
      <div className="saveB">
        {real === null && <button type="button" className="cta" onClick={save}>Save</button>}
        {real === undefined ? <p className="why">&nbsp;</p> : real ? state === "failed" ? <p role="alert" className="why warn">Your extension didn’t save that. Reload this page and try again.</p>
          : <p role="status" className="why">{state === "saved" ? "Saved in your extension" : "Changes are saved in your extension at once."}</p>
          : state === "failed" ? <p role="alert" className="why warn">Nothing was saved. This browser’s storage is full or blocked.</p>
          : <p role="status" className="why">{state === "saved" ? "Saved in this browser and sent to your extension, if it’s installed." : changed ? "Not saved yet" : "Saving replaces these settings in your extension too."}</p>}
      </div>
      <h2 className="lab">Account</h2>
      <div className="grp">
        <Row title="Name, email and password" onClick={() => openUserProfile()} />
        <Go className="row" href="/dashboard/billing"><span className="tx"><b>Plan</b></span><span className="val">{tier && planLabel(tier)}<Icon name="next" size={16} /></span></Go>
        <Row title="Sign out" red end={<></>} onClick={() => void signOut({ redirectUrl: "/" })} />
      </div>
    </div></div>
  </>
}
