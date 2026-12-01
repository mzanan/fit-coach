import { callApp } from "./app.mjs";

export async function handler(event) {
  const batchItemFailures = [];
  for (const record of event.Records ?? []) {
    try {
      const { userId, runDate } = JSON.parse(record.body);
      const result = await callApp("/api/jobs/maintenance", {
        method: "POST",
        body: JSON.stringify({ userId, runDate }),
      });
      console.log(`maintenance ${runDate} ${result.replayed ? "already done" : "done"} for one user`);
    } catch (error) {
      console.error(`maintenance message ${record.messageId} failed: ${error instanceof Error ? error.message : error}`);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}
