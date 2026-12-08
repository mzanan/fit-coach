import {
  abortStream,
  listUIMessages,
  syncStreams,
  vStreamArgs,
} from "@convex-dev/agent";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { askOf } from "@/lib/ai/coachReplyText";
import {
  COACH_RECOVER_BATCH,
  COACH_TURN_RECOVER_MS,
  COACH_TURN_STALE_MS,
} from "@/lib/ai/limits";
import { SUMMARY_FALLBACK_ASK } from "@/lib/ai/coachSideCalls";
import { closeDayInput, setTargetsInput } from "@/lib/ai/coachToolSpecs";
import type { CoachLiveView } from "@/lib/coachLive";
import type { CoachApprovalView, CoachTurnView } from "@/lib/coachTurnView";
import { CLOSE_DAY_TOOL, SET_TARGETS_TOOL } from "@/lib/constants";
import { daysSinceMonday } from "@/lib/dates";
import { UNDO_FAILURES, UNDONE_NOTE } from "@/lib/undoText";
import { components, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internalSystemMutation, userMutation, userQuery } from "../functions";
import { coachAgent } from "../model/coachAgent";
import { coachToday } from "../model/coachContext";
import { latestTurns, messagesAtOrder } from "../model/coachMessages";
import {
  assertCanSend,
  insertTurn,
  latestThreadTurn,
  OPEN_TURN_LOOKBACK,
  openTurn,
  pendingApprovals,
  promptTurn,
  turnLimitReached,
} from "../model/coachSend";
import {
  currentThreadId,
  deleteUserThreads,
  ensureThreadId,
} from "../model/coachThreads";
import { findDay } from "../model/days";
import { getProfile } from "../model/profiles";
import {
  clearReplyQueues,
  replyQueueOf,
  endDeadQueueJobs,
} from "../model/replyQueue";
import type { UndoResult } from "../model/undo";
import { undoCoachRun } from "../undo";

const TURN_VIEW_LIMIT = 200;
const QUESTION_MAX_CHARS = 8000;
const STOP_REASON = "Stopped by the user";

async function ownThread(
  ctx: QueryCtx,
  userId: Id<"users">,
  threadId: string,
): Promise<void> {
  const thread = await ctx.runQuery(components.agent.threads.getThread, {
    threadId,
  });
  if (!thread || thread.userId !== userId) {
    throw new ConvexError("Conversation not found");
  }
}

async function stopTurn(
  ctx: MutationCtx,
  turn: Doc<"coachTurns">,
  outcome = "stopped",
) {
  if (turn.order !== undefined) {
    await abortStream(ctx, components.agent, {
      threadId: turn.threadId,
      order: turn.order,
      reason: STOP_REASON,
    });
  }
  if (turn.endedAt === undefined) {
    await ctx.db.patch("coachTurns", turn._id, {
      endedAt: Date.now(),
      outcome,
    });
  }
  await replyQueueOf(turn).stop(ctx, turn);
}

export const thread = userQuery({
  args: {},
  handler: async (ctx): Promise<string | null> =>
    currentThreadId(ctx, ctx.user._id),
});

export const busy = userQuery({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    const open = await openTurn(ctx, ctx.user._id);
    if (!open) return false;
    return (await pendingApprovals(ctx, open.threadId)).length === 0;
  },
});

export const status = userQuery({
  args: {},
  handler: async (ctx) => {
    const profile = await getProfile(ctx, ctx.user._id);
    return {
      weekDays: daysSinceMonday(coachToday(profile)) + 1,
      diningMode: profile?.diningMode ?? null,
    };
  },
});

export const messages = userQuery({
  args: {
    threadId: v.string(),
    paginationOpts: paginationOptsValidator,
    streamArgs: vStreamArgs,
  },
  handler: async (ctx, { threadId, paginationOpts, streamArgs }) => {
    await ownThread(ctx, ctx.user._id, threadId);
    const paginated = await listUIMessages(ctx, components.agent, {
      threadId,
      paginationOpts,
    });
    const streams = await syncStreams(ctx, components.agent, {
      threadId,
      streamArgs,
    });
    return { ...paginated, streams };
  },
});

export const live = userQuery({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }): Promise<CoachLiveView[]> => {
    await ownThread(ctx, ctx.user._id, threadId);
    const rows = await ctx.db
      .query("coachLive")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .collect();
    const views: CoachLiveView[] = [];
    for (const row of rows) {
      if (row.userId !== ctx.user._id) continue;
      const turn = await ctx.db.get("coachTurns", row.turnId);
      if (turn?.order === undefined) continue;
      views.push({ id: row._id, order: turn.order, text: row.text });
    }
    return views;
  },
});

