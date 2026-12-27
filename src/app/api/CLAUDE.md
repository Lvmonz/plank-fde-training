# API Route Conventions

- **Three-File Contract (`src/app/api/<name>/`):** Every route consists of `types.ts`, `route.ts`, and `route.test.ts`. Zod schemas in `types.ts` are the sole interface contract; `route.test.ts` must validate every response payload with the corresponding response schema's `.parse()`.
- **Standard Status Codes:** `200` (read/update OK), `201` (created), `400` (malformed JSON or validation failure, returning `issues`), `401`/`403` (unauthenticated/forbidden), `404` (not found), `409` (conflict).
- **Thin Handlers Only:** `route.ts` handlers may only parse/validate input, call `src/lib/*` modules, and return `Response.json(...)`. Never place business logic directly inside a route handler.
