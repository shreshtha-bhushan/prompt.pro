type Day = {
  day: string;
  operations: number;
  scored: number;
  score: number;
  paired: number;
  before_sum: number;
  after_sum: number;
};
export type Summary = {
  today: string;
  activity: Day[];
  sites: { site: string | null; operations: number }[];
  charges: {
    day: string;
    mode: "quick" | "advanced" | "max";
    credits: number;
    runs: number;
  }[];
};

export function summarize(summary: Summary, days: number) {
  const date = (ago: number) =>
    new Date(Date.parse(summary.today) - ago * 86400000)
      .toISOString()
      .slice(0, 10);
  const byDay = new Map(summary.activity.map((row) => [row.day, row]));
  const series = Array.from({ length: days }, (_, i) => {
    const key = date(days - 1 - i);
    return {
      date: key,
      optimizations: byDay.get(key)?.operations ?? 0,
      credits: 0,
    };
  });
  const buckets = new Map(series.map((row) => [row.date, row]));
  const modeCounts = { quick: 0, advanced: 0, max: 0 };
  let previousSpend = 0;
  const prior = date(days * 2 - 1);
  const start = series[0].date;
  for (const charge of summary.charges) {
    const bucket = buckets.get(charge.day);
    if (bucket) {
      bucket.credits += charge.credits;
      modeCounts[charge.mode] += charge.runs;
    } else if (charge.day >= prior && charge.day < start)
      previousSpend += charge.credits;
  }
  const current = summary.activity.filter((row) => buckets.has(row.day));
  const previous = summary.activity.filter(
    (row) => row.day >= prior && row.day < start,
  );
  const average = (rows: Day[]) => {
    const count = rows.reduce((sum, row) => sum + row.scored, 0);
    return count
      ? Number(
          (rows.reduce((sum, row) => sum + row.score, 0) / count).toFixed(1),
        )
      : null;
  };
  const count = (rows: Day[]) =>
    rows.reduce((sum, row) => sum + row.operations, 0);
  const paired = current.reduce((sum, row) => sum + row.paired, 0);
  const qualitySeries = current
    .filter((row) => row.paired)
    .map((row) => ({
      date: row.day,
      count: row.paired,
      originalScore: Number((row.before_sum / row.paired).toFixed(1)),
      optimizedScore: Number((row.after_sum / row.paired).toFixed(1)),
    }));
  return {
    currentOptCount: count(current),
    prevOptCount: count(previous),
    calculatedCreditsUsed: series.reduce((sum, row) => sum + row.credits, 0),
    prevCreditsUsed: previousSpend,
    currentAvgScore: average(current),
    prevAvgScore: average(previous),
    uniqueActiveDays: current.length,
    activitySeries: series,
    qualitySeries,
    modeCounts,
    averageGain: paired
      ? Number(
          (
            current.reduce((s, r) => s + r.after_sum - r.before_sum, 0) / paired
          ).toFixed(1),
        )
      : null,
    heatmapData: summary.activity.map((row) => ({
      date: row.day,
      count: row.operations,
    })),
    totalLogsCount: count(summary.activity),
  };
}
