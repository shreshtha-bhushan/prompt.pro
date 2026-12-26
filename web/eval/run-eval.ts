/**
 * PromptPro V4 Evaluation Runner (Quick mode, resumable, daily request cap)
 *
 * IMPORTANT:
 *   - Uses models strictly from `web/src/lib/models.ts` (currently
 *     google/gemma-4-31b-it:free for optimizer, target, and blind judge).
 *   - Does NOT import or use any existing heuristic scorer (scorePrompt /
 *     scorePromptClient) in evaluation or ship gating.
 *   - NEVER retries HTTP 429 responses.
 *   - Enforces a persistent daily request cap (default: 45/day UTC) so free
 *     quota is never exhausted unexpectedly, and supports resuming cleanly.
 *   - When optimizer, target, and judge share the same model, prints a clear
 *     smoke-signal disclaimer (self-judging bias).
 *
 * Usage:
 *   node web/eval/run-eval.ts --dry-run
 *   node web/eval/run-eval.ts --baseline --daily-cap 45
 *   node web/eval/run-eval.ts --baseline --limit 5
 *   node web/eval/run-eval.ts --compare --daily-cap 45   (after V4 Step 3)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { callOpenRouter } from "../src/lib/openrouter.ts";
import {
  DEFAULT_MAX_TOKENS,
  EVAL_JUDGE_MODEL,
  estimateModelCostUsd,
  getModelForMode,
  getModelOverride,
} from "../src/lib/models.ts";
import { protectPrompt, restoreProtected } from "../src/lib/engine/protect.ts";
import { validateOutput } from "../src/lib/engine/validate.ts";
import type { TaskSpec } from "../src/lib/engine/types.ts";
import {
  buildLegacyUpgradeSystemPrompt,
  buildLegacyUserPrompt,
  checkMustKeep,
  checkMustNotAdd,
  percentile,
  runCompareSuite,
  summarizeCompareRecords,
  type CompareRecord,
  type QuotaState,
} from "./compare.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CASES_PATH = path.join(__dirname, "cases.jsonl");
const RESULTS_DIR = path.join(__dirname, "results");
const QUOTA_FILE = path.join(RESULTS_DIR, "quota-state.json");
const BASELINE_FILE = path.join(RESULTS_DIR, "baseline-quick.jsonl");
const COMPARE_FILE = path.join(RESULTS_DIR, "compare-quick.jsonl");

const DEFAULT_DAILY_CAP = 45;
const EVAL_TIMEOUT_MS = 15_000;

// ── Case Schema ──────────────────────────────────────────────────────────────

const EvalCaseSchema = z.object({
  id: z.string().min(1),
  taskType: z.enum([
    "coding",
    "research",
    "writing",
    "learning",
    "analysis",
    "general",
  ]),
  tags: z.array(z.string()),
  site: z.enum(["chatgpt", "claude", "gemini"]).default("chatgpt"),
  tone: z.string().nullable().default(null),
  style: z.string().nullable().default(null),
  contextBlocks: z
    .array(z.object({ title: z.string(), content: z.string() }))
    .default([]),
  prompt: z.string().min(1),
  mustKeep: z.array(z.string()),
  mustNotAdd: z.array(z.string()),
});

export type EvalCase = z.infer<typeof EvalCaseSchema>;

interface BaselineRecord {
  caseId: string;
  taskType: string;
  tags: string[];
  model: string;
  ok: boolean;
  errorCode?: string;
  httpStatus?: number;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number | null;
  outputChars: number;
  droppedConstraints: string[];
  inventedItems: string[];
  validatorFailures: string[];
  optimizedPrompt?: string;
  timestamp: string;
}

// ── Env & CLI Helpers ────────────────────────────────────────────────────────

function loadEnvLocal(): void {
  const envPath = path.resolve(__dirname, "..", ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function parseArgs(argv: string[]) {
  const flags = {
    dryRun: argv.includes("--dry-run"),
    baseline: argv.includes("--baseline"),
    compare: argv.includes("--compare"),
    dailyCap: DEFAULT_DAILY_CAP,
    limit: Infinity,
  };

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--daily-cap" && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isFinite(n) && n > 0) flags.dailyCap = Math.floor(n);
    }
    if (argv[i] === "--limit" && argv[i + 1]) {
      const n = Number(argv[i + 1]);
      if (Number.isFinite(n) && n > 0) flags.limit = Math.floor(n);
    }
  }

  return flags;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function readQuotaState(): QuotaState {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const today = todayUtc();
  if (!fs.existsSync(QUOTA_FILE)) {
    return { dateUtc: today, requestsUsed: 0 };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(QUOTA_FILE, "utf8")) as QuotaState;
    if (raw.dateUtc !== today) {
      return { dateUtc: today, requestsUsed: 0 };
    }
    return { dateUtc: today, requestsUsed: Number(raw.requestsUsed) || 0 };
  } catch {
    return { dateUtc: today, requestsUsed: 0 };
  }
}

function writeQuotaState(state: QuotaState): void {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(QUOTA_FILE, JSON.stringify(state, null, 2) + "\n", "utf8");
}

function loadCases(): EvalCase[] {
  const raw = fs.readFileSync(CASES_PATH, "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((line, idx) => {
    const parsed = JSON.parse(line);
    const result = EvalCaseSchema.safeParse(parsed);
    if (!result.success) {
      throw new Error(
        `Invalid eval case at line ${idx + 1}: ${result.error.issues[0]?.message}`
      );
    }
    return result.data;
  });
}

function loadCompletedIds(filePath: string): Set<string> {
  const ids = new Set<string>();
  if (!fs.existsSync(filePath)) return ids;
  const lines = fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  for (const line of lines) {
    try {
      const rec = JSON.parse(line) as { caseId?: string; ok?: boolean; winner?: string };
      // Only treat finished non-429 records as completed so rate-limited cases retry on resume
      if (rec.caseId && rec.ok !== false) {
        ids.add(rec.caseId);
      }
      if (rec.caseId && rec.winner && rec.winner !== "error") {
        ids.add(rec.caseId);
      }
    } catch {
      // Skip malformed line
    }
  }
  return ids;
}

function appendJsonl(filePath: string, record: unknown): void {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(record) + "\n", "utf8");
}

function printBaselineSummary(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const records = fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => JSON.parse(l) as BaselineRecord);

  const okRecs = records.filter((r) => r.ok);
  const failedRecs = records.filter((r) => !r.ok);
  const latencies = okRecs.map((r) => r.latencyMs);
  const totalIn = okRecs.reduce((s, r) => s + r.inputTokens, 0);
  const totalOut = okRecs.reduce((s, r) => s + r.outputTokens, 0);
  const totalDropped = okRecs.reduce((s, r) => s + r.droppedConstraints.length, 0);
  const totalInvented = okRecs.reduce((s, r) => s + r.inventedItems.length, 0);
  const costKnown = okRecs.every((r) => r.estimatedCostUsd !== null);
  const totalCost = costKnown
    ? okRecs.reduce((s, r) => s + (r.estimatedCostUsd ?? 0), 0)
    : null;

  console.log("\n=== Baseline Quick Summary ===");
  console.log(`Completed: ${okRecs.length} ok / ${failedRecs.length} failed (${records.length} rows)`);
  console.log(`Dropped must-keep constraints: ${totalDropped}`);
  console.log(`Invented must-not-add items:   ${totalInvented}`);
  console.log(`Tokens (in / out / total):     ${totalIn} / ${totalOut} / ${totalIn + totalOut}`);
  console.log(`Latency p50 / p95 (ms):        ${percentile(latencies, 50)} / ${percentile(latencies, 95)}`);
  console.log(`Estimated cost (USD):          ${totalCost !== null ? `$${totalCost.toFixed(6)}` : "n/a"}`);
}

function printCompareSummary(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const records = fs
    .readFileSync(filePath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => JSON.parse(l) as CompareRecord);
  const s = summarizeCompareRecords(records);

  console.log("\n=== Quick Pairwise Comparison Summary (Legacy vs V4) ===");
  console.log(`Completed: ${s.completed} ok / ${s.errors} errors (${s.totalRows} rows)`);
  console.log(`Wins / Ties / Losses (V4): ${s.wins} / ${s.ties} / ${s.losses}`);
  console.log(`Cases in which V4 failed (count as losses): ${s.v4Failures}`);
  console.log(`Dropped constraints (Legacy vs V4): ${s.legacyDroppedTotal} vs ${s.v4DroppedTotal}`);
  console.log(`Invented items (Legacy vs V4):      ${s.legacyInventedTotal} vs ${s.v4InventedTotal}`);
  console.log(`Latency p50 / p95 Legacy (ms):      ${s.legacyLatencyP50} / ${s.legacyLatencyP95}`);
  console.log(`Latency p50 / p95 V4 (ms):          ${s.v4LatencyP50} / ${s.v4LatencyP95}`);
  console.log(`Tokens Legacy vs V4:                ${s.legacyTokensTotal} vs ${s.v4TokensTotal}`);
  console.log(
    `Cost Legacy vs V4 (USD):            ${s.legacyCostUsd !== null ? `$${s.legacyCostUsd.toFixed(6)}` : "n/a"} vs ${s.v4CostUsd !== null ? `$${s.v4CostUsd.toFixed(6)}` : "n/a"}`
  );
  console.log(
    `Ship gate: wins>losses+failures=${s.shipGate.moreWinsThanLosses}, fewV4Failures=${s.shipGate.fewV4Failures}, enoughCases=${s.shipGate.enoughCases}, zeroV4Dropped=${s.shipGate.zeroV4DroppedConstraints}, quickP95NoWorse=${s.shipGate.quickP95NoWorse}`
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  loadEnvLocal();
  const flags = parseArgs(process.argv.slice(2));
  const cases = loadCases();

  const optimizerModel = getModelForMode("quick");
  const targetModel = getModelForMode("advanced");
  const judgeModel = getModelOverride() ?? EVAL_JUDGE_MODEL;

  if (optimizerModel === targetModel && targetModel === judgeModel) {
    console.log(
      `[SMOKE SIGNAL NOTICE] optimizer, target, and judge all use ${optimizerModel}. ` +
        "Treat pairwise results as a smoke signal only (self-judging bias)."
    );
  }

  // Validate protect/restore round-trip on all cases
  const byType: Record<string, number> = {};
  const byTag: Record<string, number> = {};
  for (const c of cases) {
    byType[c.taskType] = (byType[c.taskType] || 0) + 1;
    for (const t of c.tags) {
      byTag[t] = (byTag[t] || 0) + 1;
    }
    const prot = protectPrompt(c.prompt);
    const rest = restoreProtected(prot.protectedText, prot);
    if (rest.restoredText !== c.prompt) {
      throw new Error(`protect/restore mismatch on case ${c.id}`);
    }
  }

  if (flags.dryRun || (!flags.baseline && !flags.compare)) {
    const quota = readQuotaState();
    console.log(`\nLoaded ${cases.length} valid eval cases from cases.jsonl`);
    console.log("By taskType:", JSON.stringify(byType));
    console.log("By tag:     ", JSON.stringify(byTag));
    console.log(
      `Models (Quick only): optimizer=${optimizerModel}, target=${targetModel}, judge=${judgeModel}`
    );
    console.log(
      `Quota today (${quota.dateUtc}): ${quota.requestsUsed} / ${flags.dailyCap} used`
    );
    console.log(
      `Requests needed: baseline=${cases.length} (1/case), full A/B compare=${cases.length * 5} (5/case)`
    );
    return;
  }

  if (flags.compare) {
    if (!process.env.OPENROUTER_API_KEY) {
      console.error("OPENROUTER_API_KEY is not set (check web/.env.local).");
      process.exit(1);
    }

    const quota = readQuotaState();
    const completed = loadCompletedIds(COMPARE_FILE);

    console.log(
      `\nRunning Quick compare (Legacy vs V4) | optimizer=${optimizerModel} target=${targetModel} judge=${judgeModel} | done=${completed.size}/${cases.length} | quota=${quota.requestsUsed}/${flags.dailyCap}`
    );

    const { stoppedReason } = await runCompareSuite({
      cases,
      completedIds: completed,
      quota,
      dailyCap: flags.dailyCap,
      limit: flags.limit,
      timeoutMs: EVAL_TIMEOUT_MS,
      optimizerModel,
      targetModel,
      judgeModel,
      callModel: callOpenRouter,
      onQuotaUpdate: writeQuotaState,
      onRecord: (rec) => appendJsonl(COMPARE_FILE, rec),
      log: console.log,
    });

    if (stoppedReason === "daily_cap") {
      console.log(
        `\nDaily request cap reached (${quota.requestsUsed}/${flags.dailyCap}). Re-run later to resume.`
      );
    } else if (stoppedReason === "rate_limited") {
      console.log(
        "\nReceived HTTP 429 — stopping immediately without retrying. Re-run later to resume."
      );
    }

    printCompareSummary(COMPARE_FILE);
    return;
  }

  if (!process.env.OPENROUTER_API_KEY) {
    console.error("OPENROUTER_API_KEY is not set (check web/.env.local).");
    process.exit(1);
  }

  const quota = readQuotaState();
  const completed = loadCompletedIds(BASELINE_FILE);
  const pending = cases
    .filter((c) => !completed.has(c.id))
    .slice(0, flags.limit);

  console.log(
    `\nRunning Quick baseline | model=${optimizerModel} | done=${completed.size}/${cases.length} | pending=${pending.length} | quota=${quota.requestsUsed}/${flags.dailyCap}`
  );

  for (const c of pending) {
    if (quota.requestsUsed >= flags.dailyCap) {
      console.log(
        `\nDaily request cap reached (${quota.requestsUsed}/${flags.dailyCap}). Stopping cleanly — re-run later to resume.`
      );
      break;
    }

    quota.requestsUsed += 1;
    writeQuotaState(quota);

    const requestId = `eval-base-${c.id}-${Date.now().toString(36)}`;
    const t0 = Date.now();
    const res = await callOpenRouter(
      {
        model: optimizerModel,
        messages: [
          { role: "system", content: buildLegacyUpgradeSystemPrompt(c) },
          { role: "user", content: buildLegacyUserPrompt(c) },
        ],
        temperature: 0.3,
        max_tokens: DEFAULT_MAX_TOKENS,
      },
      requestId,
      { maxRetries: 0, timeoutMs: EVAL_TIMEOUT_MS }
    );
    const latencyMs = res.ok && res.latencyMs ? res.latencyMs : Date.now() - t0;

    if (!res.ok) {
      const rec: BaselineRecord = {
        caseId: c.id,
        taskType: c.taskType,
        tags: c.tags,
        model: optimizerModel,
        ok: false,
        errorCode: res.code,
        httpStatus: res.status,
        latencyMs,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        outputChars: 0,
        droppedConstraints: [],
        inventedItems: [],
        validatorFailures: [],
        timestamp: new Date().toISOString(),
      };
      appendJsonl(BASELINE_FILE, rec);
      console.log(`[${c.id}] FAILED HTTP ${res.status} (${res.code}) in ${latencyMs}ms`);

      if (res.status === 429) {
        console.log(
          "\nReceived HTTP 429 — stopping immediately without retrying. Re-run later to resume."
        );
        break;
      }
      continue;
    }

    const droppedConstraints = checkMustKeep(res.content, c.mustKeep);
    const inventedItems = checkMustNotAdd(
      res.content,
      c.mustNotAdd,
      c.prompt,
      c.contextBlocks
    );

    // Run deterministic V4 validator on legacy output (no legacy heuristic scorer!)
    const prot = protectPrompt(c.prompt);
    const dummySpec: TaskSpec = {
      intent: c.prompt.slice(0, 100),
      taskType: c.taskType,
      complexity: c.tags.includes("trivial") ? "trivial" : "standard",
      constraints: [],
      facts: [],
      outputExpectation: null,
      missing: [],
      conflicts: [],
    };
    const val = validateOutput({
      compiledOutput: res.content,
      protectedPrompt: prot,
      originalInput: c.prompt,
      contextBlocks: c.contextBlocks,
      taskSpec: dummySpec,
      extraConstraints: c.mustKeep,
    });

    const inputTokens = res.usage?.inputTokens ?? 0;
    const outputTokens = res.usage?.outputTokens ?? 0;
    const rec: BaselineRecord = {
      caseId: c.id,
      taskType: c.taskType,
      tags: c.tags,
      model: optimizerModel,
      ok: true,
      latencyMs,
      inputTokens,
      outputTokens,
      estimatedCostUsd: estimateModelCostUsd(
        optimizerModel,
        inputTokens,
        outputTokens
      ),
      outputChars: res.content.length,
      droppedConstraints,
      inventedItems,
      validatorFailures: val.failures.map((f) => f.rule),
      optimizedPrompt: res.content,
      timestamp: new Date().toISOString(),
    };
    appendJsonl(BASELINE_FILE, rec);
    console.log(
      `[${c.id}] OK ${latencyMs}ms | tok=${inputTokens}+${outputTokens} | dropped=${droppedConstraints.length} | invented=${inventedItems.length}`
    );
  }

  printBaselineSummary(BASELINE_FILE);
}

main().catch((err) => {
  console.error("Eval runner error:", err);
  process.exit(1);
});
