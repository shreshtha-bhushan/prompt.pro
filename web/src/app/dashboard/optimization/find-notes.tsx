"use client"

import { useState } from "react"
import { useDb } from "@/components/workspace/db"
import { isOn, readSwitches, setSwitch } from "@/lib/dashboard/note-switches"
import type { Note } from "@/lib/library-notes"
import { excerpt, rank } from "@/lib/shared"
import { Icon } from "@/ui/icons"
import { count } from "@/ui/lib/format"
import { useSheet } from "@/ui/surfaces"
import { useToast } from "@/ui/Toast"

/** With fewer notes, the list itself is quicker. The same number as in the side panel. */
const FROM = 8

/** Finds the notes of a project that share words with the prompt. No AI, and nothing leaves the browser. */
export function FindNotes({ prompt, notes, place, onOpen, onDone }: { prompt: string; notes: Note[]; place: string; onOpen: () => void; onDone: () => void }) {
  const sheet = useSheet()
  if (notes.length < FROM) return null
  const open = () => { onOpen(); sheet.open("Notes for this prompt", <FindSheet found={rank(prompt, notes)} place={place} onDone={onDone} />) }
  return <button type="button" className="ghost sm wide find-notes" disabled={!prompt} onClick={open}><Icon name="find" size={16} />Find notes for this prompt</button>
}

function FindSheet({ found, place, onDone }: { found: { note: Note; hits: string[] }[]; place: string; onDone: () => void }) {
  const { userId } = useDb()
  const sheet = useSheet()
  const toast = useToast()
  const [on] = useState(() => new Set(found.filter(({ note }) => isOn(note, readSwitches(userId))).map(({ note }) => note.id)))
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const flip = (id: string) => setChosen((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next })
  const save = () => {
    const ids = [...chosen]
    const turn = (to: boolean) => ids.forEach((id) => setSwitch(userId, id, to))
    sheet.close()
    turn(true)
    onDone()
    toast(`${count(ids.length, "note")} turned on`, () => turn(false))
  }
  if (!found.length) return <>
    <p className="soft">No note in {place} shares a word with your prompt. You can still turn notes on yourself.</p>
    <button type="button" className="cta wide" onClick={sheet.close}>Done</button>
  </>
  return <>
    <p className="soft">Found by matching words, in {place} only.</p>
    <div className="grp found">
      {found.map(({ note, hits }) => {
        const isUsed = on.has(note.id)
        return (
          <button key={note.id} type="button" className="row" role="checkbox" aria-checked={isUsed || chosen.has(note.id)} aria-disabled={isUsed || undefined} onClick={() => { if (!isUsed) flip(note.id) }}>
            <span className="tx long wrap"><b><Marked text={note.title || "Untitled"} hits={hits} size={200} /></b><small>{isUsed && "Already on. "}<Marked text={note.content ?? ""} hits={hits} /></small></span>
            <span className="box"><Icon name="ok" size={14} /></span>
          </button>
        )
      })}
    </div>
    <button type="button" className="cta wide" disabled={!chosen.size} onClick={save}>{chosen.size ? `Turn on ${count(chosen.size, "note")}` : "Choose notes"}</button>
  </>
}

const Marked = ({ text, hits, size }: { text: string; hits: string[]; size?: number }) => excerpt(text, hits, size).map(([part, isMatch], i) => (isMatch ? <mark key={i}>{part}</mark> : part))
