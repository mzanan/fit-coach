import { and, eq } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db, schema } from "@/lib/db";
import { runWithDbContext } from "@/lib/db/context";
import { maintenanceJobKey, runMaintenanceJob } from "@/lib/jobs/maintenanceJob";

const owner = new Client({ connectionString: process.env.DATABASE_URL_UNPOOLED });
const userId = `dbtest-j-${crypto.randomUUID()}`;
const runDate = "2026-11-19";

beforeAll(async () => {
  if (process.env.DB_TESTS !== "1") throw new Error("Set DB_TESTS=1 and point .env.local at a dev database");
  await owner.connect();
  await owner.query(
    `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt") values ($1, $1, $2, true, now(), now())`,
    [userId, `${userId}@dbtest.local`],
  );
  await owner.query(`insert into profiles (user_id, created_at, updated_at) values ($1, now(), now())`, [userId]);
});

afterAll(async () => {
  await owner.query(`delete from "user" where id = $1`, [userId]);
  await owner.end();
});

describe("maintenance job", () => {
  it("runs once per user and day, and replays a repeated message", async () => {
    const first = await runMaintenanceJob({ userId, runDate });
    expect(first.replayed).toBe(false);
    expect(await runMaintenanceJob({ userId, runDate })).toEqual({ replayed: true });
    const rows = await runWithDbContext({ userId, source: "cron" }, () =>
      db
        .select()
        .from(schema.write_ledger)
        .where(and(eq(schema.write_ledger.user_id, userId), eq(schema.write_ledger.idempotency_key, maintenanceJobKey(runDate)))),
    );
    expect(rows).toHaveLength(1);
  });

  it("runs again on the next day", async () => {
    expect((await runMaintenanceJob({ userId, runDate: "2026-11-20" })).replayed).toBe(false);
  });
});
