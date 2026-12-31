---
paths:
  - "src/app/**"
  - "src/components/**"
  - "src/hooks/**"
  - "src/proxy.ts"
  - "src/lib/analytics.tsx"
---

# Next.js 16 App Router, UI Components, Navigation & Analytics

- **shadcn/ui Reuse & On-Demand Install:** Reuse primitives in `src/components/ui/` (prefer `NativeSelect` over Radix `Select`). Before coding, check for missing primitives and install via `pnpm dlx shadcn@latest add <component> --yes`.
- **Link Buttons & Navigation:** Use `<Button asChild><Link href="...">...</Link></Button>`; never nest `<a>`/`<Link>` inside `<button>`. When adding, moving, or deleting routes, grep all `<Link>`, `<a>`, metadata, and layout/header tests across the repo to ensure zero 404 dead links, and verify layouts at both desktop and `375px` mobile widths with zero overflow.
- **Next.js 16 Dynamic Boundaries & Forms:** Before using `io()`, `connection()`, `refresh()`, `useActionState`, `redirect()`, or `<Suspense>`, verify signatures in `node_modules/next/dist/docs/`. Under `cacheComponents: true`:
  - Call `await io()` at the start of any function reading dynamic runtime/DB state, and wrap callers (as well as async components awaiting `params` or `searchParams`) inside `<Suspense>`.
  - Isolate form error UI in `'use client'` components with `useActionState`; `"use server"` actions return `z.flattenError(error).fieldErrors`.
  - Never wrap `redirect()` in a broad `try/catch` and put no code after it.
  - Call `notFound()` on unknown record IDs or slugs; keep `src/app/not-found.tsx` and `'use client'` `src/app/error.tsx` (using `retry` recovery per Next.js 16 docs).
- **Request Details, Transitions & URL Filters:** Status transition buttons share a `<form>` using `formAction={setStatus.bind(null, id, status)}` validated with Zod status enums and calling `refresh()`. Render URL filters as `<Link>` bars preserving valid orthogonal params, parsing query values with `.optional().catch(undefined)` to ignore invalid values silently.
- **Anonymous Visitor Proxy & Non-Blocking Analytics (`src/proxy.ts` & `src/lib/analytics.tsx`):**
  - `src/proxy.ts` exports `proxy` and `config.matcher` (skipping `/api`, `/_next`, static assets) and sets an `httpOnly: true` `crypto.randomUUID()` visitor cookie when missing.
  - `track(event, properties)` returns immediately if `POSTHOG_KEY` is empty. When configured, call `await io()` and `await cookies()` **outside `after()`** to read `distinct_id` (never call `cookies()` inside `after()` or synchronously invoke `new Date()` during prerender/prefetch), then `POST` to `${posthogHost}/i/v0/e/` inside `after()`. Wrap async `<Track>` inside `<Suspense fallback={null}>`.
  - Funnel events (`snake_case`, **zero PII**): `request_list_viewed`, `request_form_viewed`, `request_submitted`, `request_viewed`, `request_status_changed` (include non-PII `requestId`, `team`, status/priority context).
