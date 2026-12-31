---
paths:
  - "src/lib/catalog*"
  - "src/lib/requests*"
  - "src/app/api/generate/**"
  - "src/components/generated-ui*"
  - "src/components/generator*"
  - "src/app/dashboards/**"
  - "src/components/site-header*"
  - "src/app/page.tsx"
  - "src/app/admin/admin-nav.tsx"
---

# Generative UI Catalog, Patch Stream & Dashboards Workbench

- **22-Component Controlled Catalog (`src/lib/catalog.ts`):**
  - Install `@json-render/core` and `@json-render/react` via `pnpm add -w`, and ensure shadcn primitives `alert`, `progress`, `tabs`, and `checkbox` exist in `src/components/ui/` (`Select` reuses `NativeSelect`).
  - Keep `src/lib/catalog.ts` free of DB and React client Context imports: import enums only from `@/lib/request-model` and import `schema` strictly from `@json-render/react/schema` (NEVER from the `@json-render/react` root entry).
  - Define 22 components with strict Zod prop schemas via `defineCatalog(schema, ...)`:
    - Layout: `Page`, `Stack` (document `Grid` for multi-column cards/metrics and horizontal `Stack` only for inline badges/buttons), `Grid` (2..4 cols), `Card`.
    - Text: `Heading` (`h2`..`h4`), `Text`.
    - Numbers: `Metric` (accepting `string | number`), `Progress` (`0..100`).
    - Status: `Badge`, `Alert` (with narrow tone enum `neutral | info | success | warning | danger`).
    - Data & Nav: `Table`, `BarChart`, `LineChart`, `PieChart`, `Timeline` (leaf component with `slots: []` reading `props.items`, never using `repeat` or `$computed`; use separate `Timeline` elements with `visible` for tab filtering), `Tabs` (with `change` event; initialize `/state/activeTab` matching `defaultValue`).
    - Forms: `Form`, `Input`, `Textarea`, `Select`, `Checkbox`, `Button` (with `press` event).
  - Use `.nullable()` instead of `.optional()` on every non-required prop, document `{ "$bindState": "..." }` usage, and define action `submit_request` (`title`, `details`, `team`, `priority` all `.nullable()`, documenting `TEAMS`/`PRIORITIES` and `/submitResult`).
  - Add `src/lib/catalog.test.ts` asserting `>= 15` (exact `22`) components and `catalog.prompt()` listing core components and `submit_request`.
- **Grouped Summary & Attributable Patch Stream (`requestSummary()` & `src/app/api/generate/`):**
  - Add `requestSummary()` in `src/lib/requests.ts` calling `await io()` and executing one grouped SQL query (`GROUP BY GROUPING SETS ((status), (team), (priority), ())` + `ORDER BY created_at DESC LIMIT 10` CTE) returning zero-initialized `{ total, byStatus, byTeam, byPriority, latest }` validated with `WorkRequestSchema.parse`, plus unit tests in `src/lib/requests.test.ts`.
  - Follow `src/app/api/CLAUDE.md` (`types.ts`, `route.ts`, `route.test.ts`):
    - Allow empty `{ root: "", elements: {} }` in `types.ts`.
    - In `route.ts`, export `maxDuration = 60`, return `400` with `issues` on invalid input, and build `instructions` from `catalog.prompt({ editModes: ["patch"] })`, live summary JSON, `"Use these numbers as they are and never invent figures."`, an explicit ban on Markdown code fences, and `currentSpec` only when `isNonEmptySpec(currentSpec)` is true.
    - Pass `abortSignal: AbortSignal.any([request.signal, AbortSignal.timeout(55_000)])` to `streamText({ model: chatModel(), maxOutputTokens: 8192, abortSignal, instructions, prompt: userPrompt })`.
    - Capture upstream `{ type: "error" }` and `finishReason` from `result.stream` BEFORE `toTextStream` (since AI SDK v7 `toTextStream` silently ignores error frames), strip accidental Markdown code-fence lines in a text-stream transform, count `patchCount`/`droppedLineCount`/`hasRoot`, and log structured diagnostics (`provider`, `model`, `durationMs`, `patchCount`, `droppedLineCount`, `hasRoot`, `abortedByClient`, `timedOut`, `finishReason`, `upstreamError`) on any error, timeout, or zero-patch finish before returning `createTextStreamResponse`.
  - Write offline `route.test.ts` (2-patch stream, instructions, edit mode, `400`, fence stripping, upstream `{ type: "error" }` diagnostic logging) and live `route.live.test.ts` (stubbing `DATABASE_URL="memory://"`, `CHAT_PROVIDER="anthropic"`, and `CHAT_MODEL="claude-haiku-5-5"` with `vi.unstubAllEnvs()` in `afterEach`, inserting a uniquely titled request, asserting `/root`, chart/`Table`, and title in stream).
