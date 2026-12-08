import { ConvexClient } from "convex/browser";
import {
  VALKEY_HEARTBEAT_MS,
  VALKEY_MAX_DELIVERIES,
  VALKEY_RECLAIM_IDLE_MS,
} from "@/lib/ai/limits";
import { loadConfig } from "./config";
import { startConsumer } from "./consumer";
import { workerGateway } from "./gateway";
import { glideJobStream } from "./jobStream";
import { log } from "./log";
import { startRelay } from "./relay";
import { jobRunner } from "./runJob";
import { modelReply } from "./modelReply";

const BLOCK_MS = 5000;

async function main() {
  const config = loadConfig();
  const client = new ConvexClient(config.convexUrl);
  const gateway = workerGateway(client, config.workerKey);
  const stream = await glideJobStream({
    host: config.valkeyHost,
    port: config.valkeyPort,
    consumer: config.consumer,
    blockMs: BLOCK_MS,
  });
  await stream.ensureGroup();
  const stopRelay = startRelay(gateway, stream);
  const stopConsumer = startConsumer(
    stream,
    jobRunner({
      gateway,
      stream,
      generate: modelReply(config.encryptionKey),
      maxDeliveries: VALKEY_MAX_DELIVERIES,
      heartbeatMs: VALKEY_HEARTBEAT_MS,
    }),
    {
      concurrency: config.concurrency,
      blockMs: BLOCK_MS,
      heartbeatMs: VALKEY_HEARTBEAT_MS,
      reclaimMs: VALKEY_HEARTBEAT_MS,
      reclaimIdleMs: VALKEY_RECLAIM_IDLE_MS,
    },
  );
  log("worker_started", { consumer: config.consumer });

  const shutdown = async (signal: string) => {
    log("worker_stopping", { signal });
    stopRelay();
    await stopConsumer();
    stream.close();
    await client.close();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  log("worker_crashed", { error: String(error) });
  process.exit(1);
});
