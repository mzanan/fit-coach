import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNDO_FAILURES, UNDONE_NOTE } from "@/lib/undoText";
import { api, internal } from "../_generated/api";
import { COACH_TURN_RECOVER_MS } from "@/lib/ai/limits";
import { COACH_BUSY } from "../model/coachSend";
import { setup, type Harness } from "../testing/harness.fixture";

type Step = LanguageModelV4StreamPart[] | Error;

const script = vi.hoisted(() => ({ steps: [] as unknown[], calls: 0 }));

vi.mock("../model/modelRef", () => ({
  loadModelRef: vi.fn(async () => ({
    provider: "groq",
    model: "openai/gpt-oss-20b",
    apiKey: "test-key",
    reasoningEffort: "low",
  })),
}));

vi.mock("@/lib/ai/modelCatalog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/modelCatalog")>()),
  toolsRoutingWith: vi.fn(async () => undefined),
  canWriteMealsWith: vi.fn(async () => true),
}));

vi.mock("@/lib/ai/coachSideCalls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/coachSideCalls")>()),
  detectReplyLanguage: vi.fn(async () => null),
  offCatalogWarning: vi.fn(async () => ""),
  summaryQuestion: vi.fn(async () => "Summarize my week."),
}));

vi.mock("@/lib/ai/models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/models")>();
  const { mockModel: scripted } = await import("@convex-dev/agent");
  return {
    ...actual,
    resolveModel: () =>
      scripted({
        doStream: async () => {
          script.calls++;
          const step = (script.steps.shift() ??
            new Error("no step queued")) as Step;
          if (step instanceof Error) throw step;
          const parts = [...step];
          return {
            stream: new ReadableStream<LanguageModelV4StreamPart>({
              pull(controller) {
                const part = parts.shift();
                if (part) controller.enqueue(part);
                else controller.close();
              },
            }),
          };
        },
      }),
  };
});

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

function answer(text: string): Step {
  return [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
  ];
}

function call(toolName: string, input: object, toolCallId = `${toolName}1`) {
  return [
    { type: "stream-start", warnings: [] },
    { type: "tool-call", toolCallId, toolName, input: JSON.stringify(input) },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "" },
      usage,
    },
  ] satisfies Step;
}

const estimate = {
  name: "Orange juice",
  category: "breakfast",
  protein_g: 2,
  fat_g: 0,
  carbs_g: 26,
  confirmed: true,
};

function queue(...steps: Step[]) {
  script.steps.push(...steps);
}

const drain = (h: Harness) => h.t.finishAllScheduledFunctions(vi.runAllTimers);

async function send(h: Harness, question = "I had an orange juice") {
  return await h.asA.mutation(api.coach.chat.send, {
    question,
    analyticsConsent: false,
  });
}

async function threadOf(h: Harness): Promise<string> {
  const threadId = await h.asA.query(api.coach.chat.thread, {});
  if (!threadId) throw new Error("no thread");
  return threadId;
}

async function turnsOf(h: Harness) {
  return await h.asA.query(api.coach.chat.turns, {
    threadId: await threadOf(h),
  });
}

async function mealsOf(h: Harness) {
  return await h.t.run((ctx) => ctx.db.query("meals").collect());
}

