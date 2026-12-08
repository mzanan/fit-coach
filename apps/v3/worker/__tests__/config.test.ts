import { describe, expect, it } from "vitest";
import { loadConfig } from "../config";

const base = {
  NEXT_PUBLIC_CONVEX_URL: "http://127.0.0.1:3210",
  WORKER_KEY: "k",
};

describe("loadConfig", () => {
  it("treats blank Valkey values as unset", () => {
    const config = loadConfig({
      ...base,
      VALKEY_HOST: "",
      VALKEY_PORT: "",
      VALKEY_CONSUMER: " ",
      VALKEY_CONCURRENCY: "",
    });
    expect(config.valkeyHost).toBe("127.0.0.1");
    expect(config.valkeyPort).toBe(6379);
    expect(config.consumer).toMatch(/^worker-/);
    expect(config.concurrency).toBe(3);
  });

  it("refuses a concurrency that would never consume", () => {
    expect(() => loadConfig({ ...base, VALKEY_CONCURRENCY: "0" })).toThrow(
      "VALKEY_CONCURRENCY must be a positive integer",
    );
    expect(() => loadConfig({ ...base, VALKEY_CONCURRENCY: "two" })).toThrow();
  });
});
