import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Acceptable Use Policy",
  description: "What you may not do with PromptPro.",
  alternates: { canonical: "/acceptable-use" },
}

export default function AcceptableUsePage() {
  return <LegalPage file="acceptable-use-policy.md" />
}
