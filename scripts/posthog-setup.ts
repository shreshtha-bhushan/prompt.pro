/**
 * The PromptPro dashboard in PostHog: every report, in order. Change it here and run it again: reports with the
 * same name are updated, never doubled, and nothing is deleted.
 *
 *   node --env-file=web/.env.local scripts/posthog-setup.ts           only tries every query
 *   node --env-file=web/.env.local scripts/posthog-setup.ts --write   makes or updates the dashboard
 *
 * It needs POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_API_KEY. The events are listed in docs/development.md.
 */
type Json = Record<string, unknown>
type Report = { name: string; about: string; w: number; h: number; query: Json }
type Part = { title: string; text: string; reports: Report[] }

const NAME = "PromptPro"
const SITE = "promptpro.one"

// ── The pieces of a query ───────────────────────────────────────────────────

const is = (key: string, value: unknown, operator = "exact") => ({ key, value, operator, type: "event" })
const onSite = is("$host", [SITE, `www.${SITE}`])
type Extra = { math?: string; named?: string; where?: Json[] } & Json
const event = (name: string, { math = "total", named, where, ...more }: Extra = {}) => ({
  kind: "EventsNode", event: name, name, math, ...(named && { custom_name: named }), ...(where && { properties: where }), ...more,
})
const people = (name: string, more: Extra = {}) => event(name, { math: "dau", ...more })
/** One of several events, as one series or one step */
const anyOf = (named: string, ...names: string[]) => ({ kind: "GroupNode", operator: "OR", name: named, custom_name: named, math: "total", nodes: names.map((n) => event(n)) })

const ALL = { filterTestAccounts: true }
const chart = (source: Json) => ({ kind: "InsightVizNode", source: { ...ALL, ...source } })
type Trend = { by?: string; limit?: number; interval?: string; compare?: boolean } & Json
const trend = (display: string, series: Json[], { by, limit = 10, interval = "day", compare, ...filter }: Trend = {}) =>
  chart({
    kind: "TrendsQuery", series, interval,
    trendsFilter: { display, ...filter },
    ...(by && { breakdownFilter: { breakdown: by, breakdown_type: "event", breakdown_limit: limit } }),
    ...(compare && { compareFilter: { compare: true } }),
  })
const number = (...series: Json[]) => trend("BoldNumber", series, { compare: true })
const line = (series: Json[], more?: Trend) => trend("ActionsLineGraph", series, more)
const columns = (series: Json[], more?: Trend) => trend("ActionsBar", series, more)
/** One bar for each value, the longest first */
const bars = (series: Json[], more?: Trend) => trend("ActionsBarValue", series, { showValuesOnSeries: true, ...more })
const funnel = (days: number, series: Json[], more: Json = {}) =>
  chart({ kind: "FunnelsQuery", series, funnelsFilter: { funnelVizType: "steps", funnelWindowInterval: days, funnelWindowIntervalUnit: "day", layout: "horizontal", ...more } })

// ── The reports ─────────────────────────────────────────────────────────────

const upgraded = (more?: Extra) => event("optimization_run", more)
/** The extension and its panel. Studio in the dashboard has no message to put the result in. */
const inChat = [is("source", ["extension", "panel"])]

