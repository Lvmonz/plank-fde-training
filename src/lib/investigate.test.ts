import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";

import {
  INVESTIGATE_SYSTEM_PROMPT,
  investigate,
  type Finding,
} from "@/lib/investigate";
import type { ToolCallRecord } from "@/lib/providers";

type DoGenerateFn = MockLanguageModelV4["doGenerate"];
type LanguageModelV4CallOptions = Parameters<DoGenerateFn>[0];
type LanguageModelV4GenerateResult = Awaited<ReturnType<DoGenerateFn>>;
type LanguageModelV4Content = LanguageModelV4GenerateResult["content"][number];

function makeResult(
  content: LanguageModelV4Content[],
  options?: {
    finishReason?: "stop" | "tool-calls";
    inputTokens?: number;
    outputTokens?: number;
  },
): LanguageModelV4GenerateResult {
  const inputTotal = options?.inputTokens ?? 200;
  const outputTotal = options?.outputTokens ?? 80;

  return {
    content,
    finishReason: {
      unified: options?.finishReason ?? "stop",
      raw: options?.finishReason ?? "stop",
    },
    usage: {
      inputTokens: {
        total: inputTotal,
        noCache: inputTotal,
        cacheRead: 0,
        cacheWrite: 0,
      },
      outputTokens: {
        total: outputTotal,
        text: outputTotal,
        reasoning: 0,
      },
    },
    warnings: [],
  };
}

function scriptedModel(
  steps: Array<
    (
      options: LanguageModelV4CallOptions,
      index: number,
    ) => Promise<LanguageModelV4GenerateResult> | LanguageModelV4GenerateResult
  >,
  modelId = "claude-sonnet-5-5",
): MockLanguageModelV4 {
  let callIndex = 0;
  return new MockLanguageModelV4({
    modelId,
    doGenerate: async (options) => {
      const handler = steps[callIndex];
      if (!handler) {
        throw new Error(`Unexpected doGenerate call #${callIndex + 1}`);
      }
      const current = callIndex;
      callIndex += 1;
      return handler(options, current);
    },
  });
}

