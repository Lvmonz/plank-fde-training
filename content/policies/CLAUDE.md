# Company Policies Content Rules

- Name every policy file in lowercase kebab-case matching `/^[a-z0-9]+(?:-[a-z0-9]+)*\.md$/` (uppercase meta docs such as `CLAUDE.md`, `AGENTS.md`, and `README.md` are skipped automatically).
- Every policy document must begin with YAML front matter containing all four required fields:
  - `title`: non-empty policy title
  - `team`: one of `operations`, `finance`, `support`, or `engineering`
  - `summary`: concise one-sentence description shown on `/policies`
  - `updatedAt`: calendar date formatted as `YYYY-MM-DD` (quoted string)
- Write the policy body in standard GitHub-Flavored Markdown; do not rely on raw HTML.
