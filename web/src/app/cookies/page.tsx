import type { Metadata } from "next"
import { LegalPage } from "@/components/legal/LegalPage"

export const metadata: Metadata = {
  title: "Cookie Policy",
  description: "The cookies and browser storage the PromptPro web app uses, and how to change your choice.",
  alternates: { canonical: "/cookies" },
}

export default function CookiesPage() {
  return <LegalPage file="cookie-policy.md" />
}
