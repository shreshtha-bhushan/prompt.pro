"use client"

import * as React from "react"

interface SupportCardProps {
  children: React.ReactNode
  className?: string
  size?: "sm" | "md" | "lg"
}

export function SupportCard({
  children,
  className = "",
  size = "md",
}: SupportCardProps) {
  const maxWidth =
    size === "sm"
      ? "max-w-[380px]"
      : size === "lg"
      ? "max-w-[540px]"
      : "max-w-[440px]"

  return (
    <div className={`w-full ${maxWidth} rounded-[28px] bg-[#1c1c1e] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] ${className}`}>
      <div className="p-7 sm:p-9">
        {children}
      </div>
    </div>
  )
}
