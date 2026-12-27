# WorkBot Public Site (`workbot-site`)

Standalone public marketing site for WorkBot, built with Next.js 16 (App Router), TypeScript (strict), and Tailwind CSS v4 inside the root `pnpm` workspace.

## Boundaries

- **No database:** Never add database clients, ORMs, or persistent data stores.
- **No API routes:** Never create `src/app/api/` Route Handlers or backend endpoints.
- **No environment variables:** Never read `process.env` or require `.env` files.
- **Static Server Components:** Render marketing content on the server; do not import modules from the root application's `src/`.

## Commands

- `pnpm --filter workbot-site dev` — Start local server on port `3001`
- `pnpm --filter workbot-site start` — Run production server on port `3001`
- `pnpm --filter workbot-site check` — Run ESLint (`--max-warnings 0`), Next.js typegen + `tsc --noEmit`, and `next build`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
