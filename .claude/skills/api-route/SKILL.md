---
name: api-route
description: Scaffold a Next.js App Router API route with Zod schemas, route handler, and Vitest unit tests under src/app/api/.
argument-hint: "<name> [methods]"
---

Scaffold a new App Router API endpoint under `src/app/api/$0/`.

## Arguments

- Full arguments: `$ARGUMENTS`
- Route directory name: `$0` -> target directory is `src/app/api/$0/`.
- HTTP methods: parse any HTTP methods provided after `$0` in `$ARGUMENTS` (e.g., `GET POST`, `GET,PATCH,DELETE`). If no methods are specified, default to `GET`.

## Steps

1. **Read project conventions and reference route first:**
   - Read `AGENTS.md` for Route Handler conventions (Next.js 16 `cacheComponents` enabled: never use `export const dynamic`; read environment variables only via `src/lib/config.ts`; never place `route.ts` and `page.tsx` at the same route segment).
   - Read `src/app/api/health/route.ts` as the reference style for Route Handlers (`connection()` from `next/server`, `Response.json(...)`).

2. **Create `src/app/api/$0/types.ts`:**
   - Define Zod schemas (using `zod`) for each method's request input (query params and/or JSON body) and response payload.
   - Export the inferred TypeScript types using `z.infer<typeof ...>`.

3. **Create `src/app/api/$0/route.ts`:**
   - Export named async handler functions for each requested HTTP method (e.g., `export async function GET(request: Request)`).
   - Return JSON responses via `Response.json(...)`.
   - Explicitly distinguish public vs. protected endpoints. For any non-public endpoint, enforce session/identity authentication (returning HTTP `401`) and role or resource-ownership authorization (returning HTTP `403`) before processing request inputs or accessing resources.
   - Validate all incoming request inputs with Zod `safeParse`. When validation fails (or JSON parsing fails), return HTTP `400` with `{ error: "Invalid request", issues: result.error.issues }` (or appropriate validation issues payload).
   - When the route involves resource lookup or conflict handling, return HTTP `404` when a resource is not found and HTTP `409` on resource conflicts.
   - Do not use `export const dynamic`; call `await connection()` from `next/server` when reading runtime/request-time state.

4. **Create `src/app/api/$0/route.test.ts`:**
   - Use `vitest` (`describe`, `test`, `expect`) to test every exported HTTP method handler directly with `Request` instances.
   - Include at least one test per exported HTTP method verifying the happy path response status and payload shape.
   - Include an explicit test verifying that invalid input returns HTTP `400` with validation `issues`.

5. **Verify:**
   - Run `pnpm check` and ensure 0 errors and 0 warnings before finishing.
