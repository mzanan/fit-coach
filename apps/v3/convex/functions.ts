import {
  customAction,
  customCtx,
  customMutation,
  customQuery,
} from "convex-helpers/server/customFunctions";
import { v, type ObjectType, type PropertyValidators } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action as rawAction,
  internalAction as rawInternalAction,
  internalMutation as rawInternalMutation,
  internalQuery as rawInternalQuery,
  mutation as rawMutation,
  query as rawQuery,
} from "./_generated/server";
import { withHistory } from "./model/history";
import { assertMcpKey, requireMcpUser } from "./model/mcpAuth";
import { assertWorkerKey } from "./model/workerAuth";
import type { UserMutationCtx } from "./model/writeContext";
import {
  getCurrentUser,
  requireUserById,
  upsertCurrentUser,
} from "./model/users";

export const userQuery = customQuery(
  rawQuery,
  customCtx(async (ctx) => ({ user: await getCurrentUser(ctx) })),
);

export const userMutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => withHistory(ctx, await upsertCurrentUser(ctx))),
);

export const signInMutation = customMutation(rawMutation, {
  args: { analyticsConsent: v.boolean(), timezone: v.optional(v.string()) },
  input: async (ctx, { analyticsConsent, timezone }) => ({
    ctx: withHistory(
      ctx,
      await upsertCurrentUser(ctx, { analyticsConsent, timezone }),
    ),
    args: {},
  }),
});

export const internalUserQuery = customQuery(
  rawInternalQuery,
  customCtx(async (ctx) => ({ user: await getCurrentUser(ctx) })),
);

export const internalUserMutation = customMutation(
  rawInternalMutation,
  customCtx(async (ctx) => withHistory(ctx, await getCurrentUser(ctx))),
);

export const internalSystemAction = rawInternalAction;

export const internalSystemMutation = rawInternalMutation;

export const internalSystemQuery = rawInternalQuery;

export const coachQuery = customQuery(rawInternalQuery, {
  args: { userId: v.id("users") },
  input: async (ctx, { userId }) => ({
    ctx: { user: await requireUserById(ctx, userId) },
    args: {},
  }),
});

export const coachMutation = customMutation(rawInternalMutation, {
  args: { userId: v.id("users") },
  input: async (ctx, { userId }) => ({
    ctx: withHistory(ctx, await requireUserById(ctx, userId), "coach"),
    args: {},
  }),
});

export const cronMutation = customMutation(rawInternalMutation, {
  args: { userId: v.id("users") },
  input: async (ctx, { userId }) => ({
    ctx: withHistory(ctx, await requireUserById(ctx, userId), "cron"),
    args: {},
  }),
});

export function userWrite<Args extends PropertyValidators, Result>(definition: {
  args: Args;
  handler: (ctx: UserMutationCtx, args: ObjectType<Args>) => Result;
}) {
  return definition;
}

export const userAction = customAction(
  rawAction,
  customCtx(async (ctx) => {
    const userId: Id<"users"> = await ctx.runQuery(
      internal.aiCredentials.viewerId,
      {},
    );
    return { userId };
  }),
);

const workerKeyArgs = { workerKey: v.string() };

function checkWorker(_ctx: unknown, { workerKey }: { workerKey: string }) {
  assertWorkerKey(workerKey);
  return { ctx: {}, args: {} };
}

export const workerQuery = customQuery(rawQuery, {
  args: workerKeyArgs,
  input: checkWorker,
});

export const workerMutation = customMutation(rawMutation, {
  args: workerKeyArgs,
  input: checkWorker,
});

export const workerAction = customAction(rawAction, {
  args: workerKeyArgs,
  input: checkWorker,
});

const mcpArgs = { mcpKey: v.string(), clerkId: v.string() };

export const mcpQuery = customQuery(rawQuery, {
  args: mcpArgs,
  input: async (ctx, { mcpKey, clerkId }) => {
    assertMcpKey(mcpKey);
    return {
      ctx: { user: await requireMcpUser(ctx, clerkId) },
      args: {},
    };
  },
});

export const mcpMutation = customMutation(rawMutation, {
  args: mcpArgs,
  input: async (ctx, { mcpKey, clerkId }) => {
    assertMcpKey(mcpKey);
    const user = await requireMcpUser(ctx, clerkId);
    return { ctx: withHistory(ctx, user, "mcp"), args: {} };
  },
});
