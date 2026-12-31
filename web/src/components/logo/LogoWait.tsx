import "./logo-wait.css"

const LOGO = "M16 4C16 13 21 16 28 16C21 16 16 19 16 28C16 19 11 16 4 16C11 16 16 13 16 4Z"

/** The whole window waits: when the app opens, and on the way in or out. A light runs round our logo. Inside the app each page shows its own outline instead. */
export function LogoWait({ says = "Opening PromptPro", told = false }: { says?: string; /** Shows the words too */ told?: boolean }) {
  return (
    <div className="logo-wait" role="status" aria-label={says}>
      <svg viewBox="0 0 32 32" aria-hidden="true"><path d={LOGO} /><path d={LOGO} pathLength={1} /></svg>
      {told && <p>{says}</p>}
    </div>
  )
}
