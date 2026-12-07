import { expect } from "vitest";
import { UNDO_FAILURES } from "@/lib/undoText";
import { api, components, internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { coachAgent } from "../../model/coachAgent";
import type { Harness } from "../harness.fixture";
import { ownedFixtures } from "../tables.fixture";
import type { IsolationCases } from "../isolation.fixture";

const TODAY = "2026-01-05";

async function sendForA({ asA }: Harness): Promise<void> {
  await asA.mutation(api.coach.chat.send, {
    question: "secret question",
    analyticsConsent: false,
  });
}

async function threadOfA({ asA }: Harness): Promise<string> {
  const threadId = await asA.query(api.coach.chat.thread, {});
  if (!threadId) throw new Error("A has no thread");
  return threadId;
}

async function turnsOfA({ t, userAId }: Harness) {
  return await t.run((ctx) =>
    ctx.db
      .query("coachTurns")
      .withIndex("by_user_started", (q) => q.eq("userId", userAId))
      .collect(),
  );
}

async function pendingApprovalForA(h: Harness): Promise<string> {
  await sendForA(h);
  const threadId = await threadOfA(h);
  await h.t.run(async (ctx) => {
    const { messageId, message } = await coachAgent.saveMessage(ctx, {
      threadId,
      userId: h.userAId,
      message: {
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
            approvalId: "approval1",
            toolCallId: "close1",
          },
        ],
      },
    });
    await ctx.db.insert("coachTurns", {
      userId: h.userAId,
      threadId,
      runId: messageId,
      order: message.order,
      startedAt: Date.now(),
      analyticsConsent: false,
    });
  });
  return threadId;
}

async function runWithWriteForA(h: Harness): Promise<string> {
  await sendForA(h);
  const [turn] = await turnsOfA(h);
  const runId = turn.runId ?? "";
  await h.t.mutation(internal.coach.writes.logEstimatedMeal, {
    userId: h.userAId,
    runId,
    today: TODAY,
    input: {
      name: "Secret juice",
      category: "breakfast",
      protein_g: 1,
      fat_g: 0,
      carbs_g: 20,
      confirmed: true,
    },
  });
  return runId;
}

async function liveMealsOfA({ t, userAId }: Harness) {
  return (await t.run((ctx) => ctx.db.query("meals").collect())).filter(
    (meal) => meal.userId === userAId && meal.deletedAt === undefined,
  );
}

async function expectThreadDenied(
  run: (threadId: string) => Promise<unknown>,
  threadId: string,
) {
  await expect(run(threadId)).rejects.toThrow("Conversation not found");
}

export const isolationCases: IsolationCases = {
  "coach/chat:thread": async (h) => {
    await sendForA(h);
    expect(await h.asB.query(api.coach.chat.thread, {})).toBe(null);
  },
  "coach/chat:busy": async (h) => {
    await sendForA(h);
    expect(await h.asA.query(api.coach.chat.busy, {})).toBe(true);
    expect(await h.asB.query(api.coach.chat.busy, {})).toBe(false);
  },
  "coach/capability:toolsAvailable": async (h) => {
    await h.t.run((ctx) =>
      ctx.db.insert(
        "aiCredentials",
        ownedFixtures.aiCredentials({ userId: h.userAId }),
      ),
    );
    expect(await h.asB.action(api.coach.capability.toolsAvailable, {})).toBe(
      false,
    );
  },
  "coach/chat:status": async (h) => {
    await h.t.run((ctx) =>
      ctx.db.insert("profiles", {
        userId: h.userAId as Id<"users">,
        sex: "male",
        timezone: "Asia/Ho_Chi_Minh",
        dayCutoffHour: 4,
        diningMode: "cooks",
        createdAt: 0,
        updatedAt: 0,
      }),
    );
    expect(await h.asB.query(api.coach.chat.status, {})).toMatchObject({
      diningMode: null,
    });
  },
  "coach/chat:messages": async (h) => {
    await sendForA(h);
    await expectThreadDenied(
      (threadId) =>
        h.asB.query(api.coach.chat.messages, {
          threadId,
          paginationOpts: { cursor: null, numItems: 10 },
        }),
      await threadOfA(h),
    );
  },
  "coach/chat:turns": async (h) => {
    await sendForA(h);
    await expectThreadDenied(
      (threadId) => h.asB.query(api.coach.chat.turns, { threadId }),
      await threadOfA(h),
    );
  },
  "coach/chat:approval": async (h) => {
    const threadId = await pendingApprovalForA(h);
    await expectThreadDenied(
      (id) => h.asB.query(api.coach.chat.approval, { threadId: id }),
      threadId,
    );
    expect(
      await h.asA.query(api.coach.chat.approval, { threadId }),
    ).toMatchObject({ approvalIds: ["approval1"] });
  },
  "coach/chat:send": async (h) => {
    await sendForA(h);
    await h.asB.mutation(api.coach.chat.send, {
      question: "B question",
      analyticsConsent: false,
    });
    const threadOfB = await h.asB.query(api.coach.chat.thread, {});
    expect(threadOfB).not.toBe(await threadOfA(h));
    expect(await turnsOfA(h)).toHaveLength(1);
  },
  "coach/chat:decide": async (h) => {
    const threadId = await pendingApprovalForA(h);
    await expect(
      h.asB.mutation(api.coach.chat.decide, { approved: true }),
    ).rejects.toThrow("Nothing is waiting for a decision");
    expect(
      await h.asA.query(api.coach.chat.approval, { threadId }),
    ).toMatchObject({ approvalIds: ["approval1"] });
  },
  "coach/chat:stop": async (h) => {
    await sendForA(h);
    await h.asB.mutation(api.coach.chat.stop, {});
    const [turn] = await turnsOfA(h);
    expect(turn.endedAt).toBeUndefined();
  },
  "coach/chat:retry": async (h) => {
    await sendForA(h);
    const [turn] = await turnsOfA(h);
    await h.t.run((ctx) =>
      ctx.db.patch("coachTurns", turn._id, {
        endedAt: Date.now(),
        outcome: "failed",
      }),
    );
    expect(await h.asB.mutation(api.coach.chat.retry, {})).toBe(false);
    const [after] = await turnsOfA(h);
    expect(after.outcome).toBe("failed");
  },
  "coach/chat:clear": async (h) => {
    await sendForA(h);
    const threadId = await threadOfA(h);
    await h.asB.mutation(api.coach.chat.clear, {});
    expect(await turnsOfA(h)).toHaveLength(1);
    expect(
      await h.t.query((ctx) =>
        ctx.runQuery(components.agent.threads.getThread, { threadId }),
      ),
    ).not.toBe(null);
  },
  "coach/chat:undoTurn": async (h) => {
    const runId = await runWithWriteForA(h);
    expect(await liveMealsOfA(h)).toHaveLength(1);
    expect(await h.asB.mutation(api.coach.chat.undoTurn, { runId })).toEqual({
      error: UNDO_FAILURES.nothing,
    });
    expect(await liveMealsOfA(h)).toHaveLength(1);
    const [turn] = await turnsOfA(h);
    expect(turn.undoneAt).toBeUndefined();
  },
};
