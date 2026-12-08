import type { JobStream, StreamEntry } from "./jobStream";
import { log } from "./log";

export interface ConsumerOptions {
  concurrency: number;
  blockMs: number;
  heartbeatMs: number;
  reclaimMs: number;
  reclaimIdleMs: number;
}

export type EntryHandler = (entry: StreamEntry) => Promise<void>;

export function startConsumer(
  stream: JobStream,
  handle: EntryHandler,
  options: ConsumerOptions,
) {
  const active = new Map<string, Promise<void>>();
  let stopped = false;

  function run(entry: StreamEntry) {
    if (active.has(entry.entryId)) return;
    const work = handle(entry)
      .catch((error) =>
        log("entry_failed", { entryId: entry.entryId, error: String(error) }),
      )
      .finally(() => active.delete(entry.entryId));
    active.set(entry.entryId, work);
  }

  const free = () => options.concurrency - active.size;

  async function loop() {
    for (const entry of await stream.ownPending(options.concurrency)) {
      run(entry);
    }
    while (!stopped) {
      if (free() <= 0) {
        await Promise.race(active.values());
        continue;
      }
      try {
        for (const entry of await stream.read(free(), options.blockMs)) {
          run(entry);
        }
      } catch (error) {
        if (!stopped) log("read_failed", { error: String(error) });
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }

  const heartbeat = setInterval(() => {
    const ids = [...active.keys()];
    if (!ids.length) return;
    stream
      .extend(ids)
      .catch((error) => log("extend_failed", { error: String(error) }));
  }, options.heartbeatMs);

  const reclaim = setInterval(() => {
    if (free() <= 0) return;
    stream
      .reclaim(options.reclaimIdleMs, free())
      .then((entries) => {
        for (const entry of entries) {
          log("reclaimed", { entryId: entry.entryId, jobId: entry.jobId });
          run(entry);
        }
      })
      .catch((error) => log("reclaim_failed", { error: String(error) }));
  }, options.reclaimMs);

  const done = loop();

  return async () => {
    stopped = true;
    clearInterval(heartbeat);
    clearInterval(reclaim);
    await Promise.allSettled(active.values());
    await done.catch(() => {});
  };
}
