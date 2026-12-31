---
paths:
  - "docs/**"
  - "package.json"
  - "pnpm-workspace.yaml"
  - "vitest*.ts"
  - "vitest*.mts"
  - "tsconfig.json"
  - "eslint.config.mjs"
  - "site/**"
---

# Workflow, Tickets, Workspace Isolation & Test Lanes

- **Ticket Source of Truth:** When implementing a ticket (`WB-n`), read the full spec, Figma links, and acceptance criteria from **Linear MCP** first (fall back to `docs/backlog.md` only if MCP is offline). Implement all criteria faithfully without unrequested scope creep.
- **Figma Reference & Contract Priority:** Call Figma MCP `get_design_context` **at most once per frame** to inspect layout and hierarchy. Treat frame copy/sample lengths as placeholders — never override real data contracts in Linear issues, Zod schemas, or `src/lib/` constants.
- **Semantic `git rebase` Conflict Resolution:** When paused in a rebase conflict, inspect `git status`, `git log -1 HEAD`, and `git log -1 REBASE_HEAD` to understand both upstream (`<<<<<<< HEAD`) and branch (`>>>>>>>`) intents. Merge features, exports, UI links, and unit tests losslessly without duplicate exports. For `pnpm-lock.yaml` conflicts, resolve `package.json` first and regenerate via `pnpm install`. Verify zero conflict markers and run `pnpm typecheck && pnpm test`; never run `git add`, `git commit`, `git rebase --continue`, or `git push` unless explicitly asked.
- **pnpm Workspace Dual-App Isolation (`site/`):** `site/` (`workbot-site`) runs on `--port 3001` with its own `check` script (`eslint --max-warnings 0 && next typegen && tsc --noEmit && next build`). Register it in `pnpm-workspace.yaml` (preserving `allowBuilds`), keep a single root `pnpm-lock.yaml` (no `site/pnpm-lock.yaml`), format via `pnpm exec prettier --write site`, exclude `site/**` in root `tsconfig.json`, `eslint.config.mjs`, and `vitest.config.mts`, and chain `pnpm --filter workbot-site check` at the end of root `pnpm check`.
- **Offline vs. Live Test Lane Isolation:**
  - `vitest.config.mts` excludes `"src/**/*.live.test.ts"` and `"site/**"`, and pins `test.env` to `{ DATABASE_URL: "memory://", POSTHOG_KEY: "", ANTHROPIC_API_KEY: "", ANTHROPIC_BASE_URL: "", ANTHROPIC_DEFAULT_MODEL: "", ANTHROPIC_SMALL_MODEL: "", OPENAI_API_KEY: "", OPENAI_BASE_URL: "", OPENAI_DEFAULT_MODEL: "", OPENAI_SMALL_MODEL: "", BRAVE_SEARCH_KEY: "", CHAT_PROVIDER: "", CHAT_MODEL: "" }` so `pnpm test` and `pnpm check` stay 100% offline.
  - `vitest.live.config.ts` includes `["src/**/*.live.test.ts"]` with `testTimeout: 180_000`, loading `.env.local` if present (inheriting process env in CI) via `"test:live": "vitest run --config vitest.live.config.ts"`.
