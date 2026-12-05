export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { registerAiTelemetry } = await import("@/lib/ai/telemetry");
  registerAiTelemetry();
}
