import { vOnSaveMessagesArgs } from "@convex-dev/agent";
import { v } from "convex/values";
import { combinedReceipts, learnedFacts } from "@/lib/ai/coachReceipts";
import { providerErrorReply, unloggedNotice } from "@/lib/ai/coachReplyText";
import { offCatalogWarning } from "@/lib/ai/coachSideCalls";
import {
  finalAnswerText,
  turnWrites,
  type StoredMessage,
} from "@/lib/ai/coachTurnParts";
import { MEAL_WRITE_TOOLS } from "@/lib/constants";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  coachMutation,
  internalSystemAction,
  internalSystemMutation,
  internalSystemQuery,
} from "../functions";
import { aiEventKind } from "../model/aiEvents";
import { aiCallTelemetry, flushAiTelemetry } from "../model/aiTelemetry";
import { coachToday } from "../model/coachContext";
import {
  messageById,
  messagesAtOrder,
  recentMessages,
  turnOfMessage,
} from "../model/coachMessages";
import { dayData } from "../model/dayData";
import { assertTextSize } from "../model/jsonSize";
import { loadModelRef } from "../model/modelRef";
import { promptTurn } from "../model/coachSend";
import { getProfile } from "../model/profiles";

const PUSH_BODY_MAX = 200;

const EARLIER_USER_MESSAGES = 12;

function questionOf(turn: Doc<"coachTurns">, text: string | undefined) {
  return turn.hiddenPrompt ? undefined : text?.trim() || undefined;
}

export interface PromptTurn {
  turnId: Id<"coachTurns">;
  userId: Id<"users">;
  runId: string;
  limited: boolean;
  analyticsConsent: boolean;
  question: string | undefined;
  earlier: string[];
  today: string;
  chatLanguage: string | null;
}

export const forPrompt = internalSystemQuery({
  args: { threadId: v.string(), promptMessageId: v.string() },
  handler: async (
    ctx,
    { threadId, promptMessageId },
  ): Promise<PromptTurn | null> => {
    const turn = await turnOfMessage(ctx, threadId, promptMessageId);
    if (!turn?.runId || turn.order === undefined) return null;
    const prompt = await messageById(ctx, threadId, turn.runId);
    const earlier = (
      await recentMessages(ctx, threadId, EARLIER_USER_MESSAGES * 3)
    )
      .filter(
        (message) =>
          message.message?.role === "user" &&
          message.order < (turn.order ?? 0) &&
          message.text,
      )
      .map((message) => message.text ?? "")
      .slice(-EARLIER_USER_MESSAGES);
    const profile = await getProfile(ctx, turn.userId);
    return {
      turnId: turn._id,
      userId: turn.userId,
      runId: turn.runId,
      limited: turn.limited === true,
      analyticsConsent: turn.analyticsConsent,
      question: questionOf(turn, prompt?.text),
      earlier,
      today: coachToday(profile),
      chatLanguage: profile?.chatLanguage ?? null,
    };
  },
});

export const markRuleBased = internalSystemMutation({
  args: { turnId: v.id("coachTurns") },
  handler: async (ctx, { turnId }) => {
    await ctx.db.patch("coachTurns", turnId, { ruleBased: true });
  },
});

export const logEvent = coachMutation({
  args: {
    kind: aiEventKind,
    provider: v.optional(v.string()),
    model: v.optional(v.string()),
    detail: v.optional(v.string()),
  },
  handler: async (ctx, { kind, provider, model, detail }) => {
    await ctx.db.insert("aiEvents", {
      userId: ctx.user._id,
      createdAt: Date.now(),
      kind,
      provider,
      model,
      detail:
        detail === undefined ? undefined : assertTextSize("AI event", detail),
    });
  },
});

export const onSave = internalSystemMutation({
  args: vOnSaveMessagesArgs,
  handler: async (ctx, { threadId, ended }) => {
    if (!ended) return;
    const turn = await turnOfMessage(ctx, threadId, ended.promptMessageId);
    if (!turn) return;
    await ctx.db.patch("coachTurns", turn._id, {
      endedAt: Date.now(),
      outcome: ended.outcome,
    });
    if (ended.outcome === "deleted") return;
    await ctx.scheduler.runAfter(0, internal.coach.turns.finish, {
      turnId: turn._id,
      reason: ended.reason,
    });
  },
});

