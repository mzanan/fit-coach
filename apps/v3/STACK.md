# v3 stack

Baseline for comparing coach variants. Verified against the code on 2026-12-08.

## App

| Piece | Technology |
| --- | --- |
| Framework | Next.js 16.5 (App Router), React 19.2, TypeScript |
| UI | Tailwind v4, shadcn/ui over Radix, vaul drawers, sonner toasts, lucide icons |
| Forms | react-hook-form + zod 4 |
| PWA | Installable, service worker, web push (`web-push`, VAPID keys) |

## Data

| Piece | Technology |
| --- | --- |
| Database | Convex 1.51 (tables, server functions, reactive queries from the browser, file storage); local anonymous deployment for dev |
| Isolation | Every function built with `convex/functions.ts` builders that resolve the user from the Clerk token (MCP functions: server key `MCP_KEY` plus the Clerk id verified by the Next route); raw builders banned by ESLint; owner checks on every id; two-user isolation suite over every public function |
| Audit | Trigger wrapper writes every change to `writeChanges`; coach and Claude writes grouped under receipts; tombstones for undo |
| Legacy | Settings > Backup still reads the old Postgres (Neon) database; `pnpm legacy` copies a user from Neon into Convex |

## Auth

| Piece | Technology |
| --- | --- |
| Users | Clerk (modal sign-in), `clerkMiddleware` in `src/proxy.ts`, Convex auth via `ConvexProviderWithClerk` |
| MCP | Remote MCP server at `/api/mcp` (`mcp-handler`, `@clerk/mcp-tools`); Clerk is the OAuth server (dynamic client registration, opaque access tokens, audience = `MCP_RESOURCE_URL`) |

## AI

| Piece | Technology |
| --- | --- |
| SDK | Vercel AI SDK 7.1 inside Convex actions; coach on `@convex-dev/agent` 0.7.12-beta.0 with durable generations (mutation tools run once per call) |
| Coach model | Per-user BYOK: Groq, OpenRouter, Google, the Experiential Labs gateway (Matias uses claude-haiku-5.5) or the Vercel AI Gateway |
| Prompt caching | Vercel AI Gateway slot sends `caching: 'auto'` on every call; the other providers have none |
| AI telemetry | AI SDK OpenTelemetry (`@ai-sdk/otel`) into PostHog AI observability (`@posthog/ai` span processor, EU host), registered inside Convex by `convex/model/aiTelemetry.ts` when the deployment has `POSTHOG_PROJECT_TOKEN`; production records no prompts or outputs; user id only with analytics consent |
| Tool gate | Jev judge model (`typesafe/jev-1.13` via OpenRouter) checks additive writes before they run |
| Confirmations | `close_day` and `set_targets` pause for a confirmation card through agent tool approvals |
| Memory | `memoryFiles` table, one row per Markdown file under `/memories` (topic files, city folders), custom `memory` tool with the six commands of Anthropic's memory tool (view, create, str_replace, insert, delete, rename), guards in code (no overwrite on create, 16,000-char cap, paths only under `/memories`, read-only `MEMORY.md`), optimistic concurrency by `version`, history in `writeChanges`; only the code-built `MEMORY.md` index is injected every turn |
| Catalog search | No vectors; the model translates and searches the English catalog itself |
| Vision | Gemini (`gemini-3.6-flash`) on a system key in a Convex action, InBody scans only; no meal photo logging |
| Durable jobs | Convex scheduler: a worker per uploaded file for the markdown import; Convex crons for maintenance and stuck coach turns |
| Coach queue (lab) | Per turn, Convex scheduler (default) or a Valkey Stream: Node worker in `worker/` on `@valkey/valkey-glide` 2.6.0, outbox row relayed over a Convex subscription, consumer group with heartbeat, `XAUTOCLAIM` after 20 s idle, dead-letter stream after 3 deliveries, tool-call journal for repeat-safe writes |

## Integrations

| Piece | Technology |
| --- | --- |
| Analytics | PostHog EU behind the `/relay` proxy, cookie consent with cookieless fallback |

## Infra

| Piece | Technology |
| --- | --- |
| Hosting | Vercel, region `sin1`, Root Directory `apps/v3`; a Convex deployment for data and server functions |
| Queue (lab) | Valkey 9.2 in local Docker (`infra/valkey/compose.yaml`, AOF everysec, noeviction) plus the always-on worker process; no hosted Valkey or worker yet |
| Cron | Convex crons: daily maintenance at 20:00 UTC, stuck coach turn recovery every minute |
| Secrets | Infisical folder `/fit-coach` (dev, prod); runtime values in Vercel env (Next) and Convex env (server functions) |
| Monorepo | pnpm 10 workspace + Turborepo 2 (strict env mode) |
| Tests | Vitest unit specs; Convex suite on convex-test with a scripted model for the coach |
