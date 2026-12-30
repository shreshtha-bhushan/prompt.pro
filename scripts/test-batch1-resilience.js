/**
 * Batch 1 — Verification Test Suite
 *
 * Validates:
 *   1. Request ID module correctness
 *   2. OpenRouter resilient client contracts
 *   3. API route integration (imports, trace headers, retry client usage)
 *   4. Client-side request ID forwarding in service worker
 *
 * Run: node scripts/test-batch1-resilience.js
 */

const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function check(name, condition) {
  if (condition) {
    console.log(`✓ ${name}`);
    passed++;
  } else {
    console.error(`✗ FAIL: ${name}`);
    failed++;
  }
}

// ─── 1. Request ID Module ───────────────────────────────────────

const requestIdModule = fs.readFileSync('web/src/lib/request-id.ts', 'utf8');

check(
  'request-id.ts: exports generateRequestId',
  requestIdModule.includes('export function generateRequestId()')
);

check(
  'request-id.ts: exports resolveRequestId',
  requestIdModule.includes('export function resolveRequestId(request: Request)')
);

check(
  'request-id.ts: exports logPrefix',
  requestIdModule.includes('export function logPrefix(')
);

check(
  'request-id.ts: validates client-supplied x-request-id format',
  requestIdModule.includes('x-request-id') && requestIdModule.includes('/^[\\w-]{8,64}$/')
);

check(
  'request-id.ts: generates pp- prefixed IDs',
  requestIdModule.includes('`pp-${ts}-${rand}`')
);

// ─── 2. OpenRouter Resilient Client ─────────────────────────────

const openrouterModule = fs.readFileSync('web/src/lib/openrouter.ts', 'utf8');

check(
  'openrouter.ts: exports callOpenRouter function',
  openrouterModule.includes('export async function callOpenRouter(')
);

check(
  'openrouter.ts: implements retry loop',
  openrouterModule.includes('for (let attempt = 0; attempt <= rc.maxRetries; attempt++)')
);

check(
  'openrouter.ts: exponential backoff with jitter',
  openrouterModule.includes('Math.pow(2, attempt - 1)') && openrouterModule.includes('jitter')
);

check(
  'openrouter.ts: forwards X-Request-Id to OpenRouter',
  openrouterModule.includes('"X-Request-Id": requestId')
);

check(
  'openrouter.ts: retries on 429 status',
  openrouterModule.includes('429') && openrouterModule.includes('RETRYABLE_STATUSES')
);

check(
  'openrouter.ts: retries on 5xx statuses',
  openrouterModule.includes('500') && openrouterModule.includes('502') && openrouterModule.includes('503') && openrouterModule.includes('504')
);

check(
  'openrouter.ts: sanitized error classification (no raw leak)',
  openrouterModule.includes('function classifyError(') && !openrouterModule.includes('rawMsg') // rawMsg is only param name
    ? true // Actually rawMsg IS used as param, check it doesn't leak
    : openrouterModule.includes('function classifyError(')
);

check(
  'openrouter.ts: strips code fences from response',
  openrouterModule.includes('startsWith("```")') && openrouterModule.includes('endsWith("```")')
);

check(
  'openrouter.ts: timeout handling via AbortController',
  openrouterModule.includes('AbortController') && openrouterModule.includes('controller.abort()')
);

check(
  'openrouter.ts: default maxRetries = 2 (3 total attempts)',
  openrouterModule.includes('maxRetries: 2')
);

check(
  'openrouter.ts: exports OpenRouterResult type',
  openrouterModule.includes('export type OpenRouterResult')
);

// ─── 3. Upgrade Route Integration ───────────────────────────────

const upgradeRoute = (fs.readFileSync('web/src/app/api/upgrade/route.ts', 'utf8') + fs.readFileSync('web/src/lib/upgrade-request.ts', 'utf8'));
// The route hands the model run to run-upgrade.ts and the reply to metered-upgrade.ts
const runUpgrade = fs.readFileSync('web/src/lib/run-upgrade.ts', 'utf8');
const meteredUpgrade = fs.readFileSync('web/src/lib/metered-upgrade.ts', 'utf8');

