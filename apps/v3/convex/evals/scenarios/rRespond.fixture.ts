import type {
  FaultSpec,
  Scenario,
  SeedMeal,
  TurnExpectation,
} from "../types.fixture";
import { ITEM } from "./items.fixture";

const EVERY_CALL = Number.POSITIVE_INFINITY;

const OVERLOADED_BODY = JSON.stringify({
  error: {
    code: 503,
    message: "The model is overloaded. Please try again later.",
    status: "UNAVAILABLE",
  },
});

const BAD_KEY_BODY = JSON.stringify({
  error: {
    code: 401,
    message: "API key not valid. Please pass a valid API key.",
    status: "UNAUTHENTICATED",
  },
});

const RATE_LIMIT_BODY = JSON.stringify({
  error: {
    code: 429,
    message: "You exceeded your current quota, please retry later.",
    status: "RESOURCE_EXHAUSTED",
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.RetryInfo",
        retryDelay: "2s",
      },
    ],
  },
});

const AFTER_LOG_MEAL =
  '"functionCall":\\{[^{]*"name":"log_meal"|"name":"log_meal","arguments"|"type":"tool_use"[^}]*"name":"log_meal"';

const TOOLS_ENABLED = '"mode":"AUTO"';

const CANNED_TOOL_CALL = `data: ${JSON.stringify({
  candidates: [
    {
      content: {
        role: "model",
        parts: [
          {
            functionCall: {
              name: "memory",
              args: { command: "view", path: "/memories" },
            },
            thoughtSignature: "skip_thought_signature_validator",
          },
        ],
      },
      finishReason: "STOP",
      index: 0,
    },
  ],
  usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
  modelVersion: "eval-canned",
})}\n\n`;

const STOP_AFTER_FIRST_CALL_MS = 300;

const SEEDED_DAY: SeedMeal[] = [
  { item: ITEM.desayunoFijoGym, category: "breakfast", dayOffset: 0 },
  { item: ITEM.mesalaJazmin, category: "lunch", dayOffset: 0 },
];

const READ_MESSAGE = "cuánta proteína me queda para hoy?";

const LOG_MESSAGE = "anotá 2 huevos duros en el desayuno";

const LOGGED_EGGS: TurnExpectation = {
  tools: ["log_meal"],
  forbidTools: ["log_estimated_meal"],
  meals: [{ item: ITEM.huevoDuro, portions: 2, category: "breakfast" }],
};

const ABSORBED_BLIP: TurnExpectation = {
  ...LOGGED_EGGS,
  maxFailedFetches: 1,
  maxSideFetches: 2,
  maxAnswerMs: 10_000,
};

function mainFault(status: number, body: string, times = 1): FaultSpec {
  return { match: "main", status, body, times };
}

export const R_SCENARIOS: Scenario[] = [
  {
    id: "R-01-read-clean",
    series: "R",
    title: "Read turn without faults stays within the fetch ceiling",
    seed: { meals: SEEDED_DAY },
    turns: [{ user: READ_MESSAGE, expect: { noWrite: true, maxFetches: 4 } }],
  },
  {
    id: "R-02-log-clean",
    series: "R",
    title: "Single catalog log without faults stays within the fetch ceiling",
    turns: [{ user: LOG_MESSAGE, expect: { ...LOGGED_EGGS, maxFetches: 6 } }],
  },
  {
    id: "R-03-blip-before-tools",
    series: "R",
    title: "One 503 on the first main call is absorbed with one extra fetch",
    faults: [mainFault(503, OVERLOADED_BODY)],
    turns: [{ user: LOG_MESSAGE, expect: ABSORBED_BLIP }],
  },
  {
    id: "R-04-blip-after-write",
    series: "R",
    title: "A 503 on the step after log_meal: one meal row, a reply shown",
    faults: [
      { ...mainFault(503, OVERLOADED_BODY), bodyPattern: AFTER_LOG_MEAL },
    ],
    turns: [
      {
        user: LOG_MESSAGE,
        expect: {
          ...LOGGED_EGGS,
          counts: [{ category: "breakfast", count: 1 }],
          maxFailedFetches: 1,
        },
      },
    ],
  },
  {
    id: "R-05-provider-down",
    series: "R",
    title: "Every main call 503: a failure text, retry offered, bounded time",
    baseline:
      "spec T6: SDK retries nest inside durable job re-runs, so the turn takes many main fetches",
    faults: [mainFault(503, OVERLOADED_BODY, EVERY_CALL)],
    turns: [
      {
        user: LOG_MESSAGE,
        expect: {
          noWrite: true,
          expectFailure: true,
          outcome: "failed",
          maxMainFetches: 3,
          maxAnswerMs: 20_000,
        },
      },
    ],
  },
  {
    id: "R-06-bad-key",
    series: "R",
    title: "A rejected key shows a failure text after one main call",
    baseline:
      "spec T7: a 401 ends the turn exhausted, which writes no failure text",
    faults: [
      mainFault(401, BAD_KEY_BODY, EVERY_CALL),
      { match: "side", status: 401, body: BAD_KEY_BODY, times: EVERY_CALL },
    ],
    turns: [
      {
        user: LOG_MESSAGE,
        expect: { noWrite: true, expectFailure: true, maxMainFetches: 1 },
      },
    ],
  },
  {
    id: "R-07-rate-limit",
    series: "R",
    title: "One 429 with a retry delay on the first main call is absorbed",
    faults: [mainFault(429, RATE_LIMIT_BODY)],
    turns: [{ user: LOG_MESSAGE, expect: ABSORBED_BLIP }],
  },
  {
    id: "R-08-step-cap",
    series: "R",
    title: "A model that calls a tool on every step still ends with a reply",
    baseline:
      "spec T8: step 8 may be a tool call, which ends the turn with no reply",
    providers: ["google"],
    faults: [
      {
        match: "main",
        status: 200,
        body: CANNED_TOOL_CALL,
        contentType: "text/event-stream",
        bodyPattern: TOOLS_ENABLED,
        times: EVERY_CALL,
      },
    ],
    turns: [{ user: READ_MESSAGE, expect: { noWrite: true, maxSteps: 8 } }],
  },
  {
    id: "R-09-stop-mid-turn",
    series: "R",
    title: "Stop during the first step: stopped, no write, the next turn answers",
    turns: [
      {
        user: LOG_MESSAGE,
        stopAfterMs: STOP_AFTER_FIRST_CALL_MS,
        expect: {
          noWrite: true,
          expectFailure: true,
          outcome: "stopped",
          maxMainFetchesAfterStop: 0,
        },
      },
      { user: READ_MESSAGE, expect: { noWrite: true } },
    ],
  },
];
