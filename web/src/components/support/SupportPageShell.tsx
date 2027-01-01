"use client"

import * as React from "react"
import Link from "next/link"
import { openCookieSettings } from "@/components/marketing/CookieConsentBanner"
import { BrandMark } from "./BrandMark"

interface SupportPageShellProps {
  children: React.ReactNode
  showHeaderBrand?: boolean
  showFooter?: boolean
  backHref?: string
  backLabel?: string
  className?: string
}

export function SupportPageShell({
  children,
  showHeaderBrand = true,
  showFooter = true,
  backHref,
  backLabel,
  className = "",
}: SupportPageShellProps) {
  return (
    <div className="min-h-screen w-full flex flex-col justify-between relative overflow-hidden bg-[#080808] text-[#fafafa] font-sans antialiased selection:bg-white/20 selection:text-white">
      {/* ── Top Header Navigation ── */}
      <header className="relative z-20 w-full max-w-[1240px] mx-auto px-6 py-6 sm:py-8 flex items-center justify-between">
        {showHeaderBrand ? (
          <BrandMark />
        ) : (
          <div className="w-8" />
        )}

        {backHref && (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#aeaeb2] hover:text-white/95 transition-all duration-200 group px-3 py-1.5 rounded-lg hover:bg-white/[0.04] border border-transparent hover:border-white/[0.06]"
          >
            <span className="transition-transform duration-200 group-hover:-translate-x-1">←</span>
            <span>{backLabel || "Home"}</span>
          </Link>
        )}
      </header>

      {/* ── Focused Content Center with Ambient Card Alignment ── */}
      <main className={`relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-6 sm:py-10 w-full max-w-[1240px] mx-auto animate-fade-up ${className}`}>
        {children}

      </main>

      {/* ── Discreet System Footer ── */}
      {showFooter && (
        <footer className="relative z-20 w-full max-w-[1240px] mx-auto px-6 py-6 sm:py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[15px] text-[#aeaeb2]">
          <div className="flex items-center gap-2 shrink-0">
            <span>© {new Date().getFullYear()} PromptPro</span>
          </div>

          <nav className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <a href="https://promptpro.one" className="hover:text-white transition-colors duration-150">
              About
            </a>
            <Link href="/privacy" className="hover:text-white transition-colors duration-150">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-white transition-colors duration-150">
              Terms
            </Link>
            <Link href="/refunds" className="hover:text-white transition-colors duration-150">
              Refunds
            </Link>
            <Link href="/acceptable-use" className="hover:text-white transition-colors duration-150">
              Acceptable use
            </Link>
            <Link href="/data-retention" className="hover:text-white transition-colors duration-150">
              Data retention
            </Link>
            <Link href="/security" className="hover:text-white transition-colors duration-150">
              Security
            </Link>
            <Link href="/cookies" className="hover:text-white transition-colors duration-150">
              Cookies
            </Link>
            <button type="button" onClick={openCookieSettings} className="hover:text-white transition-colors duration-150">
              Cookie settings
            </button>
            <a href="mailto:support@promptpro.one" className="hover:text-white transition-colors duration-150">
              support@promptpro.one
            </a>
          </nav>
        </footer>
      )}
    </div>
  )
}

