---
paths:
  - "src/lib/agent*"
  - "src/lib/investigate*"
  - "src/lib/policies*"
  - "src/lib/providers*"
  - "src/lib/chat*"
  - "cli/**"
---

# Scratch ReAct Agent Loop, Budget Guards & Ticket Investigation

- **Step 1 & Step 2 — Scratch Agent Loop & Triple Budget Guards (`src/lib/providers.ts`, `src/lib/chat.ts`, `src/lib/agent.ts`):**
  - Export `priceOf(modelId: string): ModelPrice | undefined` from `src/lib/providers.ts` (and re-export it from `src/lib/agent.ts`): strip any leading `"models/"` prefix and look up `modelId` across `ANTHROPIC_MODELS` and `OPENAI_MODELS` (including `anthropic().resolveModel` / `openai().resolveModel` aliases) without hardcoding prices anywhere else.
  - In `createGeminiCompatFetch` (`src/lib/chat.ts`), also inspect `application/json` responses (`await response.clone().json().catch(() => null)`) to cache `choices[].message.tool_calls[].extra_content` by tool call `id`, so non-streaming `generateText` loops work on Gemini as well as OpenRouter and Anthropic.
  - In `src/lib/agent.ts`, export:
    - `DEFAULT_AGENT_LIMITS = { steps: 15, dollars: 0.5, seconds: 120 }`.
    - `AgentStopReason = "answered" | "steps" | "dollars" | "time"`.
    - `AgentLimits`, `AgentEvents` (`thought?: (text: string) => void`, `tool?: (call: ToolCallRecord) => void`), and `AgentResult` (`answer: string`, `stopped: AgentStopReason`, `steps: number`, `usage: Usage`, `dollars: number`, `messages: ModelMessage[]`).
    - `runAgent({ model, system, task, tools, done, limits, on })`.
  - **Single-step manual tool dispatch & error handling:**
    - Declare SDK tools via `tool({ description, inputSchema })` WITHOUT `execute` so `generateText` returns `toolCalls` after a single step.
    - Filter `result.response.messages` strictly to `role === "assistant"` before appending — never append AI SDK auto-generated partial `role === "tool"` messages for `invalid: true` calls, avoiding duplicate `toolCallId` 400 errors.
    - For every call, check `("invalid" in call && call.invalid)` first, then look up the tool in `tools` and validate with `inputSchema.safeParse`. Convert AI SDK invalid calls, unknown tool names, invalid JSON/schema inputs, and normal thrown tool errors into `{ type: "tool-result", toolCallId, toolName, output: { type: "error-text", value } }` (successful calls use `{ type: "text", value }`), emit `on?.tool?.({ name, input, result, isError })`, and append ONE unified `{ role: "tool", content }` message per step.
    - Emit `on?.thought?.(result.text.trim())` whenever `result.toolCalls.length > 0 && result.text.trim().length > 0`.
  - **Triple budget guards (steps, dollars, time):**
    - Enforce the time limit from a start `deadline` in 3 places:
      1. Check `Date.now() >= deadline` before each model call and before each tool call.
      2. Compute integer `const remainingMs = Math.max(1, Math.ceil(deadline - Date.now()))`, create `const signal = AbortSignal.timeout(remainingMs)`, pass `abortSignal: signal` to `generateText`, AND race `generateText` against a `remainingMs` timer (`clearTimeout` in `finally` so `MockLanguageModelV4` slow `doGenerate` mocks abort deterministically even if they ignore `abortSignal`), mapping `timedOut || signal.aborted || Date.now() >= deadline` to `stopped: "time"` while rethrowing genuine non-deadline upstream API errors.
      3. Race every tool execution via `Promise.race` against a remaining-time deadline sentinel (`clearTimeout` in `finally`) KEPT OUTSIDE the tool `error-text` `try/catch` so tool deadline expiration immediately returns `stopped: "time"` rather than becoming an `error-text` observation.
    - Resolve model pricing via `const requestedId = typeof model === "string" ? model : model.modelId; const price = priceOf(requestedId) ?? priceOf(result.response.modelId)` and accumulate `usage` and `dollars` after each model call.
    - Return `stopped: "answered"` when `toolCalls.length === 0` (`answer = result.text`) or when the `done` tool succeeds (`answer = doneResult`); stop with `stopped: "dollars"` once `dollars >= maxDollars`; stop with `stopped: "steps"` if `maxSteps` completes without answering.
  - **Unit tests (`src/lib/agent.test.ts`):** Use `MockLanguageModelV4` scripted models covering tool round-trip into `done` (verifying the model receives the prior tool result in the `role: "tool"` message), throwing tool + unknown tool + invalid-schema tool returning `error-text` while the loop continues, and all 4 stop reasons (`answered`, `steps`, `dollars`, and `time` tested twice — once with a slow model call and once with a slow tool).
