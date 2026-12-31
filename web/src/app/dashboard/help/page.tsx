import type { Metadata } from "next"
import { HelpClient } from "./help-client"

export const metadata: Metadata = { title: "Help | PromptPro", description: "Keyboard shortcuts and where to find things.", robots: { index: false, follow: false } }

export default function HelpPage() {
  return <HelpClient />
}
