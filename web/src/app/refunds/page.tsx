import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Refund and Cancellation Policy",
  description: "How to cancel a PromptPro plan and when you can get your money back.",
  alternates: { canonical: "/refunds" },
}

export default function RefundsPage() {
  return <LegalPage file="refund-and-cancellation-policy.md" />
}