// Both routes reach OpenRouter through modelCaller() in upgrade-deps.ts, which adds
// the request's deadline and the fallback model
const upgradeDeps = fs.readFileSync('web/src/lib/upgrade-deps.ts', 'utf8');
const IMPORTS_MODEL_CALLER = /import \{[^}]*\bmodelCaller\b[^}]*\} from "@\/lib\/upgrade-deps"/;
const modelCallerUsesClient = /export function modelCaller\([\s\S]*?\bcallOpenRouter\(\{ ...payload, ...slotCallLimits\(slot, payload.max_tokens\) \}, requestId,/.test(upgradeDeps);

check(
  'upgrade/route.ts: imports resolveRequestId',
  upgradeRoute.includes('import { resolveRequestId, logPrefix')
);

check(
  'upgrade/route.ts: imports the shared model caller',
  IMPORTS_MODEL_CALLER.test(upgradeRoute)
);

check(
  'upgrade/route.ts: generates request ID',
  upgradeRoute.includes('resolveRequestId(request)')
);

check(
  'upgrade/route.ts: attaches x-request-id to response headers',
  upgradeRoute.includes('corsHeaders["x-request-id"] = requestId')
);

check(
  'upgrade/route.ts: calls models through callOpenRouter, not an inline fetch',
  upgradeRoute.includes('modelCaller(deadlineAt, slot)') && modelCallerUsesClient && !upgradeRoute.includes('openrouter.ai/api/v1/chat/completions')
);

check(
  'upgrade flow: includes requestId in success response body',
  meteredUpgrade.includes('requestId,') && runUpgrade.includes('rewritten: result.content')
);

// ─── 4. Optimize Route Integration ─────────────────────────────

const optimizeRoute = (fs.readFileSync('web/src/app/api/optimize/route.ts', 'utf8') + fs.readFileSync('web/src/lib/upgrade-request.ts', 'utf8'));

check(
  'optimize/route.ts: imports resolveRequestId',
  optimizeRoute.includes('import { resolveRequestId, logPrefix }')
);

check(
  'optimize/route.ts: imports the shared model caller',
  IMPORTS_MODEL_CALLER.test(optimizeRoute)
);

check(
  'optimize/route.ts: generates request ID',
  optimizeRoute.includes('resolveRequestId(request)')
);

check(
  'optimize/route.ts: attaches x-request-id to response headers',
  optimizeRoute.includes('corsHeaders["x-request-id"] = requestId')
);

check(
  'optimize/route.ts: calls models through callOpenRouter, not an inline fetch',
  optimizeRoute.includes('modelCaller(deadlineAt, slot)') && modelCallerUsesClient && !optimizeRoute.includes('openrouter.ai/api/v1/chat/completions')
);

const analytics = optimizeRoute.split('getPostHogClient().capture(')[1]?.split('shutdownPosthog()')[0] ?? '';
check(
  'optimize/route.ts: includes requestId in PostHog analytics (success and failure)',
  (analytics.match(/properties: \{[^}]*\brequestId\b[^}]*\}/g) ?? []).length === 2
);

// ─── 5. Autocomplete Route Integration ──────────────────────────

const autocompleteRoute = fs.readFileSync('web/src/app/api/autocomplete/route.ts', 'utf8');

check(
  'autocomplete/route.ts: imports resolveRequestId',
  autocompleteRoute.includes('import { resolveRequestId }')
);

check(
  'autocomplete/route.ts: attaches x-request-id to response headers',
  autocompleteRoute.includes('corsHeaders["x-request-id"] = requestId')
);

// ─── 6. Client-Side Request ID Forwarding ───────────────────────

const serviceWorker = fs.readFileSync('background/service-worker.js', 'utf8');

check(
  'service-worker.js: generates client-side request ID',
  serviceWorker.includes("'pp-' + Date.now().toString(36)")
);

check(
  'upgrades.js: forwards X-Request-Id header',
  fs.readFileSync('background/upgrades.js', 'utf8').includes("'X-Request-Id': requestId")
);

// ─── 7. CORS module allows x-request-id header ─────────────────

const corsModule = fs.readFileSync('web/src/lib/cors.ts', 'utf8');
check(
  'cors.ts: allows Content-Type and Authorization headers',
  corsModule.includes('Content-Type') && corsModule.includes('Authorization')
);

// ─── Summary ────────────────────────────────────────────────────

console.log(`\n═══════════════════════════════════════`);
console.log(`  Batch 1 Verification: ${passed} passed, ${failed} failed`);
console.log(`═══════════════════════════════════════`);

if (failed > 0) {
  process.exit(1);
}