export const finishData = internalSystemQuery({
  args: { turnId: v.id("coachTurns") },
  handler: async (ctx, { turnId }) => {
    const turn = await ctx.db.get("coachTurns", turnId);
    if (!turn?.runId || turn.order === undefined) return null;
    const messages = await messagesAtOrder(ctx, turn.threadId, turn.order);
    const prompt = messages.find((message) => message._id === turn.runId);
    return {
      turn,
      question: questionOf(turn, prompt?.text),
      messages: messages.map((message): StoredMessage => ({
        message: message.message,
      })),
    };
  },
});

export const daySummary = internalSystemQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const today = coachToday(await getProfile(ctx, userId));
    return (await dayData(ctx, userId, today)).summary;
  },
});

export const record = internalSystemMutation({
  args: {
    turnId: v.id("coachTurns"),
    receipts: v.optional(v.string()),
    learned: v.optional(v.array(v.string())),
    notice: v.optional(v.string()),
    warning: v.optional(v.string()),
    daySummary: v.optional(v.string()),
    failure: v.optional(v.string()),
  },
  handler: async (ctx, { turnId, ...fields }) => {
    const turn = await ctx.db.get("coachTurns", turnId);
    if (turn) await ctx.db.patch("coachTurns", turnId, fields);
  },
});

export const finish = internalSystemAction({
  args: { turnId: v.id("coachTurns"), reason: v.string() },
  handler: async (ctx, { turnId, reason }) => {
    const data = await ctx.runQuery(internal.coach.turns.finishData, {
      turnId,
    });
    if (!data) return;
    const { turn, question, messages } = data;
    const writes = turnWrites(messages);
    const receipts = combinedReceipts(writes.outputs, writes.memory);
    const learned = learnedFacts(writes.memory);
    const answer = finalAnswerText(messages);
    const wrote =
      writes.attempted ||
      writes.memory.length > 0 ||
      writes.outputs.some((output) => output.logged);
    const notice =
      turn.ruleBased || turn.outcome !== "answered"
        ? ""
        : unloggedNotice(question, answer, wrote);
    const ref = turn.ruleBased ? null : await loadModelRef(ctx, turn.userId);
    let warning = "";
    if (ref && turn.outcome === "answered" && writes.searchedCatalog) {
      const terms = await ctx.runQuery(internal.coach.reads.catalogTerms, {
        userId: turn.userId,
      });
      warning = await offCatalogWarning(
        ref,
        terms,
        answer,
        true,
        aiCallTelemetry(
          turn.analyticsConsent ? turn.userId : undefined,
          "coach-off-catalog",
        ),
      );
      await flushAiTelemetry();
    }
    const failure =
      turn.outcome === "failed" && ref
        ? providerErrorReply(ref.provider, { message: reason })
        : undefined;
    const mealLogged = writes.outputs.some(
      (output) => output.logged && MEAL_WRITE_TOOLS.has(output.toolName),
    );
    const summary = mealLogged
      ? await ctx.runQuery(internal.coach.turns.daySummary, {
          userId: turn.userId,
        })
      : null;
    await ctx.runMutation(internal.coach.turns.record, {
      turnId,
      receipts: receipts || undefined,
      learned: learned.length ? learned : undefined,
      notice: notice || undefined,
      warning: warning || undefined,
      daySummary: summary ? JSON.stringify(summary) : undefined,
      failure,
    });
    if (!turn.ruleBased && turn.outcome === "answered" && answer.trim()) {
      await ctx.scheduler.runAfter(0, internal.push.sendToUser, {
        userId: turn.userId,
        title: "Coach",
        body: answer.slice(0, PUSH_BODY_MAX),
      });
    }
    if (notice && ref) {
      await ctx.runMutation(internal.coach.turns.logEvent, {
        userId: turn.userId,
        kind: "write_claimed_not_run",
        provider: ref.provider,
        model: ref.model,
        detail: question?.slice(0, 200),
      });
    }
    if (ref && turn.outcome === "failed") {
      await ctx.runMutation(internal.coach.turns.logEvent, {
        userId: turn.userId,
        kind: "provider_error",
        provider: ref.provider,
        model: ref.model,
        detail: reason.slice(0, 300),
      });
    }
  },
});

export const startSummary = internalSystemMutation({
  args: { turnId: v.id("coachTurns"), question: v.string() },
  handler: async (ctx, { turnId, question }) => {
    const turn = await ctx.db.get("coachTurns", turnId);
    if (!turn || turn.runId || turn.endedAt !== undefined) return;
    await promptTurn(ctx, turnId, question);
  },
});
