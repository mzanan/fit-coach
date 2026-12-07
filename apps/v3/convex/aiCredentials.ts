import { ConvexError, v } from "convex/values";
import {
  AI_PROVIDERS,
  isAiProvider,
  isReasoningEffort,
  REASONING_EFFORTS,
  type AiProvider,
  type ReasoningEffort,
} from "@/lib/ai/options";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./functions";
import { getProfile, requireProfile } from "./model/profiles";
import { assertTextSize } from "./model/jsonSize";
import type { UserMutationCtx } from "./model/writeContext";

const aiProvider = v.union(
  ...AI_PROVIDERS.map((provider) => v.literal(provider)),
);
const reasoningEffort = v.union(
  ...REASONING_EFFORTS.map((effort) => v.literal(effort)),
);

export interface AiCredentialView {
  provider: AiProvider;
  model: string;
  reasoningEffort: ReasoningEffort;
}

export interface AiSetupView {
  active: AiCredentialView | null;
  saved: AiCredentialView[];
}

export interface ActiveKeyView extends AiCredentialView {
  apiKeyEnc: string;
}

async function credentialRows(
  ctx: QueryCtx,
  userId: Id<"users">,
  provider?: AiProvider,
): Promise<Doc<"aiCredentials">[]> {
  return await ctx.db
    .query("aiCredentials")
    .withIndex("by_user_provider", (q) =>
      provider === undefined
        ? q.eq("userId", userId)
        : q.eq("userId", userId).eq("provider", provider),
    )
    .collect();
}

function credentialView(row: Doc<"aiCredentials">): AiCredentialView | null {
  if (!isAiProvider(row.provider)) return null;
  return {
    provider: row.provider,
    model: row.model,
    reasoningEffort: isReasoningEffort(row.reasoningEffort)
      ? row.reasoningEffort
      : "low",
  };
}

async function aiSetup(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<AiSetupView> {
  const [profile, rows] = await Promise.all([
    getProfile(ctx, userId),
    credentialRows(ctx, userId),
  ]);
  const saved = rows
    .flatMap((row) => {
      const view = credentialView(row);
      return view ? [view] : [];
    })
    .sort((a, b) => a.provider.localeCompare(b.provider));
  const activeProvider = profile?.aiProvider;
  const active =
    saved.find((credential) => credential.provider === activeProvider) ??
    saved[0] ??
    null;
  return { active, saved };
}

async function setActive(
  ctx: UserMutationCtx,
  provider: AiProvider | undefined,
) {
  const profile = await requireProfile(ctx, ctx.user._id);
  await ctx.db.patch("profiles", profile._id, {
    aiProvider: provider,
    updatedAt: Date.now(),
  });
}

export const setup = userQuery({
  args: {},
  handler: async (ctx): Promise<AiSetupView> => aiSetup(ctx, ctx.user._id),
});

export const activeKey = userQuery({
  args: {},
  handler: async (ctx): Promise<ActiveKeyView | null> => {
    const { active } = await aiSetup(ctx, ctx.user._id);
    if (!active) return null;
    const [row] = await credentialRows(ctx, ctx.user._id, active.provider);
    return row ? { ...active, apiKeyEnc: row.apiKeyEnc } : null;
  },
});

export const providerKey = userQuery({
  args: { provider: aiProvider },
  handler: async (ctx, { provider }): Promise<string | null> => {
    const [row] = await credentialRows(ctx, ctx.user._id, provider);
    return row?.apiKeyEnc ?? null;
  },
});

export const save = userMutation({
  args: { provider: aiProvider, apiKeyEnc: v.string(), model: v.string() },
  handler: async (ctx, { provider, apiKeyEnc, model }) => {
    if (!apiKeyEnc || !model)
      throw new ConvexError("Key and model are required");
    assertTextSize("Encrypted key", apiKeyEnc);
    await setActive(ctx, provider);
    const now = Date.now();
    const [existing, ...duplicates] = await credentialRows(
      ctx,
      ctx.user._id,
      provider,
    );
    for (const duplicate of duplicates) {
      await ctx.db.delete("aiCredentials", duplicate._id);
    }
    if (existing) {
      await ctx.db.patch("aiCredentials", existing._id, {
        apiKeyEnc,
        model,
        updatedAt: now,
      });
      return;
    }
    await ctx.db.insert("aiCredentials", {
      userId: ctx.user._id,
      provider,
      apiKeyEnc,
      model,
      reasoningEffort: "low",
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const activate = userMutation({
  args: { provider: aiProvider },
  handler: async (ctx, { provider }): Promise<boolean> => {
    const [row] = await credentialRows(ctx, ctx.user._id, provider);
    if (!row) return false;
    await setActive(ctx, provider);
    return true;
  },
});

export const updateModel = userMutation({
  args: { provider: aiProvider, model: v.string() },
  handler: async (ctx, { provider, model }) => {
    if (!model) throw new ConvexError("Model is required");
    for (const row of await credentialRows(ctx, ctx.user._id, provider)) {
      await ctx.db.patch("aiCredentials", row._id, {
        model,
        updatedAt: Date.now(),
      });
    }
  },
});

export const updateReasoningEffort = userMutation({
  args: { provider: aiProvider, effort: reasoningEffort },
  handler: async (ctx, { provider, effort }) => {
    for (const row of await credentialRows(ctx, ctx.user._id, provider)) {
      await ctx.db.patch("aiCredentials", row._id, {
        reasoningEffort: effort,
        updatedAt: Date.now(),
      });
    }
  },
});

export const remove = userMutation({
  args: { provider: aiProvider },
  handler: async (ctx, { provider }) => {
    const profile = await getProfile(ctx, ctx.user._id);
    const wasActive = profile?.aiProvider === provider;
    for (const row of await credentialRows(ctx, ctx.user._id, provider)) {
      await ctx.db.delete("aiCredentials", row._id);
    }
    if (!wasActive) return;
    const { saved } = await aiSetup(ctx, ctx.user._id);
    await setActive(ctx, saved[0]?.provider);
  },
});
