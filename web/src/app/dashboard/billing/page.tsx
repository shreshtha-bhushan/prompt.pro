import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import { getEntitlement } from "@/lib/entitlement"
import { BillingClient } from "./billing-client"

export const dynamic = "force-dynamic"

export const metadata: Metadata = { title: "Plans and Billing | PromptPro", description: "Your plan, your credits, and what each plan includes.", robots: { index: false, follow: false } }

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  const { userId } = await auth()
  if (!userId) redirect("/login")

  const { status } = await searchParams
  const plan = getEntitlement().catch((error) => {
    console.error("[billing] The plan could not be read:", error)
    return null
  })
  return <BillingClient plan={plan} status={typeof status === "string" ? status : undefined} />
}
