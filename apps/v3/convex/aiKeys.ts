import { v } from "convex/values";
import {
  keyedListError,
  keyedProviderError,
  openRouterKeyError,
  openRouterModelError,
  UNREADABLE_KEY_ERROR,
} from "@/lib/ai/keyValidation";
import {
  CATALOG_CACHE_SECONDS,
  keyedProviderModelsWith,
  structuredRoutingWith,
  type ModelInfo,
  type ProviderModelsResult,
} from "@/lib/ai/modelCatalog";
import {
  AI_PROVIDERS,
  isKeyedProvider,
  KEYED_PROVIDERS,
  PROVIDER_LABEL,
  type KeyedProvider,
} from "@/lib/ai/options";
import { sha256Hex } from "@/lib/sha256Hex";
import type { AiActionResult, StructuredSupport } from "@/types/aiSetup";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import { openApiKey, sealApiKey } from "./model/aiKeys";
import { catalogSources } from "./model/catalogSources";
import { loadModelRef } from "./model/modelRef";
import { userAction } from "./functions";

const aiProvider = v.union(
  ...AI_PROVIDERS.map((provider) => v.literal(provider)),
);
const keyedProvider = v.union(
  ...KEYED_PROVIDERS.map((provider) => v.literal(provider)),
);

export interface SaveKeyResult extends AiActionResult {
  models?: ModelInfo[];
}

export interface KeyedModelsResult extends AiActionResult {
  models?: ModelInfo[];
}

function providerModelsKey(provider: KeyedProvider, keyHash: string): string {
  return `provider-models:${provider}:${keyHash}`;
}

async function rememberProviderModels(
  ctx: ActionCtx,
  provider: KeyedProvider,
  apiKey: string,
  models: ModelInfo[],
): Promise<void> {
  await ctx.runMutation(internal.aiCatalog.store, {
    key: providerModelsKey(provider, await sha256Hex(apiKey)),
    value: JSON.stringify(models),
    ttlSeconds: CATALOG_CACHE_SECONDS,
  });
}

async function cachedProviderModels(
  ctx: ActionCtx,
  provider: KeyedProvider,
  apiKey: string,
): Promise<ProviderModelsResult> {
  const key = providerModelsKey(provider, await sha256Hex(apiKey));
  const hit: string | null = await ctx.runQuery(internal.aiCatalog.cached, {
    key,
  });
  if (hit !== null) {
    return { status: "ok", models: JSON.parse(hit) as ModelInfo[] };
  }
  const result = await keyedProviderModelsWith(
    provider,
    apiKey,
    catalogSources(ctx),
  );
  if (result.status === "ok") {
    await rememberProviderModels(ctx, provider, apiKey, result.models);
  }
  return result;
}

export const saveKey = userAction({
  args: { provider: aiProvider, apiKey: v.string(), model: v.string() },
  handler: async (ctx, args): Promise<SaveKeyResult> => {
    const apiKey = args.apiKey.trim();
    const model = args.model.trim();
    if (!apiKey || !model) return { error: "Enter a key and pick a model." };
    const { provider } = args;
    const sources = catalogSources(ctx);
    let models: ModelInfo[] | undefined;

    if (isKeyedProvider(provider)) {
      const result = await keyedProviderModelsWith(provider, apiKey, sources);
      const error = keyedProviderError(provider, result, model);
      if (error) return { error };
      if (result.status === "ok") models = result.models;
    } else {
      const invalidKey = await openRouterKeyError(apiKey);
      if (invalidKey) return { error: invalidKey };
      const invalidModel = await openRouterModelError(model, () =>
        sources.openRouterModels(),
      );
      if (invalidModel) return { error: invalidModel };
    }

    const apiKeyEnc = await sealApiKey(ctx.userId, provider, apiKey);
    await ctx.runMutation(internal.aiCredentials.save, {
      provider,
      apiKeyEnc,
      model,
    });
    if (models && isKeyedProvider(provider)) {
      await rememberProviderModels(ctx, provider, apiKey, models);
      return { models };
    }
    return {};
  },
});

export const listProviderModels = userAction({
  args: { provider: keyedProvider },
  handler: async (ctx, { provider }): Promise<ProviderModelsResult> => {
    const apiKeyEnc: string | null = await ctx.runQuery(
      internal.aiCredentials.providerKey,
      { provider },
    );
    if (apiKeyEnc === null) return { status: "error" };
    const apiKey = await openApiKey(ctx.userId, provider, apiKeyEnc);
    if (!apiKey) return { status: "error" };
    return await cachedProviderModels(ctx, provider, apiKey);
  },
});

export const listModelsWithKey = userAction({
  args: { provider: keyedProvider, apiKey: v.string() },
  handler: async (ctx, args): Promise<KeyedModelsResult> => {
    const apiKey = args.apiKey.trim();
    if (!apiKey) {
      return {
        error: `Enter your ${PROVIDER_LABEL[args.provider]} API key first.`,
      };
    }
    const result = await keyedProviderModelsWith(
      args.provider,
      apiKey,
      catalogSources(ctx),
    );
    const error = keyedListError(args.provider, result);
    if (error) return { error };
    return { models: result.status === "ok" ? result.models : [] };
  },
});

export const openRouterModels = userAction({
  args: {},
  handler: async (ctx): Promise<ModelInfo[] | null> => {
    try {
      return await catalogSources(ctx).openRouterModels();
    } catch {
      return null;
    }
  },
});

export const updateModel = userAction({
  args: { provider: aiProvider, model: v.string() },
  handler: async (ctx, args): Promise<AiActionResult> => {
    const model = args.model.trim();
    if (!model) return { error: "Pick a model from the list." };
    const { provider } = args;
    const apiKeyEnc: string | null = await ctx.runQuery(
      internal.aiCredentials.providerKey,
      { provider },
    );
    if (apiKeyEnc === null) {
      return { error: "Save a key for that provider first." };
    }

    if (isKeyedProvider(provider)) {
      const apiKey = await openApiKey(ctx.userId, provider, apiKeyEnc);
      if (!apiKey) return { error: UNREADABLE_KEY_ERROR };
      const result = await cachedProviderModels(ctx, provider, apiKey);
      const error = keyedProviderError(provider, result, model);
      if (error) return { error };
    } else {
      const invalidModel = await openRouterModelError(model, () =>
        catalogSources(ctx).openRouterModels(),
      );
      if (invalidModel) return { error: invalidModel };
    }

    const updated: boolean = await ctx.runMutation(
      internal.aiCredentials.updateModel,
      { provider, model },
    );
    return updated ? {} : { error: "Save a key for that provider first." };
  },
});

export const structuredSupport = userAction({
  args: {},
  handler: async (ctx): Promise<StructuredSupport> => {
    const ref = await loadModelRef(ctx, ctx.userId);
    if (!ref) return { status: "none" };
    const { provider, model } = ref;
    try {
      const routing = await structuredRoutingWith(ref, catalogSources(ctx));
      return {
        status: routing === null ? "unsupported" : "ok",
        provider,
        model,
      };
    } catch {
      return { status: "unknown", provider, model };
    }
  },
});
