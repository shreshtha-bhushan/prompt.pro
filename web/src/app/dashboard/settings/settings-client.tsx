"use client"

import { useClerk } from "@clerk/nextjs"
import { useMemo, useState, useSyncExternalStore } from "react"
import { Go } from "@/components/workspace/Go"
import { useNumbersLater } from "@/components/workspace/data"
import { Toolbar } from "@/components/workspace/Toolbar"
import { planLabel } from "@/lib/plans"
import { Icon } from "@/ui/icons"
import { STRATEGIES } from "@/ui/lib/strategies"
import { Menu } from "@/ui/Menu"
import { Row } from "@/ui/Row"
import { SwitchRow } from "@/ui/Switch"

const KEY = "promptpro_dashboard_settings"
const FIRST = { enabled: true, defaultStrategy: "enhance", defaultTone: "professional", lowTokenEnabled: false, noFluff: false, siteMemory: true, autocompleteEnabled: true }
type Settings = typeof FIRST
type Name = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings]
const TONES = [{ value: "none", label: "None" }, { value: "professional", label: "Professional" }, { value: "casual", label: "Casual" }, { value: "direct", label: "Direct" }, { value: "creative", label: "Creative" }]

const stored = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const follow = (tell: () => void) => { addEventListener("storage", tell); return () => removeEventListener("storage", tell) }
const read = (text: string | null): Settings => { try { return { ...FIRST, ...JSON.parse(text ?? "{}") } } catch { return FIRST } }

/** The extension takes all seven values at once and never answers. So there is one Save button, and no word that it has them. */
export function SettingsClient() {
  const { openUserProfile, signOut } = useClerk()
  const tier = useNumbersLater()?.planTier
  const text = useSyncExternalStore(follow, stored, () => null)
  const kept = useMemo(() => read(text), [text])
  const [draft, setDraft] = useState<Partial<Settings>>({})
  const [state, setState] = useState<"saved" | "failed" | null>(null)
  const now = { ...kept, ...draft }
  const changed = (Object.keys(draft) as (keyof Settings)[]).some((name) => draft[name] !== kept[name])
  const set = (change: Partial<Settings>) => { setDraft((old) => ({ ...old, ...change })); setState(null) }

  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(now)) } catch { return setState("failed") }
    window.postMessage({ type: "PROMPTPRO_UPDATE_SETTINGS", payload: now }, location.origin)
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
        <button type="button" className="cta" onClick={save}>Save</button>
        {state === "failed" ? <p role="alert" className="why warn">Nothing was saved. This browser’s storage is full or blocked.</p>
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
