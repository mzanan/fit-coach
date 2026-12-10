# Fit Coach

Multi-user nutrition and training tracker (installable PWA) with an AI coach that reads the user's own data through tools and can log meals on their behalf behind an explicit confirmation.

Built mobile-first: the core loop is logging a meal from a personal catalog in a few taps, seeing the day's macros against targets, and asking the coach a question that is answered from real rows, not from a pre-assembled text blob.

> **[WORKFLOW.md](./WORKFLOW.md) documents how this was built**: the review process in front of every merge, the experiments run before each architectural decision, what they measured, the designs that failed, and the implementation details this README leaves out.

## Stack

| Layer   | Choice                                                                                |
| ------- | ------------------------------------------------------------------------------------- |
| App     | Next.js 16 (App Router), React 19, Tailwind v4, Radix primitives                      |
| Data    | Convex: tables, server functions, reactive queries read from the browser, file storage, crons |
| Auth    | Clerk (modal sign-in), Convex auth through `ConvexProviderWithClerk`                  |
| AI      | Vercel AI SDK v7 inside Convex, coach on the Convex Agent component with durable generations, per-user BYOK across Groq / OpenRouter / Google / Experiential Labs / AI Gateway |
| Hosting | Vercel (`sin1`) for Next, a Convex deployment for data and server functions           |
| Analytics | PostHog EU behind a first-party proxy, cookie consent with a cookieless fallback; `?notrack=1` excludes a browser |

## Running locally

Run these from `apps/v3`, or from the repo root with `pnpm --filter @fit-coach/v3 <script>`. Root `pnpm dev`, `pnpm build`, `pnpm lint` and `pnpm test` run every app through Turborepo.

```bash
pnpm install
cp .env.example .env.local          # every variable is documented inline
pnpm dev:convex                     # local Convex deployment on 127.0.0.1:3210, pushes functions on save
npx convex run exerciseCatalog:seed # once per deployment: the exercise catalog behind workout search
pnpm dev                            # http://localhost:3042
pnpm test                           # unit specs plus the Convex suite (convex-test)
pnpm legacy import <email>          # copies one user's data from the old Neon database (also: parity, --prod, --prune)
```

The app runs without any AI key: the coach degrades to a deterministic rule-based summary and the markdown import is disabled with a CTA.

## Architecture

### Data access

Pages are thin server components that render one client view; the view reads Convex with reactive queries (`useQuery` gated on the account being ready) and writes through Convex mutations, so every screen updates itself after a write without a reload. The logical day is computed on the client and passed as an argument, because Convex caches a query that reads the clock and would not re-run it when the day rolls over.

Every public function is built with the builders in `convex/functions.ts`, which resolve the signed-in user from the Clerk token on every call; an ESLint rule rejects the raw Convex builders, so no function can skip that step. The MCP functions are the one exception: the Next route verifies the Clerk OAuth token, then calls them with a server key and the Clerk user id, and the same isolation suite covers them. Functions that take a document id check its owner first. A test suite calls every public function as a second user and asserts it sees and changes nothing of the first user's data. Uploaded files are bound to the user who first uses them, so a storage id from another account is refused.

Every write to a domain table goes through a trigger wrapper that records the before and after images in `writeChanges` and rejects a document whose owner is not the signed-in user. Writes from the coach and from Claude are grouped under a receipt, deletes are tombstones, and an undo restores a whole receipt. Write tools take an optional idempotency key: a repeated key returns the first result instead of writing twice.

### The AI layer

Two provider slots, deliberately separate because they have different constraints:

- **Text** (coach, extraction): per-user BYOK, keys encrypted at rest with AES-256-GCM and a per-user AAD. No system-key fallback: no AI runs until the user supplies a key, so the app never spends someone else's budget silently.
- **Vision** (InBody scan OCR): a system Gemini key on the Convex deployment, because it is a fixed pipeline tuned against a real result sheet.

Model capability is not uniform, so the app keeps its own capability registry: it reads the provider catalog, marks which models declare tool use and structured output, and gates features per model instead of failing at request time.

### The coach is an agent, not a prompt

