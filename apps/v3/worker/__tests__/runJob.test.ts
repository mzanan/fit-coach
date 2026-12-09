import { describe, expect, it, vi } from "vitest";
import type { WorkerGateway } from "../gateway";
import type { JobStream, StreamEntry } from "../jobStream";
import { jobRunner, type Generate } from "../runJob";

const entry: StreamEntry = { entryId: "1-0", jobId: "job1" };

function harness(attempt: number | null, generate: Generate) {
  const gateway = {
    claim: vi.fn<WorkerGateway["claim"]>(async () =>
      attempt === null
        ? null
        : {
            attempt,
            steps: 0,
            kind: "prompt",
            threadId: "thread1",
            promptMessageId: "run1",
          },
    ),
    progress: vi.fn<WorkerGateway["progress"]>(async () => ({
      cancelled: false,
    })),
    complete: vi.fn<WorkerGateway["complete"]>(async () => true),
  };
  const stream = {
    ack: vi.fn<JobStream["ack"]>(async () => {}),
    deadLetter: vi.fn<JobStream["deadLetter"]>(async () => {}),
  };
  const run = jobRunner({
    gateway: gateway as unknown as WorkerGateway,
    stream: stream as unknown as JobStream,
    generate,
    maxDeliveries: 3,
    heartbeatMs: 60_000,
  });
  return { gateway, stream, run };
}

describe("jobRunner", () => {
  it("acks and drops an entry the gateway refuses to claim", async () => {
    const generate = vi.fn<Generate>(async () => "answered");
    const { stream, run } = harness(null, generate);
    await run(entry);
    expect(generate).not.toHaveBeenCalled();
    expect(stream.ack).toHaveBeenCalledWith("1-0");
  });

  it("dead-letters a job past its delivery limit and fails the turn", async () => {
    const generate = vi.fn<Generate>(async () => "answered");
    const { gateway, stream, run } = harness(4, generate);
    await run(entry);
    expect(generate).not.toHaveBeenCalled();
    expect(gateway.complete).toHaveBeenCalledWith(
      "job1",
      4,
      "failed",
      "Too many deliveries",
    );
    expect(stream.deadLetter).toHaveBeenCalledWith(entry, "max deliveries");
  });

  it("reports the generate outcome, awaiting included", async () => {
    const { gateway, stream, run } = harness(1, async () => "awaiting");
    await run(entry);
    expect(gateway.complete).toHaveBeenCalledWith(
      "job1",
      1,
      "awaiting",
      "done",
    );
    expect(stream.ack).toHaveBeenCalled();
  });

  it("fails the turn when generation throws", async () => {
    const { gateway, run } = harness(1, async () => {
      throw new Error("provider down");
    });
    await run(entry);
    expect(gateway.complete).toHaveBeenCalledWith(
      "job1",
      1,
      "failed",
      "Error: provider down",
    );
  });

  it("completes nothing when the turn was stopped mid-generation", async () => {
    const { gateway, stream, run } = harness(1, async (job) => {
      await new Promise<void>((resolve) =>
        job.signal.addEventListener("abort", () => resolve()),
      );
      throw new Error("aborted");
    });
    gateway.progress.mockResolvedValue({ cancelled: true });
    vi.useFakeTimers();
    const running = run(entry);
    await vi.advanceTimersByTimeAsync(60_000);
    await running;
    vi.useRealTimers();
    expect(gateway.complete).not.toHaveBeenCalled();
    expect(stream.ack).toHaveBeenCalled();
  });
});
