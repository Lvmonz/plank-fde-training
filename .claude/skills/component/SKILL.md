---
name: component
description: Generate a React component and its Vitest rendering test under src/components/ following WorkBot project conventions.
argument-hint: "<Name>"
---

Scaffold a new React component and sibling Vitest rendering test for this project.

## Arguments

- Full arguments: `$ARGUMENTS`
- Component name (`$0`): convert `$0` into `PascalCase` for the exported React component symbol and `kebab-case` for the file name (e.g., `StatusBanner` -> `status-banner`).

## Steps

1. **Read project conventions and templates first:**
   - Read `AGENTS.md` to confirm all repository rules (Server Components by default, `@/*` import alias, Tailwind CSS v4, shadcn/ui, Link Button rules).
   - Read `src/components/site-header.tsx` and `src/components/site-header.test.tsx` as the canonical reference for component structure, imports, styling, and test style.
   - Check `src/components/ui/` and reuse existing shadcn/ui primitives (such as `Button`, `Card`, `Badge`) wherever applicable instead of re-implementing base UI elements.

2. **Create `src/components/<kebab-name>.tsx`:**
   - Use a named export (`export function <PascalName>(...)`).
   - Keep it a Server Component by default; only add `"use client"` if the component strictly requires browser APIs, event handlers, or React client state/effects.
   - Use Tailwind CSS v4 design tokens (`bg-background`, `text-foreground`, `border-border`, `text-muted-foreground`, etc.) consistent with existing components.
   - Use `<Button asChild><Link href="...">...</Link></Button>` for internal navigation buttons; never nest `<a>`/`<Link>` inside `<button>`.

3. **Create `src/components/<kebab-name>.test.tsx`:**
   - Place the test file next to the component.
   - Import `expect` and `test` from `vitest`, `renderToStaticMarkup` from `react-dom/server`, and the component via its exact `@/components/<kebab-name>` path.
   - Render the component with `renderToStaticMarkup` and assert key rendered content, attributes, or links.

4. **Strict import rule (no barrel files):**
   - This project imports every module by its exact path and does not use barrel files. **Do NOT create or modify any `index.ts` file.**

5. **Verify:**
   - Run `pnpm check` and ensure 0 errors and 0 warnings before finishing.
