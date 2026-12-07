interface ExchangeDetail {
  messageId: string;
  promptHash: string;
  promptChars: number;
  inputTokens?: number;
  outputTokens?: number;
}

function parseExchangeDetail(raw: string | null): ExchangeDetail | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ExchangeDetail;
    return typeof parsed?.messageId === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function exchangeSummary(detail: ExchangeDetail): string {
  const tokens =
    detail.inputTokens != null || detail.outputTokens != null
      ? `${detail.inputTokens ?? "?"} in / ${detail.outputTokens ?? "?"} out tokens`
      : "token usage not reported";
  return `${tokens} · prompt ${detail.promptChars} chars (${detail.promptHash}) · msg ${detail.messageId.slice(0, 8)}`;
}

export function eventDetailText(event: {
  kind: string;
  detail: string | null;
}): string | null {
  if (event.kind === "exchange") {
    const parsed = parseExchangeDetail(event.detail);
    return parsed ? exchangeSummary(parsed) : event.detail;
  }
  return event.detail;
}
