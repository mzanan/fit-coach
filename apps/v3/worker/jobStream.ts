import { GlideClient, type GlideString } from "@valkey/valkey-glide";

export const JOB_STREAM = "coach:jobs";
export const DEAD_STREAM = "coach:jobs:dead";
export const JOB_GROUP = "workers";

export interface StreamEntry {
  entryId: string;
  jobId: string;
}

export interface JobStream {
  ensureGroup(): Promise<void>;
  add(jobId: string): Promise<void>;
  read(count: number, blockMs: number): Promise<StreamEntry[]>;
  ownPending(count: number): Promise<StreamEntry[]>;
  extend(entryIds: string[]): Promise<void>;
  reclaim(minIdleMs: number, count: number): Promise<StreamEntry[]>;
  ack(entryId: string): Promise<void>;
  deadLetter(entry: StreamEntry, reason: string): Promise<void>;
  close(): void;
}

type Fields = [GlideString, GlideString][] | null;

function jobIdOf(fields: Fields): string | null {
  const pair = fields?.find(([name]) => name.toString() === "jobId");
  return pair ? pair[1].toString() : null;
}

function entriesOf(record: Record<string, Fields>): StreamEntry[] {
  return Object.entries(record).flatMap(([entryId, fields]) => {
    const jobId = jobIdOf(fields);
    return jobId ? [{ entryId, jobId }] : [];
  });
}

export async function glideJobStream(options: {
  host: string;
  port: number;
  consumer: string;
  blockMs: number;
}): Promise<JobStream> {
  const addresses = [{ host: options.host, port: options.port }];
  const commands = await GlideClient.createClient({ addresses });
  const blocking = await GlideClient.createClient({
    addresses,
    requestTimeout: options.blockMs + 5000,
  });
  const { consumer } = options;

  async function readGroup(id: string, count: number, block?: number) {
    const client = block === undefined ? commands : blocking;
    const result = await client.xreadgroup(
      JOB_GROUP,
      consumer,
      { [JOB_STREAM]: id },
      { count, block },
    );
    return (result ?? []).flatMap(({ value }) => entriesOf(value));
  }

  async function entry(entryId: string): Promise<StreamEntry | null> {
    const found = await commands.xrange(
      JOB_STREAM,
      { value: entryId },
      { value: entryId },
    );
    const fields = found?.[entryId] ?? null;
    const jobId = jobIdOf(fields);
    return jobId ? { entryId, jobId } : null;
  }

  async function ack(entryId: string) {
    await commands.xack(JOB_STREAM, JOB_GROUP, [entryId]);
    await commands.xdel(JOB_STREAM, [entryId]);
  }

  return {
    async ensureGroup() {
      try {
        await commands.xgroupCreate(JOB_STREAM, JOB_GROUP, "0", {
          mkStream: true,
        });
      } catch (error) {
        if (!String(error).includes("BUSYGROUP")) throw error;
      }
    },
    async add(jobId) {
      await commands.xadd(JOB_STREAM, [["jobId", jobId]]);
    },
    async read(count, blockMs) {
      return await readGroup(">", count, blockMs);
    },
    async ownPending(count) {
      return await readGroup("0", count);
    },
    async extend(entryIds) {
      if (!entryIds.length) return;
      await commands.xclaimJustId(JOB_STREAM, JOB_GROUP, consumer, 0, entryIds);
    },
    async reclaim(minIdleMs, count) {
      const [, ids] = await commands.xautoclaimJustId(
        JOB_STREAM,
        JOB_GROUP,
        consumer,
        minIdleMs,
        "0-0",
        { count },
      );
      const found = await Promise.all(ids.map(entry));
      return found.filter((item): item is StreamEntry => item !== null);
    },
    ack,
    async deadLetter(item, reason) {
      await commands.xadd(DEAD_STREAM, [
        ["jobId", item.jobId],
        ["entryId", item.entryId],
        ["reason", reason],
      ]);
      await ack(item.entryId);
    },
    close() {
      blocking.close();
      commands.close();
    },
  };
}
