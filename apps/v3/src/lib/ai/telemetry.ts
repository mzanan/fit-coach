import "server-only";

import { OpenTelemetry } from "@ai-sdk/otel";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { TracerProvider } from "@opentelemetry/sdk-trace";
import { PostHogSpanProcessor } from "@posthog/ai/otel";
import { waitUntil } from "@vercel/functions";
import { registerTelemetry } from "ai";
import { headers } from "next/headers";

import { POSTHOG_INGEST_HOST } from "@/lib/analytics";
import { hasAnalyticsConsent } from "@/lib/consentCookie";

const SERVICE_NAME = "fit-coach-v3";

const telemetryState = globalThis as typeof globalThis & {
  fitCoachAiSpans?: PostHogSpanProcessor;
};

function recordsContent(): boolean {
  return process.env.VERCEL_ENV !== "production";
}

export function registerAiTelemetry(): void {
  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  if (!token || process.env.NODE_ENV !== "production") return;
  if (telemetryState.fitCoachAiSpans) return;
  const processor = new PostHogSpanProcessor({
    projectToken: token,
    host: POSTHOG_INGEST_HOST,
    privacyMode: !recordsContent(),
  });
  telemetryState.fitCoachAiSpans = processor;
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
}

export function flushAiTelemetry(): void {
  const processor = telemetryState.fitCoachAiSpans;
  if (processor) waitUntil(processor.forceFlush());
}

async function consentedDistinctId(
  userId: string | undefined,
): Promise<string | undefined> {
  if (!userId) return undefined;
  try {
    return hasAnalyticsConsent(await headers()) ? userId : undefined;
  } catch {
    return undefined;
  }
}

export async function aiCallTelemetry(
  userId: string | undefined,
  functionId: string,
) {
  const distinctId = await consentedDistinctId(userId);
  const content = recordsContent();
  return {
    runtimeContext: { distinctId },
    telemetry: {
      functionId,
      recordInputs: content,
      recordOutputs: content,
      includeRuntimeContext: { distinctId: true },
    },
  };
}
