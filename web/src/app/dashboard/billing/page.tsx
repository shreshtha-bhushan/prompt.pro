import type { Metadata } from "next"
import { auth } from "@clerk/nextjs/server"
import { redirect } from "next/navigation"
import { getEntitlement } from "@/lib/entitlement"
import { olderHistoryUntil } from "@/lib/plans"
import { BillingClient } from "./billing-client"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Billing & Subscription | PromptPro",
  description:
    "Manage your PromptPro membership tier, monthly credit allowances, and active Whop subscriptions.",
  robots: {
    index: false,
    follow: false,
  },
}

/** Whop adds ?status= when it sends a buyer back from their bank. */
const PAYMENT_NOTICES: Record<string, string> = {
  succeeded: "Payment received. Your new plan can take a minute to appear. Refresh this page if it hasn't.",
  processing: "Your payment is still processing. Your plan changes once it goes through.",
  failed: "Your payment didn't go through, so your plan hasn't changed.",
  canceled: "Checkout was canceled, so your plan hasn't changed.",
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>
}) {
  const { userId } = await auth()
  if (!userId) {
    redirect("/login")
  }

  const { status } = await searchParams
  const notice = typeof status === "string" ? PAYMENT_NOTICES[status] : undefined
  const entitlement = await getEntitlement()
  const keptUntil = entitlement && olderHistoryUntil(entitlement.tier, entitlement.ultraEndedAt, new Date())

  return (
    <div className="flex-1 p-6 md:p-8 max-w-5xl mx-auto space-y-8">
      {notice && (
        <p role="status" className="rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-[13px] text-white/80">
          {notice}
        </p>
      )}
      {keptUntil && (
        <p className="rounded-xl border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-[13px] text-white/80">
          Your Ultra plan has ended. Upgrades older than 180 days stay until{" "}
          {keptUntil.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" })}, then they are deleted. They
          stay if you return to Ultra before then.
        </p>
      )}
      <BillingClient entitlement={entitlement} />
    </div>
  )
}
