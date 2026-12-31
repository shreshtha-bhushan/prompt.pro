"use client"

import * as React from "react"
import { SupportPageShell } from "@/components/support/SupportPageShell"
import { SupportCard } from "@/components/support/SupportCard"
import { StatusIcon } from "@/components/support/StatusIcon"
import { SupportButton } from "@/components/support/SupportButton"

/**
 * Extension Linked — Success Page
 *
 * Shown briefly after the extension auth bridge redirects here with ?token=xxx.
 * The service worker detects this URL and auto-closes the tab within ~1.5s.
 * If the tab isn't closed (e.g. extension not loaded), the user sees this page.
 */
export default function ExtensionLinkedPage() {
  return (
    <SupportPageShell showFooter={true}>
      <SupportCard size="md" className="text-center">
        <div className="flex flex-col items-center">
          {/* Status Icon with Subtle Glow */}
          <StatusIcon type="success" size="lg" className="mb-6" />

          {/* Heading & Details */}
          <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.025em] text-white mb-2 font-sans">
            Your extension is signed in
          </h1>
          <p className="text-[16px] leading-[25px] text-[#aeaeb2] max-w-sm mb-6 font-sans">
            It uses the same account as this website. This tab closes by itself.
          </p>

          {/* Action CTAs */}
          <div className="w-full flex flex-col gap-2.5">
            <SupportButton href="/dashboard" variant="primary" fullWidth>
              Open PromptPro
            </SupportButton>
            <SupportButton
              onClick={() => {
                if (typeof window !== "undefined") window.close()
              }}
              variant="ghost"
              fullWidth
            >
              Close this tab
            </SupportButton>
          </div>
        </div>
      </SupportCard>
    </SupportPageShell>
  )
}

