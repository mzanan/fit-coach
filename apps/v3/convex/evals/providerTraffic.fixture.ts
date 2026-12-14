import {
  isDailyQuota,
  isFailureStatus,
  retryDelayMs,
  shortError,
} from "./providerErrors.fixture";

export interface ProviderTraffic {
  calls: number;
  failures: string[];
  dailyQuotaHit: boolean;
  retryAfterMs: number | undefined;
  restore: () => void;
}

export function trackProviderTraffic(): ProviderTraffic {
  const original = globalThis.fetch;
  const traffic: ProviderTraffic = {
    calls: 0,
    failures: [],
    dailyQuotaHit: false,
    retryAfterMs: undefined,
    restore: () => {
      globalThis.fetch = original;
    },
  };
  globalThis.fetch = async (input, init) => {
    traffic.calls++;
    try {
      const response = await original(input, init);
      if (isFailureStatus(response.status)) {
        const body = await response.clone().text();
        traffic.failures.push(`${response.status} ${shortError(body)}`);
        traffic.retryAfterMs = retryDelayMs(body) ?? traffic.retryAfterMs;
        traffic.dailyQuotaHit ||= isDailyQuota(response.status, body);
      }
      return response;
    } catch (error) {
      traffic.failures.push(`network ${shortError(String(error))}`);
      throw error;
    }
  };
  return traffic;
}