export const PARTS: Part[] = [
  {
    title: "At a glance",
    text: "The last 30 days next to the 30 days before. Your own account is left out once you have pressed Accept while signed in.\n\n**Visitors are only those who accepted cookies.** Vercel Analytics counts everybody. Accounts, upgrades made in the dashboard and payments are counted on our server, whatever a visitor answered.",
    reports: [
      { name: "Visitors", about: "People on promptpro.one who accepted cookies.", w: 2, h: 3, query: number(people("$pageview", { where: [onSite] })) },
      { name: "New accounts", about: "Counted on the server, so nobody is missing.", w: 2, h: 3, query: number(people("signed_up")) },
      { name: "People who upgraded a prompt", about: "The number to grow: people who got value at least once.", w: 2, h: 3, query: number(people("optimization_run")) },
      { name: "Upgrades made", about: "In the chat, the side panel and Studio.", w: 2, h: 3, query: number(upgraded()) },
      { name: "New customers", about: "Payments that gave somebody a plan.", w: 2, h: 3, query: number(people("checkout_completed")) },
      { name: "Plans ended", about: "Cancelled, or the payment failed.", w: 2, h: 3, query: number(anyOf("Plans ended", "plan_canceled", "plan_downgraded")) },
      {
        name: "From visit to customer", about: "Where people stop. The longest drop is the next thing to work on. Each person has 30 days.", w: 12, h: 6,
        query: funnel(30, [
          event("$pageview", { named: "Visited the site", where: [onSite] }), anyOf("Pressed Get or a plan", "get_clicked", "plan_clicked"), event("signed_up", { named: "Made an account" }),
          event("extension_authenticated", { named: "Signed in to the extension" }), upgraded({ named: "Upgraded a prompt" }), event("checkout_completed", { named: "Bought a plan" }),
        ]),
      },
    ],
  },
  {
    title: "Visitors",
    text: "Who comes to promptpro.one, from where, and how far they read.",
    reports: [
      { name: "Visitors each day", about: "People on promptpro.one who accepted cookies.", w: 8, h: 5, query: line([people("$pageview", { where: [onSite], named: "Visitors" })]) },
      { name: "Phone or computer", about: "PromptPro needs Chrome on a computer. A large share on phones cannot start at once.", w: 4, h: 5, query: bars([people("$pageview", { where: [onSite], named: "Visitors" })], { by: "$device_type" }) },
      { name: "Where visitors come from", about: "The website with the link. “$direct” means a typed address, an app or a private link.", w: 4, h: 5, query: bars([people("$pageview", { where: [onSite], named: "Visitors" })], { by: "$referring_domain" }) },
      { name: "Campaigns", about: "Links that end with ?utm_source=name.", w: 4, h: 5, query: bars([people("$pageview", { where: [onSite, is("utm_source", "is_set", "is_set")], named: "Visitors" })], { by: "utm_source" }) },
      { name: "Countries", about: "", w: 4, h: 5, query: bars([people("$pageview", { where: [onSite], named: "Visitors" })], { by: "$geoip_country_name" }) },
      { name: "How far people read", about: "People who had each section in the middle of their screen.", w: 6, h: 7, query: bars([people("section_viewed", { named: "People" })], { by: "section", limit: 25 }) },
      { name: "Which Get button is pressed", about: "nav, hero, end or footer.", w: 3, h: 7, query: bars([event("get_clicked", { named: "Presses" })], { by: "place" }) },
      { name: "Which plan is pressed", about: "On the landing page. max is Ultra.", w: 3, h: 7, query: bars([event("plan_clicked", { named: "Presses" })], { by: "plan" }) },
    ],
  },
  {
    title: "First steps",
    text: "What happens after somebody makes an account. The first upgrade is the moment that counts.",
    reports: [
      { name: "New accounts each day", about: "", w: 6, h: 5, query: columns([people("signed_up", { named: "New accounts" })]) },
      { name: "What led to the account", about: "The button on the landing page. Empty: they came straight to the app.", w: 3, h: 5, query: bars([people("signed_up", { named: "New accounts" })], { by: "from" }) },
      { name: "Accounts from campaigns", about: "Works without cookies.", w: 3, h: 5, query: bars([people("signed_up", { named: "New accounts", where: [is("utm_source", "is_set", "is_set")] })], { by: "utm_source" }) },
      {
        name: "First week of a new account", about: "Each person has 7 days.", w: 7, h: 6,
        query: funnel(7, [event("signed_up", { named: "Made an account" }), event("extension_authenticated", { named: "Signed in to the extension" }), upgraded({ named: "Upgraded a prompt" }), event("upgrade_used", { named: "Used the result" })]),
      },
      { name: "Time to the first upgrade", about: "From making the account. Shorter is better.", w: 5, h: 6, query: funnel(7, [event("signed_up"), upgraded()], { funnelVizType: "time_to_convert" }) },
    ],
  },
  {
    title: "Use",
    text: "How much PromptPro is used, where, and whether the result is good enough to send.",
    reports: [
      { name: "People who upgrade, each week", about: "", w: 6, h: 5, query: line([people("optimization_run", { named: "People" })], { interval: "week" }) },
      { name: "Upgrades each day, by where they start", about: "extension: the button in the chat. panel: the side panel. dashboard: Studio.", w: 6, h: 5, query: columns([upgraded({ named: "Upgrades" })], { by: "source" }) },
      { name: "Results that are used", about: "How many of the upgrades in a chat are put into the message. The best sign of quality.", w: 6, h: 5, query: line([upgraded({ where: inChat }), event("upgrade_used")], { interval: "week", formulaNodes: [{ formula: "B / A" }], aggregationAxisFormat: "percentage_scaled" }) },
      { name: "Points gained by an upgrade", about: "The average of the score after, less the score before.", w: 6, h: 5, query: line([upgraded({ where: inChat, math: "hogql", math_hogql: "avg(toFloat(properties.score_after) - toFloat(properties.score_before))", named: "Points" })], { interval: "week" }) },
      { name: "Upgrades by AI", about: "", w: 4, h: 5, query: bars([upgraded({ named: "Upgrades", where: inChat })], { by: "site" }) },
      { name: "Upgrades by mode", about: "Quick, Advanced or Max mode.", w: 4, h: 5, query: bars([upgraded({ named: "Upgrades" })], { by: "mode" }) },
      { name: "Upgrades by style", about: "", w: 4, h: 5, query: bars([upgraded({ named: "Upgrades" })], { by: "strategy" }) },
      {
        name: "People who use each feature", about: "Features far below upgrades are not found, or not needed.", w: 12, h: 6,
        query: bars([
          people("optimization_run", { named: "Upgrade" }), people("context_attached", { named: "Add notes to a message" }), people("note_created", { named: "Write a note" }), people("project_created", { named: "Make a project" }),
          people("selection_saved", { named: "Save from a chat or website" }), people("notes_found", { named: "Find notes" }), people("rules_checked", { named: "Check a reply" }), people("continued", { named: "Continue in another AI" }), people("prompt_saved", { named: "Save a prompt" }),
        ]),
      },
    ],
  },
  {
    title: "Coming back",
    text: "A product that people need is opened again without being asked.",
    reports: [
      {
        name: "Who upgrades again, week by week", about: "Each row is the people who first upgraded in that week.", w: 12, h: 7,
        query: chart({ kind: "RetentionQuery", dateRange: { date_from: "-8w" }, retentionFilter: { period: "Week", totalIntervals: 8, retentionType: "retention_first_time", targetEntity: { id: "optimization_run", name: "optimization_run", type: "events" }, returningEntity: { id: "optimization_run", name: "optimization_run", type: "events" } } }),
      },
      { name: "New, returning and lost people", about: "Each week. Below the line are people who stopped.", w: 6, h: 6, query: chart({ kind: "LifecycleQuery", interval: "week", series: [upgraded()] }) },
      { name: "On how many days people upgrade", about: "Further to the right means a habit.", w: 6, h: 6, query: chart({ kind: "StickinessQuery", interval: "day", series: [upgraded()] }) },
    ],
  },
  {
    title: "Money",
    text: "Who looks at the plans, who buys and who leaves. Whop has the exact amounts.",
    reports: [
      { name: "New customers by plan", about: "max is Ultra.", w: 4, h: 5, query: bars([people("checkout_completed", { named: "Customers" })], { by: "tier" }) },
      { name: "Monthly or yearly", about: "", w: 4, h: 5, query: bars([people("checkout_completed", { named: "Customers" })], { by: "billing_period" }) },
      {
        name: "Customers now", about: "People whose plan is Plus or Ultra today.", w: 4, h: 5,
        query: { kind: "DataVisualizationNode", display: "ActionsTable", source: { kind: "HogQLQuery", query: "select if(properties.plan_tier = 'max', 'Ultra', 'Plus') as plan, count() as customers from persons where properties.plan_tier in ('plus', 'max') and ifNull(toString(properties.$internal_or_test_user), '') != 'true' group by plan order by plan" } },
      },
      { name: "From checkout to payment", about: "People who opened the checkout after accepting cookies. Each has one day.", w: 6, h: 5, query: funnel(1, [event("checkout_started", { named: "Opened the checkout" }), event("checkout_completed", { named: "Paid" })]) },
      {
        name: "What makes people look at plans", about: "People who reached a limit, ran out of credits, or opened the plans from the extension.", w: 6, h: 5,
        query: bars([people("limit_reached", { named: "Reached the limit of notes or prompts" }), people("optimization_failed", { named: "Ran out of credits", where: [is("error_type", "INSUFFICIENT_CREDITS")] }), people("plans_opened", { named: "Opened the plans in the extension" })]),
      },
      { name: "Customers won and lost", about: "", w: 12, h: 5, query: columns([event("checkout_completed", { named: "New" }), event("plan_canceled", { named: "Cancelled" }), event("plan_downgraded", { named: "Payment failed" })], { interval: "week" }) },
    ],
  },
  {
    title: "Problems",
    text: "Look here first when a number above falls.",
    reports: [
      { name: "Upgrades that fail", about: "Of all tries, each day. Running out of credits is left out.", w: 6, h: 5, query: line([upgraded(), event("optimization_failed", { where: [is("error_type", "INSUFFICIENT_CREDITS", "is_not")] })], { formulaNodes: [{ formula: "B / (A + B)" }], aggregationAxisFormat: "percentage_scaled" }) },
      { name: "Why upgrades fail", about: "", w: 6, h: 5, query: bars([event("optimization_failed", { named: "Failures" })], { by: "error_type" }) },
      { name: "The button could not be placed", about: "A rise means that an AI website has changed.", w: 4, h: 5, query: columns([event("input_detection_failed", { named: "Times" })], { by: "site" }) },
      { name: "The AI gave no answer", about: "The person got the basic rewrite in its place.", w: 4, h: 5, query: columns([upgraded({ named: "Times", where: [is("ai_failed", ["true"])] })], { by: "site" }) },
      { name: "Pages where people click in anger", about: "Many quick clicks on one spot.", w: 4, h: 5, query: bars([event("$rageclick", { named: "Times", where: [is("$host", SITE, "icontains")] })], { by: "$pathname" }) },
      {
        name: "Time until a page shows its main part", about: "For 3 of 4 visits, in milliseconds. Under 2,500 is good.", w: 12, h: 5,
        query: line([event("$web_vitals", { named: "Landing page", math: "p75", math_property: "$web_vitals_LCP_value", where: [onSite] }), event("$web_vitals", { named: "App", math: "p75", math_property: "$web_vitals_LCP_value", where: [is("$host", `app.${SITE}`)] })]),
      },
    ],
  },
]

