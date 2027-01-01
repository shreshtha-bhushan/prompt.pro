import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Security and Trust",
  description: "How PromptPro protects your data and how to report a security problem.",
  alternates: { canonical: "/security" },
}

export default function SecurityPage() {
  return <LegalPage file="security-and-trust-policy.md" />
}
