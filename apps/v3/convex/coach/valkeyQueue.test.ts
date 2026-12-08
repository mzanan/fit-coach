import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COACH_RECOVER_BATCH,
  COACH_TURN_RECOVER_MS,
  COACH_TURN_STALE_MS,
  VALKEY_HEARTBEAT_DEAD_MS,
  VALKEY_RECLAIM_IDLE_MS,
} from "@/lib/ai/limits";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { setup, type Harness } from "../testing/harness.fixture";
import { WORKER_TEST_KEY } from "../testing/isolation/worker.fixture";

const workerKey = WORKER_TEST_KEY;

async function useQueue(h: Harness, coachQueue: "valkey" | "alternate") {
  await h.t.run((ctx) => ctx.db.patch("users", h.userAId, { coachQueue }));
}

async function send(h: Harness, question = "Hi") {
  return await h.asA.mutation(api.coach.chat.send, {
    question,
    analyticsConsent: false,
  });
}

async function jobs(h: Harness) {
  return await h.t.run((ctx) => ctx.db.query("coachJobs").collect());
}

async function turn(h: Harness, turnId: Id<"coachTurns">) {
  return await h.t.run((ctx) => ctx.db.get("coachTurns", turnId));
}

beforeEach(() => {
  vi.useFakeTimers();
  process.env.WORKER_KEY = WORKER_TEST_KEY;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("coach turns on the Valkey queue", () => {
  it("saves the prompt and leaves one new job instead of generating", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    const saved = await turn(h, turnId);
    expect(saved?.queue).toBe("valkey");
    expect(saved?.runId).toBeDefined();
    const [job] = await jobs(h);
    expect(job).toMatchObject({
      turnId,
      kind: "prompt",
      state: "new",
      attempt: 0,
      promptMessageId: saved?.runId,
    });
    expect(await h.asA.query(api.coach.chat.busy, {})).toBe(true);
  });

  it("alternates the queue turn by turn", async () => {
    const h = await setup();
    await useQueue(h, "alternate");
    const first = await send(h);
    await h.asA.mutation(api.coach.chat.stop, {});
    const second = await send(h);
    expect((await turn(h, first.turnId))?.queue).toBe("convex");
    expect((await turn(h, second.turnId))?.queue).toBe("valkey");
  });

  it("cancels the open job when the user stops the turn", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h);
    await h.asA.mutation(api.coach.chat.stop, {});
    const [job] = await jobs(h);
    expect(job.state).toBe("cancelled");
    expect(job.endedAt).toBeDefined();
  });

  it("keeps a turn whose worker still beats its heartbeat", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS * 2);
    const [job] = await jobs(h);
    await h.t.run((ctx) =>
      ctx.db.patch("coachJobs", job._id, {
        state: "claimed",
        claimedAt: Date.now(),
        heartbeatAt: Date.now(),
      }),
    );
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
  });

  it("fails a turn whose worker stopped beating", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    const [job] = await jobs(h);
    await h.t.run((ctx) =>
      ctx.db.patch("coachJobs", job._id, {
        state: "claimed",
        claimedAt: Date.now(),
        heartbeatAt: Date.now(),
      }),
    );
    vi.advanceTimersByTime(VALKEY_HEARTBEAT_DEAD_MS + 1000);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect((await turn(h, turnId))?.outcome).toBe("failed");
    expect((await jobs(h))[0].state).toBe("cancelled");
  });

  it("fails a turn whose job never reached Valkey", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS * 2);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect((await turn(h, turnId))?.outcome).toBe("failed");
  });

  it("retries a failed turn with a fresh job", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS * 2);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect(await h.asA.mutation(api.coach.chat.retry, {})).toBe(true);
    const states = (await jobs(h)).map((job) => job.state).sort();
    expect(states).toEqual(["cancelled", "new"]);
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
  });

  it("clears the queue rows with the chat", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h);
    await h.asA.mutation(api.coach.chat.clear, {});
    expect(await jobs(h)).toEqual([]);
  });

  it("rejects a stale attempt after the job was claimed again", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    const [job] = await jobs(h);
    const first = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    const second = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    expect([first?.attempt, second?.attempt]).toEqual([1, 2]);
    const stale = await h.t.mutation(api.coach.worker.progress, {
      workerKey,
      jobId: job._id,
      attempt: 1,
      text: "old",
    });
    expect(stale).toEqual({ cancelled: true });
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt: 1,
      outcome: "answered",
      reason: "stale",
    });
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
  });

  it("ends the turn when the current attempt completes", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    const [job] = await jobs(h);
    const claim = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    await h.t.mutation(api.coach.worker.progress, {
      workerKey,
      jobId: job._id,
      attempt: claim!.attempt,
      text: "Hel",
    });
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt: claim!.attempt,
      outcome: "answered",
      reason: "done",
    });
    expect((await turn(h, turnId))?.outcome).toBe("answered");
    const [ended] = await jobs(h);
    expect(ended.state).toBe("done");
    expect(ended.firstTokenAt).toBeDefined();
    expect(await h.t.run((ctx) => ctx.db.query("coachLive").collect())).toEqual(
      [],
    );
  });

  it("drops a job whose turn was stopped before the claim", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h);
    await h.asA.mutation(api.coach.chat.stop, {});
    const [job] = await jobs(h);
    expect(
      await h.t.mutation(api.coach.worker.claim, {
        workerKey,
        jobId: job._id,
        entryId: "1-0",
      }),
    ).toBeNull();
  });

  it("writes a meal once across a killed attempt and its redelivery", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h, "I had an orange juice");
    const [job] = await jobs(h);
    const claimFor = () =>
      h.t.mutation(api.coach.worker.claim, {
        workerKey,
        jobId: job._id,
        entryId: "1-0",
      });
    const first = await claimFor();
    const write = (attempt: number, toolCallId: string, stepIndex: number) =>
      h.t.mutation(api.coach.workerTurn.write, {
        workerKey,
        jobId: job._id,
        attempt,
        stepIndex,
        toolCallId,
        tool: "log_estimated_meal",
        input: JSON.stringify({
          name: "Orange juice",
          category: "breakfast",
          protein_g: 2,
          fat_g: 0,
          carbs_g: 26,
          confirmed: true,
        }),
        today: "2026-01-05",
        allowWrite: true,
      });
    await write(first!.attempt, "call1", 0);
    const second = await claimFor();
    expect(second).toMatchObject({ attempt: 2, steps: 1 });
    expect(await write(first!.attempt, "call1", 0)).toBeNull();
    const raw = await h.t.action(api.coach.workerTurn.context, {
      workerKey,
      jobId: job._id,
      attempt: second!.attempt,
    });
    const roles = (JSON.parse(raw!) as { role: string }[]).map((m) => m.role);
    expect(roles.slice(-2)).toEqual(["assistant", "tool"]);
    const meals = await h.t.run((ctx) => ctx.db.query("meals").collect());
    expect(meals).toHaveLength(1);
  });

  it("replays a journaled write instead of running it twice", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h);
    const [job] = await jobs(h);
    const claim = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    const call = {
      workerKey,
      jobId: job._id,
      attempt: claim!.attempt,
      stepIndex: 0,
      toolCallId: "call1",
      tool: "log_estimated_meal",
      input: JSON.stringify({
        name: "Orange juice",
        category: "breakfast",
        protein_g: 2,
        fat_g: 0,
        carbs_g: 26,
        confirmed: true,
      }),
      today: "2026-01-05",
      allowWrite: true,
    };
    const once = await h.t.mutation(api.coach.workerTurn.write, call);
    const twice = await h.t.mutation(api.coach.workerTurn.write, call);
    expect(twice).toBe(once);
    expect(
      await h.t.run((ctx) => ctx.db.query("meals").collect()),
    ).toHaveLength(1);
  });

  it("ignores a duplicate stream entry while the job is still beating", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h);
    const [job] = await jobs(h);
    await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    expect(
      await h.t.mutation(api.coach.worker.claim, {
        workerKey,
        jobId: job._id,
        entryId: "2-0",
      }),
    ).toBeNull();
    expect((await jobs(h))[0].attempt).toBe(1);
  });

  it("keeps the turn open on an approval and continues it on a new job", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h, "close my day, 9000 steps");
    const [job] = await jobs(h);
    const claim = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    await h.t.mutation(api.coach.worker.saveStep, {
      workerKey,
      jobId: job._id,
      attempt: claim!.attempt,
      stepIndex: 0,
      messages: JSON.stringify([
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
      ]),
    });
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt: claim!.attempt,
      outcome: "awaiting",
      reason: "done",
    });
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
    expect((await jobs(h))[0].state).toBe("done");
    const threadId = await h.asA.query(api.coach.chat.thread, {});
    expect(
      await h.asA.query(api.coach.chat.approval, { threadId: threadId! }),
    ).toMatchObject({ approvalIds: ["a1"] });
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS + 1);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();

    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    const next = (await jobs(h)).find((row) => row.kind === "approval");
    expect(next).toMatchObject({ state: "new", turnId });
    const second = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: next!._id,
      entryId: "2-0",
    });
    const raw = await h.t.action(api.coach.workerTurn.context, {
      workerKey,
      jobId: next!._id,
      attempt: second!.attempt,
    });
    const last = (JSON.parse(raw!) as { role: string; content: unknown }[]).at(
      -1,
    );
    expect(last).toMatchObject({
      role: "tool",
      content: [{ type: "tool-approval-response", approved: true }],
    });
  });

  it("ends the turn when a worker claims to wait with nothing pending", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h);
    const [job] = await jobs(h);
    const claim = await h.t.mutation(api.coach.worker.claim, {
      workerKey,
      jobId: job._id,
      entryId: "1-0",
    });
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt: claim!.attempt,
      outcome: "awaiting",
      reason: "done",
    });
    expect(await turn(h, turnId)).toMatchObject({ outcome: "answered" });
  });
});

