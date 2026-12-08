import { fetchContextWithPrompt } from "@convex-dev/agent";
import { v } from "convex/values";
import { coachInstructions } from "@/lib/ai/coachInstructions";
import type { CoachWriteTool } from "@/lib/ai/coachToolSpecs";
import { components, internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import type { ActiveKeyView } from "../aiCredentials";
import {
  internalSystemQuery,
  workerAction,
  workerMutation,
  workerQuery,
} from "../functions";
import {
  COACH_RECENT_MESSAGES,
  coachContextHandler,
} from "../model/coachAgent";
import { planCoachTurn } from "../model/coachPlan";
import { WRITE_MUTATIONS } from "../model/coachTools";
import { assertTextSize } from "../model/jsonSize";
import { fencedJob } from "../model/workerJobs";
import type { PromptTurn } from "./turns";

const jobArgs = { jobId: v.id("coachJobs"), attempt: v.number() };

export const fenced = internalSystemQuery({
  args: jobArgs,
  handler: async (
    ctx,
    { jobId, attempt },
  ): Promise<{ job: Doc<"coachJobs">; turn: Doc<"coachTurns"> } | null> =>
    await fencedJob(ctx, jobId, attempt),
});

export type WorkerPlan =
  | { kind: "cancelled" }
  | { kind: "static"; text: string; steps: number }
  | {
      kind: "model";
      steps: number;
      userId: string;
      today: string;
      allowWrite: boolean;
      instructions: string;
      provider: string;
      model: string;
      reasoningEffort: string;
      routeOnly: string[] | undefined;
      apiKeyEnc: string;
      runId: string;
    };

export const prepare = workerAction({
  args: jobArgs,
  handler: async (ctx, { jobId, attempt }): Promise<WorkerPlan> => {
    const owned = await ctx.runQuery(internal.coach.workerTurn.fenced, {
      jobId,
      attempt,
    });
    const runId = owned?.turn.runId;
    if (!owned || !runId) return { kind: "cancelled" };
    const { job, turn } = owned;
    const steps = job.steps ?? 0;
    const prompt: PromptTurn | null = await ctx.runQuery(
      internal.coach.turns.forPrompt,
      { threadId: turn.threadId, promptMessageId: runId },
    );
    if (!prompt) return { kind: "cancelled" };
    const plan = await planCoachTurn(ctx, prompt);
    if (plan.kind === "static") {
      return { kind: "static", text: plan.text, steps };
    }
    const active: ActiveKeyView | null = await ctx.runQuery(
      internal.aiCredentials.coachActiveKey,
      { userId: turn.userId },
    );
    if (!active) return { kind: "cancelled" };
    return {
      kind: "model",
      steps,
      userId: turn.userId,
      today: plan.context.today,
      allowWrite: plan.allowWrite,
      instructions: coachInstructions({
        ...plan.context,
        allowWrite: plan.allowWrite,
        replyLanguage: plan.replyLanguage,
      }),
      provider: plan.ref.provider,
      model: plan.ref.model,
      reasoningEffort: plan.ref.reasoningEffort,
      routeOnly: plan.toolPin,
      apiKeyEnc: active.apiKeyEnc,
      runId: prompt.runId,
    };
  },
});

export const context = workerAction({
  args: jobArgs,
  handler: async (ctx, { jobId, attempt }): Promise<string | null> => {
    const owned = await ctx.runQuery(internal.coach.workerTurn.fenced, {
      jobId,
      attempt,
    });
    if (!owned) return null;
    const { job, turn } = owned;
    const { messages } = await fetchContextWithPrompt(ctx, components.agent, {
      threadId: job.threadId,
      userId: turn.userId,
      promptMessageId: job.promptMessageId,
      prompt: undefined,
      messages: undefined,
      agentName: "coach",
      contextOptions: { recentMessages: COACH_RECENT_MESSAGES },
      contextHandler: coachContextHandler,
    });
    return JSON.stringify(messages);
  },
});

export const read = workerQuery({
  args: { ...jobArgs, tool: v.string(), input: v.string(), today: v.string() },
  handler: async (ctx, { jobId, attempt, tool, input, today }) => {
    const owned = await fencedJob(ctx, jobId, attempt);
    if (!owned) return null;
    const output: unknown = await ctx.runQuery(internal.coach.reads.run, {
      userId: owned.turn.userId,
      today,
      tool,
      input: JSON.parse(assertTextSize("Tool input", input)),
    });
    return JSON.stringify(output ?? null);
  },
});

function isWriteTool(tool: string): tool is CoachWriteTool {
  return tool in WRITE_MUTATIONS;
}

export const write = workerMutation({
  args: {
    ...jobArgs,
    stepIndex: v.number(),
    toolCallId: v.string(),
    inThread: v.optional(v.boolean()),
    tool: v.string(),
    input: v.string(),
    today: v.string(),
    allowWrite: v.boolean(),
  },
  handler: async (ctx, args) => {
    const owned = await fencedJob(ctx, args.jobId, args.attempt);
    const runId = owned?.turn.runId;
    if (!owned || !runId) return null;
    const { turn } = owned;
    const journaled = await ctx.db
      .query("coachCalls")
      .withIndex("by_job_step_call", (q) =>
        q
          .eq("jobId", args.jobId)
          .eq("stepIndex", args.stepIndex)
          .eq("toolCallId", args.toolCallId),
      )
      .unique();
    if (journaled) return journaled.output;
    const input: unknown = JSON.parse(assertTextSize("Tool input", args.input));
    const base = {
      userId: turn.userId,
      runId,
      today: args.today,
      input,
    };
    let output: unknown;
    if (args.tool === "memory") {
      output = await ctx.runMutation(internal.coach.writes.memory, {
        ...base,
        allowWrite: args.allowWrite,
      });
    } else if (args.allowWrite && isWriteTool(args.tool)) {
      output = await ctx.runMutation(WRITE_MUTATIONS[args.tool], base);
    } else {
      output = { error: `Unknown tool ${args.tool}` };
    }
    const serialized = JSON.stringify(output ?? null);
    await ctx.db.insert("coachCalls", {
      userId: turn.userId,
      jobId: args.jobId,
      stepIndex: args.stepIndex,
      toolCallId: args.toolCallId,
      toolName: args.tool,
      inThread: args.inThread,
      input: args.input,
      output: serialized,
      createdAt: Date.now(),
    });
    return serialized;
  },
});
