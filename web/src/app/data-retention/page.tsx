import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Data Retention and Deletion",
  description: "How long PromptPro keeps your data and how to delete it.",
  alternates: { canonical: "/data-retention" },
}

export default function DataRetentionPage() {
  return <LegalPage file="data-retention-and-deletion-policy.md" />
}
