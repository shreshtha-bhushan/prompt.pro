"use client"

import { useState } from "react"
import { useShortcut } from "@/components/workspace/frame"
import { Go } from "@/components/workspace/Go"
import { Empty, FindBar } from "@/components/workspace/List"
import { Toolbar } from "@/components/workspace/Toolbar"
import { Icon } from "@/ui/icons"

const PAGES: [name: string, about: string, href: string][] = [
  ["Studio", "Upgrade a prompt and compare it with the original", "/dashboard/optimization"],
  ["History", "Every upgrade, from here and from your chats", "/dashboard/history"],
  ["Library", "Prompts you saved, and the notes of your projects", "/dashboard/library"],
  ["Analytics", "Upgrades, credits and prompt scores over time", "/dashboard/analytics"],
  ["Plans and Billing", "Your plan, your credits and your invoices", "/dashboard/billing"],
  ["Settings", "How PromptPro works in your chats, and your account", "/dashboard/settings"],
]
const LEGAL: [name: string, href: string][] = [["Privacy", "/privacy"], ["Terms", "/terms"], ["Refunds", "/refunds"], ["Acceptable use", "/acceptable-use"], ["Data retention", "/data-retention"], ["Security", "/security"], ["Cookies", "/cookies"]]
const SUPPORT = "support@promptpro.one"

export function HelpClient() {
  const shortcut = useShortcut()
  const [text, setText] = useState("")
  const q = text.trim().toLowerCase()
  const has = (...all: string[]) => all.join(" ").toLowerCase().includes(q)
  const keys = [["Search everything", shortcut("K")], ["Find in this list", "/"], ["Upgrade in Studio", shortcut("Enter")], ["Hide or show the sidebar", shortcut("\\")], ["Next or previous item in a list", "↓ ↑"], ["Delete an item, with undo", "Delete"]].filter(([name]) => has(name))
  const pages = PAGES.filter(([name, about]) => has(name, about))
  const legal = LEGAL.filter(([name]) => has(name))
  const support = has("Email us", SUPPORT)
  return <>
    <Toolbar title="Help" />
    <div className="view"><div className="page slim">
      <FindBar label="Search help" value={text} onChange={setText} />
      {!keys.length && !pages.length && !legal.length && !support && <Empty icon="find" title="Nothing found" action={<button type="button" className="ghost sm" onClick={() => setText("")}>Clear search</button>}>Try one or two other words.</Empty>}
      {support && <><h2 className="lab">Support</h2><div className="grp"><a className="row" href={`mailto:${SUPPORT}`}><span className="tx"><b>Email us</b><small>{SUPPORT}</small></span></a></div></>}
      {pages.length > 0 && <><h2 className="lab">Pages</h2><div className="grp">{pages.map(([name, about, href]) => <Go key={href} className="row" href={href}><span className="tx"><b>{name}</b><small>{about}</small></span><span className="ico"><Icon name="next" size={16} /></span></Go>)}</div></>}
      {keys.length > 0 && <><h2 className="lab">Keyboard</h2><div className="grp">{keys.map(([name, key]) => <div key={name} className="keys"><span>{name}</span><kbd>{key}</kbd></div>)}</div></>}
      {legal.length > 0 && <><h2 className="lab">Privacy and terms</h2><div className="grp">{legal.map(([name, href]) => <Go key={href} className="row" href={href}><span className="tx"><b>{name}</b></span><span className="ico"><Icon name="next" size={16} /></span></Go>)}</div></>}
    </div></div>
  </>
}
