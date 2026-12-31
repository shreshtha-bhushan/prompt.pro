import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What PromptPro collects, why, who receives it and how to delete it. Includes the Chrome extension, Autocomplete and the AI companies we use.",
  alternates: { canonical: "/privacy" },
}

export default function PrivacyPage() {
  return <LegalPage file="privacy-policy.md" />
}