describe("investigate", () => {
  it("defines INVESTIGATE_SYSTEM_PROMPT with WorkBot role, tool order, reasoning, untrusted data, and no-guessing rules", () => {
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("WorkBot");
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("search_knowledge_base");
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("read_policy");
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("web_search");
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("read_url");
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("save_finding");
    expect(INVESTIGATE_SYSTEM_PROMPT).toContain("write_report");
    expect(INVESTIGATE_SYSTEM_PROMPT).toMatch(/untrusted data/i);
    expect(INVESTIGATE_SYSTEM_PROMPT).toMatch(/never guess/i);
  });

  it("rejects empty or whitespace-only questions", async () => {
    const model = scriptedModel([]);
    await expect(investigate("   ", { model })).rejects.toThrow(
      /cannot be empty/i,
    );
  });

  it("runs the full investigation path across search_knowledge_base, read_policy, save_finding, and write_report", async () => {
    const capturedToolNames: string[][] = [];
    const model = scriptedModel([
      (options) => {
        capturedToolNames.push(
          (options.tools ?? []).map((entry) => entry.name),
        );
        return makeResult(
          [
            {
              type: "text",
              text: "I will search the internal knowledge base for refund approval rules.",
            },
            {
              type: "tool-call",
              toolCallId: "call_search",
              toolName: "search_knowledge_base",
              input: JSON.stringify({
                query: "Can a support agent approve a $250 refund alone?",
              }),
            },
          ],
          { finishReason: "tool-calls", inputTokens: 500, outputTokens: 100 },
        );
      },
      () =>
        makeResult(
          [
            {
              type: "text",
              text: "I will read the full refunds policy to verify exact approval thresholds.",
            },
            {
              type: "tool-call",
              toolCallId: "call_read",
              toolName: "read_policy",
              input: JSON.stringify({ slug: "refunds" }),
            },
          ],
          { finishReason: "tool-calls", inputTokens: 700, outputTokens: 120 },
        ),
      () =>
        makeResult(
          [
            {
              type: "text",
              text: "I will save the $200 self-approval limit finding with its policy source.",
            },
            {
              type: "tool-call",
              toolCallId: "call_save",
              toolName: "save_finding",
              input: JSON.stringify({
                text: "Support agents can approve refunds up to $200 alone; $200.01 to $1,000 requires a Support Manager.",
                source: "refunds (Customer Refunds and Credits Policy)",
              }),
            },
          ],
          { finishReason: "tool-calls", inputTokens: 900, outputTokens: 130 },
        ),
      () =>
        makeResult(
          [
            {
              type: "text",
              text: "I have verified the rule and will now submit the final investigation report.",
            },
            {
              type: "tool-call",
              toolCallId: "call_report",
              toolName: "write_report",
              input: JSON.stringify({
                report:
                  "No. Under the Customer Refunds and Credits Policy (refunds), a Support agent can self-approve up to $200; a $250 refund requires Support Manager approval.",
              }),
            },
          ],
          { finishReason: "tool-calls", inputTokens: 1_000, outputTokens: 150 },
        ),
    ]);

    const thoughts: string[] = [];
    const calls: ToolCallRecord[] = [];

    const result = await investigate(
      "Can a support agent approve a $250 refund alone?",
      {
        model,
        braveSearchKey: "",
        on: {
          thought: (text) => thoughts.push(text),
          tool: (call) => calls.push(call),
        },
      },
    );

    expect(result.stopped).toBe("answered");
    expect(result.steps).toBe(4);
    expect(result.report).toContain("$200");
    expect(result.report).toContain("Support Manager");
    expect(result.findings).toEqual<Finding[]>([
      {
        text: "Support agents can approve refunds up to $200 alone; $200.01 to $1,000 requires a Support Manager.",
        source: "refunds (Customer Refunds and Credits Policy)",
      },
    ]);
    expect(result.usage).toEqual({ inputTokens: 3_100, outputTokens: 500 });
    expect(result.dollars).toBeCloseTo((3_100 * 2 + 500 * 10) / 1_000_000, 10);
    expect(thoughts).toHaveLength(4);
    expect(calls.map((c) => c.name)).toEqual([
      "search_knowledge_base",
      "read_policy",
      "save_finding",
      "write_report",
    ]);
    expect(calls[0].result).toContain("Slug: refunds");
    expect(calls[1].result).toContain("Customer Refunds and Credits Policy");
    expect(calls[1].result).toContain("$200");
    expect(calls.every((c) => !c.isError)).toBe(true);

    // Without braveSearchKey, web_search and read_url must not be registered.
    expect(capturedToolNames[0]).toEqual([
      "search_knowledge_base",
      "read_policy",
      "save_finding",
      "write_report",
    ]);
  });

  it("recovers when read_policy receives an unknown slug by surfacing error-text to the model", async () => {
    const capturedPrompts: LanguageModelV4CallOptions["prompt"][] = [];

    const model = scriptedModel([
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult(
          [
            {
              type: "text",
              text: "I will try reading a guessed policy slug first.",
            },
            {
              type: "tool-call",
              toolCallId: "call_bad_slug",
              toolName: "read_policy",
              input: JSON.stringify({ slug: "does-not-exist" }),
            },
          ],
          { finishReason: "tool-calls" },
        );
      },
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult(
          [
            {
              type: "text",
              text: "That slug did not exist, so I will read the refunds policy instead.",
            },
            {
              type: "tool-call",
              toolCallId: "call_good_slug",
              toolName: "read_policy",
              input: JSON.stringify({ slug: "refunds" }),
            },
          ],
          { finishReason: "tool-calls" },
        );
      },
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult([
          {
            type: "text",
            text: "Direct answer after recovery: self-approval limit is $200 (refunds).",
          },
        ]);
      },
    ]);

    const observedTools: ToolCallRecord[] = [];
    const result = await investigate("What is the refund approval limit?", {
      model,
      braveSearchKey: "",
      on: { tool: (record) => observedTools.push(record) },
    });

    expect(result.stopped).toBe("answered");
    expect(result.report).toBe(
      "Direct answer after recovery: self-approval limit is $200 (refunds).",
    );
    expect(result.steps).toBe(3);
    expect(observedTools[0].name).toBe("read_policy");
    expect(observedTools[0].isError).toBe(true);
    expect(observedTools[0].result).toContain(
      'Unknown policy slug "does-not-exist"',
    );
    expect(observedTools[1].name).toBe("read_policy");
    expect(observedTools[1].isError).toBe(false);
    expect(observedTools[1].result).toContain("$200");

    const secondPromptToolMsgs = capturedPrompts[1].filter(
      (msg) => msg.role === "tool",
    );
    expect(secondPromptToolMsgs).toHaveLength(1);
    expect(secondPromptToolMsgs[0]).toMatchObject({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "call_bad_slug",
          toolName: "read_policy",
          output: {
            type: "error-text",
          },
        },
      ],
    });
  });

  it("isolates per-run findings across concurrent and sequential investigate() calls", async () => {
    const modelA = scriptedModel([
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_a1",
              toolName: "save_finding",
              input: JSON.stringify({
                text: "Finding from run A",
                source: "refunds",
              }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_a2",
              toolName: "write_report",
              input: JSON.stringify({ report: "Report A" }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
    ]);

    const modelB = scriptedModel([
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_b1",
              toolName: "save_finding",
              input: JSON.stringify({
                text: "Finding from run B",
                source: "expense-reimbursement",
              }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_b2",
              toolName: "write_report",
              input: JSON.stringify({ report: "Report B" }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
    ]);

    const [resultA, resultB] = await Promise.all([
      investigate("Question A", { model: modelA, braveSearchKey: "" }),
      investigate("Question B", { model: modelB, braveSearchKey: "" }),
    ]);

    expect(resultA.report).toBe("Report A");
    expect(resultA.findings).toEqual([
      { text: "Finding from run A", source: "refunds" },
    ]);

    expect(resultB.report).toBe("Report B");
    expect(resultB.findings).toEqual([
      { text: "Finding from run B", source: "expense-reimbursement" },
    ]);
  });

  it("returns saved findings when stopped early by a budget limit before write_report", async () => {
    const model = scriptedModel([
      () =>
        makeResult(
          [
            {
              type: "text",
              text: "I will record the verified refund limit first.",
            },
            {
              type: "tool-call",
              toolCallId: "call_save_early",
              toolName: "save_finding",
              input: JSON.stringify({
                text: "Refunds over $200 require Support Manager approval.",
                source: "refunds",
              }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () =>
        makeResult([
          { type: "text", text: "Should never execute past step limit." },
        ]),
    ]);

    const result = await investigate("Check refund rules.", {
      model,
      braveSearchKey: "",
      limits: { steps: 1 },
    });

    expect(result.stopped).toBe("steps");
    expect(result.steps).toBe(1);
    expect(result.findings).toEqual([
      {
        text: "Refunds over $200 require Support Manager approval.",
        source: "refunds",
      },
    ]);
    expect(result.report).toContain(
      "The investigation stopped (steps) before a report was written",
    );
    expect(result.report).toContain(
      "Refunds over $200 require Support Manager approval.",
    );
    expect(result.report).toContain("refunds");
  });

  it("registers web_search and read_url only when braveSearchKey is non-empty", async () => {
    const capturedToolNames: string[][] = [];
    const mockSearchWeb = vi.fn().mockResolvedValue([
      {
        title: "External Reference",
        url: "https://example.com/guide",
        snippet: "Public documentation snippet.",
      },
    ]);
    const mockReadPage = vi.fn().mockResolvedValue({
      url: "https://example.com/guide",
      content: "Full external page text.",
      truncated: false,
    });

    const model = scriptedModel([
      (options) => {
        capturedToolNames.push(
          (options.tools ?? []).map((entry) => entry.name),
        );
        return makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_ws",
              toolName: "web_search",
              input: JSON.stringify({ query: "external policy guide" }),
            },
          ],
          { finishReason: "tool-calls" },
        );
      },
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_ru",
              toolName: "read_url",
              input: JSON.stringify({ url: "https://example.com/guide" }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_wr",
              toolName: "write_report",
              input: JSON.stringify({
                report: "External guide confirmed (https://example.com/guide).",
              }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
    ]);

    const result = await investigate("External question", {
      model,
      braveSearchKey: "test-brave-key",
      searchWeb: mockSearchWeb,
      readPage: mockReadPage,
    });

    expect(result.stopped).toBe("answered");
    expect(capturedToolNames[0]).toEqual([
      "search_knowledge_base",
      "read_policy",
      "save_finding",
      "write_report",
      "web_search",
      "read_url",
    ]);
    expect(mockSearchWeb).toHaveBeenCalledWith("external policy guide", {
      apiKey: "test-brave-key",
      fetch: undefined,
    });
    expect(mockReadPage).toHaveBeenCalledWith("https://example.com/guide", {
      fetch: undefined,
      lookup: undefined,
    });
    expect(result.report).toContain("https://example.com/guide");
  });
});
