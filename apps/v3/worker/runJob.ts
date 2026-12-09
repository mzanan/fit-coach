import type { JobId, WorkerGateway } from "./gateway";
import type { JobStream, StreamEntry } from "./jobStream";
import { log } from "./log";

export interface Claimed {
  jobId: JobId;
  attempt: number;
  kind: "prompt" | "approval";
  threadId: string;
  promptMessageId: string;
  signal: AbortSignal;
}

export type GenerateOutcome = "answered" | "awaiting";

export type Generate = (
  job: Claimed,
  gateway: WorkerGateway,
) => Promise<GenerateOutcome>;

export interface RunnerOptions {
  gateway: WorkerGateway;
  stream: JobStream;
  generate: Generate;
  maxDeliveries: number;
  heartbeatMs: number;
}

export function jobRunner(options: RunnerOptions) {
  const { gateway, stream, generate } = options;

  return async (entry: StreamEntry) => {
    const jobId = entry.jobId as JobId;
    const claim = await gateway.claim(jobId, entry.entryId);
    if (!claim) {
      await stream.ack(entry.entryId);
      log("dropped", { jobId, entryId: entry.entryId });
      return;
    }
    const { attempt } = claim;
    if (attempt > options.maxDeliveries) {
      await gateway.complete(jobId, attempt, "failed", "Too many deliveries");
      await stream.deadLetter(entry, "max deliveries");
      log("dead_lettered", { jobId, attempt });
      return;
    }
    log("claimed", { jobId, attempt, kind: claim.kind });
    const abort = new AbortController();
    const beat = setInterval(() => {
      gateway.progress(jobId, attempt).then(
        (result) => {
          if (result.cancelled) abort.abort();
        },
        (error) => log("beat_failed", { jobId, error: String(error) }),
      );
    }, options.heartbeatMs);
    try {
      const outcome = await generate(
        { ...claim, jobId, signal: abort.signal },
        gateway,
      );
      const applied = await gateway.complete(jobId, attempt, outcome, "done");
      log(applied === false ? "superseded" : "completed", {
        jobId,
        attempt,
        outcome,
      });
    } catch (error) {
      if (abort.signal.aborted) {
        log("cancelled", { jobId, attempt });
      } else {
        await gateway.complete(jobId, attempt, "failed", String(error));
        log("failed", { jobId, attempt, error: String(error) });
      }
    } finally {
      clearInterval(beat);
    }
    await stream.ack(entry.entryId);
  };
}
