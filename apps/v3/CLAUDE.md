# CLAUDE.md

Multi-user nutrition + training tracker (PWA) with an AI coach. Vault tracking: `personal-brain/01-Projects/12-fit-coach/`.

Architecture and setup: `README.md`. How the project is built (review gate, architecture-first method, what each lab measured): `WORKFLOW.md`. Read both before changing the AI layer.

## Stack

Next 16 (App Router) + React 19 + Tailwind v4 + shadcn/radix, data and server logic on Convex (`convex/`). Clerk is the only sign-in (`ClerkProvider` + `ConvexProviderWithClerk` in the root layout, `clerkMiddleware` in `src/proxy.ts`); signed-out page requests redirect to `/`, while `/api`, `/relay` and `.well-known/` pass through to their own guards. Anonymous requests for `/` are rewritten to the static public landing (`src/app/landing/`); direct `/landing` hits redirect to `/`. AI: Vercel AI SDK v7 inside Convex, text on per-user BYOK (Groq/OpenRouter/Google/Experiential Labs/AI Gateway, key encrypted per user, no system fallback), vision on a system Gemini key. The coach runs on `@convex-dev/agent` (pinned `0.7.12-beta.0` for durable generations): write tools are mutation tools, `close_day` and `set_targets` pause for a confirmation card through tool approvals. Settings > Backup is the only screen still on the old Postgres layer (`src/lib/db`, `src/lib/actions/backup.ts`).

## Commands

Run from `apps/v3`, or from the repo root with `pnpm --filter @fit-coach/v3 <script>`.

- `pnpm dev:convex` (local anonymous Convex deployment on 127.0.0.1:3210, pushes functions on save), `pnpm dev` (port 3042), `pnpm build`, `pnpm lint`, `pnpm format`
- `pnpm test` (vitest unit specs, then the Convex suite `pnpm test:convex`)
- `npx convex run exerciseCatalog:seed` once per deployment (add `--prod` for production): seeds the exercise catalog that workout search reads
- `pnpm valkey` (Valkey 9.2 in Docker from `infra/valkey/compose.yaml`, AOF on, port 6379 on localhost) and `pnpm worker` (the coach queue worker, `tsx watch` over `worker/main.ts` with `.env.local`); both only needed for turns on the Valkey queue
- `pnpm legacy import|parity <email> [--prod] [--prune]`: copies one user's rows from the old Neon database (`LEGACY_DATABASE_URL`) into Convex, re-runnable by legacy id; reads a v1 or v2 schema (`scripts/legacyImport/legacyShape.ts`: on v1, memory files are built from `user_facts` and `catalog_aliases` is empty) each read in its own read-only transaction scoped to that user for row-level security (safe through the Neon pooler)

## Structure

