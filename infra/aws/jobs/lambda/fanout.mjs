import { SendMessageBatchCommand, SQSClient } from "@aws-sdk/client-sqs";

import { callApp } from "./app.mjs";

const sqs = new SQSClient({});
const SQS_BATCH = 10;

export async function handler(event) {
  const runDate = typeof event?.runDate === "string" ? event.runDate : new Date().toISOString().slice(0, 10);
  const { userIds } = await callApp("/api/jobs/users");
  for (let start = 0; start < userIds.length; start += SQS_BATCH) {
    const batch = userIds.slice(start, start + SQS_BATCH);
    const result = await sqs.send(
      new SendMessageBatchCommand({
        QueueUrl: process.env.QUEUE_URL,
        Entries: batch.map((userId, index) => ({ Id: String(index), MessageBody: JSON.stringify({ userId, runDate }) })),
      }),
    );
    if (result.Failed?.length) throw new Error(`${result.Failed.length} maintenance messages were not queued`);
  }
  console.log(`queued maintenance for ${userIds.length} users, run date ${runDate}`);
  return { queued: userIds.length, runDate };
}
