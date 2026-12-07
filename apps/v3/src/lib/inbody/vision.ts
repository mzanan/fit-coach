export interface VisionConfig {
  key: string;
  baseUrl: string;
  model: string;
}

type ContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

interface VisionMessage {
  role: "system" | "user";
  content: string | ContentPart[];
}

export function visionConfigOf(
  vars: Record<string, string | undefined>,
): VisionConfig | null {
  const key = vars.AI_VISION_API_KEY;
  const baseUrl = vars.AI_VISION_BASE_URL;
  const model = vars.AI_VISION_MODEL;
  if (!key || !baseUrl || !model) return null;
  return { key, baseUrl, model };
}

export function parseJsonReply<T>(raw: string): T {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  const start = stripped.indexOf("{");
  const end = stripped.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("AI returned no JSON");
  return JSON.parse(stripped.slice(start, end + 1)) as T;
}

export async function chatJsonVision<T>(
  config: VisionConfig,
  system: string,
  prompt: string,
  imageDataUrl: string,
  maxTokens: number,
): Promise<T> {
  const messages: VisionMessage[] = [
    { role: "system", content: system },
    {
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: imageDataUrl } },
      ],
    },
  ];
  const res = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.key}`,
    },
    body: JSON.stringify({
      model: config.model,
      max_tokens: maxTokens,
      messages,
      response_format: { type: "json_object" },
      reasoning_effort: "none",
    }),
  });
  if (!res.ok) throw new Error(`ai ${res.status}`);
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return parseJsonReply<T>(data.choices?.[0]?.message?.content ?? "");
}
