---
paths:
  - "src/lib/db*"
  - "src/lib/schema*"
  - "src/lib/request*"
  - "src/lib/policies*"
  - "src/lib/notes*"
  - "src/mcp/**"
  - "mcp/**"
  - ".mcp.json"
  - "src/app/api/health/**"
---

# Data Layer (Postgres / PGlite), Policies & Custom Read-Only MCP Servers

- **Three-Mode SQL Layer (`src/lib/db.ts` & `src/lib/schema.ts`):**
  - `src/lib/db.ts` exposes only `query(text, params)` (`$1..$n` parameterized queries returning row objects), caching the connection and schema-init Promise on `globalThis`.
  - Mode selection by `DATABASE_URL`: `postgres://` or `postgresql://` -> `postgres` (`sql.unsafe(text, params)`); `memory://` -> in-memory `@electric-sql/pglite`; unset -> embedded `.data/pg` PGlite.
  - Run `SCHEMA_STATEMENTS` in `src/lib/schema.ts` idempotently before the first query. **Append-only schema rule:** never edit existing statements; append new idempotent DDL statements to the end of `SCHEMA_STATEMENTS` (e.g., `requests`, `notes`).
- **Client-Safe Request Contracts & Async Persistence (`src/lib/request-model.ts` & `src/lib/requests.ts`):**
  - Keep zero-DB enums (`as const`), display labels, Zod schemas (`WorkRequestSchema` with `createdAt: z.coerce.date()`), and filter parsers in `src/lib/request-model.ts` so client components import safely.
  - `src/lib/requests.ts` re-exports model contracts and implements async SQL `createRequest`, `listRequests(filters?)`, `getRequest(id)`, and `updateRequest(id, { status })` (each calling `await io()` first, returning cloned/parsed objects).
  - Bind monotonic microsecond ISO timestamps computed from `new Date()` in `createRequest` so `vi.setSystemTime` works and same-millisecond inserts stay strictly newest-first. Validate `id` with `z.uuid().safeParse(id)` before querying (`getRequest`/`updateRequest` return `null` on invalid UUIDs).
  - In request tests, reset state in `beforeEach` via `await query("DELETE FROM requests")` (warms PGlite WASM); when using fake timers, pass `vi.useFakeTimers({ toFake: ["Date"] })` so WASM promises never stall; test `.trim()`, defaults, blank rejection, and >= 6 records for top-5/total slices.
- **Health Endpoint (`src/app/api/health/`):** Follows `src/app/api/CLAUDE.md` 3-file contract, runs `SELECT 1`, returns `200` (`database: "ok"`) or catches errors to return `503` (`database: "unreachable"`).
- **Cached Policy Knowledge Base (`src/lib/policies.ts`):** Uses `"use cache"` to load lowercase kebab-case `*.md` files from `content/policies/` (`/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/`, automatically skipping uppercase meta-docs). Whitelist slugs with `/^[a-z0-9]+(?:-[a-z0-9]+)*$/` before touching disk to block path traversal (`../package`), returning `null` -> `notFound()`. Validate `title`, `team` (`TEAMS`), `summary`, `updatedAt` (`YYYY-MM-DD`). Export non-empty `generateStaticParams` on `/policies/[slug]` and render via `react-markdown` with `@plugin "@tailwindcss/typography";` (`prose dark:prose-invert`).
- **Custom Read-Only Database MCP (`src/mcp/database.ts` & `mcp/database.ts`):**
  - Export `databaseServer(query)` using `@modelcontextprotocol/sdk` (`McpServer`, `registerTool`, `registerResource`): tools `query` (single read-only SQL, capped at 100 rows), `schema` (`information_schema.columns` + `pg_constraint`), `describe-table` (whitelist table name against real `public` tables before SQL interpolation; returns columns, total count, <= 5 sample rows), and resource `tables` (`db://tables`). Catch tool errors and return `{ isError: true, content: [{ type: "text", text: message }] }`.
  - Entrypoint `mcp/database.ts` requires `postgres://`/`postgresql://` `DATABASE_URL` (exits 1 to `stderr` otherwise), enforces `default_transaction_read_only: "on"`, and never calls `console.log` (protects stdio `stdout`). Test in-process via `Client` + `InMemoryTransport.createLinkedPair()`.
- **Custom Read-Only PostHog MCP (`src/mcp/posthog.ts` & `mcp/posthog.ts`):**
  - Export `posthogServer(options)` (injectable `fetch` for offline unit tests) calling `${apiHost}/api/projects/${projectId}/events/` and `/event_definitions/` with `Bearer ${personalKey}`. Tools: `get-events` (convert `after` window to ISO-8601), `get-event-definitions`, `check-event-fired`. Strip all `$`-prefixed PostHog properties from returned events. Entrypoint `mcp/posthog.ts` exits to `stderr` if `POSTHOG_PROJECT_ID` or `POSTHOG_PERSONAL_KEY` is missing.
