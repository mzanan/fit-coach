import type { CoachLiveView } from "@/lib/coachLive";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

export async function deleteLiveRows(
  ctx: MutationCtx,
  jobId: Id<"coachJobs">,
): Promise<void> {
  const rows = await ctx.db
    .query("coachLive")
    .withIndex("by_job", (q) => q.eq("jobId", jobId))
    .collect();
  for (const row of rows) await ctx.db.delete("coachLive", row._id);
}

export async function writeLiveText(
  ctx: MutationCtx,
  job: Doc<"coachJobs">,
  text: string,
  now: number,
): Promise<void> {
  const live = await ctx.db
    .query("coachLive")
    .withIndex("by_job", (q) => q.eq("jobId", job._id))
    .first();
  if (live) {
    await ctx.db.patch("coachLive", live._id, { text, updatedAt: now });
    return;
  }
  await ctx.db.insert("coachLive", {
    userId: job.userId,
    jobId: job._id,
    turnId: job.turnId,
    threadId: job.threadId,
    text,
    updatedAt: now,
  });
}

export async function liveViews(
  ctx: QueryCtx,
  userId: Id<"users">,
  threadId: string,
): Promise<CoachLiveView[]> {
  const rows = await ctx.db
    .query("coachLive")
    .withIndex("by_thread", (q) => q.eq("threadId", threadId))
    .collect();
  const views: CoachLiveView[] = [];
  for (const row of rows) {
    if (row.userId !== userId) continue;
    const turn = await ctx.db.get("coachTurns", row.turnId);
    if (turn?.order === undefined) continue;
    views.push({ id: row._id, order: turn.order, text: row.text });
  }
  return views;
}
