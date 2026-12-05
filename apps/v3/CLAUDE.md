# CLAUDE.md

Multi-user nutrition + training tracker (PWA) with an AI coach. Vault tracking: `personal-brain/01-Projects/12-fit-coach/`.

Architecture and setup: `README.md`. How the project is built (review gate, architecture-first method, what each lab measured): `WORKFLOW.md`. Read both before changing the AI layer.

## Stack

Next 16 (App Router) + React 19 + Tailwind v4 + shadcn/radix. Postgres on Neon via Drizzle (node-postgres Pool). Better Auth (Google OAuth) gated by `src/proxy.ts`, whose matcher excludes `.well-known/workflow/` so the Workflow DevKit's internal routes are not redirected to `/login`. Anonymous requests for `/` are rewritten to the static public landing (`src/app/landing/`); direct `/landing` hits redirect to `/`. AI: Vercel AI SDK v7 with three separate provider slots, text on per-user BYOK (Groq/OpenRouter/Google/Experiential Labs, key encrypted per user, no system fallback), vision on a system Gemini key. Coach runs the SDK's native tool loop. Additive writes (`log_meal`, `log_estimated_meal`, `update_rule`, `log_fatigue`, `log_workout_session`, `log_measurement`) run directly and show a receipt; `close_day` and `set_targets` always pause for a confirmation card via `toolApproval`.

## Commands

Run from `apps/v3`, or from the repo root with `pnpm --filter @fit-coach/v3 <script>`.

- `pnpm dev` (port 3042), `pnpm build`, `pnpm lint`, `pnpm format`
- `pnpm test` (vitest), `pnpm db:generate` / `db:migrate` / `db:studio`, `pnpm db:seed-exercises` (imports the exercise catalog via `scripts/importExerciseCatalog.ts`)

## Structure

- `src/app/(app)/` app routes (today, catalog, coach, workout, routine, body, settings); `src/app/login/`; `src/app/privacy/` (public, sections via `components/legal/LegalSection`); `src/app/landing/` + `src/components/landing/` (public landing, demo values in `src/lib/landingDemo.ts`); `src/app/api/{auth,coach,cron,import,mcp,push}/`. Every public page links the privacy policy and the itsmatias credit.
- `src/components/shell/`: mobile bottom `NavBar`; desktop `AppHeader` top bar + collapsible `SideNav` rail (`RailShell`/`useRail`, state persisted in the `rail_collapsed` cookie via `lib/railCookie.ts` so the server renders the right width)
- Analytics: PostHog EU through the `/relay` rewrite (`lib/analytics.ts`, `src/instrumentation-client.ts`), production only. Cookie consent banner (`components/consent`, `lib/consent.ts`) with `cookieless_mode: "on_reject"`; identify only after consent. `?notrack=1` opts a browser out (localStorage), `?notrack=0` opts back in. SEO/AEO baseline in `app/{sitemap,robots}.ts` + `lib/seo.ts`.
- `src/components/<feature>/` feature UI + colocated hooks; `src/components/ui/` primitives (they encode radius/padding via props such as Surface `pad`; an ESLint `no-restricted-syntax` rule rejects `rounded-*`/`p-*` className overrides on them)
- `src/lib/` actions, ai, data, db (schema + drizzle), auth/session, macros/dates helpers, `integrations/` (credential crypto). `src/hooks/` cross-feature hooks, `src/types/` ambient declarations. `ai/aiCredentials.ts`, `ai/capabilities.ts` (model catalogs) and `data/catalog.ts` call `unstable_cache`, so `lib/` is coupled to the Next.js runtime and not portable as-is.
- `src/lib/data/importRuns.ts` maps a workflow run id to its owner and answers which run a returning user can rejoin; `src/lib/importStream.ts` is the client side of start/stream/cancel/forget and `src/lib/importPreview.ts` maps an extraction to the review rows; the SDK writes its internal routes into `src/app/.well-known/workflow/` at build time (generated, gitignored)
- `src/lib/ai/` model calls (`provider`), per-user credentials (`aiCredentials`), capability gating + model catalogs (`capabilities`), coach turn orchestration (`coach`, prompt text in `coachPrompt`, context/snapshot building in `coachContext`, the write-approval flow in `coachApproval`), tools (`coachTools` + catalog search/ranking in `coachCatalogSearch`, `writeGate` for the write blocklist), spend/abuse constants (`limits`: turn cap, tool-step cap, continuation-retry cap), memory lives in `memory_files` (one Markdown file per topic under `/memories`), edited through the `memory` tool in `coachTools` (commands in `src/lib/memory/memoryCommands.ts`) by both the coach and the MCP, with a code-built `MEMORY.md` index, background maintenance (`maintenance`: due plans, AI event and write history pruning via `/api/cron/maintenance`), ingestion (`vision`, `inbody`, `mdExtraction` pure schema/chunk/merge, `mdImport` per-chunk model call, `mdImportWorkflow` the durable import run)
- `src/lib/mcp/` remote MCP server (used from Claude.ai) at `api/mcp`: `server` registers the coach tools plus history/manage/memory tools, `instructions` is the server-level guidance the client model follows, `ledger` wraps every write tool with an optional idempotency key and records it in `write_ledger`. OAuth via Better Auth's `mcp` plugin (`.well-known/oauth-*` routes), access limited to `MCP_ALLOWED_EMAILS`.

## Conventions

Personal engineering standards: `personal/CLAUDE.md`. Secrets in `.env.local` (template: `.env.example`), backed up in Infisical folder `/fit-coach` (envs `dev`/`prod`, `.infisical.json` committed at the repo root); never commit values.

Prod migrations: pass the Neon `main` unpooled URL (`DATABASE_URL_UNPOOLED`) inline from Infisical (env `prod`) or Vercel; never let drizzle fall back to `.env.local` (that is the Neon `dev` branch). Echo the resolved target DB host/URL before running the migration and confirm it is prod. If prod credentials are missing, abort instead of continuing on the fallback.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