- `src/app/(app)/` app routes (today, catalog, coach, workout, routine, body, settings); each page is a thin server component that renders one client `*View` from `src/components/<feature>/`. `src/app/privacy/` (public, sections via `components/legal/LegalSection`); `src/app/landing/` + `src/components/landing/` (public landing, demo values in `src/lib/landingDemo.ts`). Every public page links the privacy policy and the itsmatias credit.
- `src/components/shell/`: mobile bottom `NavBar`; desktop `AppHeader` top bar + collapsible `SideNav` rail (`RailShell`/`useRail`, state persisted in the `rail_collapsed` cookie via `lib/railCookie.ts` so the server renders the right width)
- Analytics: PostHog EU through the `/relay` rewrite (`lib/analytics.ts`, `src/instrumentation-client.ts`), production only. Cookie consent banner (`components/consent`, `lib/consent.ts`) with `cookieless_mode: "on_reject"`; identify only after consent. `?notrack=1` opts a browser out (localStorage), `?notrack=0` opts back in. SEO/AEO baseline in `app/{sitemap,robots}.ts` + `lib/seo.ts`.
- `src/components/<feature>/` feature UI + colocated hooks; reads use `useQuery` from `convex-helpers/react` gated on `useAccountReady()`, writes use `useMutation`/`useAction` from `convex/react` run through the shared toast hook `src/hooks/useAction.ts`; profile-derived values and the client-computed logical day come from `src/hooks/useProfileView.ts`. `src/components/ui/` primitives (they encode radius/padding via props such as Surface `pad`; an ESLint `no-restricted-syntax` rule rejects `rounded-*`/`p-*` className overrides on them)
- `convex/`: one module per feature with the public functions, all built with the builders in `convex/functions.ts` (`userQuery`, `userMutation`, `userAction`, internal and system variants; an ESLint rule bans the raw Convex builders). Shared database helpers live in `convex/model/`. `convex/model/history.ts` wraps every write to an audited table (history row in `writeChanges`, owner check); deletes are tombstones; `convex/model/uploads.ts` binds a storage id to the user who first uses it. `convex/coach/` holds the agent, its tools, turns and approvals. `convex/crons.ts`: daily maintenance and the every-minute recovery of stuck coach turns. Test-only modules are `*.fixture.ts` under `convex/testing/` (multi-dot names are not deployed).
- Coach reply queue (lab): each turn is stamped `queue` `convex` or `valkey` (`convex/model/replyQueue.ts`, a port with one adapter per queue in `convexReplyQueue.ts` and `valkeyQueue.ts`; row helpers per table in `coachJobs.ts`, `coachLive.ts`, `coachCalls.ts`). The setting comes from `users.coachQueue`, else the `COACH_QUEUE` Convex env var (`convex`, `valkey` or `alternate`, default `convex`); set it per user with `npx convex run coach/queueSetting:setForEmail`. On `valkey`, `promptTurn` writes a `coachJobs` outbox row and `worker/` (Node, `@valkey/valkey-glide`) relays it to the `coach:jobs` stream, claims it from a consumer group and runs the coach step loop. The worker reaches Convex only through the `workerQuery`/`workerMutation`/`workerAction` functions in `convex/coach/worker.ts` and `workerTurn.ts`, checked against `WORKER_KEY` and fenced by the job's attempt counter. Live text goes through `coachLive`, tool writes through the `coachCalls` journal so a redelivered job replays them instead of writing twice; limits in `src/lib/ai/limits.ts`. `recoverStuck` ends Valkey jobs that were never relayed or stopped beating, and fails their turn only when no other job of it is alive and no approval is waiting.
- MCP server: `src/app/api/mcp/route.ts` (`mcp-handler` + `withClerkMcpAuth` from `@clerk/mcp-tools`, audience = `MCP_RESOURCE_URL`, default `http://localhost:3042/api/mcp`) with its protected resource metadata at `/.well-known/oauth-protected-resource/api/mcp`. Clerk is the OAuth server (dev instance: dynamic client registration and the `aud` claim on). It exposes the in-app coach tool set (`coachToolSpecs`, plus an optional `idempotency_key` on writes) and reaches Convex only through `convex/mcp.ts` (`mcpQuery`/`mcpMutation` in `convex/functions.ts`), checked against `MCP_KEY` and resolving the user by Clerk id; writes run the same `COACH_WRITES` as the coach (`convex/model/coachWrites.ts`) with history and receipts on source `mcp`, receipt key `mcp:<day>:<idempotency_key>` so a key reused on another day writes again. `src/lib/mcp/`: `tools.ts` and `instructions.ts` are pure, `config.ts` holds the auth options, `server.ts` and `convexTools.ts` are server-only (tool registration, Convex HTTP calls). A Clerk user must sign in to the app once before the MCP finds an account.
- `src/lib/` pure helpers shared by the client and Convex (macros, dates, AI prompts and schemas in `ai/`, markdown extraction in `ai/mdExtraction.ts`, InBody checks); `src/hooks/` cross-feature hooks, `src/types/` shared types.

## Conventions

Personal engineering standards: `personal/CLAUDE.md`. Secrets in `.env.local` (template: `.env.example`), backed up in Infisical folder `/fit-coach` (envs `dev`/`prod`, `.infisical.json` committed at the repo root); never commit values. Server secrets used by Convex functions (`INTEGRATIONS_ENC_KEY`, `AI_VISION_*`, `VAPID_*`, `CLERK_JWT_ISSUER_DOMAIN`, `WORKER_KEY`, `COACH_QUEUE`) live on the Convex deployment (`npx convex env set`), not in Next. `MCP_KEY` goes in both, same value: Next (Vercel) sends it and Convex checks it. `MCP_RESOURCE_URL` is Next only; in production it is the public https URL of `/api/mcp`.

Convex schema changes deploy with the functions (`npx convex deploy` for production); a change that a production document would violate fails the deploy instead of corrupting data, so widen first, backfill, then narrow.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
