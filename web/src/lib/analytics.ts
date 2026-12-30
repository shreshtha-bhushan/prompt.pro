import { getCurrentUser } from "@/lib/current-user";
import { getAdminClient } from "@/lib/supabase/admin";
import {
  PLAN_CONFIG,
  type PlanTier,
  CREDIT_COSTS,
  type OptimizationMode,
} from "@/lib/plans";
import { getRole } from "@/lib/roles";

import { summarize, type Summary } from "./usage";

function normalizePlatform(site: string | null | undefined): string {
  if (!site) return "Extension";
  const s = site.toLowerCase();
  if (s.includes("chatgpt") || s.includes("openai")) return "ChatGPT";
  if (s.includes("claude") || s.includes("anthropic")) return "Claude";
  if (s.includes("gemini") || s.includes("bard") || s.includes("google"))
    return "Gemini";
  if (s.includes("perplexity")) return "Perplexity";
  if (s.includes("deepseek")) return "DeepSeek";
  if (s.includes("copilot") || s.includes("github")) return "Copilot";
  if (s.includes("grok") || s.includes("x.ai")) return "Grok";
  if (s.includes("dashboard") || s.includes("manual")) return "Web Dashboard";
  if (s.includes("extension")) return "Chrome Extension";
  return site;
}

/** Everything the analytics page shows for one date range */
export async function getAnalytics(userId: string, range: string) {
  const days =
    range === "7d" ? 7 : range === "90d" ? 90 : range === "1y" ? 365 : 30;
  const db = getAdminClient();
  const [user, profileResult, result] = await Promise.all([
    getCurrentUser(),
    db
      .from("profiles")
      .select("plan_tier,credits_balance")
      .eq("clerk_id", userId)
      .single(),
    db.rpc("usage_summary", { account_id: userId, window_days: days }),
  ]);
  const profile = profileResult.data;
  if (
    !user ||
    user.id !== userId ||
    profileResult.error ||
    !profile ||
    result.error ||
    !result.data ||
    !Object.hasOwn(PLAN_CONFIG, profile.plan_tier) ||
    !Number.isFinite(profile.credits_balance)
  ) {
    throw new Error("Analytics unavailable");
  }
  const tier = profile.plan_tier as PlanTier;
  const isAdmin = getRole(user) === "admin";
  const monthlyAllowance = PLAN_CONFIG[tier].monthlyCredits;
  const creditsRemaining = profile.credits_balance;
  const summary = result.data as Summary;
  const {
    currentOptCount,
    prevOptCount,
    calculatedCreditsUsed,
    prevCreditsUsed,
    currentAvgScore,
    prevAvgScore,
    uniqueActiveDays,
    activitySeries,
    qualitySeries,
    modeCounts,
    averageGain,
    heatmapData,
    totalLogsCount,
  } = summarize(summary, days);
  const change = (value: number | null, previous: number | null) =>
    days < 365 && value !== null && previous !== null && previous > 0
      ? (100 * (value - previous)) / previous
      : null;
  const optChangePct = change(currentOptCount, prevOptCount);
  const creditsChangePct = change(calculatedCreditsUsed, prevCreditsUsed);
  const scoreChangePct = change(currentAvgScore, prevAvgScore);
  const hasScoringData = qualitySeries.length > 0;
  const creditUsagePctOfAllowance = isAdmin
    ? 0
    : Math.max(
        0,
        Math.min(
          100,
          Math.round(100 * (1 - creditsRemaining / monthlyAllowance)),
        ),
      );
  const totalModeCount =
    modeCounts.quick + modeCounts.advanced + modeCounts.max;
  const modesData = [
    {
      id: "quick",
      label: "Quick",
      emoji: "⚡",
      creditsCost: CREDIT_COSTS.quick,
      count: modeCounts.quick,
      percentage:
        totalModeCount > 0
          ? Math.round((modeCounts.quick / totalModeCount) * 100)
          : 0,
      enabled: true,
    },
    {
      id: "advanced",
      label: "Advanced",
      emoji: "🚀",
      creditsCost: CREDIT_COSTS.advanced,
      count: modeCounts.advanced,
      percentage:
        totalModeCount > 0
          ? Math.round((modeCounts.advanced / totalModeCount) * 100)
          : 0,
      enabled: tier === "plus" || tier === "max" || isAdmin,
    },
    {
      id: "max",
      label: "Max",
      emoji: "👑",
      creditsCost: CREDIT_COSTS.max,
      count: modeCounts.max,
      percentage:
        totalModeCount > 0
          ? Math.round((modeCounts.max / totalModeCount) * 100)
          : 0,
      enabled: tier === "max" || isAdmin,
    },
  ];

  // ── 5. Platform Usage ──
  const platformCounts: Record<string, number> = Object.create(null);
  summary.sites.forEach((l) => {
    const p = normalizePlatform(l.site);
    platformCounts[p] = (platformCounts[p] || 0) + l.operations;
  });

  const platformsData = Object.entries(platformCounts)
    .map(([name, count]) => ({
      name,
      count,
      percentage:
        currentOptCount > 0 ? Math.round((count / currentOptCount) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // ── 6. Credit Analytics & Burn Projection ──
  const dailyBurnRate =
    uniqueActiveDays > 0
      ? Number((calculatedCreditsUsed / uniqueActiveDays).toFixed(1))
      : 0;

  let projectedExhaustionDate: string | null = null;
  let hasProjectionData = false;

  if (
    dailyBurnRate > 0 &&
    creditsRemaining > 0 &&
    uniqueActiveDays >= 3 &&
    !isAdmin
  ) {
    const daysRemaining = Math.floor(creditsRemaining / dailyBurnRate);
    const projDate = new Date(Date.now() + daysRemaining * 24 * 60 * 60 * 1000);
    projectedExhaustionDate = projDate.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    hasProjectionData = true;
  }

  // ── 7. Activity Heatmap (365 days) ──
  // ── 8. Dynamic Deterministic Insights ──
  const insights: string[] = [];
  if (currentOptCount > 0) {
    if (platformsData.length > 0) {
      const topPlat = platformsData[0];
      insights.push(
        `Your most active environment is ${topPlat.name} (${topPlat.percentage}% of all optimizations).`,
      );
    }
    if (modeCounts.advanced + modeCounts.max > 0) {
      const deepPct = Math.round(
        ((modeCounts.advanced + modeCounts.max) / totalModeCount) * 100,
      );
      insights.push(
        `Deep reasoning modes (Advanced & Max) account for ${deepPct}% of recorded paid runs.`,
      );
    }
    if (currentAvgScore !== null) {
      if (scoreChangePct !== null && scoreChangePct > 0) {
        insights.push(
          `Your average prompt quality score improved by +${scoreChangePct.toFixed(1)}% compared to the previous period.`,
        );
      } else {
        insights.push(
          `Your prompts achieve an average benchmark score of ${currentAvgScore}/100.`,
        );
      }
    }
    if (dailyBurnRate > 0 && !isAdmin) {
      insights.push(
        `You are consuming approximately ${dailyBurnRate} credits per active day.`,
      );
    }
    if (uniqueActiveDays >= 7) {
      insights.push(
        `High engagement: active on ${uniqueActiveDays} days during this observation window.`,
      );
    }
  }

  return {
    range,
    tier,
    isAdmin,
    overview: {
      optimizations: {
        value: currentOptCount,
        prevValue: days === 365 ? null : prevOptCount,
        changePct: optChangePct,
      },
      creditsUsed: {
        value: calculatedCreditsUsed,
        prevValue: days === 365 ? null : prevCreditsUsed,
        changePct: creditsChangePct,
        monthlyAllowance,
        usagePctOfAllowance: creditUsagePctOfAllowance,
      },
      averageScore: {
        value: currentAvgScore,
        prevValue: days === 365 ? null : prevAvgScore,
        changePct: scoreChangePct,
        hasScoringData,
      },
      activeDays: {
        value: uniqueActiveDays,
        totalDays: days,
        percentage: Math.round((uniqueActiveDays / days) * 100),
      },
    },
    activity: activitySeries,
    quality: {
      series: qualitySeries,
      hasScoringData,
      averageGain,
    },
    modes: modesData,
    platforms: platformsData,
    credits: {
      monthlyAllowance,
      creditsUsed: calculatedCreditsUsed,
      creditsRemaining,
      usagePct: creditUsagePctOfAllowance,
      dailyBurnRate,
      projectedExhaustionDate,
      hasProjectionData,
    },
    heatmap: heatmapData,
    insights,
    totalLogsCount,
    updatedAt: new Date().toISOString(),
  };
}
