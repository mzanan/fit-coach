import { makeFunctionReference } from "convex/server";
import { finalAnswerText } from "@/lib/ai/coachTurnParts";
import { answerText } from "@/lib/coachTurnView";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { setup, type Harness } from "../testing/harness.fixture";
import type {
  ChangeRow,
  MealRow,
  TurnObservation,
} from "./observation.fixture";
import type { ProviderTraffic } from "./providerTraffic.fixture";
import type { SeedResult } from "./seed.fixture";
import type { SeedPayload } from "./seedPlan.fixture";
import { lastStepOf, toolCallsOf, type LastStep } from "./traceChecks.fixture";

const DRAIN_POLL_MS = 100;
const DRAIN_MAX_POLLS = 3000;
const APPROVAL_ROUNDS_MAX = 3;
const STOP_POLL_MS = 20;
const STOP_WAIT_MAX_MS = 60_000;

const seedScenario = makeFunctionReference<
  "mutation",
  { userId: Id<"users">; payload: SeedPayload },
  SeedResult
>("evals/seed.fixture:seedScenario");

export interface TurnState {
  outcome: string | null;
  failure: string | null;
  answerMs: number | null;
}

export interface TurnRecord {
  observation: TurnObservation;
  failure: string | null;
  state: TurnState;
  shownText: string;
  steps: number;
  lastStep: LastStep;
}

export async function startHarness(): Promise<Harness> {
  return await setup({
    "./evals/seed.fixture.ts": () => import("./seed.fixture"),
  });
}

export async function seedHarness(
  h: Harness,
  payload: SeedPayload,
): Promise<SeedResult> {
  return await h.t.mutation(seedScenario, { userId: h.userAId, payload });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pendingJobs(h: Harness): Promise<number> {
  return await h.t.run(
    async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter(
        (job) => job.state.kind === "pending" || job.state.kind === "inProgress",
      ).length,
  );
}

async function awaitingApproval(h: Harness): Promise<boolean> {
  const threadId = await h.asA.query(api.coach.chat.thread, {});
  if (!threadId) return false;
  return (await h.asA.query(api.coach.chat.approval, { threadId })) !== null;
}

async function settled(
  h: Harness,
  turnId: Id<"coachTurns">,
): Promise<boolean> {
  const turn = await h.t.run((ctx) => ctx.db.get("coachTurns", turnId));
  const waiting =
    turn?.endedAt !== undefined || (await awaitingApproval(h));
  return waiting && (await pendingJobs(h)) === 0;
}

async function drain(h: Harness, turnId: Id<"coachTurns">): Promise<void> {
  for (let poll = 0; poll < DRAIN_MAX_POLLS; poll++) {
    await sleep(DRAIN_POLL_MS);
    await h.t.finishInProgressScheduledFunctions();
    if (await settled(h, turnId)) return;
  }
  throw new Error("the coach turn did not settle");
}

export async function sendTurn(
  h: Harness,
  question: string,
): Promise<Id<"coachTurns">> {
  const { turnId } = await h.asA.mutation(api.coach.chat.send, {
    question,
    analyticsConsent: false,
  });
  await drain(h, turnId);
  for (let round = 0; round < APPROVAL_ROUNDS_MAX; round++) {
    if (!(await awaitingApproval(h))) break;
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    await drain(h, turnId);
  }
  return turnId;
}

export async function stopDuringFirstStep(
  h: Harness,
  traffic: ProviderTraffic,
  fetchMark: number,
  afterMs: number,
  turnDone: () => boolean,
): Promise<number | null> {
  const deadline = Date.now() + STOP_WAIT_MAX_MS;
  while (Date.now() < deadline && !turnDone()) {
    const started = traffic.records
      .slice(fetchMark)
      .some((record) => record.kind === "main");
    if (started) {
      await sleep(afterMs);
      await h.asA.mutation(api.coach.chat.stop, {});
      return traffic.records.length;
    }
    await sleep(STOP_POLL_MS);
  }
  return null;
}

export async function changeIds(h: Harness): Promise<Set<string>> {
  const rows = await h.t.run((ctx) => ctx.db.query("writeChanges").collect());
  return new Set(rows.map((row) => row._id));
}

async function newChanges(
  h: Harness,
  before: Set<string>,
): Promise<ChangeRow[]> {
  const rows = await h.t.run((ctx) => ctx.db.query("writeChanges").collect());
  return rows
    .filter((row) => !before.has(row._id))
    .map((row) => ({
      table: row.table,
      op: row.op,
      docId: row.docId,
      before: row.before,
      after: row.after,
    }));
}

async function liveMeals(h: Harness): Promise<MealRow[]> {
  const rows = await h.t.run((ctx) => ctx.db.query("meals").collect());
  return rows
    .filter((row) => row.deletedAt === undefined)
    .map((row) => ({
      id: row._id,
      logicalDay: row.logicalDay,
      category: row.category,
      name: row.name,
      catalogItemId: row.catalogItemId ?? null,
      proteinG: row.proteinG,
      fatG: row.fatG,
      carbsG: row.carbsG,
      alcoholG: row.alcoholG,
    }));
}

function turnFailure(
  turn: { endedAt?: number; outcome?: string; failure?: string } | null,
): string | null {
  if (!turn || turn.endedAt === undefined) return "turn did not finish";
  if (turn.outcome === "answered") return null;
  return turn.failure ?? `turn ${turn.outcome ?? "ended without an outcome"}`;
}

function turnState(
  turn: {
    startedAt: number;
    endedAt?: number;
    outcome?: string;
    failure?: string;
  } | null,
): TurnState {
  return {
    outcome: turn?.outcome ?? null,
    failure: turn?.failure ?? null,
    answerMs:
      turn?.endedAt === undefined ? null : turn.endedAt - turn.startedAt,
  };
}

async function shownReply(
  h: Harness,
  turn: { threadId: string; runId?: string } | null,
  replyText: string,
): Promise<string> {
  if (!turn?.runId) return replyText;
  const views = await h.asA.query(api.coach.chat.turns, {
    threadId: turn.threadId,
  });
  const view = views.find((candidate) => candidate.runId === turn.runId);
  return answerText(
    view && { ...view, receipts: "", notice: "", warning: "" },
    replyText,
  );
}

export async function observeTurn(
  h: Harness,
  turnId: Id<"coachTurns">,
  before: Set<string>,
  today: string,
): Promise<TurnRecord> {
  const turn = await h.t.run((ctx) => ctx.db.get("coachTurns", turnId));
  const data = await h.t.query(internal.coach.turns.finishData, { turnId });
  const messages = data?.messages ?? [];
  return {
    failure: turnFailure(turn),
    state: turnState(turn),
    shownText: await shownReply(h, turn, finalAnswerText(messages)),
    steps: messages.filter(
      (stored) => stored.message?.role === "assistant",
    ).length,
    lastStep: lastStepOf(messages),
    observation: {
      today,
      meals: await liveMeals(h),
      changes: await newChanges(h, before),
      toolNames: toolCallsOf(messages),
    },
  };
}
