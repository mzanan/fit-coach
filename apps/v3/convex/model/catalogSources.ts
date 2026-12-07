import {
  CATALOG_CACHE_SECONDS,
  fetchGatewayCatalog,
  fetchOpenRouterEndpoints,
  fetchOpenRouterModels,
  loadExplabsCatalog,
  type CatalogSources,
} from "@/lib/ai/modelCatalog";
import { sha256Hex } from "@/lib/sha256Hex";
import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";

async function cachedJson<T>(
  ctx: ActionCtx,
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  const hit = await ctx.runQuery(internal.aiCatalog.cached, { key });
  if (hit !== null) return JSON.parse(hit) as T;
  const value = await load();
  await ctx.runMutation(internal.aiCatalog.store, {
    key,
    value: JSON.stringify(value),
    ttlSeconds: CATALOG_CACHE_SECONDS,
  });
  return value;
}

export function catalogSources(ctx: ActionCtx): CatalogSources {
  return {
    openRouterModels: () =>
      cachedJson(ctx, "openrouter-models", fetchOpenRouterModels),
    openRouterEndpoints: (model) =>
      cachedJson(ctx, `openrouter-endpoints:${model}`, () =>
        fetchOpenRouterEndpoints(model),
      ),
    gatewayCatalog: () =>
      cachedJson(ctx, "gateway-models", fetchGatewayCatalog),
    explabsCatalog: async (apiKey) =>
      cachedJson(ctx, `explabs-models:${await sha256Hex(apiKey)}`, () =>
        loadExplabsCatalog(apiKey),
      ),
  };
}
