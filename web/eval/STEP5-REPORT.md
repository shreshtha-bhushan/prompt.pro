# PromptPro V4 — Step 5 Comparison Report & Ship-Gate Status

> **Status:** Engine V4 implementation complete for **Quick**, **Advanced**, and **Max** behind `ENGINE_V4` (default **off**).  
> **Ship Gate:** **PENDING LIVE `--compare` RUN** — offline unit tests pass (`75/75`), `tsc --noEmit` verification run cleanly, and partial **Legacy** baseline data has been captured below. Full 40-case pairwise blind A/B comparison (`--compare`) has **not** run yet because the local `OPENROUTER_API_KEY` has `$0` credits (paid picks return `402`) and free-tier daily quota was reached (`45/45` on `2026-12-24` UTC).

---

## 1. Captured Legacy Baseline Data (`web/eval/results/baseline-quick.jsonl`)

Three model configurations were logged during discovery/tuning (all Legacy Quick path):

| Model | Attempts | OK | Failed | Error Breakdown | p50 / p95 Latency (ms) | Tokens (in / out) | Dropped Must-Keep | Invented Must-Not-Add |
|---|---:|---:|---:|---|---|---|---|---|
| `google/gemma-4-31b-it:free` | 1 | 0 | 1 | `PROVIDER_RATE_LIMITED: 1` | n/a | 0 / 0 | 0 | 0 |
| `openrouter/free` | 40 | 5 | 35 | `OPT_TIMEOUT: 29`, `OPT_TRUNCATED: 6` | 10,214 / 14,610 | 1,253 / 2,522 | 1 | 0 |
| `nvidia/nemotron-3.5-super-vl:free` *(reasoning disabled)* | 14 | 11 | 3 | `PROVIDER_RATE_LIMITED: 3` | **3,896 / 5,533** | **2,566 / 1,492** | **4** | **0** |

### Real Legacy Failure Modes Caught by V4 Validators
Across the **11 successful** legacy outputs on `nvidia/nemotron-3.5-super-vl:free`:
- `PLACEHOLDER_UNRESTORED`: **7 / 11 (63.6%)** — legacy rewriter altered or dropped literal code blocks, URLs, or quoted strings.
- `INVENTED_TECHNOLOGY`: **3 / 11 (27.3%)** — legacy rewriter inserted named technologies absent from both prompt and Context Blocks.
- `CONSTRAINT_NUMBER_DROPPED`: **1 / 11 (9.1%)**
- `INVENTED_NUMBER`: **1 / 11 (9.1%)**

Across the **5 successful** legacy outputs on `openrouter/free`:
- `PLACEHOLDER_UNRESTORED`: 1 / 5
- `CONSTRAINT_NUMBER_DROPPED`: 1 / 5
- `INVENTED_NUMBER`: 1 / 5

*(All `$0.00` cost on free models; raw latency array for `nemotron-3.5-super-vl:free`: `[1941, 1989, 2129, 2538, 3891, 3896, 3964, 4058, 4116, 5330, 5533]` ms.)*

---

## 2. Live Pairwise Comparison (Legacy vs V4) — Pending

Not yet executed due to quota/billing limits. Run once either:
- **Free tier (after `00:00 UTC`):** ~5 days at 44 requests/day (note: same-model self-judging bias applies).
- **Paid tier (recommended for ship gate):** fund `OPENROUTER_API_KEY`, unset `MODEL_OVERRIDE`, so `claude-haiku-5.5` (Quick/analyzer), `claude-sonnet-5.6` (compiler/target), and `gpt-5.6-terra` (ranker/judge) run cleanly with zero self-judging bias.

```powershell
# 1. Clean single-model baseline (remove mixed earlier rows first)
Remove-Item web/eval/results/baseline-quick.jsonl -ErrorAction SilentlyContinue
node web/eval/run-eval.ts --baseline --daily-cap 44

# 2. Blind randomized Quick A/B comparison (Legacy vs V4)
node web/eval/run-eval.ts --compare --daily-cap 44
```

### Ship Gate Checklist (Do Not Flip `ENGINE_V4=true` in Prod Until All Pass)
| Criterion | Target | Current Status |
|---|---|---|
| Pairwise judge outcome (blind, randomized order) | `wins > losses + V4 failures` | Pending `--compare` |
| V4 failures (validation, cut-off or invalid replies, timeouts) | at most 5% of cases | Pending `--compare` |
| Completed comparisons | at least 40 of the 48 cases | Pending `--compare` |
| Dropped constraints in deterministic code checks | `0` for V4 | Pending `--compare` (enforced by validator in unit tests) |
| Quick p95 latency | `<=` Legacy baseline p95 (`5,533 ms` on Nemotron free) | Pending `--compare` |
| Unit & type verification | All pass, `tsc --noEmit` exit 0 | Pass (mocked) |
| `ENGINE_V4` default | Off (`false`) | Pass |

---

## 3. Mode Architecture & Estimated Cost (Production Paid Picks)

| Mode | Pipeline | Models (`MODEL_OVERRIDE` unset) | Est. Cost / Run* |
|---|---|---|---|
| **Quick** | `protect → 1 call (TaskSpec + compile) → validate → restore` | `anthropic/claude-haiku-5.5` | `~$0.0007` |
| **Advanced** | `protect → analyze → plan → compile → validate → [≤1 repair if budget ≥ 4s] → restore` | Haiku analyzes, `anthropic/claude-sonnet-5.6` compiles/repairs | `~$0.012` |
| **Max** | `protect → analyze → plan → 3 parallel compiles → validate → [≤1 repair if 0 valid] → blind rank (if 2–3 valid & budget ≥ 3s) → restore` | Haiku analyzes, 3× Sonnet compile, `openai/gpt-5.6-terra` ranks | `~$0.05` |

\*Assumes ~2k input / ~800 output tokens per compile with no repair or reasoning-token overhead. Actual costs are logged per request via `formatUsageLog()` (no prompt text logged).
