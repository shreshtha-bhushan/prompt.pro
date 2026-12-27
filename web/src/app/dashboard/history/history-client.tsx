"use client"

import * as React from "react"
import { useState, useEffect, useMemo } from "react"
import { createClerkSupabaseClient } from "@/lib/supabase/client"
import { takeServerAnswer } from "@/lib/server-answer"
import { HISTORY_LIMIT, HISTORY_PAGE_SIZE, type FirstHistoryRows } from "@/lib/history-rows"
import {
  Clock,
  Copy,
  Check,
  Trash2,
  Search,
  ArrowRight,
  ExternalLink,
  MoreHorizontal,
  ChevronDown,
  Bookmark,
  BookmarkCheck,
  FileText,
} from "lucide-react"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { DashboardLink } from "@/components/shared/DashboardLink"
import { PromptSparkleIcon } from "@/components/shared/PromptSparkleIcon"
import { ScorePill } from "@/components/shared/ScorePill"
import { ModelIcon } from "@/components/shared/ModelIcon"
import { HistorySkeleton } from "@/components/skeletons/HistorySkeleton"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"

/**
 * Lightweight, resilient Markdown-to-JSX renderer for upgraded prompt display.
 * Renders bold, italic, headings, lists, inline code, and code blocks.
 */
function MarkdownPrompt({ content }: { content: string }) {
  if (!content) return null

  // Split into lines/blocks
  const blocks = content.split(/\n\n+/)

  return (
    <div className="space-y-3 text-[13px] text-white/90 leading-relaxed font-sans select-text">
      {blocks.map((block, bIdx) => {
        const trimmed = block.trim()
        if (!trimmed) return null

        // Fenced code block
        if (trimmed.startsWith("```")) {
          const codeLines = trimmed.replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "")
          return (
            <pre
              key={bIdx}
              className="p-3 rounded-xl bg-black/50 border border-white/[0.08] font-mono text-[12px] text-white/80 overflow-x-auto my-2"
            >
              <code>{codeLines}</code>
            </pre>
          )
        }

        // Heading 3
        if (trimmed.startsWith("### ")) {
          return (
            <h3 key={bIdx} className="text-[14px] font-bold text-white mt-3 mb-1">
              {renderInlineMarkdown(trimmed.replace(/^### /, ""))}
            </h3>
          )
        }

        // Heading 2
        if (trimmed.startsWith("## ")) {
          return (
            <h2 key={bIdx} className="text-[15px] font-bold text-white mt-3.5 mb-1.5">
              {renderInlineMarkdown(trimmed.replace(/^## /, ""))}
            </h2>
          )
        }

        // Heading 1
        if (trimmed.startsWith("# ")) {
          return (
            <h1 key={bIdx} className="text-[16px] font-bold text-white mt-4 mb-2">
              {renderInlineMarkdown(trimmed.replace(/^# /, ""))}
            </h1>
          )
        }

        // Unordered / Ordered list
        const lines = trimmed.split("\n")
        const isList = lines.every((l) => /^\s*([*\-]|\d+\.)\s+/.test(l))
        if (isList) {
          return (
            <ul key={bIdx} className="list-disc pl-5 space-y-1 my-2 text-white/85">
              {lines.map((l, lIdx) => {
                const clean = l.replace(/^\s*([*\-]|\d+\.)\s+/, "")
                return <li key={lIdx}>{renderInlineMarkdown(clean)}</li>
              })}
            </ul>
          )
        }

        // Standard Paragraph with inline formatting
        return (
          <p key={bIdx} className="leading-relaxed">
            {lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineMarkdown(line)}
              </React.Fragment>
            ))}
          </p>
        )
      })}
    </div>
  )
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Regex to match inline tokens: bold (**text**), italic (*text*), inline code (`code`)
  const parts: React.ReactNode[] = []
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index))
    }

    const token = match[0]
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={match.index} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={match.index} className="italic text-white/90">
          {token.slice(1, -1)}
        </em>
      )
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={match.index}
          className="px-1.5 py-0.5 rounded bg-white/[0.08] font-mono text-[11.5px] text-white/90"
        >
          {token.slice(1, -1)}
        </code>
      )
    }

    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex))
  }

  return parts.length > 0 ? parts : [text]
}

