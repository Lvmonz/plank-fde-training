---
name: pre-deploy
description: Run pre-deployment checks (typecheck, unit tests, console.log scan, and environment variable validation) and report a Pass/Fail summary table.
disable-model-invocation: true
allowed-tools: Bash(pnpm typecheck *), Bash(pnpm test *), Bash(grep *), Bash(true *), Bash(node *)
---

Pre-deployment checks have been executed automatically. Review the captured outputs below:

### 1. Typecheck (`pnpm typecheck`)

!`pnpm typecheck`

### 2. Unit Tests (`pnpm test`)

!`pnpm test`

### 3. `console.log` Scan (`src/`)

!`grep -rn "console\.log" src/ || true`

### 4. Environment Variable Check (`.env.example` vs `process.env` + `.env.local`)

!`node -e 'const fs = require("node:fs"); if (fs.existsSync(".env.local")) process.loadEnvFile(".env.local"); const keys = fs.readFileSync(".env.example", "utf8").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).map((l) => l.split("=")[0].trim()).filter(Boolean); const missing = keys.filter((k) => !process.env[k]); console.log(missing.length ? "Missing: " + missing.join(", ") : "OK: all " + keys.length + " variables present");'`

## Output Rules

- Output **ONLY** a single Markdown summary table with the 4 checks, their `Pass` / `Fail` status, and concise details, followed by a single final verdict line (`READY TO DEPLOY` if all 4 pass, otherwise `BLOCKED`).
- Mark Check 3 (`console.log` Scan) as `Pass` only when the output is empty; mark Check 4 as `Pass` only when no variables are reported missing.
- Do **NOT** output any other explanations, suggestions, or commentary.
