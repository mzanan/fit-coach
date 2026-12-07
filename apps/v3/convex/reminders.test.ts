import { describe, expect, it } from "vitest";
import { noonOfDayMs } from "@/lib/bodyInputs";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { insertScanAt } from "./testing/body.fixture";
import type { Harness } from "./testing/harness.fixture";
import { setup } from "./testing/harness.fixture";

const today = "2026-12-06";

async function insertRule(
  h: Harness,
  userId: Id<"users">,
  key: string,
  value: string,
  active = true,
) {
  await h.t.run((ctx) =>
    ctx.db.insert("userRules", { userId, createdAt: 1, key, value, active }),
  );
}

async function insertMeasurementOn(
  h: Harness,
  userId: Id<"users">,
  type: string,
  logicalDay: string,
) {
  await h.t.run((ctx) =>
    ctx.db.insert("bodyMeasurements", {
      userId,
      createdAt: 1,
      type,
      value: 80,
      logicalDay,
    }),
  );
}

describe("reminders", () => {
  it("flags overdue and upcoming cadences from the last record", async () => {
    const h = await setup();
    await insertMeasurementOn(h, h.userAId, "waist", "2026-11-20");
    await insertMeasurementOn(h, h.userAId, "photo", "2026-11-10");
    const items = await h.asA.query(api.reminders.upcoming, { today });
    expect(items).toEqual([
      {
        type: "photo",
        label: "Progress photo",
        status: "upcoming",
        due_day: "2026-12-08",
        last_day: "2026-11-10",
      },
      {
        type: "waist",
        label: "Waist measurement",
        status: "overdue",
        due_day: "2026-12-04",
        last_day: "2026-11-20",
      },
    ]);
  });

  it("uses active rules for cadences and treatment end dates", async () => {
    const h = await setup();
    await insertMeasurementOn(h, h.userAId, "waist", "2026-11-20");
    await insertScanAt(h, h.userAId, noonOfDayMs("2026-11-01"), 80);
    await insertRule(h, h.userAId, "waist_reminder_days", "0");
    await insertRule(h, h.userAId, "inbody_reminder_days", "30");
    await insertRule(h, h.userAId, "minoxidil_end_date", "2026-12-07");
    await insertRule(h, h.userAId, "creatine_end_date", "2026-12-01", false);
    const items = await h.asA.query(api.reminders.upcoming, { today });
    expect(items.map((item) => [item.type, item.status, item.due_day])).toEqual(
      [
        ["inbody", "overdue", "2026-12-01"],
        ["treatment_end", "upcoming", "2026-12-07"],
      ],
    );
    expect(await h.asB.query(api.reminders.upcoming, { today })).toEqual([]);
  });
});
