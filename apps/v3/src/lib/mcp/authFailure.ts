import type { McpAuthOptions } from "@clerk/mcp-tools/next";

const verificationCodes = new Set([
  "token-expired",
  "token-invalid",
  "token-verification-failed",
  "token-claims-missing",
  "resource-mismatch",
]);

// Clerk messages and arbitrary verifier codes can include private values.
export const logMcpAuthFailure: NonNullable<McpAuthOptions["onAuthFailure"]> = (
  { reason, cause },
  req,
) => {
  const audienceMismatch =
    cause?.code === "token-verification-failed" &&
    /^(?:OAuth audience mismatch\.|Invalid (?:OAuth|JWT) audience claim(?: array)? \(aud\))/.test(
      cause.message,
    );
  const detail = audienceMismatch
    ? "audience-mismatch"
    : cause && verificationCodes.has(cause.code)
      ? cause.code
      : undefined;
  console.warn("[mcp] auth rejected", {
    reason,
    detail,
    method: req.method,
    hasAuthorization: req.headers.has("authorization"),
  });
};
