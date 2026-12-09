import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkerPlan } from "../../convex/coach/workerTurn";
import type { JobId, WorkerGateway } from "../gateway";
import { modelReply } from "../modelReply";

const script = vi.hoisted(() => ({ steps: [] as unknown[][] }));

vi.mock("@/lib/secretCrypto", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/secretCrypto")>()),
  decryptSecret: vi.fn(async () => "plain-key"),
}));

vi.mock("@/lib/ai/models", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/models")>()),
  resolveModel: () =>
    new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: (script.steps.shift() ?? []) as LanguageModelV4StreamPart[],
        }),
      }),
    }),
}));

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

function answer(text: string): LanguageModelV4StreamPart[] {
  return [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
  ];
}

function call(toolName: string, input: object): LanguageModelV4StreamPart[] {
  return [
    { type: "stream-start", warnings: [] },
    {
      type: "tool-call",
      toolCallId: `${toolName}1`,
      toolName,
      input: JSON.stringify(input),
    },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "" },
      usage,
    },
  ];
}

const plan: Extract<WorkerPlan, { kind: "model" }> = {
  kind: "model",
  steps: 0,
  userId: "user1",
  today: "2026-01-05",
  allowWrite: true,
  instructions: "Be a coach.",
  provider: "groq",
  model: "openai/gpt-oss-20b",
  reasoningEffort: "low",
  routeOnly: undefined,
  apiKeyEnc: "sealed",
  runId: "run1",
};

function fakes() {
  return {
    prepare: vi.fn(async (): Promise<WorkerPlan> => plan),
    context: vi.fn(async (): Promise<string | null> =>
      JSON.stringify([{ role: "user", content: "I had an orange juice" }]),
    ),
    progress: vi.fn(async () => ({ cancelled: false })),
    saveStep: vi.fn<WorkerGateway["saveStep"]>(async () => ({
      cancelled: false,
    })),
    read: vi.fn<WorkerGateway["read"]>(async () =>
      JSON.stringify({ ok: true }),
    ),
    write: vi.fn<WorkerGateway["write"]>(async () =>
      JSON.stringify({ logged: true }),
    ),
  };
}

function fakeGateway(overrides: Partial<ReturnType<typeof fakes>> = {}) {
  const gateway = { ...fakes(), ...overrides };
  return gateway as typeof gateway & WorkerGateway;
}

const job = {
  jobId: "job1" as JobId,
  attempt: 1,
  kind: "prompt" as const,
  threadId: "thread1",
  promptMessageId: "run1",
  signal: new AbortController().signal,
};

beforeEach(() => {
  script.steps = [];
});

describe("modelReply", () => {
  it("streams a plain answer and saves it as one step", async () => {
    script.steps.push(answer("Nice choice."));
    const gateway = fakeGateway();
    await modelReply("enc-key")(job, gateway);
    expect(gateway.progress).toHaveBeenCalledWith("job1", 1, "Nice choice.");
    expect(gateway.saveStep).toHaveBeenCalledTimes(1);
    const [, , stepIndex, messages] = gateway.saveStep.mock.calls[0];
    expect(stepIndex).toBe(0);
    expect(messages).toMatchObject([{ role: "assistant" }]);
  });

  it("runs a write through the journal and continues to the answer", async () => {
    script.steps.push(
      call("log_estimated_meal", {
        name: "Orange juice",
        category: "breakfast",
        protein_g: 2,
        fat_g: 0,
        carbs_g: 26,
        confirmed: true,
      }),
      answer("Logged."),
    );
    const gateway = fakeGateway();
    await modelReply("enc-key")(job, gateway);
    expect(gateway.write).toHaveBeenCalledWith(
      "job1",
      1,
      expect.objectContaining({
        stepIndex: 0,
        toolCallId: "log_estimated_meal1",
        tool: "log_estimated_meal",
      }),
    );
    expect(gateway.saveStep.mock.calls.map((args) => args[2])).toEqual([0, 1]);
    expect(gateway.saveStep.mock.calls[0][3]).toMatchObject([
      { role: "assistant" },
      { role: "tool" },
    ]);
  });

  it("resumes from the steps a crashed attempt already saved", async () => {
    script.steps.push(answer("Back."));
    const gateway = fakeGateway({
      prepare: vi.fn(async (): Promise<WorkerPlan> => ({ ...plan, steps: 2 })),
    });
    await modelReply("enc-key")(job, gateway);
    expect(gateway.saveStep.mock.calls[0][2]).toBe(2);
  });

  it("stops when the job is no longer this worker's", async () => {
    script.steps.push(call("get_today", {}), answer("never"));
    const gateway = fakeGateway({
      saveStep: vi.fn(async () => ({ cancelled: true })),
    });
    await modelReply("enc-key")(job, gateway);
    expect(gateway.saveStep).toHaveBeenCalledTimes(1);
    expect(script.steps).toHaveLength(1);
  });

  it("saves a rule-based reply without a model", async () => {
    const gateway = fakeGateway({
      prepare: vi.fn(async () => ({
        kind: "static",
        text: "Set a key.",
        steps: 0,
      })),
    });
    await modelReply(undefined)(job, gateway);
    expect(gateway.saveStep.mock.calls[0][3]).toEqual([
      { role: "assistant", content: [{ type: "text", text: "Set a key." }] },
    ]);
  });

  it("pauses for approval without running the write", async () => {
    script.steps.push(call("close_day", { steps: 9000 }), answer("never"));
    const gateway = fakeGateway();
    expect(await modelReply("enc-key")(job, gateway)).toBe("awaiting");
    expect(gateway.write).not.toHaveBeenCalled();
    expect(gateway.saveStep).toHaveBeenCalledTimes(1);
  });

  it("runs the approved write before the model answers", async () => {
    script.steps.push(answer("Day closed."));
    const gateway = fakeGateway({
      context: vi.fn(async (): Promise<string | null> =>
        JSON.stringify([
          { role: "user", content: "close my day, 9000 steps" },
          {
            role: "assistant",
            content: [
              {
                type: "tool-call",
                toolCallId: "close1",
                toolName: "close_day",
                input: { steps: 9000 },
              },
              {
                type: "tool-approval-request",
                approvalId: "a1",
                toolCallId: "close1",
              },
            ],
          },
          {
            role: "tool",
            content: [
              {
                type: "tool-approval-response",
                approvalId: "a1",
                approved: true,
              },
            ],
          },
        ]),
      ),
    });
    expect(
      await modelReply("enc-key")({ ...job, kind: "approval" }, gateway),
    ).toBe("answered");
    expect(gateway.write).toHaveBeenCalledWith(
      "job1",
      1,
      expect.objectContaining({ tool: "close_day", toolCallId: "close1" }),
    );
  });
});
