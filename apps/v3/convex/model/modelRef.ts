import type { ModelRef } from "@/lib/ai/models";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { openApiKey } from "./aiKeys";

export async function loadModelRef(
  ctx: ActionCtx,
  userId: Id<"users">,
): Promise<ModelRef | null> {
  const active = await ctx.runQuery(internal.aiCredentials.coachActiveKey, {
    userId,
  });
  if (!active) return null;
  const apiKey = await openApiKey(userId, active.provider, active.apiKeyEnc);
  if (!apiKey) return null;
  return {
    provider: active.provider,
    model: active.model,
    reasoningEffort: active.reasoningEffort,
    apiKey,
    userId,
  };
}
