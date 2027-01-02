"use client"

import { useRouter } from "next/navigation"
import { Suspense, use } from "react"
import { useNow } from "@/components/workspace/now"
import { PlanTable } from "@/components/workspace/PlanTable"
import { Toolbar } from "@/components/workspace/Toolbar"
import type { EntitlementSnapshot } from "@/lib/entitlement"
import { CREDIT_COSTS, olderHistoryUntil, PLAN_CONFIG, planLabel } from "@/lib/plans"
import { Icon } from "@/ui/icons"
import { count, resets } from "@/ui/lib/format"

/** Whop adds ?status= when it sends a buyer back from their bank. */
const PAYMENT_NOTICES = new Map([
  ["succeeded", "Payment received. Your new plan can take a minute to appear. Refresh this page if it hasn't."],
  ["processing", "Your payment is still processing. Your plan changes once it goes through."],
  ["failed", "Your payment didn't go through, so your plan hasn't changed."],
  ["canceled", "Checkout was canceled, so your plan hasn't changed."],
])

export function BillingClient({ plan, status }: { plan: Promise<EntitlementSnapshot | null>; status?: string }) {
  const notice = PAYMENT_NOTICES.get(status ?? "")
  return <>
    <Toolbar title="Plans and Billing" />
    <div className="view"><div className="page mid920">
      {notice && <p role="status" className="grp notice">{notice}</p>}
      <Suspense fallback={<><div className="grp nowP" role="status" aria-label="Loading your plan"><div className="bone" /><div className="bone" /></div><Compare current={null} isAdmin={false} /></>}>
        <Yours plan={plan} />
      </Suspense>
    </div></div>
  </>
}

const Compare = (props: Parameters<typeof PlanTable>[0]) => <>
  <h2 className="lab">Compare plans</h2>
  <PlanTable {...props} />
  <p className="why">{count(CREDIT_COSTS.quick, "credit")} is one Quick upgrade. Advanced uses {CREDIT_COSTS.advanced}, Max uses {CREDIT_COSTS.max}. Unused credits do not carry over to the next month.</p>
  <p className="why">Every plan includes projects, reply checking, saving from any website, finding notes and continuing in another AI, with no limit.</p>
</>

function Yours({ plan }: { plan: Promise<EntitlementSnapshot | null> }) {
  const router = useRouter()
  const now = useNow()
  const mine = use(plan)
  if (!mine || !(mine.found || mine.isAdmin)) return <>
    <div className="grp nowP"><h2>Couldn’t load your plan</h2><p className="soft">Your plan and your credits have not changed.</p><button type="button" className="ghost sm" onClick={() => router.refresh()}>Try again</button></div>
    <Compare current={null} isAdmin={false} />
  </>

  const { tier, isAdmin, creditsBalance: left, creditsResetAt, planStatus, ultraEndedAt, billingPeriod, whopCustomerId } = mine
  const { price, priceYear, monthlyCredits: all } = PLAN_CONFIG[tier]
  const share = isAdmin ? 1 : Math.min(1, Math.max(0, left / all))
  const when = now === null ? "" : resets(creditsResetAt, now)
  const until = now === null ? null : olderHistoryUntil(tier, ultraEndedAt, new Date(now))
  return <>
    <div className="grp nowP">
      <div className="t"><h2>{isAdmin ? "Admin" : planLabel(tier)}</h2><span>{isAdmin ? "Every plan is included" : price ? (billingPeriod === "annual" ? `$${priceYear} a year` : `$${price} a month`) : "No payment"}</span></div>
      <p><b>{isAdmin ? "Unlimited credits" : `${left.toLocaleString("en")} of ${all.toLocaleString("en")} credits left`}</b>{!isAdmin && when && <span> Resets {when}</span>}</p>
      <div className={`meter${share <= 0.2 ? " low" : ""}`}><i style={{ transform: `scaleX(${share})` }} /></div>
      {planStatus === "past_due" && <p className="why warn">Your last payment didn’t go through. Check your payment method in Whop.</p>}
      {until && <p className="why">Your Ultra plan has ended. Upgrades older than 180 days stay until {until.toLocaleDateString("en-GB", { dateStyle: "long" })}, then they are deleted. They stay if you return to Ultra before then.</p>}
    </div>
    <Compare current={tier} isAdmin={isAdmin} />
    {(tier !== "free" || whopCustomerId) && !isAdmin && <>
      <h2 className="lab">Payment</h2>
      <div className="grp"><a className="row" href="/dashboard/billing/manage" target="_blank" rel="noopener noreferrer"><span className="tx"><b>Payment method and invoices</b><small>Opens Whop, where your payments are handled</small></span><span className="ico"><Icon name="out" size={18} /></span></a></div>
    </>}
  </>
}
