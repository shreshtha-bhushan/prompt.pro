"use client"

import * as React from "react"
import Link from "next/link"
import { SupportPageShell } from "@/components/support/SupportPageShell"
import { SupportCard } from "@/components/support/SupportCard"
import { SupportButton } from "@/components/support/SupportButton"
import { LayoutDashboard, Compass, ArrowLeft } from "lucide-react"

export default function NotFoundPage() {
  return (
    <SupportPageShell backHref="/dashboard" backLabel="Home">
      <SupportCard size="md" className="text-center">
        <div className="flex flex-col items-center">
          {/* Metallic Oversized 404 Header with Titanium Reflection */}
          <div className="relative mb-3 select-none">
            <span
              className="text-[78px] sm:text-[92px] font-bold tracking-tighter leading-none block relative z-10"
              style={{
                background: "linear-gradient(180deg, #FFFFFF 0%, #E2E2E8 35%, #7A7A88 100%)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              404
            </span>
          </div>

          {/* Heading & Details */}
          <h1 className="text-[28px] leading-[34px] font-bold tracking-[-0.025em] text-white mb-2 font-sans">
            This page isn’t here
          </h1>
          <p className="text-[16px] leading-[25px] text-[#aeaeb2] max-w-sm mb-8 font-sans">
            It may have moved, or the address has a typo.
          </p>

          {/* Primary Action Buttons */}
          <div className="w-full flex flex-col sm:flex-row gap-3 mb-4">
            <SupportButton
              href="/dashboard"
              variant="primary"
              icon={<LayoutDashboard size={15} />}
              className="flex-1"
            >
              Go to Home
            </SupportButton>
            <SupportButton
              onClick={() => {
                if (typeof window !== "undefined") window.history.back()
              }}
              variant="secondary"
              icon={<ArrowLeft size={15} />}
              className="flex-1"
            >
              Go back
            </SupportButton>
          </div>

          {/* Auxiliary Exploration Link for Guest Visitors */}
          <div className="pt-3 mt-2 border-t border-white/[0.06] w-full flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[15px] text-[#aeaeb2] text-center">
            <span>New here?</span>
            <Link
              href="/about"
              className="text-white/70 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors underline underline-offset-4 whitespace-nowrap"
            >
              <Compass size={13} className="shrink-0" />
              <span>What PromptPro does</span>
            </Link>
          </div>
        </div>
      </SupportCard>
    </SupportPageShell>
  )
}
