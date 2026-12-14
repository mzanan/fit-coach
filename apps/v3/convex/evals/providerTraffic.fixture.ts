import {
  isDailyQuota,
  isFailureStatus,
  retryDelayMs,
  shortError,
} from "./providerErrors.fixture";
import {
  NO_TOKENS,
  requestKind,
  responseFacts,
  type FetchKind,
  type TokenUsage,
} from "./providerResponse.fixture";
import type { FaultSpec } from "./types.fixture";

const BODY_READ_TIMEOUT_MS = 60_000;

export interface FetchRecord {
  kind: FetchKind;
  status: number | "network";
  injected: boolean;
  headersMs: number;
  servedModel: string | null;
  usage: TokenUsage;
}

interface ArmedFault {
  spec: FaultSpec;
  pattern: RegExp | null;
  left: number;
}

export interface ProviderTraffic {
  calls: number;
  failures: string[];
  records: FetchRecord[];
  dailyQuotaHit: boolean;
  retryAfterMs: number | undefined;
  arm: (faults: readonly FaultSpec[]) => void;
  disarm: () => void;
  settle: () => Promise<void>;
  restore: () => void;
}

function methodOf(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method;
  return input instanceof Request ? input.method : "GET";
}

function faultResponse(spec: FaultSpec): Response {
  return new Response(spec.body, {
    status: spec.status,
    headers: { "content-type": spec.contentType ?? "application/json" },
  });
}

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) =>
      setTimeout(() => resolve(fallback), BODY_READ_TIMEOUT_MS),
    ),
  ]);
}

export function trackProviderTraffic(): ProviderTraffic {
  const original = globalThis.fetch;
  let armed: ArmedFault[] = [];
  const pending = new Set<Promise<void>>();

  const takeFault = (kind: FetchKind, body: unknown): FaultSpec | null => {
    const text = typeof body === "string" ? body : "";
    const fault = armed.find(
      (entry) =>
        entry.spec.match === kind &&
        entry.left > 0 &&
        (!entry.pattern || entry.pattern.test(text)),
    );
    if (!fault) return null;
    fault.left--;
    return fault.spec;
  };

  const traffic: ProviderTraffic = {
    calls: 0,
    failures: [],
    records: [],
    dailyQuotaHit: false,
    retryAfterMs: undefined,
    arm: (faults) => {
      armed = faults.map((spec) => ({
        spec,
        pattern: spec.bodyPattern ? new RegExp(spec.bodyPattern) : null,
        left: spec.times ?? 1,
      }));
    },
    disarm: () => {
      armed = [];
    },
    settle: async () => {
      await Promise.all([...pending]);
    },
    restore: () => {
      globalThis.fetch = original;
    },
  };

  const readFacts = (record: FetchRecord, response: Response) => {
    const job = withTimeout(response.clone().text(), "")
      .then((body) => {
        const facts = responseFacts(body);
        record.servedModel = facts.servedModel;
        record.usage = facts.usage;
      })
      .catch(() => undefined)
      .finally(() => pending.delete(job));
    pending.add(job);
  };

  globalThis.fetch = async (input, init) => {
    traffic.calls++;
    const started = Date.now();
    const record: FetchRecord = {
      kind: requestKind(methodOf(input, init), init?.body),
      status: "network",
      injected: false,
      headersMs: 0,
      servedModel: null,
      usage: NO_TOKENS,
    };
    traffic.records.push(record);
    const fault = takeFault(record.kind, init?.body);
    if (fault) {
      record.injected = true;
      record.status = fault.status;
      if (isFailureStatus(fault.status)) {
        traffic.failures.push(`${fault.status} injected`);
      }
      return faultResponse(fault);
    }
    try {
      const response = await original(input, init);
      record.status = response.status;
      record.headersMs = Date.now() - started;
      if (isFailureStatus(response.status)) {
        const body = await response.clone().text();
        traffic.failures.push(`${response.status} ${shortError(body)}`);
        traffic.retryAfterMs = retryDelayMs(body) ?? traffic.retryAfterMs;
        traffic.dailyQuotaHit ||= isDailyQuota(response.status, body);
      } else if (record.kind !== "other") {
        readFacts(record, response);
      }
      return response;
    } catch (error) {
      record.headersMs = Date.now() - started;
      traffic.failures.push(`network ${shortError(String(error))}`);
      throw error;
    }
  };
  return traffic;
}
