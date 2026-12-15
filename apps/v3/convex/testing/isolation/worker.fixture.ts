import { expect } from "vitest";
import { api } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { WORKER_UNAUTHORIZED } from "../../model/workerAuth";
import type { Harness } from "../harness.fixture";
import type { IsolationCases } from "../isolation.fixture";

export const WORKER_TEST_KEY = "worker-test-key";

async function valkeyJobFor(
  h: Harness,
  as: "asA" | "asB",
  userId: Id<"users">,
): Promise<Id<"coachJobs">> {
  process.env.WORKER_KEY = WORKER_TEST_KEY;
  await h.t.run((ctx) =>
    ctx.db.patch("users", userId, { coachQueue: "valkey" }),
  );
  const { turnId } = await h[as].mutation(api.coach.chat.send, {
    question: "secret question",
    analyticsConsent: false,
  });
  const job = await h.t.run((ctx) =>
    ctx.db
      .query("coachJobs")
      .withIndex("by_turn", (q) => q.eq("turnId", turnId))
      .first(),
  );
  if (!job) throw new Error("no job");
  return job._id;
}

async function jobsOf(h: Harness, userId: Id<"users">) {
  return await h.t.run((ctx) =>
    ctx.db
      .query("coachJobs")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  );
}

async function claimed(h: Harness, jobId: Id<"coachJobs">) {
  const claim = await h.t.mutation(api.coach.worker.claim, {
    workerKey: WORKER_TEST_KEY,
    jobId,
    entryId: "1-0",
  });
  if (!claim) throw new Error("not claimed");
  return claim.attempt;
}

export const isolationCases: IsolationCases = {
  "coach/chat:live": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    const attempt = await claimed(h, jobA);
    await h.t.mutation(api.coach.worker.progress, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
      attempt,
      text: "secret partial",
    });
    const threadA = await h.asA.query(api.coach.chat.thread, {});
    expect(
      (await h.asA.query(api.coach.chat.live, { threadId: threadA! })).map(
        (row) => row.text,
      ),
    ).toEqual(["secret partial"]);
    await expect(
      h.asB.query(api.coach.chat.live, { threadId: threadA! }),
    ).rejects.toThrow();
  },
  "coach/worker:pending": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    await expect(
      h.asB.query(api.coach.worker.pending, { workerKey: "guess" }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    expect(
      await h.t.query(api.coach.worker.pending, { workerKey: WORKER_TEST_KEY }),
    ).toEqual([jobA]);
  },
  "coach/worker:markQueued": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    await valkeyJobFor(h, "asB", h.userBId);
    await expect(
      h.asB.mutation(api.coach.worker.markQueued, {
        workerKey: "guess",
        jobId: jobA,
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    await h.t.mutation(api.coach.worker.markQueued, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
    });
    expect((await jobsOf(h, h.userBId))[0].state).toBe("new");
  },
  "coach/worker:claim": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    await valkeyJobFor(h, "asB", h.userBId);
    await expect(
      h.asB.mutation(api.coach.worker.claim, {
        workerKey: "guess",
        jobId: jobA,
        entryId: "1-0",
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    await claimed(h, jobA);
    expect((await jobsOf(h, h.userAId))[0].state).toBe("claimed");
    expect((await jobsOf(h, h.userBId))[0].state).toBe("new");
  },
  "coach/worker:progress": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    const attempt = await claimed(h, jobA);
    await expect(
      h.asB.mutation(api.coach.worker.progress, {
        workerKey: "guess",
        jobId: jobA,
        attempt,
        text: "partial",
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    await h.t.mutation(api.coach.worker.progress, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
      attempt,
      text: "partial",
    });
    const live = await h.t.run((ctx) => ctx.db.query("coachLive").collect());
    expect(live.map((row) => row.userId)).toEqual([h.userAId]);
  },
  "coach/worker:saveStep": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    const attempt = await claimed(h, jobA);
    const step = JSON.stringify([
      { role: "assistant", content: [{ type: "text", text: "for A" }] },
    ]);
    await expect(
      h.asB.mutation(api.coach.worker.saveStep, {
        workerKey: "guess",
        jobId: jobA,
        attempt,
        stepIndex: 0,
        messages: step,
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    await h.t.mutation(api.coach.worker.saveStep, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
      attempt,
      stepIndex: 0,
      messages: step,
    });
    const threadB = await h.asB.query(api.coach.chat.thread, {});
    expect(threadB).toBeNull();
    const threadA = await h.asA.query(api.coach.chat.thread, {});
    const page = await h.asA.query(api.coach.chat.messages, {
      threadId: threadA!,
      paginationOpts: { cursor: null, numItems: 10 },
    });
    expect(page.page.map((message) => message.text)).toContain("for A");
  },
  "coach/worker:complete": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    await valkeyJobFor(h, "asB", h.userBId);
    const attempt = await claimed(h, jobA);
    await expect(
      h.asB.mutation(api.coach.worker.complete, {
        workerKey: "guess",
        jobId: jobA,
        attempt,
        outcome: "answered",
        reason: "done",
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    await h.t.mutation(api.coach.worker.complete, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
      attempt,
      outcome: "answered",
      reason: "done",
    });
    expect((await jobsOf(h, h.userAId))[0].state).toBe("done");
    expect((await jobsOf(h, h.userBId))[0].state).toBe("new");
  },
  "coach/workerTurn:prepare": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    const attempt = await claimed(h, jobA);
    await expect(
      h.asB.action(api.coach.workerTurn.prepare, {
        workerKey: "guess",
        jobId: jobA,
        attempt,
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    const plan = await h.t.action(api.coach.workerTurn.prepare, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
      attempt,
    });
    expect(plan.kind).toBe("static");
  },
  "coach/workerTurn:context": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    await valkeyJobFor(h, "asB", h.userBId);
    const attempt = await claimed(h, jobA);
    await expect(
      h.asB.action(api.coach.workerTurn.context, {
        workerKey: "guess",
        jobId: jobA,
        attempt,
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    const raw = await h.t.action(api.coach.workerTurn.context, {
      workerKey: WORKER_TEST_KEY,
      jobId: jobA,
      attempt,
    });
    const messages = JSON.parse(raw!) as { role: string }[];
    expect(messages.filter((message) => message.role === "user")).toHaveLength(
      1,
    );
  },
  "coach/workerTurn:read": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    const attempt = await claimed(h, jobA);
    const call = {
      jobId: jobA,
      attempt,
      tool: "get_today",
      input: "{}",
      today: "2026-01-05",
    };
    await expect(
      h.asB.query(api.coach.workerTurn.read, { workerKey: "guess", ...call }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    expect(
      await h.t.query(api.coach.workerTurn.read, {
        workerKey: WORKER_TEST_KEY,
        ...call,
      }),
    ).not.toBeNull();
  },
  "coach/workerTurn:write": async (h) => {
    const jobA = await valkeyJobFor(h, "asA", h.userAId);
    const attempt = await claimed(h, jobA);
    const call = {
      jobId: jobA,
      attempt,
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
    await expect(
      h.asB.mutation(api.coach.workerTurn.write, {
        workerKey: "guess",
        ...call,
      }),
    ).rejects.toThrow(WORKER_UNAUTHORIZED);
    await h.t.mutation(api.coach.workerTurn.write, {
      workerKey: WORKER_TEST_KEY,
      ...call,
    });
    const meals = await h.t.run((ctx) => ctx.db.query("meals").collect());
    expect(meals.map((meal) => meal.userId)).toEqual([h.userAId]);
  },
};