// ── PostHog ─────────────────────────────────────────────────────────────────

const HOST = "https://us.posthog.com"
const { POSTHOG_PROJECT_ID: PROJECT, POSTHOG_PERSONAL_API_KEY: KEY } = process.env

async function ask(path: string, method = "GET", body?: unknown, again = false): Promise<any> {
  const response = await fetch(`${HOST}/api/projects/${PROJECT}${path}`, {
    method, signal: AbortSignal.timeout(60_000), headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body),
  })
  // PostHog sometimes stumbles over a query that works a moment later
  if (response.status >= 500 && path === "/query/" && !again) return ask(path, method, body, true)
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${(await response.text()).slice(0, 400)}`)
  return response.json()
}

const FILTERS = { date_from: "-30d" }

async function tryAll() {
  let wrong = 0
  const queue = PARTS.flatMap((part) => part.reports)
  // PostHog answers three at a time
  await Promise.all([1, 2, 3].map(async () => {
    for (let report = queue.shift(); report; report = queue.shift()) {
      try { await ask("/query/", "POST", { query: report.query.source, filters_override: FILTERS }) }
      catch (err) { wrong++; console.log(`WRONG  ${report.name}: ${(err as Error).message}`) }
    }
  }))
  console.log(wrong ? `${wrong} queries are wrong. Nothing was written.` : "Every query works.")
  return !wrong
}

async function write() {
  const { results } = await ask(`/dashboards/?limit=200`)
  const found = results.find((d: any) => d.name === NAME && !d.deleted)
  const about = { description: "Made by scripts/posthog-setup.ts. Change it there: a change made here to a report is lost when the script runs again.", filters: FILTERS, pinned: true }
  const { id } = found ? await ask(`/dashboards/${found.id}/`, "PATCH", about) : await ask("/dashboards/", "POST", { name: NAME, ...about })
  const before = (await ask(`/dashboards/${id}/`)).tiles as any[]
  const headings = PARTS.map((part) => ({ part, body: `## ${part.title}\n\n${part.text}` }))

  for (const report of PARTS.flatMap((part) => part.reports)) {
    const { name, about: description, query } = report
    const old = before.find((t) => t.insight?.name === name)?.insight
    await (old ? ask(`/insights/${old.id}/`, "PATCH", { description, query }) : ask("/insights/", "POST", { name, description, query, dashboards: [id], saved: true }))
  }

  const tiles = (await ask(`/dashboards/${id}/`)).tiles as any[]
  let y = 0
  const placed: Json[] = []
  const at = (x: number, w: number, h: number) => ({ layouts: { sm: { x, y, w, h, minW: 1, minH: 1 } } })
  for (const { part, body } of headings) {
    const old = tiles.find((t) => t.text?.body?.startsWith(`## ${part.title}\n`))
    const h = part === PARTS[0] ? 3 : 2
    placed.push({ ...(old && { id: old.id }), text: { ...(old && { id: old.text.id }), body }, ...at(0, 12, h) })
    y += h
    let x = 0, row = 0
    for (const { name, w, h } of part.reports) {
      if (x + w > 12) { x = 0; y += row; row = 0 }
      placed.push({ id: tiles.find((t) => t.insight?.name === name).id, ...at(x, w, h) })
      x += w; row = Math.max(row, h)
    }
    y += row
  }
  await ask(`/dashboards/${id}/`, "PATCH", { tiles: placed })
  console.log(`${found ? "Updated" : "Made"}: ${HOST}/project/${PROJECT}/dashboard/${id}`)
}

if (import.meta.main) {
  if (!PROJECT || !KEY) throw new Error("Set POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_API_KEY")
  if (!(await tryAll())) process.exitCode = 1
  else if (process.argv.includes("--write")) await write()
}