const ORANGE_JUICE = JSON.stringify({
  name: "Orange juice",
  category: "breakfast",
  protein_g: 2,
  fat_g: 0,
  carbs_g: 26,
  confirmed: true,
});

const APPROVAL_STEP = JSON.stringify([
  {
    role: "assistant",
    content: [
      {
        type: "tool-call",
        toolCallId: "close1",
        toolName: "close_day",
        input: { steps: 9000 },
      },
      { type: "tool-approval-request", approvalId: "a1", toolCallId: "close1" },
    ],
  },
]);

async function claim(h: Harness, jobId: Id<"coachJobs">, entryId: string) {
  return await h.t.mutation(api.coach.worker.claim, {
    workerKey,
    jobId,
    entryId,
  });
}

async function awaitApproval(h: Harness, jobId: Id<"coachJobs">) {
  const claimed = await claim(h, jobId, "1-0");
  await h.t.mutation(api.coach.worker.saveStep, {
    workerKey,
    jobId,
    attempt: claimed!.attempt,
    stepIndex: 0,
    messages: APPROVAL_STEP,
  });
  return claimed!.attempt;
}

async function contextOf(
  h: Harness,
  jobId: Id<"coachJobs">,
  attempt: number,
): Promise<{ role: string; content: unknown }[]> {
  const raw = await h.t.action(api.coach.workerTurn.context, {
    workerKey,
    jobId,
    attempt,
  });
  return JSON.parse(raw!) as { role: string; content: unknown }[];
}

