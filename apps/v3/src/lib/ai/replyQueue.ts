export const REPLY_QUEUE_NAMES = ["convex", "valkey"] as const;

export type ReplyQueueName = (typeof REPLY_QUEUE_NAMES)[number];

export const REPLY_QUEUE_SETTINGS = [
  ...REPLY_QUEUE_NAMES,
  "alternate",
] as const;

export type ReplyQueueSetting = (typeof REPLY_QUEUE_SETTINGS)[number];

export const COACH_JOB_STATES = [
  "new",
  "queued",
  "claimed",
  "done",
  "failed",
  "cancelled",
] as const;

export type CoachJobState = (typeof COACH_JOB_STATES)[number];

export const OPEN_JOB_STATES = [
  "new",
  "queued",
  "claimed",
] as const satisfies readonly CoachJobState[];

export function isReplyQueueSetting(
  value: unknown,
): value is ReplyQueueSetting {
  return (REPLY_QUEUE_SETTINGS as readonly unknown[]).includes(value);
}

export function replyQueueSettingOf(
  value: string | undefined,
): ReplyQueueSetting {
  return isReplyQueueSetting(value) ? value : "convex";
}

export function isOpenJob(job: { state: CoachJobState }): boolean {
  return (OPEN_JOB_STATES as readonly CoachJobState[]).includes(job.state);
}

export function isLiveValkeyTurn(turn: {
  endedAt?: number;
  queue?: ReplyQueueName;
}): boolean {
  return turn.endedAt === undefined && turn.queue === "valkey";
}

export function stepIdempotencyKey(jobId: string, stepIndex: number): string {
  return `valkey:${jobId}:${stepIndex}`;
}

export function parseStepMessages(raw: string): unknown[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("A step needs at least one message");
  }
  return parsed;
}

export function nextReplyQueue(
  setting: ReplyQueueSetting,
  last: ReplyQueueName | null,
): ReplyQueueName {
  if (setting !== "alternate") return setting;
  return last === "convex" ? "valkey" : "convex";
}

export interface JobLiveness {
  state: string;
  createdAt: number;
  queuedAt?: number;
  claimedAt?: number;
  heartbeatAt?: number;
}

export function jobAlive(
  job: JobLiveness,
  now: number,
  limits: { queueGraceMs: number; heartbeatDeadMs: number },
): boolean {
  if (job.state === "new") return now - job.createdAt < limits.queueGraceMs;
  if (job.state === "queued") {
    return now - (job.queuedAt ?? job.createdAt) < limits.heartbeatDeadMs;
  }
  if (job.state === "claimed") {
    const beat = job.heartbeatAt ?? job.claimedAt ?? job.createdAt;
    return now - beat < limits.heartbeatDeadMs;
  }
  return false;
}

export function isDuplicateDelivery(
  job: { state: string; entryId?: string; heartbeatAt?: number },
  entryId: string,
  now: number,
  reclaimIdleMs: number,
): boolean {
  return (
    job.state === "claimed" &&
    job.entryId !== entryId &&
    now - (job.heartbeatAt ?? 0) < reclaimIdleMs
  );
}