function parsedSummary(raw: string | undefined) {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as CoachTurnView["daySummary"];
  } catch {
    return undefined;
  }
}

export const turns = userQuery({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }): Promise<CoachTurnView[]> => {
    await ownThread(ctx, ctx.user._id, threadId);
    const rows = await ctx.db
      .query("coachTurns")
      .withIndex("by_thread_order", (q) => q.eq("threadId", threadId))
      .order("desc")
      .take(TURN_VIEW_LIMIT);
    return rows.flatMap((turn) =>
      turn.order === undefined || !turn.runId
        ? []
        : [
            {
              runId: turn.runId,
              order: turn.order,
              ended: turn.endedAt !== undefined,
              outcome: turn.outcome ?? null,
              hiddenPrompt: turn.hiddenPrompt === true,
              ruleBased: turn.ruleBased === true,
              receipts: turn.receipts ?? "",
              notice: turn.notice ?? "",
              warning: turn.warning ?? "",
              failure: turn.failure ?? null,
              learned: turn.learned ?? [],
              daySummary: parsedSummary(turn.daySummary),
              undone: turn.undoneAt !== undefined,
            },
          ],
    );
  },
});

export const approval = userQuery({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }): Promise<CoachApprovalView | null> => {
    await ownThread(ctx, ctx.user._id, threadId);
    const calls = await pendingApprovals(ctx, threadId);
    if (!calls.length) return null;
    const today = coachToday(await getProfile(ctx, ctx.user._id));
    const dayRow = await findDay(ctx.db, ctx.user._id, today);
    const previews = calls.flatMap((call): CoachApprovalView["previews"] => {
      if (call.toolName === CLOSE_DAY_TOOL) {
        const parsed = closeDayInput.safeParse(call.input);
        if (!parsed.success) return [];
        return [
          {
            toolName: CLOSE_DAY_TOOL,
            day: today,
            steps: parsed.data.steps,
            notes: parsed.data.notes || dayRow?.notes || null,
            previousSteps: dayRow?.steps ?? null,
            toolCallId: call.toolCallId,
          },
        ];
      }
      if (call.toolName === SET_TARGETS_TOOL) {
        const parsed = setTargetsInput.safeParse(call.input);
        if (!parsed.success) return [];
        return [
          {
            toolName: SET_TARGETS_TOOL,
            ...parsed.data,
            toolCallId: call.toolCallId,
          },
        ];
      }
      return [];
    });
    return {
      approvalIds: calls.map((call) => call.approvalId),
      previews,
    };
  },
});

export const send = userMutation({
  args: {
    question: v.optional(v.string()),
    summary: v.optional(v.boolean()),
    analyticsConsent: v.boolean(),
  },
  handler: async (ctx, { question, summary, analyticsConsent }) => {
    const userId = ctx.user._id;
    const asked = question?.trim() ?? "";
    if (asked.length > QUESTION_MAX_CHARS) {
      throw new ConvexError(
        "That message is too long. Shorten it and ask again.",
      );
    }
    await assertCanSend(ctx, userId, await currentThreadId(ctx, userId));
    const limited = await turnLimitReached(ctx, userId);
    if (limited) {
      await ctx.db.insert("aiEvents", {
        userId,
        createdAt: Date.now(),
        kind: "turn_limit_hit",
      });
    }
    const threadId = await ensureThreadId(ctx, userId);
    if (summary && !limited) {
      const turnId = await insertTurn(ctx, userId, threadId, {
        summary: true,
        analyticsConsent,
      });
      await ctx.scheduler.runAfter(0, internal.coach.respond.askSummary, {
        turnId,
        userId,
      });
      return { turnId };
    }
    const turnId = await insertTurn(ctx, userId, threadId, {
      summary: summary === true || undefined,
      hiddenPrompt: !summary && !asked ? true : undefined,
      limited: limited || undefined,
      analyticsConsent,
    });
    await promptTurn(
      ctx,
      turnId,
      summary ? SUMMARY_FALLBACK_ASK : asked || askOf(),
    );
    return { turnId };
  },
});

export const decide = userMutation({
  args: { approved: v.boolean() },
  handler: async (ctx, { approved }) => {
    const threadId = await currentThreadId(ctx, ctx.user._id);
    const calls = threadId ? await pendingApprovals(ctx, threadId) : [];
    const turn = threadId ? await latestThreadTurn(ctx, threadId) : null;
    if (!turn || !calls.length) {
      throw new ConvexError("Nothing is waiting for a decision");
    }
    await replyQueueOf(turn).continueAfterApproval(
      ctx,
      turn,
      calls.map((call) => ({ approvalId: call.approvalId, approved })),
    );
  },
});