function formatRelativeTime(dateStr: string): string {
  if (!dateStr) return "just now"
  const d = new Date(dateStr)
  const now = new Date()
  const diffSec = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000))

  if (diffSec < 60) return "just now"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}h ago`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 30) return `${diffDay}d ago`
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

function formatSiteName(site: string) {
  if (!site) return "Unknown"
  const s = site.toLowerCase()
  if (s === "chatgpt") return "ChatGPT"
  if (s === "claude") return "Claude"
  if (s === "gemini") return "Gemini"
  if (s === "grok") return "Grok"
  if (s === "perplexity") return "Perplexity"
  if (s === "deepseek") return "DeepSeek"
  if (s === "extension") return "Extension"
  if (s === "dashboard (manual)") return "Dashboard"
  return site.charAt(0).toUpperCase() + site.slice(1)
}

function getDayGroupLabel(dateStr: string): string {
  if (!dateStr) return "Earlier"
  const d = new Date(dateStr)
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)

  const itemDate = new Date(d)
  itemDate.setHours(0, 0, 0, 0)

  if (itemDate.getTime() === today.getTime()) return "Today"
  if (itemDate.getTime() === yesterday.getTime()) return "Yesterday"

  return itemDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

export function HistoryClient({
  userId,
  clerkToken,
  firstRows,
}: {
  userId: string
  clerkToken: string | null
  firstRows: Promise<FirstHistoryRows | null>
}) {
  const supabase = useMemo(
    () => createClerkSupabaseClient(clerkToken),
    [clerkToken]
  )

  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  // How many rows there are while `logs` holds only the first ones; null once it holds them all
  const [pendingTotal, setPendingTotal] = useState<number | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [siteFilter, setSiteFilter] = useState("all")
  const [strategyFilter, setStrategyFilter] = useState("all")
  const [dateFilter, setDateFilter] = useState("all")
  const [sortFilter, setSortFilter] = useState("newest")
  const [selectedLog, setSelectedLog] = useState<any | null>(null)
  const [copied, setCopied] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null)
  const deleteTimerRef = React.useRef<NodeJS.Timeout | null>(null)
  const ITEMS_PER_PAGE = HISTORY_PAGE_SIZE

  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, siteFilter, strategyFilter, dateFilter, sortFilter])

  // Rows removed while the full list is on its way, which may still contain them
  const removedRef = React.useRef<{ all: boolean; ids: Set<string> }>({ all: false, ids: new Set() })

  // The first rows show as soon as they arrive. The full list, which search, filters,
  // sorting and later pages need, replaces them.
  useEffect(() => {
    let stale = false
    let hasAll = false
    removedRef.current = { all: false, ids: new Set() }
    setLoading(true)
    setPendingTotal(null)

    takeServerAnswer(firstRows).then((first) => {
      if (stale || hasAll || !first) return
      setLogs(first.rows)
      setPendingTotal(first.total)
      setLoading(false)
    })

    supabase
      .from("optimization_logs")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(HISTORY_LIMIT)
      .then(({ data, error }) => {
        if (stale) return
        hasAll = true
        const removed = removedRef.current
        if (!error && data) {
          setLogs(removed.all ? [] : data.filter((item) => !removed.ids.has(item.id)))
        }
        setPendingTotal(null)
        setLoading(false)
      })

    return () => {
      stale = true
    }
  }, [supabase, userId, firstRows])

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    const { error } = await supabase
      .from("optimization_logs")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)

    if (!error) {
      removedRef.current.ids.add(id)
      setLogs((prev) => prev.filter((item) => item.id !== id))
      setPendingTotal((prev) => (prev === null ? null : prev - 1))
      if (selectedLog?.id === id) {
        setSelectedLog(null)
      }
    }
  }

  const handleClearAll = async () => {
    if (logs.length === 0) return
    const { error } = await supabase
      .from("optimization_logs")
      .delete()
      .eq("user_id", userId)

    if (!error) {
      removedRef.current.all = true
      setLogs([])
      setPendingTotal(null)
      setSelectedLog(null)
    }
  }

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Filter by search query, model, strategy, date, and sorting
  const filteredLogs = useMemo(() => {
    let result = [...logs]

    // 1. Filter by Model (site)
    if (siteFilter !== "all") {
      result = result.filter((l) => (l.site || "").toLowerCase() === siteFilter.toLowerCase())
    }

    // 2. Filter by Strategy
    if (strategyFilter !== "all") {
      result = result.filter((l) => {
        const s = (l.strategy_used || l.strategy || "enhance").toLowerCase()
        return s === strategyFilter.toLowerCase()
      })
    }

    // 3. Filter by Date
    if (dateFilter !== "all") {
      const now = new Date()
      now.setHours(0, 0, 0, 0)
      result = result.filter((l) => {
        if (!l.created_at) return true
        const itemDate = new Date(l.created_at)
        const itemDay = new Date(itemDate)
        itemDay.setHours(0, 0, 0, 0)

        if (dateFilter === "today") {
          return itemDay.getTime() === now.getTime()
        } else if (dateFilter === "yesterday") {
          const y = new Date(now)
          y.setDate(now.getDate() - 1)
          return itemDay.getTime() === y.getTime()
        } else if (dateFilter === "7days") {
          const d7 = new Date(now)
          d7.setDate(now.getDate() - 7)
          return itemDate >= d7
        } else if (dateFilter === "30days") {
          const d30 = new Date(now)
          d30.setDate(now.getDate() - 30)
          return itemDate >= d30
        }
        return true
      })
    }

    // 4. Filter by Search Query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter((l) => {
        const orig = (l.original_prompt || "").toLowerCase()
        const up = (l.upgraded_prompt || "").toLowerCase()
        const strat = (l.strategy_used || l.strategy || "").toLowerCase()
        return orig.includes(q) || up.includes(q) || strat.includes(q)
      })
    }

    // 5. Sort
    if (sortFilter === "oldest") {
      result.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    } else if (sortFilter === "highest_delta") {
      result.sort((a, b) => ((b.score_after || 0) - (b.score_before || 0)) - ((a.score_after || 0) - (a.score_before || 0)))
    } else if (sortFilter === "lowest_delta") {
      result.sort((a, b) => ((a.score_after || 0) - (a.score_before || 0)) - ((b.score_after || 0) - (b.score_before || 0)))
    } else {
      result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    }

    return result
  }, [logs, siteFilter, strategyFilter, dateFilter, searchQuery, sortFilter])

  // Anything but the first page of the unfiltered, newest-first list needs all rows
  const needsAll =
    currentPage > 1 ||
    siteFilter !== "all" ||
    strategyFilter !== "all" ||
    dateFilter !== "all" ||
    searchQuery.trim() !== "" ||
    sortFilter !== "newest"
  const waiting = loading || (pendingTotal !== null && needsAll)

  const resultCount = pendingTotal ?? filteredLogs.length
  const totalPages = Math.max(1, Math.ceil(resultCount / ITEMS_PER_PAGE))
  const paginatedLogs = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE
    return filteredLogs.slice(startIndex, startIndex + ITEMS_PER_PAGE)
  }, [filteredLogs, currentPage, ITEMS_PER_PAGE])

  // Group logs by timeline day
  const groupedLogs = useMemo(() => {
    const map = new Map<string, any[]>()
    paginatedLogs.forEach((log) => {
      const label = getDayGroupLabel(log.created_at)
      if (!map.has(label)) {
        map.set(label, [])
      }
      map.get(label)!.push(log)
    })
    return Array.from(map.entries())
  }, [paginatedLogs])

  return (
    <div className="w-full max-w-full overflow-hidden pb-12">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-[32px] font-semibold tracking-tight text-white mb-1">
            Optimization History
          </h1>
          <p className="text-[14px] text-white/50">
            View and compare your past prompt upgrades across your AI applications.
          </p>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative w-[240px]">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search prompt history..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-[36px] pl-9 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.07] text-[13px] text-white placeholder:text-white/30 focus:outline-none focus:border-white/20 transition-all"
            />
          </div>

          {/* Apple-grade Shadcn DropdownMenu for Model Filter */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="h-[36px] px-3.5 rounded-xl bg-[#1A1A1C] border border-white/[0.08] hover:bg-white/[0.06] hover:border-white/[0.14] text-[13px] font-medium text-white/90 inline-flex items-center gap-2 transition-all shrink-0"
              >
                <span>
                  {siteFilter === "all" ? "All AI Models" : formatSiteName(siteFilter)}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-white/40" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[180px] bg-[#1A1A1C]/95 backdrop-blur-2xl border border-white/[0.1] text-white rounded-xl shadow-2xl p-1.5"
            >
              {[
                { label: "All AI Models", value: "all" },
                { label: "ChatGPT", value: "chatgpt" },
                { label: "Claude", value: "claude" },
                { label: "Gemini", value: "gemini" },
                { label: "Grok", value: "grok" },
                { label: "DeepSeek", value: "deepseek" },
                { label: "Extension", value: "extension" },
              ].map((model) => (
                <DropdownMenuItem
                  key={model.value}
                  onClick={() => setSiteFilter(model.value)}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] cursor-pointer transition-colors ${
                    siteFilter === model.value
                      ? "bg-white/[0.12] text-white font-medium"
                      : "text-white/70 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{model.label}</span>
                  {siteFilter === model.value && <Check className="w-3.5 h-3.5 text-white" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Strategy Filter */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="h-[36px] px-3.5 rounded-xl bg-[#1A1A1C] border border-white/[0.08] hover:bg-white/[0.06] hover:border-white/[0.14] text-[13px] font-medium text-white/90 inline-flex items-center gap-2 transition-all shrink-0"
              >
                <span>
                  {strategyFilter === "all"
                    ? "All Strategies"
                    : strategyFilter.charAt(0).toUpperCase() + strategyFilter.slice(1)}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-white/40" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[180px] bg-[#1A1A1C]/95 backdrop-blur-2xl border border-white/[0.1] text-white rounded-xl shadow-2xl p-1.5"
            >
              {[
                { label: "All Strategies", value: "all" },
                { label: "Enhance", value: "enhance" },
                { label: "Elaborate", value: "elaborate" },
                { label: "Concise", value: "concise" },
              ].map((strat) => (
                <DropdownMenuItem
                  key={strat.value}
                  onClick={() => setStrategyFilter(strat.value)}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] cursor-pointer transition-colors ${
                    strategyFilter === strat.value
                      ? "bg-white/[0.12] text-white font-medium"
                      : "text-white/70 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{strat.label}</span>
                  {strategyFilter === strat.value && <Check className="w-3.5 h-3.5 text-white" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Date Filter */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="h-[36px] px-3.5 rounded-xl bg-[#1A1A1C] border border-white/[0.08] hover:bg-white/[0.06] hover:border-white/[0.14] text-[13px] font-medium text-white/90 inline-flex items-center gap-2 transition-all shrink-0"
              >
                <span>
                  {dateFilter === "all"
                    ? "All Dates"
                    : dateFilter === "today"
                    ? "Today"
                    : dateFilter === "yesterday"
                    ? "Yesterday"
                    : dateFilter === "7days"
                    ? "Last 7 Days"
                    : "Last 30 Days"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-white/40" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[180px] bg-[#1A1A1C]/95 backdrop-blur-2xl border border-white/[0.1] text-white rounded-xl shadow-2xl p-1.5"
            >
              {[
                { label: "All Dates", value: "all" },
                { label: "Today", value: "today" },
                { label: "Yesterday", value: "yesterday" },
                { label: "Last 7 Days", value: "7days" },
                { label: "Last 30 Days", value: "30days" },
              ].map((d) => (
                <DropdownMenuItem
                  key={d.value}
                  onClick={() => setDateFilter(d.value)}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] cursor-pointer transition-colors ${
                    dateFilter === d.value
                      ? "bg-white/[0.12] text-white font-medium"
                      : "text-white/70 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{d.label}</span>
                  {dateFilter === d.value && <Check className="w-3.5 h-3.5 text-white" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Sort Filter */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="h-[36px] px-3.5 rounded-xl bg-[#1A1A1C] border border-white/[0.08] hover:bg-white/[0.06] hover:border-white/[0.14] text-[13px] font-medium text-white/90 inline-flex items-center gap-2 transition-all shrink-0"
              >
                <span>
                  {sortFilter === "newest"
                    ? "Newest First"
                    : sortFilter === "oldest"
                    ? "Oldest First"
                    : sortFilter === "highest_delta"
                    ? "Highest (+Δ)"
                    : "Lowest Improvement"}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-white/40" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-[200px] bg-[#1A1A1C]/95 backdrop-blur-2xl border border-white/[0.1] text-white rounded-xl shadow-2xl p-1.5"
            >
              {[
                { label: "Newest First", value: "newest" },
                { label: "Oldest First", value: "oldest" },
                { label: "Highest Improvement (+Δ)", value: "highest_delta" },
                { label: "Lowest Improvement", value: "lowest_delta" },
              ].map((s) => (
                <DropdownMenuItem
                  key={s.value}
                  onClick={() => setSortFilter(s.value)}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] cursor-pointer transition-colors ${
                    sortFilter === s.value
                      ? "bg-white/[0.12] text-white font-medium"
                      : "text-white/70 hover:text-white hover:bg-white/[0.06]"
                  }`}
                >
                  <span>{s.label}</span>
                  {sortFilter === s.value && <Check className="w-3.5 h-3.5 text-white" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Monotone Bin Icon -> turns red on hover -> opens Shadcn AlertDialog */}
          {logs.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  title="Clear all history"
                  className="w-[36px] h-[36px] rounded-xl bg-[#1A1A1C] border border-white/[0.08] text-white/50 hover:text-red-400 hover:border-red-500/40 hover:bg-red-500/10 flex items-center justify-center transition-all shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-[#1A1A1C] border border-white/[0.1] text-white rounded-2xl max-w-md">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-[18px] font-semibold text-white">
                    Clear All Optimization History?
                  </AlertDialogTitle>
                  <AlertDialogDescription className="text-[13px] text-white/60">
                    This will permanently delete all your prompt history. This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="mt-4 gap-2">
                  <AlertDialogCancel className="rounded-xl bg-white/[0.06] border border-white/[0.08] text-white/80 hover:bg-white/[0.1] hover:text-white text-[13px] h-9 px-4">
                    Cancel
                  </AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleClearAll}
                    className="rounded-xl bg-red-500/80 hover:bg-red-500 text-white font-medium text-[13px] h-9 px-4"
                  >
                    Clear All History
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>

      {waiting ? (
        <HistorySkeleton />
      ) : groupedLogs.length === 0 ? (
        /* Apple-Grade Empty State */
        <div className="card p-14 border border-white/[0.06] bg-[#1A1A1C] text-center max-w-lg mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] border border-white/[0.06] flex items-center justify-center mx-auto mb-4 text-white/60">
            <Clock className="w-6 h-6" />
          </div>
          <h3 className="text-[20px] font-semibold text-white mb-2">
            No prompt history.
          </h3>
          <p className="text-[14px] text-white/50 mb-6">
            Improve your first prompt in ChatGPT, Claude, Gemini, or Grok to begin tracking your upgrade timeline.
          </p>
          <DashboardLink
            href="/dashboard/optimization"
            className="inline-flex items-center gap-2 h-[38px] px-5 rounded-xl bg-white text-[#111111] text-[13px] font-semibold hover:bg-white/90 transition-all"
          >
            <PromptSparkleIcon size={14} className="text-[#111111]" />
            <span>Improve First Prompt</span>
          </DashboardLink>
        </div>
      ) : (
        /* Chronological Timeline View */
        <div className="space-y-10">
          {groupedLogs.map(([dayLabel, items]) => (
            <div key={dayLabel} className="space-y-3">
              {/* Day Header */}
              <div className="flex items-center gap-3">
                <span className="text-[12px] font-mono font-semibold uppercase tracking-wider text-white/40">
                  {dayLabel}
                </span>
                <div className="h-px flex-1 bg-white/[0.05]" />
                <span className="text-[11px] font-mono text-white/30">
                  {items.length} {items.length === 1 ? "prompt" : "prompts"}
                </span>
              </div>

              {/* Timeline Cards */}
              <div className="space-y-2">
                {items.map((log) => {
                  const delta = (log.score_after || 0) - (log.score_before || 0)
                  return (
                    <div
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="card p-4 border border-white/[0.05] bg-[#1A1A1C] hover:bg-white/[0.03] hover:border-white/[0.1] transition-all cursor-pointer flex items-center justify-between gap-3 w-full max-w-full overflow-hidden group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                        <span className="inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-lg bg-white/[0.05] border border-white/[0.08] text-[11px] font-medium text-white/90 shrink-0">
                          <ModelIcon site={log.site} className="w-3.5 h-3.5 text-white/80 shrink-0" />
                          <span>{formatSiteName(log.site)}</span>
                        </span>

                        <span className="inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-lg bg-white/[0.04] border border-white/[0.07] text-[11px] font-medium text-white/70 capitalize shrink-0">
                          <span>{log.strategy_used || log.strategy || "Enhance"}</span>
                        </span>

                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="text-[14px] text-white/90 truncate font-medium">
                            {log.original_prompt || log.upgraded_prompt}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[12px] font-mono text-white/40 min-w-[56px] text-right">
                          {formatRelativeTime(log.created_at)}
                        </span>
                        <ScorePill delta={delta} />

                        {/* Apple-grade 3-Dot Options Menu */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              onClick={(e) => e.stopPropagation()}
                              title="More options"
                              className="w-8 h-8 rounded-lg flex items-center justify-center text-white/40 hover:text-white hover:bg-white/[0.08] opacity-50 group-hover:opacity-100 transition-all shrink-0"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="w-[170px] bg-[#1A1A1C]/95 backdrop-blur-2xl border border-white/[0.1] text-white rounded-xl shadow-2xl p-1.5"
                          >
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation()
                                setSelectedLog(log)
                              }}
                              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-white/80 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-white/50" />
                              <span>Open Details</span>
                            </DropdownMenuItem>

                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation()
                                handleCopy(log.upgraded_prompt || log.original_prompt)
                              }}
                              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-white/80 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5 text-white/50" />
                              <span>Copy Prompt</span>
                            </DropdownMenuItem>

                            <DropdownMenuSeparator className="bg-white/[0.06] my-1" />

                            <DropdownMenuItem
                              onClick={(e) => handleDelete(log.id, e)}
                              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] text-red-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-red-400" />
                              <span>Delete Item</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Footer */}
      {filteredLogs.length > 0 && !(pendingTotal !== null && needsAll) && (
        <div className="flex items-center justify-between pt-6 mt-8 border-t border-white/[0.06] flex-wrap gap-4">
          <span className="text-[12px] font-mono text-white/40">
            Showing {resultCount === 0 ? 0 : (currentPage - 1) * ITEMS_PER_PAGE + 1}–
            {Math.min(currentPage * ITEMS_PER_PAGE, resultCount)} of {resultCount} prompts
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-8 px-3 rounded-xl bg-[#1A1A1C] border border-white/[0.08] text-[12px] text-white/70 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-all"
            >
              Previous
            </button>
            <span className="text-[12px] font-mono text-white/60 px-2">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-3 rounded-xl bg-[#1A1A1C] border border-white/[0.08] text-[12px] text-white/70 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-all"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* Detail Inspection Sheet */}
      <Sheet open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <SheetContent className="w-full sm:max-w-xl bg-[#151515] border-l border-white/[0.07] text-white p-6 overflow-y-auto">
          {selectedLog && (
            <div className="space-y-6">
              <SheetHeader>
                <div className="flex items-center justify-between">
                  <SheetTitle className="text-[18px] font-semibold text-white">
                    Prompt Details
                  </SheetTitle>
                  <span className="text-[12px] font-mono text-white/40">
                    {formatRelativeTime(selectedLog.created_at)}
                  </span>
                </div>
              </SheetHeader>

              {/* Model & Strategy metadata row */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] flex-wrap gap-2">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-white/40 uppercase">Model:</span>
                    <span className="text-[12px] font-mono font-semibold text-white">
                      {formatSiteName(selectedLog.site)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono text-white/40 uppercase">Strategy:</span>
                    <span className="text-[12px] font-mono font-semibold text-white capitalize">
                      {selectedLog.strategy_used || selectedLog.strategy || "Enhance"}
                    </span>
                  </div>
                </div>
                <ScorePill delta={(selectedLog.score_after || 0) - (selectedLog.score_before || 0)} />
              </div>

              {/* Upgraded Prompt (Rendered Markdown) */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-white/40 mb-2">
                  Complete Upgraded Prompt
                </div>
                <div className="p-4 rounded-2xl bg-[#1A1A1C] border border-white/[0.08] relative">
                  <MarkdownPrompt content={selectedLog.upgraded_prompt} />
                </div>
              </div>

              {/* Original Prompt */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-white/40 mb-2">
                  Original Prompt
                </div>
                <div className="p-4 rounded-2xl bg-[#1A1A1C]/50 border border-white/[0.04] text-[13px] text-white/60 leading-relaxed font-mono select-text">
                  {selectedLog.original_prompt || "(No original prompt recorded)"}
                </div>
              </div>

              {/* 4-Icon Monotone Action Bar with Hover Tags */}
              <TooltipProvider delayDuration={150}>
                <div className="grid grid-cols-4 gap-2 pt-2">
                  {/* Action 1: Copy Upgraded */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => handleCopy(selectedLog.upgraded_prompt || "")}
                        aria-label="Copy Upgraded Prompt"
                        className={`h-[42px] rounded-xl flex items-center justify-center border transition-all ${
                          copied
                            ? "bg-white/20 border-white/30 text-white"
                            : "bg-white/[0.05] hover:bg-white/[0.12] border-white/[0.08] text-white/80 hover:text-white"
                        }`}
                      >
                        {copied ? (
                          <Check className="w-4 h-4 text-white" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-[#111111] border border-white/[0.15] text-white text-[11px] font-mono shadow-xl rounded-md px-2.5 py-1">
                      {copied ? "Copied!" : "Copy Upg"}
                    </TooltipContent>
                  </Tooltip>

                  {/* Action 2: Copy Original */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => handleCopy(selectedLog.original_prompt || selectedLog.upgraded_prompt || "")}
                        aria-label="Copy Original Prompt"
                        className="h-[42px] rounded-xl flex items-center justify-center bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-white/80 hover:text-white transition-all"
                      >
                        <FileText className="w-4 h-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-[#111111] border border-white/[0.15] text-white text-[11px] font-mono shadow-xl rounded-md px-2.5 py-1">
                      Copy Org
                    </TooltipContent>
                  </Tooltip>

                  {/* Action 3: Save to Library */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={async () => {
                          const textToSave = selectedLog.upgraded_prompt || selectedLog.original_prompt;
                          const titleToSave = `${formatSiteName(selectedLog.site)} Prompt`;
                          await supabase.from("snippets").insert({
                            user_id: userId,
                            title: titleToSave,
                            content: textToSave,
                            type: "snippet",
                          });
                          setSavedIds((prev) => new Set(prev).add(selectedLog.id));
                        }}
                        aria-label={savedIds.has(selectedLog.id) ? "Saved to library" : "Save to library"}
                        className={`h-[42px] rounded-xl flex items-center justify-center border transition-all ${
                          savedIds.has(selectedLog.id)
                            ? "bg-white/20 border-white/30 text-white"
                            : "bg-white/[0.05] hover:bg-white/[0.12] border-white/[0.08] text-white/80 hover:text-white"
                        }`}
                      >
                        {savedIds.has(selectedLog.id) ? (
                          <BookmarkCheck className="w-4 h-4 text-white" />
                        ) : (
                          <Bookmark className="w-4 h-4" />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-[#111111] border border-white/[0.15] text-white text-[11px] font-mono shadow-xl rounded-md px-2.5 py-1">
                      {savedIds.has(selectedLog.id) ? "Saved" : "Save"}
                    </TooltipContent>
                  </Tooltip>

                  {/* Action 4: Delete */}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={(e) => {
                          if (armedDeleteId !== selectedLog.id) {
                            setArmedDeleteId(selectedLog.id);
                            if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
                            deleteTimerRef.current = setTimeout(() => {
                              setArmedDeleteId(null);
                            }, 3000);
                          } else {
                            if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current);
                            setArmedDeleteId(null);
                            handleDelete(selectedLog.id, e);
                          }
                        }}
                        aria-label="Delete item from history"
                        className={`h-[42px] rounded-xl flex items-center justify-center border transition-all ${
                          armedDeleteId === selectedLog.id
                            ? "bg-red-500/20 border-red-500/40 text-red-400 font-mono text-[11px] font-bold"
                            : "bg-white/[0.05] hover:bg-red-500/15 border-white/[0.08] hover:border-red-500/30 text-white/80 hover:text-red-400"
                        }`}
                      >
                        {armedDeleteId === selectedLog.id ? (
                          <span>Delete?</span>
                        ) : (
                          <Trash2 className="w-4 h-4" />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-[#111111] border border-white/[0.15] text-white text-[11px] font-mono shadow-xl rounded-md px-2.5 py-1">
                      {armedDeleteId === selectedLog.id ? "Click to confirm" : "Delete"}
                    </TooltipContent>
                  </Tooltip>
                </div>
              </TooltipProvider>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
