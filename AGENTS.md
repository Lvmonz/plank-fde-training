# WorkBot

Enterprise workflow platform built with Next.js 16 (App Router), TypeScript (strict), Tailwind CSS v4, and shadcn/ui (`radix-nova`, Lucide icons), managed with `pnpm`.

## Core Commands

- `pnpm dev` — Start local development server
- `pnpm build` — Create production build
- `pnpm start` — Run production server
- `pnpm lint` — Run ESLint
- `pnpm chat` — Start interactive or piped WorkBot terminal chatbot (`cli/chat.ts`)
- `pnpm test:live` — Run live API integration suite (`vitest.live.config.ts`) on the small model whenever changing providers, model settings, or system prompts (`pnpm test` and `pnpm check` remain strictly offline)
- `pnpm check` — Full quality gate (`eslint --max-warnings 0` -> `prettier --check .` -> `pnpm typecheck` -> `pnpm test` -> `next build` -> `pnpm --filter workbot-site check`)

**Mandatory rule:** Run `pnpm check` after every code change and ensure 0 errors and 0 warnings before finishing. Never run `git commit` or `git push` unless the user explicitly asks.

## Directory Structure (`src/` with `@/*` alias)

- `src/app/` — App Router layouts, pages, global styles (`globals.css`), and `src/app/api/<name>/` Route Handlers
- `src/components/ui/` — shadcn/ui primitives; `src/components/` — shared feature/layout components
- `src/hooks/` — Client-side custom React hooks
- `src/lib/` — Shared utilities, centralized config (`config.ts`), data layer, AI providers, and tools
- `content/policies/` — Company policy Markdown documents
- `cli/` — Terminal entrypoints (`cli/chat.ts`); `mcp/` — stdio MCP server entrypoints
- `site/` — Standalone public marketing site (`workbot-site`, port `3001`; see `site/AGENTS.md`)

## Always-On Engineering Invariants

- **Server Components by Default:** Keep components server-rendered with zero client JS by default; add `'use client'` only to the smallest leaf needing browser APIs, events, or React state/effects.
- **Centralized Config (`src/lib/config.ts`):** Read `process.env` exclusively inside `src/lib/config.ts`. Never read `process.env` anywhere else.
- **Next.js 16 `cacheComponents`:** Enabled in `next.config.ts`. Never use `export const dynamic` in Route Handlers, never read request-time-only runtime vars in prerendered pages, and call `await io()` before dynamic reads inside `<Suspense>` boundaries.
- **Runtime Boundary Invariants:**
  1. _Untrusted inputs:_ Sanitize and cap payloads from LLMs, networks, users, or third-party SDKs (schema validation, cycle/depth/node caps, safe `[]` defaults) before rendering or executing; include adversarial unit tests.
  2. _Escapable waits:_ Never deadlock all UI controls during streaming/async work; combine client `request.signal` with explicit server timeouts (`AbortSignal.any`) and guard write actions against concurrent double-submits.
  3. _Attributable failures:_ Capture upstream errors _before_ lossy stream transforms and emit structured diagnostics so root cause is clear within 10 seconds.
- **Ticket Hygiene:** Place ticket IDs (`WB-n`) only at the end of Git commit titles (`feat: ... (WB-5)`); never write them into source code, filenames, or comments.
- **Claude Code Tooling:** Custom skills (`/component`, `/api-route`, `/pre-deploy`, `/pr-review`), read-only review subagents (`bug-hunter`, `performance-reviewer`, `security-reviewer`), and `PostToolUse` Prettier hook in `.claude/settings.json`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## On-Demand Domain Rules (Loaded Conditionally by Path — Do Not Inline Here)

Detailed domain conventions live in path-scoped rule files (read explicitly if working outside their matched globs):

| Domain                                                        | Rule File                                  | Scope                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Tickets, Figma, Git rebase, workspaces & test isolation       | `.claude/rules/workflow-and-workspace.md`  | `docs/**`, root configs, `site/**`                                                                                   |
| Next.js 16 dynamic boundaries, shadcn UI, routing & analytics | `.claude/rules/nextjs-ui.md`               | `src/app/**`, `src/components/**`, `src/hooks/**`                                                                    |
| API 3-file contract & status codes                            | `src/app/api/CLAUDE.md`                    | `src/app/api/**`                                                                                                     |
| Postgres/PGlite DB, requests, policies & custom MCP servers   | `.claude/rules/data-policies-mcp.md`       | `src/lib/db*`, `request*`, `policies*`, `mcp/**`                                                                     |
| Policy Markdown front matter & authoring                      | `content/policies/CLAUDE.md`               | `content/policies/**`                                                                                                |
| Dual LLM providers, tools, research chain & Web/CLI chat      | `.claude/rules/ai-providers-tools-chat.md` | `src/lib/providers*`, `tools*`, `chat*`, `cli/**`, `/chat`                                                           |
| Generative UI catalog, patch stream & dashboards workbench    | `.claude/rules/generative-ui.md`           | `src/lib/catalog*`, `/api/generate`, `generated-ui*`, `/dashboards`                                                  |
| Context budget, compaction & visitor-scoped long-term memory  | `.claude/rules/context-and-memory.md`      | `src/lib/visitor*`, `memory*`, `context*`, `schema*`, `/api/chat`, `/settings`                                       |
| Scratch ReAct agent loop, budget guards & investigation       | `.claude/rules/agent-loop.md`              | `src/lib/agent*`, `investigate*`, `policies*`, `providers*`, `chat*`, `cli/**`                                       |
| Multi-agent workflows, shared knowledge tools & intake        | `.claude/rules/multi-agent-workflows.md`   | `src/lib/tools*`, `knowledge-tools*`, `investigate*`, `intake*`, `analytics*`, `/api/intake`, `explainer*`, `cli/**` |

## Communication Language

Write all source code, comments, tests, commit messages, and rule files in English. Reply to the user in Simplified Chinese.
