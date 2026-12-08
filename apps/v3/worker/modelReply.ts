import { stepCountIs, streamText, type ModelMessage } from "ai";
import { COACH_MAX_TOOL_STEPS } from "@/lib/ai/limits";
import {
  coachMaxOutputTokens,
  gatewayReasoning,
  reasoningOptions,
  resolveModel,
  type ModelRef,
} from "@/lib/ai/models";
import type { AiProvider, ReasoningEffort } from "@/lib/ai/options";
import { credentialAad, decryptSecret } from "@/lib/secretCrypto";
import type { Generate } from "./runJob";
import { workerTools } from "./tools";

const PROGRESS_MS = 250;

export function modelReply(encryptionKey: string | undefined): Generate {
  return async (job, gateway) => {
    const plan = await gateway.prepare(job.jobId, job.attempt);
    if (plan.kind === "cancelled") return "answered";
    if (plan.kind === "static") {
      await gateway.progress(job.jobId, job.attempt, plan.text);
      await gateway.saveStep(job.jobId, job.attempt, plan.steps, [
        { role: "assistant", content: [{ type: "text", text: plan.text }] },
      ]);
      return "answered";
    }
    if (!encryptionKey) throw new Error("INTEGRATIONS_ENC_KEY is not set");
    const apiKey = await decryptSecret(
      plan.apiKeyEnc,
      credentialAad(plan.userId, plan.provider),
      { primary: encryptionKey },
    );
    const ref: ModelRef = {
      provider: plan.provider as AiProvider,
      model: plan.model,
      apiKey,
      reasoningEffort: plan.reasoningEffort as ReasoningEffort,
      userId: plan.userId,
    };
    const model = resolveModel(
      plan.routeOnly ? { ...ref, routeOnly: plan.routeOnly } : ref,
    );
    for (
      let stepIndex = plan.steps;
      stepIndex < COACH_MAX_TOOL_STEPS;
      stepIndex++
    ) {
      const raw = await gateway.context(job.jobId, job.attempt);
      if (raw === null) return "answered";
      const result = streamText({
        model,
        system: plan.instructions,
        messages: JSON.parse(raw) as ModelMessage[],
        tools: workerTools({
          gateway,
          jobId: job.jobId,
          attempt: job.attempt,
          stepIndex,
          today: plan.today,
          allowWrite: plan.allowWrite,
        }),
        stopWhen: stepCountIs(1),
        providerOptions: reasoningOptions(ref),
        reasoning: gatewayReasoning(ref),
        maxOutputTokens: coachMaxOutputTokens(ref),
        abortSignal: job.signal,
      });
      let text = "";
      let sentAt = 0;
      let awaiting = false;
      for await (const part of result.fullStream) {
        if (part.type === "error") throw part.error;
        if (part.type === "tool-approval-request") awaiting = true;
        if (part.type !== "text-delta") continue;
        text += part.text;
        if (Date.now() - sentAt >= PROGRESS_MS) {
          sentAt = Date.now();
          await gateway.progress(job.jobId, job.attempt, text);
        }
      }
      const saved = await gateway.saveStep(
        job.jobId,
        job.attempt,
        stepIndex,
        await result.responseMessages,
      );
      if (saved.cancelled || awaiting)
        return awaiting ? "awaiting" : "answered";
      if ((await result.finishReason) !== "tool-calls") return "answered";
    }
    return "answered";
  };
}
