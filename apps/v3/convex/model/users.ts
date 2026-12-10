import { ConvexError } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { seedNewUser } from "./profiles";

async function requireIdentity(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Sign in required");
  return identity;
}

async function findUserByToken(ctx: QueryCtx, tokenIdentifier: string) {
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
}

export async function getCurrentUser(ctx: QueryCtx): Promise<Doc<"users">> {
  const identity = await requireIdentity(ctx);
  const user = await findUserByToken(ctx, identity.tokenIdentifier);
  if (!user) throw new ConvexError("Account not set up yet");
  return user;
}

export async function requireUserById(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Doc<"users">> {
  const user = await ctx.db.get("users", userId);
  if (!user) throw new ConvexError("Account not set up yet");
  return user;
}

export const MCP_NO_ACCOUNT =
  "No Fit Coach account for this sign-in yet; open the app and sign in once.";
export const MCP_SEVERAL_ACCOUNTS =
  "More than one Fit Coach account matches this sign-in.";

export async function requireUserByClerkId(
  ctx: QueryCtx,
  clerkId: string,
): Promise<Doc<"users">> {
  const users = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", clerkId))
    .take(2);
  if (users.length > 1) throw new ConvexError(MCP_SEVERAL_ACCOUNTS);
  const [user] = users;
  if (!user) throw new ConvexError(MCP_NO_ACCOUNT);
  return user;
}

export async function upsertCurrentUser(
  ctx: MutationCtx,
  { analyticsConsent }: { analyticsConsent?: boolean } = {},
): Promise<Doc<"users">> {
  const identity = await requireIdentity(ctx);
  const email = identity.email ?? "";
  const name = identity.name ?? email;
  const existing = await findUserByToken(ctx, identity.tokenIdentifier);
  if (!existing) {
    const userId = await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      clerkId: identity.subject,
      email,
      name,
      createdAt: Date.now(),
      analyticsConsent: analyticsConsent ?? false,
    });
    const created = await ctx.db.get(userId);
    if (!created) throw new ConvexError("User insert failed");
    await seedNewUser(ctx, userId);
    await ctx.scheduler.runAfter(0, internal.analytics.capture, {
      event: "signed_up",
      distinctId: analyticsConsent ? identity.subject : null,
    });
    return created;
  }
  const consent = analyticsConsent ?? existing.analyticsConsent;
  if (
    existing.email !== email ||
    existing.name !== name ||
    existing.analyticsConsent !== consent
  ) {
    await ctx.db.patch(existing._id, {
      email,
      name,
      analyticsConsent: consent,
    });
    return { ...existing, email, name, analyticsConsent: consent };
  }
  return existing;
}

export function toOwnUser(user: Doc<"users">) {
  return {
    _id: user._id,
    clerkId: user.clerkId,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}
