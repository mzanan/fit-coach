"use node";

import { v } from "convex/values";
import webPush from "web-push";
import { internal } from "./_generated/api";
import { internalSystemAction } from "./functions";

const GONE_STATUSES = new Set([404, 410]);

function vapid(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

function statusOf(error: unknown): number | undefined {
  return error instanceof Error && "statusCode" in error
    ? (error as Error & { statusCode?: number }).statusCode
    : undefined;
}

export const sendToUser = internalSystemAction({
  args: { userId: v.id("users"), title: v.string(), body: v.string() },
  handler: async (ctx, { userId, title, body }) => {
    const keys = vapid();
    if (!keys) return { sent: 0 };
    const subscriptions = await ctx.runQuery(
      internal.pushSubscriptions.forUser,
      { userId },
    );
    const payload = JSON.stringify({ title, body });
    let sent = 0;
    for (const sub of subscriptions) {
      try {
        await webPush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload,
          { vapidDetails: keys },
        );
        sent += 1;
      } catch (error) {
        if (GONE_STATUSES.has(statusOf(error) ?? 0)) {
          await ctx.runMutation(internal.pushSubscriptions.dropEndpoint, {
            userId,
            endpoint: sub.endpoint,
          });
          continue;
        }
        console.error(
          "push: sendNotification failed",
          error instanceof Error ? error.message : error,
        );
      }
    }
    return { sent };
  },
});
