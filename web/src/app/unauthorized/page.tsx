"use client"

import * as React from "react"
import { SupportPageShell } from "@/components/support/SupportPageShell"
import { SupportCard } from "@/components/support/SupportCard"
import { StatusIcon } from "@/components/support/StatusIcon"
import { SupportButton } from "@/components/support/SupportButton"

export default function UnauthorizedPage() {
  return (
    <SupportPageShell backHref="/login" backLabel="Sign in">
      <SupportCard size="md" className="text-center">
        <div className="flex flex-col items-center">
          <StatusIcon type="lock" size="lg" className="mb-6" />

          <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.025em] text-white mb-2 font-sans">
            Sign in first
          </h1>
          <p className="text-[16px] leading-[25px] text-[#aeaeb2] max-w-sm mb-8 font-sans">
            This page belongs to an account. Sign in with that account to open it.
          </p>

          <div className="w-full flex flex-col sm:flex-row gap-3">
            <SupportButton href="/login" variant="primary" className="flex-1">
              Sign in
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
