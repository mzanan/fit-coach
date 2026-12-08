import type { ConvexClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { WorkerPlan } from "../convex/coach/workerTurn";

export type JobId = Id<"coachJobs">;

export function workerGateway(client: ConvexClient, workerKey: string) {
  return {
    onPending(callback: (jobIds: JobId[]) => void) {
      return client.onUpdate(api.coach.worker.pending, { workerKey }, callback);
    },
    pending() {
      return client.query(api.coach.worker.pending, { workerKey });
    },
    markQueued(jobId: JobId) {
      return client.mutation(api.coach.worker.markQueued, { workerKey, jobId });
    },
    claim(jobId: JobId, entryId: string) {
      return client.mutation(api.coach.worker.claim, {
        workerKey,
        jobId,
        entryId,
      });
    },
    progress(jobId: JobId, attempt: number, text?: string) {
      return client.mutation(api.coach.worker.progress, {
        workerKey,
        jobId,
        attempt,
        text,
      });
    },
    saveStep(
      jobId: JobId,
      attempt: number,
      stepIndex: number,
      messages: unknown[],
    ) {
      return client.mutation(api.coach.worker.saveStep, {
        workerKey,
        jobId,
        attempt,
        stepIndex,
        messages: JSON.stringify(messages),
      });
    },
    prepare(jobId: JobId, attempt: number): Promise<WorkerPlan> {
      return client.action(api.coach.workerTurn.prepare, {
        workerKey,
        jobId,
        attempt,
      });
    },
    context(jobId: JobId, attempt: number) {
      return client.action(api.coach.workerTurn.context, {
        workerKey,
        jobId,
        attempt,
      });
    },
    read(
      jobId: JobId,
      attempt: number,
      call: { tool: string; input: unknown; today: string },
    ) {
      return client.query(api.coach.workerTurn.read, {
        workerKey,
        jobId,
        attempt,
        tool: call.tool,
        input: JSON.stringify(call.input ?? {}),
        today: call.today,
      });
    },
    write(
      jobId: JobId,
      attempt: number,
      call: {
        stepIndex: number;
        toolCallId: string;
        inThread: boolean;
        tool: string;
        input: unknown;
        today: string;
        allowWrite: boolean;
      },
    ) {
      return client.mutation(api.coach.workerTurn.write, {
        workerKey,
        jobId,
        attempt,
        ...call,
        input: JSON.stringify(call.input ?? {}),
      });
    },
    complete(
      jobId: JobId,
      attempt: number,
      outcome: "answered" | "awaiting" | "failed",
      reason: string,
    ) {
      return client.mutation(api.coach.worker.complete, {
        workerKey,
        jobId,
        attempt,
        outcome,
        reason,
      });
    },
  };
}

export type WorkerGateway = ReturnType<typeof workerGateway>;
