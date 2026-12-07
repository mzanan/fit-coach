import { v } from "convex/values";
import { logicalDayOf } from "@/lib/dates";
import { upcomingReminders } from "@/lib/reminderSchedule";
import { dayString } from "@/lib/validation";
import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userQuery } from "./functions";
import { latestMeasurement, recentScanDocs } from "./model/body";
import { parseInput } from "./model/validate";
import { dayConfigOf, getProfile } from "./model/profiles";
import { liveOnly } from "./model/tombstones";

export async function upcomingRemindersOf(
  ctx: QueryCtx,
  userId: Id<"users">,
  args: { today: string },
) {
  const today = parseInput(dayString, args.today);
  const [profile, rules, lastPhoto, lastWaist, scans] = await Promise.all([
    getProfile(ctx, userId),
    ctx.db
      .query("userRules")
      .withIndex("by_user_active_key", (q) =>
        q.eq("userId", userId).eq("active", true),
      )
      .collect(),
    latestMeasurement(ctx, userId, "photo"),
    latestMeasurement(ctx, userId, "waist"),
    recentScanDocs(ctx, userId, 1),
  ]);
  const lastScan = scans[0];
  return upcomingReminders({
    rules: liveOnly(rules).map((rule) => ({
      key: rule.key,
      value: rule.value,
    })),
    lastPhotoDay: lastPhoto?.logicalDay ?? null,
    lastWaistDay: lastWaist?.logicalDay ?? null,
    lastScanDay: lastScan
      ? logicalDayOf(new Date(lastScan.takenAt), dayConfigOf(profile))
      : null,
    today,
  });
}

export const upcoming = userQuery({
  args: { today: v.string() },
  handler: async (ctx, args) => upcomingRemindersOf(ctx, ctx.user._id, args),
});
