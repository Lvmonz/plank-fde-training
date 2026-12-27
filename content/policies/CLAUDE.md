# Company Policies (`content/policies/`)

- Store one policy per lowercase kebab-case (all-lowercase words joined by hyphens, e.g. `remote-work.md`) file: `content/policies/<slug>.md`.
- Required YAML front matter fields: `title`, `team` (`operations` | `finance` | `support` | `engineering`), `summary`, `updatedAt` (`YYYY-MM-DD`).
- Write clear operational rules in Markdown sections (`## Scope`, `## Rules`, `## Exceptions`) without raw HTML.
- Validate every policy through `src/lib/policies.ts` (`pnpm test`) so broken front matter fails the build immediately.
