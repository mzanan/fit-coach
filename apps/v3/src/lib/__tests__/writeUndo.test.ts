import { describe, expect, it } from "vitest";

import { coachWriteKey, runIdOfKey, undoKey } from "@/lib/coachWriteKeys";
import { CASCADE_LINKS, cascadeChildTables, planUndo, type RecordedChange } from "@/lib/writeUndo";

function change(partial: Partial<RecordedChange>): RecordedChange {
  return { id: 1, table_name: "meals", op: "insert", row_id: "m1", before: null, after: { id: "m1" }, ...partial };
}

describe("planUndo", () => {
  it("reverts in reverse order: inserts are deleted, updates restored, deletes reinserted", () => {
    const plan = planUndo(
      [
        change({ id: 1, op: "insert", row_id: "m1", after: { id: "m1", user_id: "u" } }),
        change({ id: 2, table_name: "days", op: "update", row_id: "d1", before: { id: "d1", user_id: "u", steps: null } }),
        change({ id: 3, op: "delete", row_id: "m0", before: { id: "m0", user_id: "u" } }),
      ],
      [],
    );
    expect(plan.ok && plan.steps.map((step) => step.kind)).toEqual(["reinsert", "restore", "delete"]);
  });

  it("refuses when a row changed after the write", () => {
    expect(planUndo([change({})], [change({ id: 9, op: "update" })])).toEqual({ ok: false, reason: "changed" });
  });

  it("refuses tables outside the allowlist and empty plans", () => {
    expect(planUndo([change({ table_name: "user" })], [])).toEqual({ ok: false, reason: "unsupported" });
    expect(planUndo([], [])).toEqual({ ok: false, reason: "nothing" });
  });

  it("refuses when the user added a child row that deleting the parent would cascade", () => {
    const plan = planUndo(
      [change({ table_name: "workouts", row_id: "w1", after: { id: "w1", user_id: "u" } })],
      [change({ id: 9, table_name: "workout_exercises", row_id: "e9", after: { id: "e9", workout_id: "w1" } })],
    );
    expect(plan).toEqual({ ok: false, reason: "changed" });
  });

  it("ignores later child rows of parents it does not delete", () => {
    const plan = planUndo(
      [change({ table_name: "workouts", row_id: "w1", after: { id: "w1", user_id: "u" } })],
      [change({ id: 9, table_name: "workout_exercises", row_id: "e9", after: { id: "e9", workout_id: "w2" } })],
    );
    expect(plan.ok).toBe(true);
  });

  it("reads the cascade links from the schema", () => {
    expect(CASCADE_LINKS).toEqual(
      expect.arrayContaining([
        { parent: "workouts", child: "workout_exercises", column: "workout_id" },
        { parent: "workout_exercises", child: "workout_sets", column: "exercise_id" },
      ]),
    );
    expect(cascadeChildTables([{ table_name: "workout_exercises", op: "insert" }])).toEqual(["workout_sets"]);
  });

  it("keys a profile row by user_id", () => {
    const plan = planUndo(
      [change({ table_name: "profiles", op: "update", row_id: "u", before: { user_id: "u", current_location: null } })],
      [],
    );
    expect(plan.ok && plan.steps[0]).toMatchObject({ kind: "restore", keyColumn: "user_id", key: "u" });
  });
});

describe("coach write keys", () => {
  it("reads the run id back from a write key", () => {
    expect(runIdOfKey(coachWriteKey("msg1", "toolu_1"))).toBe("msg1");
    expect(runIdOfKey(undoKey("msg1"))).toBeNull();
    expect(runIdOfKey(null)).toBeNull();
  });
});