The coach runs on the Convex Agent component, inside a Convex action, with read tools (`get_current_time`, `get_today`, `search_catalog`, `get_workouts`, `get_body_scans`, `get_progress_overview`, `check_progression_eligible`) plus writes. The model decides which to call; the app does not pre-assemble context.

- **Durable generations.** Every write tool is a mutation tool: its mutation runs once per call, and a retried step gets the recorded result instead of writing again. A generation that crashes is retried by a cron that checks every minute, so a crash costs about a minute instead of the component's ten-minute heartbeat.
- **Additive writes** (`log_meal`, `log_estimated_meal`, `update_rule`, `log_fatigue`, `log_workout_session`, `log_measurement`) run directly, and the reply shows a receipt of what was saved.
- **Writes that close the day or change targets** (`close_day`, `set_targets`) pause for a confirmation card through the agent's tool approvals; the card's macros are resolved server-side from the catalog, never from the model's arguments, and the pending state lives in the thread, so a backgrounded PWA tab does not lose it.
- **Capability gate.** Writes are only registered for models whose catalog declares tool support (`canWriteMeals`); any other model is told to send the user to manual logging.

Where a prompt rule proved insufficient, the rule moved into code: the model choosing a portion size became an app-rendered size picker, and the model claiming a write it never performed became an app-side check against whether the tool actually ran.

A per-user cap of 30 coach turns per rolling hour guards against a stuck loop spending unboundedly; the tool-loop and retry limits are named constants in `src/lib/ai/limits.ts`. The answer streams from Convex into the open screen and is owned by the server: a refresh or a dropped connection does not stop it, and Stop aborts the stream and closes the turn. An answered turn sends a web push to the user's subscribed devices.

### Memory

| Store         | Shape                                                    | Purpose                                                                                      |
| ------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Agent threads | One thread per user, messages and streams in the Convex Agent component | Conversation continuity. Recent turns go into every call.                     |
| `memoryFiles` | One document per file: path, full text, version          | What is true now, one file per topic, written through the `memory` tool. Only the index (path and title) is injected; the coach opens files on demand. |

The app moved from Turso (libSQL) to Postgres in October 2026 and from Postgres to Convex in December 2026; `pnpm legacy import` copies a user's rows by their old ids, can be re-run, and `pnpm legacy parity` compares row counts and per-day macros against the source. Settings > Backup still reads the old Postgres database until its Convex replacement is built.

### Background jobs

- **Daily maintenance** (Convex cron, 20:00 UTC): applies plans that start that day and prunes old AI events and write history, paging through users so one run never exceeds a function's limits. No model call.
- **Stuck coach turns** (Convex cron, every minute): retries a generation that stopped making progress and closes a turn that cannot be resumed, leaving turns that wait for an approval alone.
- **Markdown import**: the files go to Convex storage, a worker per file splits them into chunks and extracts each one with the user's key, retrying rate-limited chunks honoring `retry-after`; the import screen follows the run reactively and can leave and come back. The reviewed result is committed in batches.

### Observability

The AI layer logs its own behavior to the `aiEvents` table, readable under Settings > AI > Activity: rate limits, turn caps, repaired tool calls, maintenance runs, and one `exchange` event per coach answer with the model, a hash of the system prompt and the token usage. Model calls also export OpenTelemetry spans to PostHog AI observability; production records no prompts or outputs.

## Method

Components that can be built more than one way get an isolated experiment in a separate `labs` repository before they touch this one: the provider abstraction, the tool loop, human-in-the-loop approval and memory supersession were each measured before being integrated. Some findings only surfaced that way, including that one free model never calls a write tool under a prompt that makes two others call it reliably.

Every change that touches logic goes through two review agents in parallel before merge, one attacking the new code and one guarding the existing flows.

## Known gaps

- **UI coverage relies on manual and agent browser checks.** Vitest covers the pure logic in `src/lib`, and the Convex suite (convex-test) covers every server function, user isolation, idempotency and the coach turn lifecycle with a scripted model; there is no end-to-end browser suite yet.
- **Settings > Backup still reads the old Postgres database.**
