import {
  customCtx,
  customMutation,
  customQuery,
} from "convex-helpers/server/customFunctions";
import { v } from "convex/values";
import {
  internalAction as rawInternalAction,
  internalMutation as rawInternalMutation,
  internalQuery as rawInternalQuery,
  mutation as rawMutation,
  query as rawQuery,
} from "./_generated/server";
import { withHistory } from "./model/history";
import { getCurrentUser, upsertCurrentUser } from "./model/users";

export const userQuery = customQuery(
  rawQuery,
  customCtx(async (ctx) => ({ user: await getCurrentUser(ctx) })),
);

export const userMutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => withHistory(ctx, await upsertCurrentUser(ctx))),
);

export const signInMutation = customMutation(rawMutation, {
  args: { analyticsConsent: v.boolean() },
  input: async (ctx, { analyticsConsent }) => ({
    ctx: withHistory(ctx, await upsertCurrentUser(ctx, { analyticsConsent })),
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
