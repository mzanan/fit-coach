import { describe, expect, it } from "vitest";

import { isJobRequest } from "@/lib/jobs/jobAuth";

const request = (authorization?: string) =>
  new Request("https://app.test/api/jobs/users", { headers: authorization ? { authorization } : {} });

describe("isJobRequest", () => {
  it("accepts only the exact bearer secret", () => {
    expect(isJobRequest(request("Bearer s3cret"), "s3cret")).toBe(true);
    expect(isJobRequest(request("Bearer wrong!"), "s3cret")).toBe(false);
    expect(isJobRequest(request(), "s3cret")).toBe(false);
  });

  it("rejects everything when the secret is not configured", () => {
    expect(isJobRequest(request("Bearer "), undefined)).toBe(false);
    expect(isJobRequest(request("Bearer "), "")).toBe(false);
  });
});
