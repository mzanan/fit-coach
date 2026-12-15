import { describe, expect, it } from "vitest";
import {
  resolveWriteDay,
  splitWriteDay,
  writeDayAccepted,
} from "@/lib/writeDay";

const TODAY = "2026-12-15";

describe("resolveWriteDay", () => {
  it("uses today when no day is given", () => {
    expect(resolveWriteDay(undefined, TODAY)).toEqual({ ok: true, day: TODAY });
    expect(resolveWriteDay(null, TODAY)).toEqual({ ok: true, day: TODAY });
  });

  it("accepts today and any earlier day", () => {
    expect(resolveWriteDay("2026-12-14", TODAY)).toEqual({
      ok: true,
      day: "2026-12-14",
    });
    expect(resolveWriteDay("2025-01-31", TODAY)).toEqual({
      ok: true,
      day: "2025-01-31",
    });
    expect(resolveWriteDay(TODAY, TODAY)).toEqual({ ok: true, day: TODAY });
  });

  it("refuses a future day", () => {
    const result = resolveWriteDay("2026-12-16", TODAY);
    expect(result.ok).toBe(false);
  });

  it("refuses something that is not a real day", () => {
    for (const value of ["2026-02-30", "yesterday", "2026-1-5", 20261214, ""]) {
      expect(resolveWriteDay(value, TODAY).ok).toBe(false);
    }
  });
});

describe("splitWriteDay", () => {
  it("takes the day out of the tool input", () => {
    expect(splitWriteDay({ steps: 9000, day: "2026-12-14" })).toEqual({
      day: "2026-12-14",
      rest: { steps: 9000 },
    });
    expect(splitWriteDay({ steps: 9000 })).toEqual({
      day: undefined,
      rest: { steps: 9000 },
    });
  });
});

describe("writeDayAccepted", () => {
  it("accepts no day, today and a past day, and refuses a future or invalid one", () => {
    expect(writeDayAccepted({ steps: 1 }, "2026-03-03")).toBe(true);
    expect(writeDayAccepted({ day: "2026-03-02" }, "2026-03-03")).toBe(true);
    expect(writeDayAccepted({ day: "2026-03-04" }, "2026-03-03")).toBe(false);
    expect(writeDayAccepted({ day: "2026-02-30" }, "2026-03-03")).toBe(false);
  });
});
