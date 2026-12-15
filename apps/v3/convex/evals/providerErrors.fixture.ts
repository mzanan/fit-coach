const RETRY_DELAY = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/;

const DAILY_QUOTA = /PerDay/i;

export function isFailureStatus(status: number): boolean {
  return status >= 400;
}

export function retryDelayMs(body: string): number | undefined {
  const match = RETRY_DELAY.exec(body);
  return match ? Math.ceil(Number(match[1]) * 1000) : undefined;
}

export function isDailyQuota(status: number, body: string): boolean {
  return status === 429 && DAILY_QUOTA.test(body);
}

export function shortError(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}