export const stop = userMutation({
  args: {},
  handler: async (ctx) => {
    const unended = (
      await latestTurns(ctx, ctx.user._id, OPEN_TURN_LOOKBACK)
    ).find((turn) => turn.endedAt === undefined);
    if (unended) await stopTurn(ctx, unended);
  },
});

export const recoverStuck = internalSystemMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const stuck = await ctx.db
      .query("coachTurns")
      .withIndex("by_ended_started", (q) =>
        q
          .eq("endedAt", undefined)
          .gt("startedAt", now - COACH_TURN_STALE_MS)
          .lt("startedAt", now - COACH_TURN_RECOVER_MS),
      )
      .take(COACH_RECOVER_BATCH);
    for (const turn of stuck) {
      if ((await pendingApprovals(ctx, turn.threadId)).length) continue;
      const running =
        turn.runId !== undefined &&
        (await replyQueueOf(turn).recover(ctx, turn));
      if (!running) await stopTurn(ctx, turn, "failed");
    }
    for (const turn of await endDeadQueueJobs(ctx, now)) {
      const current = await ctx.db.get("coachTurns", turn._id);
      if (!current || current.endedAt !== undefined) continue;
      if ((await pendingApprovals(ctx, current.threadId)).length) continue;
      if (await replyQueueOf(current).recover(ctx, current)) continue;
      await stopTurn(ctx, current, "failed");
    }
  },
});

export const retry = userMutation({
  args: {},
  handler: async (ctx): Promise<boolean> => {
    const [latest] = await latestTurns(ctx, ctx.user._id, 1);
    if (!latest?.runId || latest.outcome !== "failed") return false;
    await ctx.db.patch("coachTurns", latest._id, {
      endedAt: undefined,
      outcome: undefined,
      failure: undefined,
    });
    const running = await replyQueueOf(latest).retry(ctx, latest);
    if (!running) {
      await ctx.db.patch("coachTurns", latest._id, {
        endedAt: Date.now(),
        outcome: "failed",
      });
    }
    return running;
  },
});

export const clear = userMutation({
  args: {},
  handler: async (ctx) => {
    const userId = ctx.user._id;
    const open = await openTurn(ctx, userId);
    if (open) await stopTurn(ctx, open);
    await deleteUserThreads(ctx, userId);
    await clearReplyQueues(ctx, userId);
    for (const turn of await ctx.db
      .query("coachTurns")
      .withIndex("by_user_started", (q) => q.eq("userId", userId))
      .collect()) {
      await ctx.db.delete("coachTurns", turn._id);
    }
  },
});

function withUndoneNote(content: unknown): unknown {
  if (typeof content === "string") return `${content}\n\n${UNDONE_NOTE}`;
  if (Array.isArray(content)) {
    return [...content, { type: "text", text: `\n\n${UNDONE_NOTE}` }];
  }
  return content;
}

export const undoTurn = userMutation({
  args: { runId: v.string() },
  handler: async (ctx, { runId }): Promise<{ error?: string }> => {
    const turn = await ctx.db
      .query("coachTurns")
      .withIndex("by_user_run", (q) =>
        q.eq("userId", ctx.user._id).eq("runId", runId),
      )
      .unique();
    if (!turn || turn.order === undefined) {
      return { error: UNDO_FAILURES.nothing };
    }
    if (turn.undoneAt !== undefined) return { error: UNDO_FAILURES.done };
    const result = (await undoCoachRun(ctx, runId)) as UndoResult | null;
    if (!result || typeof result !== "object" || !("ok" in result)) {
      return { error: UNDO_FAILURES.done };
    }
    if (!result.ok) return { error: UNDO_FAILURES[result.reason] };
    await ctx.db.patch("coachTurns", turn._id, { undoneAt: Date.now() });
    const answer = (await messagesAtOrder(ctx, turn.threadId, turn.order))
      .filter((message) => message.message?.role === "assistant")
      .at(-1);
    if (answer?.message) {
      await coachAgent.updateMessage(ctx, {
        messageId: answer._id,
        patch: {
          message: {
            ...answer.message,
            content: withUndoneNote(answer.message.content),
          } as typeof answer.message,
          status: "success",
        },
      });
    }
    return {};
  },
});
