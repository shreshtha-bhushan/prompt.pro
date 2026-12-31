"use client"

import { useState } from "react"
import { Go } from "@/components/workspace/Go"
import { planWith } from "@/lib/dashboard/costs"
import { count } from "@/ui/lib/format"
import { MODE_KEYS, MODES } from "@/ui/lib/modes"
import type { Mode } from "@/ui/lib/types"
import { ModeSlider } from "@/ui/ModeSlider"
import { Swap } from "@/ui/Swap"

/** The extension's slider. A mode that the plan does not have pulls back, and the line below says which plan has it. */
export function ModeChoice({ mode, last, onMode }: { mode: Mode; last: Mode; onMode: (mode: Mode) => void }) {
  const [under, setUnder] = useState<Mode>(mode) // the finger
  const [asked, setAsked] = useState<Mode | null>(null)
  const locked = (m: Mode) => MODE_KEYS.indexOf(m) > MODE_KEYS.indexOf(last)
  const missing = asked && locked(asked) ? asked : null
  const shown = locked(under) ? under : mode
  return <>
    <h2 className="lab">AI mode</h2>
    <div className="grp modes">
      <p className="modeT"><b><Swap text={MODES[shown].name} /></b><span><Swap text={locked(shown) ? `needs ${planWith(shown)}` : count(MODES[shown].cost, "credit")} /></span></p>
      <ModeSlider value={mode} last={last} onShow={setUnder} onLocked={setAsked} onHint={setAsked} onChange={(m) => { setAsked(null); onMode(m) }} />
    </div>
    <p className={`why${missing ? " warn" : ""}`} role="status">{missing ? <>{MODES[missing].name} needs {planWith(missing)}. <Go className="link" href="/dashboard/billing">See plans</Go></> : `${MODES[mode].about}.`}</p>
  </>
}
