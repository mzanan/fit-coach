import type {
  LanguageModelV4,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";

const NO_USAGE = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
};

export const STATIC_REPLY_PROVIDER = "fit-coach";

export function staticReplyModel(text: string): LanguageModelV4 {
  const finishReason = { unified: "stop" as const, raw: undefined };
  return {
    specificationVersion: "v4",
    provider: STATIC_REPLY_PROVIDER,
    modelId: "rule-based",
    supportedUrls: {},
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason,
      usage: NO_USAGE,
      warnings: [],
    }),
    doStream: async () => {
      const parts: LanguageModelV4StreamPart[] = [
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "reply" },
        { type: "text-delta", id: "reply", delta: text },
        { type: "text-end", id: "reply" },
        { type: "finish", finishReason, usage: NO_USAGE },
      ];
      return {
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      };
    },
  };
}