- **Hardened Registry, Tree Sanitizer, Cloned Store & Re-Entry-Locked Action (`src/components/generated-ui.tsx`):**
  - Implement all 22 components via `defineRegistry(catalog, { components, actions })` using shadcn primitives and inline SVG/CSS charts.
  - Enforce runtime invariants:
    1. Run pure `sanitizeSpec(spec, maxDepth = 24, maxNodes = 250)` before `<Renderer>` doing DFS over BOTH `element.children` and `element.slots` with ancestor cycle breaking and node budget truncation.
    2. Default every array prop (`rows`, `columns`, `data`, `items`, `tabs`, `options`) to `[]`.
    3. Control `Tabs` and form controls via `useBoundProp`, initialize empty bound `Tabs` state to `defaultValue` (or first tab) via `useEffect`, and make `Button` distinguish `on("press")` vs `type="submit"`.
    4. Keep a single `createStateStore()` syncing `structuredClone(spec.state)` on spec updates while tracking previously applied `spec.state` top-level keys in a ref so incremental patches only clear removed `spec.state` keys and never overwrite client-bound keys (`/activeTab`, `/form/*`, `/submitResult`).
    5. Apply `w-full min-w-0` to structural block containers (`Page`, vertical `Stack`, `Grid`, `Card`, `Progress`, `Alert`, `Table` wrapper, `BarChart`, `LineChart`, `PieChart`, `Timeline`, `Tabs`, `Form`) and `min-w-0 break-words` on `Metric` cards and `CardDescription`, keeping inline controls (`Badge`, `Button`) at natural width.
    6. Mount an inner `Actions` bridge feeding `<ActionProvider>` where `submit_request` enforces a concurrency double-submit lock, validates with `CreateRequestSchema.safeParse`, posts to `/api/requests`, and writes the outcome to `/submitResult`.
    7. Render `"No page came back"` with actionable retry/log guidance when finished with no valid root.
  - Test rendering, cyclic `children`/`slots` and over-limit truncation, missing list defaults, `Card`/`Grid` `w-full` classes, `Tabs` initial bound-state sync with `visible` filtering, empty fallback, and double-submit lock in `src/components/generated-ui.test.tsx`.
- **Three-Scenario Workbench, Escapable Streaming & Navigation (`src/components/generator.tsx` & `/dashboards`):**
  - Build `'use client'` `Generator` with `useUIStream({ api: "/api/generate" })`, controlled `store`, `Textarea`, 3 presets (**Operations dashboard**, **Intake form**, **Request timeline**), follow-up `previousSpec` with `structuredClone(store.getSnapshot())`, and a clickable **Stop / Reset** escape button while `isStreaming === true` that immediately aborts the in-flight request (never deadlocking all buttons).
  - Add `src/app/dashboards/page.tsx` and `/dashboards` links in `site-header.tsx`, `src/app/page.tsx`, and `admin-nav.tsx`, updating existing navigation tests and adding `src/components/generator.test.tsx`.
