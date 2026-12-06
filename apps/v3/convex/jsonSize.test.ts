import { describe, expect, it } from "vitest";
import {
  assertTextSize,
  JSON_FIELD_MAX_BYTES,
  serializeJson,
} from "./model/jsonSize";

describe("JSON size guard", () => {
  it("returns the serialized value under the limit", () => {
    expect(serializeJson("Routine", { days: [1, 2] })).toBe('{"days":[1,2]}');
    expect(serializeJson("Empty", undefined)).toBe("null");
  });

  it("rejects a value over the default limit", () => {
    expect(() =>
      serializeJson("Routine", { text: "x".repeat(JSON_FIELD_MAX_BYTES) }),
    ).toThrow(`the limit is ${JSON_FIELD_MAX_BYTES}`);
  });

  it("counts UTF-8 bytes, not characters", () => {
    expect(() => assertTextSize("Note", "é".repeat(6), 11)).toThrow(
      "Note is 12 bytes; the limit is 11.",
    );
    expect(assertTextSize("Note", "é".repeat(5), 11)).toBe("ééééé");
  });
});
