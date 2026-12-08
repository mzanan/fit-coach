import type { JobId, WorkerGateway } from "./gateway";
import type { JobStream } from "./jobStream";
import { log } from "./log";

const RESYNC_MS = 10_000;

export function startRelay(gateway: WorkerGateway, stream: JobStream) {
  const inFlight = new Set<JobId>();

  async function relay(jobId: JobId) {
    if (inFlight.has(jobId)) return;
    inFlight.add(jobId);
    try {
      await stream.add(jobId);
      await gateway.markQueued(jobId);
      log("relayed", { jobId });
    } catch (error) {
      log("relay_failed", { jobId, error: String(error) });
    } finally {
      inFlight.delete(jobId);
    }
  }

  function relayAll(jobIds: JobId[]) {
    for (const jobId of jobIds) void relay(jobId);
  }

  const unsubscribe = gateway.onPending(relayAll);
  const resync = setInterval(() => {
    gateway
      .pending()
      .then(relayAll, (error) =>
        log("resync_failed", { error: String(error) }),
      );
  }, RESYNC_MS);

  return () => {
    clearInterval(resync);
    unsubscribe();
  };
}
