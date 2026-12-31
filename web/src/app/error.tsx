"use client"

import * as React from "react"
import { SupportPageShell } from "@/components/support/SupportPageShell"
import { SupportCard } from "@/components/support/SupportCard"
import { StatusIcon } from "@/components/support/StatusIcon"
import { SupportButton } from "@/components/support/SupportButton"

interface ErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

export default function ErrorPage({ error, reset }: ErrorProps) {
  React.useEffect(() => {
    // Log client error to monitoring if configured
    console.error("PromptPro Route Error:", error)
  }, [error])

  return (
    <SupportPageShell backHref="/dashboard" backLabel="Home">
      <SupportCard size="md" className="text-center">
        <div className="flex flex-col items-center">
          {/* Restrained Error Status Icon */}
          <StatusIcon type="error" size="lg" className="mb-6" />

          {/* Heading & Details */}
          <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.025em] text-white mb-2 font-sans">
            This page didn’t load
          </h1>
          <p className="text-[16px] leading-[25px] text-[#aeaeb2] max-w-sm mb-6 font-sans">
            Something broke on our side. Try again, or go back to Home.
          </p>

          {/* Optional Error Digest Badge (if provided) */}
          {error.digest && (
            <div className="mb-6 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-white/40">
              Error {error.digest}
            </div>
          )}

          {/* Actions Row */}
          <div className="w-full flex flex-col sm:flex-row gap-3">
            <SupportButton onClick={() => reset()} variant="primary" className="flex-1">
              Try again
            </SupportButton>
            <SupportButton href="/dashboard" variant="secondary" className="flex-1">
              Go to Home
            </SupportButton>
          </div>
        </div>
      </SupportCard>
    </SupportPageShell>
  )
}
