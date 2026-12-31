import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The agreement for using PromptPro: plans and credits, renewal, cancelling, refunds, your content and our limits.",
  alternates: { canonical: "/terms" },
}

export default function TermsPage() {
  return <LegalPage file="terms-of-service.md" />
}