describe("Valkey queue recovery edges", () => {
  it("shows the next job a write the failed attempt journaled before a retry", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h, "I had an orange juice");
    const [job] = await jobs(h);
    const first = await claim(h, job._id, "1-0");
    await h.t.mutation(api.coach.workerTurn.write, {
      workerKey,
      jobId: job._id,
      attempt: first!.attempt,
      stepIndex: 0,
      toolCallId: "call1",
      inThread: false,
      tool: "log_estimated_meal",
      input: ORANGE_JUICE,
      today: "2026-01-05",
      allowWrite: true,
    });
    vi.advanceTimersByTime(VALKEY_HEARTBEAT_DEAD_MS + COACH_TURN_RECOVER_MS);
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect((await turn(h, turnId))?.outcome).toBe("failed");
    expect(await h.asA.mutation(api.coach.chat.retry, {})).toBe(true);
    const next = (await jobs(h)).find(
      (candidate) => candidate.state === "new",
    )!;
    const claimed = await claim(h, next._id, "2-0");
    const context = await contextOf(h, next._id, claimed!.attempt);
    expect(context.map((message) => message.role).slice(-2)).toEqual([
      "assistant",
      "tool",
    ]);
    expect(JSON.stringify(context)).toContain("call1");
  });

  it("keeps the turn open when the approval lands before the worker reports it", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h, "close my day, 9000 steps");
    const [job] = await jobs(h);
    const attempt = await awaitApproval(h, job._id);
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt,
      outcome: "awaiting",
      reason: "done",
    });
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
    const next = (await jobs(h)).find((other) => other.kind === "approval")!;
    expect(await claim(h, next._id, "2-0")).not.toBeNull();
  });

  it("does not repeat an approved call when its job is redelivered", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h, "close my day, 9000 steps");
    const [job] = await jobs(h);
    const attempt = await awaitApproval(h, job._id);
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt,
      outcome: "awaiting",
      reason: "done",
    });
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    const next = (await jobs(h)).find((other) => other.kind === "approval")!;
    const first = await claim(h, next._id, "2-0");
    await h.t.mutation(api.coach.workerTurn.write, {
      workerKey,
      jobId: next._id,
      attempt: first!.attempt,
      stepIndex: 0,
      toolCallId: "close1",
      inThread: true,
      tool: "close_day",
      input: JSON.stringify({ steps: 9000 }),
      today: "2026-01-05",
      allowWrite: true,
    });
    vi.advanceTimersByTime(VALKEY_RECLAIM_IDLE_MS + 1000);
    const second = await claim(h, next._id, "2-0");
    const context = await contextOf(h, next._id, second!.attempt);
    const calls = JSON.stringify(context).match(
      /"type":"tool-call"[^}]*"close1"/g,
    );
    expect(calls).toHaveLength(1);
    expect(context.at(-1)?.role).toBe("tool");
  });

  it("fails a turn whose approval job died after the recovery window", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h, "close my day, 9000 steps");
    const [job] = await jobs(h);
    const attempt = await awaitApproval(h, job._id);
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt,
      outcome: "awaiting",
      reason: "done",
    });
    vi.advanceTimersByTime(COACH_TURN_STALE_MS + 60_000);
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    for (let minute = 0; minute < 3; minute++) {
      vi.advanceTimersByTime(60_000);
      await h.t.mutation(internal.coach.chat.recoverStuck, {});
    }
    expect((await turn(h, turnId))?.outcome).toBe("failed");
  });

  it("keeps a turn whose approval job beats after the prompt job died", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h, "close my day, 9000 steps");
    const [job] = await jobs(h);
    await awaitApproval(h, job._id);
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    const next = (await jobs(h)).find((other) => other.kind === "approval")!;
    const claimed = await claim(h, next._id, "2-0");
    for (let beat = 0; beat < 30; beat++) {
      vi.advanceTimersByTime(5000);
      await h.t.mutation(api.coach.worker.progress, {
        workerKey,
        jobId: next._id,
        attempt: claimed!.attempt,
      });
    }
    await h.t.mutation(internal.coach.chat.recoverStuck, {});
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
    const states = Object.fromEntries(
      (await jobs(h)).map((other) => [other.kind, other.state]),
    );
    expect(states).toEqual({ prompt: "failed", approval: "claimed" });
  });

  it("ends leftover jobs so the sweep still reaches a newer dead job", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h, "old");
    await h.asA.mutation(api.coach.chat.stop, {});
    const [seed] = await jobs(h);
    await h.t.run(async (ctx) => {
      for (let i = 0; i < COACH_RECOVER_BATCH; i++) {
        await ctx.db.insert("coachJobs", {
          userId: seed.userId,
          turnId: seed.turnId,
          threadId: seed.threadId,
          kind: seed.kind,
          promptMessageId: seed.promptMessageId,
          state: "claimed",
          attempt: 1,
          claimedAt: Date.now(),
          heartbeatAt: Date.now(),
          createdAt: Date.now() - 1000 + i,
        });
      }
    });
    vi.advanceTimersByTime(COACH_TURN_RECOVER_MS);
    const { turnId } = await send(h, "close my day, 9000 steps");
    const job = (await jobs(h)).find((other) => other.turnId === turnId)!;
    const attempt = await awaitApproval(h, job._id);
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt,
      outcome: "awaiting",
      reason: "done",
    });
    vi.advanceTimersByTime(COACH_TURN_STALE_MS + 60_000);
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    const next = (await jobs(h)).find((other) => other.kind === "approval")!;
    await claim(h, next._id, "2-0");
    for (let minute = 0; minute < 5; minute++) {
      vi.advanceTimersByTime(60_000);
      await h.t.mutation(internal.coach.chat.recoverStuck, {});
    }
    expect((await turn(h, turnId))?.outcome).toBe("failed");
    expect(
      (await jobs(h)).filter((other) => other.state === "claimed"),
    ).toEqual([]);
  });

  it("ends a job whose late completion arrives after its turn ended", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    await send(h);
    const [job] = await jobs(h);
    const claimed = await claim(h, job._id, "1-0");
    await h.t.run((ctx) =>
      ctx.db.patch("coachTurns", job.turnId, {
        endedAt: Date.now(),
        outcome: "answered",
      }),
    );
    await h.t.mutation(api.coach.worker.complete, {
      workerKey,
      jobId: job._id,
      attempt: claimed!.attempt,
      outcome: "answered",
      reason: "done",
    });
    const [ended] = await jobs(h);
    expect(ended.state).toBe("cancelled");
  });

  it("drops a redelivered job whose run already reached the approval card", async () => {
    const h = await setup();
    await useQueue(h, "valkey");
    const { turnId } = await send(h, "close my day, 9000 steps");
    const [job] = await jobs(h);
    await awaitApproval(h, job._id);
    vi.advanceTimersByTime(VALKEY_RECLAIM_IDLE_MS + 1000);
    expect(await claim(h, job._id, "1-0")).toBeNull();
    const threadId = (await turn(h, turnId))!.threadId;
    expect(
      await h.asA.query(api.coach.chat.approval, { threadId }),
    ).not.toBeNull();
    expect((await turn(h, turnId))?.endedAt).toBeUndefined();
    await h.asA.mutation(api.coach.chat.decide, { approved: true });
    expect(await claim(h, job._id, "1-0")).toBeNull();
    const states = (await jobs(h)).map((other) => [other.kind, other.state]);
    expect(states).toEqual([
      ["prompt", "done"],
      ["approval", "new"],
    ]);
  });
});
