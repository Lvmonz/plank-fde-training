# WorkBot

Enterprise workflow platform built with Next.js 16 (App Router), TypeScript (strict), Tailwind CSS v4, and shadcn/ui (`radix-nova`, Lucide icons), managed with `pnpm`.

## Core Commands

- `pnpm dev` — Start local development server
- `pnpm build` — Create production build
- `pnpm start` — Run production server
- `pnpm lint` — Run ESLint
- `pnpm check` — Full quality gate (`eslint --max-warnings 0` → `prettier --check .` → `next typegen && tsc --noEmit` → `next build`)

**Mandatory rule:** Run `pnpm check` after every code change and ensure 0 errors and 0 warnings before finishing.

## Engineering Conventions

- **Directory Structure (`src/` with `@/*` alias):**
  - `src/app/` — App Router layouts, pages, and global styles (`globals.css`)
  - `src/app/api/<name>/route.ts` — Route Handlers (backend APIs)
  - `src/components/ui/` — shadcn/ui primitives; `src/components/` — shared feature/layout components
  - `src/hooks/` — Client-side custom React hooks
  - `src/lib/` — Shared utilities (`utils.ts`), centralized config (`config.ts`), and domain helpers
- **Server Components by Default:** Components render on the server and ship zero client JavaScript by default. Add `'use client'` only to the smallest leaf component that requires browser APIs, event listeners, or React state/effects.
- **Centralized Config (`src/lib/config.ts`):** Read `process.env` with local fallback defaults exclusively in `src/lib/config.ts`. Never access `process.env` directly anywhere else.
- **Route Handlers:** Export named HTTP method functions (e.g., `GET`) returning `Response.json(...)` in `src/app/api/<name>/route.ts`. Never place `route.ts` and `page.tsx` at the same route segment level.
- **Link Buttons:** Use `<Button asChild><Link href="...">...</Link></Button>` for internal navigation buttons; never nest `<a>`/`<Link>` inside `<button>`.
- **Next.js 16 `cacheComponents`:** Enabled in `next.config.ts`. Do not use `export const dynamic` in Route Handlers, and do not read request-time-only runtime variables (e.g., `VERCEL_REGION`) in prerendered pages.
- **Claude Code Tooling:** Custom skills (`/component`, `/api-route`, `/pre-deploy`, `/pr-review`), read-only review subagents (`bug-hunter`, `performance-reviewer`, `security-reviewer`), and a `PostToolUse` (`Edit|Write`) hook in `.claude/settings.json` for automatic Prettier formatting.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Communication Language

在 Claude Code (CC) 给用户回复信息时，一律使用中文。
