"use client"

import * as React from "react"
import { Toolbar } from "@/components/workspace/Toolbar"

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  React.useEffect(() => {
    console.error("[Dashboard Route Error]:", error)
  }, [error])

  return (
    <>
      <Toolbar title="Something went wrong" />
      <div className="page mid">
        <div className="none">
          <h2>Couldn’t load this page</h2>
          <p>Check your connection, then try again.{error.digest && ` Error ${error.digest}`}</p>
          <button type="button" className="cta sm" onClick={reset}>Try again</button>
        </div>
      </div>
    </>
  )
}