async function texts(h: Harness) {
  const page = await h.asA.query(api.coach.chat.messages, {
    threadId: await threadOf(h),
    paginationOpts: { cursor: null, numItems: 50 },
  });
  return page.page.map((message) => [message.role, message.text]);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  script.steps = [];
  script.calls = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("coach chat on Convex", () => {
  it("answers a question and records the turn", async () => {
    const h = await setup();
    queue(answer("Hello."));
    await send(h, "Hi");
    await drain(h);
    expect(await texts(h)).toEqual([
      ["user", "Hi"],
      ["assistant", "Hello."],
    ]);
    const [turn] = await turnsOf(h);
    expect(turn).toMatchObject({ ended: true, outcome: "answered" });
  });

  it("runs a write once across a failed step and its automatic retry", async () => {
    const h = await setup();
    queue(
      call("log_estimated_meal", estimate),
      new Error("socket hang up"),
      answer("Logged."),
    );
    await send(h);
    await drain(h);
    expect(await mealsOf(h)).toHaveLength(1);
    const turns = await turnsOf(h);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ outcome: "answered", undone: false });
    expect(turns[0].receipts).not.toBe("");
  });

  it("keeps one run across an approval and its continuation", async () => {
    const h = await setup();
    queue(call("close_day", { steps: 9000 }));
    await send(h, "I walked 9000 steps, close the day");
    await drain(h);
    const threadId = await threadOf(h);
    const pending = await h.asA.query(api.coach.chat.approval, { threadId });
    expect(pending?.previews).toMatchObject([
      { toolName: "close_day", steps: 9000 },
    ]);
    const [waiting] = await turnsOf(h);
    expect(waiting.ended).toBe(false);
    queue(answer("Day closed."));
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    await drain(h);
    const turns = await turnsOf(h);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({
      runId: waiting.runId,
      outcome: "answered",
    });
    expect(await h.asA.query(api.coach.chat.approval, { threadId })).toBe(null);
    const days = await h.t.run((ctx) => ctx.db.query("days").collect());
    expect(days.map((day) => day.steps)).toEqual([9000]);
  });

  it("a denied approval writes nothing", async () => {
    const h = await setup();
    queue(call("close_day", { steps: 9000 }));
    await send(h, "close the day with 9000 steps");
    await drain(h);
    queue(answer("Left it open."));
    await h.asA.mutation(api.coach.chat.decide, { approved: false });
    await drain(h);
    const days = await h.t.run((ctx) => ctx.db.query("days").collect());
    expect(days.filter((day) => day.steps === 9000)).toEqual([]);
  });

  it("undoes the writes of one run and marks the answer", async () => {
    const h = await setup();
    queue(call("log_estimated_meal", estimate), answer("Logged."));
    await send(h);
    await drain(h);
    const [turn] = await turnsOf(h);
    expect(
      await h.asA.mutation(api.coach.chat.undoTurn, { runId: turn.runId }),
    ).toEqual({});
    expect(
      (await mealsOf(h)).filter((meal) => meal.deletedAt === undefined),
    ).toEqual([]);
    const [undone] = await turnsOf(h);
    expect(undone.undone).toBe(true);
    expect((await texts(h)).at(-1)?.[1]).toContain(UNDONE_NOTE);
    expect(
      await h.asA.mutation(api.coach.chat.undoTurn, { runId: turn.runId }),
    ).toEqual({ error: UNDO_FAILURES.done });
  });

  it("retries a failed turn on demand", async () => {
    const h = await setup();
    queue(
      new Error("socket hang up"),
      new Error("socket hang up"),
      new Error("socket hang up"),
    );
    await send(h, "Hi");
    await drain(h);
    const [failed] = await turnsOf(h);
    expect(failed.outcome).toBe("failed");
    queue(answer("Back."));
    expect(await h.asA.mutation(api.coach.chat.retry, {})).toBe(true);
    await drain(h);
    const [turn] = await turnsOf(h);
    expect(turn).toMatchObject({ runId: failed.runId, outcome: "answered" });
    expect(await h.asA.mutation(api.coach.chat.retry, {})).toBe(false);
  });

  it("stops an open turn and accepts the next message", async () => {
    const h = await setup();
    queue(answer("Never shown."));
    await send(h, "Hi");
    await h.asA.mutation(api.coach.chat.stop, {});
    await drain(h);
    const [stopped] = await turnsOf(h);
    expect(stopped).toMatchObject({ ended: true, outcome: "stopped" });
    queue(answer("Hello again."));
    await send(h, "Hi again");
    await drain(h);
    const [latest] = await turnsOf(h);
    expect(latest.outcome).toBe("answered");
  });

  it("refuses a second message while a turn is answering", async () => {
    const h = await setup();
    queue(answer("One."));
    await send(h, "First");
    await expect(send(h, "Second")).rejects.toThrow(COACH_BUSY);
    await drain(h);
    queue(answer("Two."));
    await send(h, "Second");
    await drain(h);
    expect(await turnsOf(h)).toHaveLength(2);
  });

  it("a new message dismisses a pending approval", async () => {
    const h = await setup();
    queue(call("close_day", { steps: 9000 }));
    await send(h, "close the day with 9000 steps");
    await drain(h);
    queue(answer("Sure."));
    await send(h, "Actually, never mind");
    await drain(h);
    const threadId = await threadOf(h);
    expect(await h.asA.query(api.coach.chat.approval, { threadId })).toBe(null);
    const turns = await turnsOf(h);
    expect(turns.map((turn) => turn.outcome)).toEqual(["answered", "replaced"]);
  });

  it("asks the summary question as the turn's prompt", async () => {
    const h = await setup();
    queue(answer("Your week was steady."));
    await h.asA.mutation(api.coach.chat.send, {
      summary: true,
      analyticsConsent: false,
    });
    await drain(h);
    expect(await texts(h)).toEqual([
      ["user", "Summarize my week."],
      ["assistant", "Your week was steady."],
    ]);
  });

  it("hides the prompt of an empty question", async () => {
    const h = await setup();
    queue(answer("Here is your day."));
    await send(h, "  ");
    await drain(h);
    const [turn] = await turnsOf(h);
    expect(turn).toMatchObject({ hiddenPrompt: true, outcome: "answered" });
  });

  it("clears the conversation", async () => {
    const h = await setup();
    queue(answer("Hello."));
    await send(h, "Hi");
    await drain(h);
    await h.asA.mutation(api.coach.chat.clear, {});
    await drain(h);
    expect(await h.asA.query(api.coach.chat.thread, {})).toBe(null);
    const rows = await h.t.run((ctx) => ctx.db.query("coachTurns").collect());
    expect(rows).toEqual([]);
  });
  it("never generates a summary stopped before it starts", async () => {
    const h = await setup();
    queue(answer("Your week was steady."));
    await h.asA.mutation(api.coach.chat.send, {
      summary: true,
      analyticsConsent: false,
    });
    await h.asA.mutation(api.coach.chat.stop, {});
    await drain(h);
    const turns = await h.t.run((ctx) => ctx.db.query("coachTurns").collect());
    expect(turns.map((turn) => turn.outcome)).toEqual(["stopped"]);
    expect(turns[0].runId).toBeUndefined();
  });

  it("closes a stuck turn that has no generation", async () => {
    const h = await setup();
    queue(answer("Hello."));
    await send(h, "Hi");
    await drain(h);
    const threadId = await threadOf(h);
    await h.t.run((ctx) =>
      ctx.db.insert("coachTurns", {
        userId: h.userAId,
        threadId,
        startedAt: Date.now(),
        analyticsConsent: false,
      }),
    );
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS * 2);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    const turns = await h.t.run((ctx) => ctx.db.query("coachTurns").collect());
    expect(turns.map((turn) => turn.outcome)).toEqual(["answered", "failed"]);
    expect(await h.asA.query(api.coach.chat.busy, {})).toBe(false);
  });

  it("leaves a turn waiting for an approval open", async () => {
    const h = await setup();
    queue(call("close_day", { steps: 9000 }));
    await send(h, "close the day with 9000 steps");
    await drain(h);
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS * 2);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    const threadId = await threadOf(h);
    expect(await h.asA.query(api.coach.chat.approval, { threadId })).not.toBe(
      null,
    );
  });
});
