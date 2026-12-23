/**
 * Verify every configured OpenRouter model ID in `src/lib/models.ts`
 * exists in the live OpenRouter catalog (https://openrouter.ai/api/v1/models).
 *
 * Exits with code 1 if any configured model ID is missing or the fetch fails.
 * Usage: node web/scripts/check-models.ts
 */

import { getAllConfiguredModelIds } from "../src/lib/models.ts";

const CATALOG_URL = "https://openrouter.ai/api/v1/models";

interface OpenRouterCatalogEntry {
  id: string;
  pricing?: { prompt?: string; completion?: string };
}

async function main(): Promise<void> {
  const configuredIds = getAllConfiguredModelIds();
  const response = await fetch(CATALOG_URL, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    console.error(`Failed to fetch OpenRouter catalog: HTTP ${response.status}`);
    process.exit(1);
  }

  const body = (await response.json()) as { data?: OpenRouterCatalogEntry[] };
  const catalog = new Map((body.data ?? []).map((m) => [m.id, m]));

  const missing: string[] = [];
  for (const id of configuredIds) {
    const entry = catalog.get(id);
    if (!entry) {
      console.error(`MISSING: ${id}`);
      missing.push(id);
    } else {
      const pIn = (Number(entry.pricing?.prompt ?? 0) * 1_000_000).toFixed(2);
      const pOut = (Number(entry.pricing?.completion ?? 0) * 1_000_000).toFixed(2);
      console.log(`OK: ${id} ($${pIn}/M in, $${pOut}/M out)`);
    }
  }

  if (missing.length > 0) {
    console.error(
      `\n${missing.length} configured model ID(s) missing from OpenRouter catalog.`
    );
    process.exit(1);
  }

  console.log(
    `\nAll ${configuredIds.length} configured model IDs verified against OpenRouter.`
  );
}

main().catch((err) => {
  console.error("Model check error:", err);
  process.exit(1);
});
