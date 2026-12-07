import { OpenTelemetry } from "@ai-sdk/otel";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { TracerProvider } from "@opentelemetry/sdk-trace";
import { PostHogSpanProcessor } from "@posthog/ai/otel";
import { registerTelemetry } from "ai";
import { POSTHOG_INGEST_HOST } from "@/lib/analytics";
import { env } from "../_generated/server";

const SERVICE_NAME = "fit-coach-v3-convex";

const telemetryState = globalThis as typeof globalThis & {
  fitCoachConvexAiSpans?: PostHogSpanProcessor;
};

function spanProcessor(): PostHogSpanProcessor | undefined {
  const token = env.POSTHOG_PROJECT_TOKEN;
  if (!token) return undefined;
  if (telemetryState.fitCoachConvexAiSpans) {
    return telemetryState.fitCoachConvexAiSpans;
  }
  const processor = new PostHogSpanProcessor({
    projectToken: token,
    host: POSTHOG_INGEST_HOST,
    privacyMode: true,
  });
  telemetryState.fitCoachConvexAiSpans = processor;
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ "service.name": SERVICE_NAME }),
    spanProcessors: [processor],
  });
  registerTelemetry(
    new OpenTelemetry({
      tracer: provider.getTracer(SERVICE_NAME),
      enrichSpan: ({ runtimeContext }) => ({
        "posthog.distinct_id":
          typeof runtimeContext?.distinctId === "string"
            ? runtimeContext.distinctId
            : undefined,
      }),
    }),
  );
  return processor;
}

export function aiCallTelemetry(
  distinctId: string | undefined,
  functionId: string,
) {
  spanProcessor();
  return {
    runtimeContext: { distinctId },
    telemetry: {
      functionId,
      recordInputs: false,
      recordOutputs: false,
      includeRuntimeContext: { distinctId: true },
    },
  };
}

export async function flushAiTelemetry(): Promise<void> {
  const processor = telemetryState.fitCoachConvexAiSpans;
  if (!processor) return;
  try {
    await processor.forceFlush();
  } catch (error) {
    console.error("ai telemetry flush failed", error);
  }
}
