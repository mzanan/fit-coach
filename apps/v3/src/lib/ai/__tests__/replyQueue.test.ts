import { describe, expect, it } from "vitest";
import { jobAlive, nextReplyQueue } from "../replyQueue";

const limits = { queueGraceMs: 45_000, heartbeatDeadMs: 120_000 };

describe("nextReplyQueue", () => {
  it("keeps a fixed setting", () => {
    expect(nextReplyQueue("valkey", "valkey")).toBe("valkey");
    expect(nextReplyQueue("convex", null)).toBe("convex");
  });

  it("alternates from the last turn, starting on Convex", () => {
    expect(nextReplyQueue("alternate", null)).toBe("convex");
    expect(nextReplyQueue("alternate", "convex")).toBe("valkey");
    expect(nextReplyQueue("alternate", "valkey")).toBe("convex");
  });
});

describe("jobAlive", () => {
  it("gives a new job a short grace to reach the queue", () => {
    const job = { state: "new", createdAt: 0 };
    expect(jobAlive(job, 44_000, limits)).toBe(true);
    expect(jobAlive(job, 46_000, limits)).toBe(false);
  });

  it("judges a claimed job by its last heartbeat", () => {
    const job = { state: "claimed", createdAt: 0, heartbeatAt: 100_000 };
    expect(jobAlive(job, 200_000, limits)).toBe(true);
    expect(jobAlive(job, 221_000, limits)).toBe(false);
  });

  it("never treats an ended job as alive", () => {
    expect(jobAlive({ state: "done", createdAt: 0 }, 1, limits)).toBe(false);
  });
});