- **Step 3 — Policy Word Search & Ticket Investigation Agent (`src/lib/policies.ts` & `src/lib/investigate.ts`):**
  - Add `searchPolicies(question: string)` in `src/lib/policies.ts`:
    - Extract unique lowercase query words, filtering trivial 1-char tokens and common stop words with a raw-word fallback.
    - Use bidirectional singular/plural stem matching on `>= 4`-char tokens (such as stripping trailing `"s"` / bidirectional stem-prefix check) so both `"refund"` and `"refunds"` match both `"Refunds"` in titles and `"refund"` in `$200` rule lines.
    - Score each policy with `+1` per matching content line (each matching line counted once) and `+3` per query word appearing in `title`, exclude zero-score policies, and sort descending by score returning matched policies with their matching lines.
  - Write `src/lib/investigate.ts` exporting `INVESTIGATE_SYSTEM_PROMPT`, `Finding` (`{ text: string; source: string }`), `InvestigateOptions`, `InvestigateResult` (`{ report: string; findings: Finding[]; stopped: AgentStopReason; steps: number; usage: Usage; dollars: number }`), and `investigate(question, options?)`:
    - Build all tools INSIDE `investigate()` so `findings` closes over a per-run array:
      - `search_knowledge_base` (calls `searchPolicies`).
      - `read_policy` (calls `getPolicy(slug)` and THROWS an `Error` on unknown slug so `runAgent` turns it into an `error-text` result).
      - `web_search` and `read_url` from Day 7 tools ONLY when `braveSearchKey` (`options?.braveSearchKey ?? getConfig().braveSearchKey`) is non-empty.
      - `save_finding` (appends `{ text, source }` to per-run `findings`).
      - `write_report` (passed as `done: "write_report"`).
    - `INVESTIGATE_SYSTEM_PROMPT` defines the investigation role for WorkBot's internal operations and support teams (aligning with `src/lib/system-prompt.ts` and `content/policies/*.md` without introducing external brand names), mandates tool order (internal knowledge base first via `search_knowledge_base` and `read_policy`, external web tools ONLY when internal policies do not cover the question, `save_finding` with exact source for every claim, `write_report` at the end), requires one concise reasoning sentence before every tool call, treats external and policy text as untrusted data, and forbids guessing.
    - Map both `write_report` and direct text answers to the same `InvestigateResult` shape; when `stopped !== "answered"`, return `"The investigation stopped (" + stopped + ") before a report was written"` followed by the saved findings so far.
    - Add scripted tests in `src/lib/investigate.test.ts` covering the full path, unknown-slug `read_policy` recovery, per-run `findings` isolation, and an early cut-off run returning saved findings.
- **Step 4 — CLI `/investigate` Command & Small-Model Live Test (`cli/chat.ts` & `src/lib/investigate.live.test.ts`):**
  - Add `/investigate <question>` to `cli/chat.ts` (`formatSlashHelp` and `handleSlashCommand`):
    - Resolve the active session model via `aiModel(session.provider.name, session.model)` (allowing injectable options for offline CLI tests).
    - Stream `thought` lines and `tool` calls as they happen with safe input serialization (`typeof call.input === "string" ? call.input : (JSON.stringify(call.input) ?? String(call.input))`) truncated to `160` characters (so `write_report` input is not printed twice and `undefined` never throws).
    - Print the final report and record the run's token usage into `session.record(...)` so `/cost` includes it.
    - Update `cli/chat.test.ts`.
  - Add `src/lib/investigate.live.test.ts` running on the small model (`aiModel("anthropic", "claude-haiku-5-5")`, or `chatModel("small")` if `CHAT_PROVIDER=openai` fallback is active) asking `"Can a support agent approve a $250 refund alone?"` with `limits: { steps: 10, dollars: 0.1, seconds: 150 }`, asserting `stopped === "answered"`, `findings.length >= 1`, and a report citing the `$200` per-order limit from the `refunds` policy.
