import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { DEFAULT_AGENT_LIMITS, priceOf, runAgent } from "@/lib/agent";
import type { ToolCallRecord } from "@/lib/providers";
import { tool } from "@/lib/tools";

type DoGenerateFn = MockLanguageModelV4["doGenerate"];
type LanguageModelV4CallOptions = Parameters<DoGenerateFn>[0];
type LanguageModelV4GenerateResult = Awaited<ReturnType<DoGenerateFn>>;
type LanguageModelV4Content = LanguageModelV4GenerateResult["content"][number];

const BASE_USAGE = {
  inputTokens: {
    total: 100,
    noCache: 100,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 50,
    text: 50,
    reasoning: 0,
  },
};

function makeResult(
  content: LanguageModelV4Content[],
  options?: {
    finishReason?: "stop" | "tool-calls";
    inputTokens?: number;
    outputTokens?: number;
    responseModelId?: string;
  },
): LanguageModelV4GenerateResult {
  const inputTotal = options?.inputTokens ?? BASE_USAGE.inputTokens.total;
  const outputTotal = options?.outputTokens ?? BASE_USAGE.outputTokens.total;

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
    ...(options?.responseModelId
      ? {
          response: {
            id: "resp_mock",
            timestamp: new Date(),
            modelId: options.responseModelId,
          },
        }
      : {}),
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

describe("runAgent", () => {
  it("exports DEFAULT_AGENT_LIMITS and re-exports priceOf", () => {
    expect(DEFAULT_AGENT_LIMITS).toEqual({
      steps: 15,
      dollars: 0.5,
      seconds: 120,
    });
    expect(priceOf("claude-sonnet-5-5")).toEqual({ input: 2, output: 10 });
  });

  it("completes a multi-step tool round-trip into a done tool and passes prior tool results back to the model", async () => {
    const lookupTool = tool({
      name: "lookup_ticket",
      description: "Look up ticket details by ID.",
      inputSchema: z.object({ id: z.string().min(1) }),
      run({ id }) {
        return `Ticket ${id}: Refund request for $250`;
      },
    });

    const doneTool = tool({
      name: "write_report",
      description: "Submit the final report.",
      inputSchema: z.object({ report: z.string().min(1) }),
      run({ report }) {
        return report;
      },
    });

    const capturedPrompts: LanguageModelV4CallOptions["prompt"][] = [];

    const model = scriptedModel([
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult(
          [
            { type: "text", text: "I will check the ticket details first." },
            {
              type: "tool-call",
              toolCallId: "call_1",
              toolName: "lookup_ticket",
              input: JSON.stringify({ id: "T-42" }),
            },
          ],
          { finishReason: "tool-calls", inputTokens: 1_000, outputTokens: 200 },
        );
      },
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult(
          [
            { type: "text", text: "Now I can write the final report." },
            {
              type: "tool-call",
              toolCallId: "call_2",
              toolName: "write_report",
              input: JSON.stringify({
                report: "Ticket T-42 requires escalation ($250 refund).",
              }),
            },
          ],
          { finishReason: "tool-calls", inputTokens: 1_500, outputTokens: 300 },
        );
      },
    ]);

    const thoughts: string[] = [];
    const toolCalls: ToolCallRecord[] = [];

    const result = await runAgent({
      model,
      system: "Investigate tickets carefully.",
      task: "Check ticket T-42.",
      tools: [lookupTool, doneTool],
      done: "write_report",
      on: {
        thought: (text) => thoughts.push(text),
        tool: (call) => toolCalls.push(call),
      },
    });

    expect(result.stopped).toBe("answered");
    expect(result.answer).toBe(
      "Ticket T-42 requires escalation ($250 refund).",
    );
    expect(result.steps).toBe(2);
    expect(result.usage).toEqual({ inputTokens: 2_500, outputTokens: 500 });
    expect(result.dollars).toBeCloseTo((2_500 * 2 + 500 * 10) / 1_000_000, 10);
    expect(thoughts).toEqual([
      "I will check the ticket details first.",
      "Now I can write the final report.",
    ]);
    expect(toolCalls).toEqual([
      {
        name: "lookup_ticket",
        input: { id: "T-42" },
        result: "Ticket T-42: Refund request for $250",
        isError: false,
      },
      {
        name: "write_report",
        input: { report: "Ticket T-42 requires escalation ($250 refund)." },
        result: "Ticket T-42 requires escalation ($250 refund).",
        isError: false,
      },
    ]);

    expect(capturedPrompts).toHaveLength(2);
    const secondPrompt = capturedPrompts[1];
    const toolMessages = secondPrompt.filter((msg) => msg.role === "tool");
    expect(toolMessages).toHaveLength(1);
    expect(toolMessages[0]).toMatchObject({
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "call_1",
          toolName: "lookup_ticket",
          output: {
            type: "text",
            value: "Ticket T-42: Refund request for $250",
          },
        },
      ],
    });
  });

  it("stops with answered on a direct text reply without emitting thought", async () => {
    const onThought = vi.fn();
    const onTool = vi.fn();
    const model = scriptedModel([
      () => makeResult([{ type: "text", text: "Direct final answer." }]),
    ]);

    const result = await runAgent({
      model,
      system: "Be concise.",
      task: "Say hello.",
      tools: [],
      on: { thought: onThought, tool: onTool },
    });

    expect(result.stopped).toBe("answered");
    expect(result.answer).toBe("Direct final answer.");
    expect(result.steps).toBe(1);
    expect(onThought).not.toHaveBeenCalled();
    expect(onTool).not.toHaveBeenCalled();
  });

  it("converts throwing, unknown, and invalid-schema tool calls into unified error-text observations and continues", async () => {
    const flakyTool = tool({
      name: "flaky",
      description: "Throws on execution.",
      inputSchema: z.object({ query: z.string().min(1) }),
      run() {
        throw new Error("database unavailable");
      },
    });

    const strictTool = tool({
      name: "strict_calc",
      description: "Requires a positive integer count.",
      inputSchema: z.object({ count: z.number().int().positive() }),
      run({ count }) {
        return String(count * 2);
      },
    });

    const capturedPrompts: LanguageModelV4CallOptions["prompt"][] = [];

    const model = scriptedModel([
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_throw",
              toolName: "flaky",
              input: JSON.stringify({ query: "refunds" }),
            },
            {
              type: "tool-call",
              toolCallId: "call_unknown",
              toolName: "missing_tool",
              input: JSON.stringify({ foo: "bar" }),
            },
            {
              type: "tool-call",
              toolCallId: "call_invalid",
              toolName: "strict_calc",
              input: JSON.stringify({ count: "not-a-number" }),
            },
          ],
          { finishReason: "tool-calls" },
        );
      },
      (options) => {
        capturedPrompts.push(options.prompt);
        return makeResult([
          { type: "text", text: "Recovered after handling all three errors." },
        ]);
      },
    ]);

    const observedTools: ToolCallRecord[] = [];
    const result = await runAgent({
      model,
      system: "Recover from tool errors.",
      task: "Run tools.",
      tools: [flakyTool, strictTool],
      on: { tool: (record) => observedTools.push(record) },
    });

    expect(result.stopped).toBe("answered");
    expect(result.answer).toBe("Recovered after handling all three errors.");
    expect(result.steps).toBe(2);
    expect(observedTools).toHaveLength(3);
    expect(observedTools.every((record) => record.isError)).toBe(true);
    expect(observedTools[0].result).toContain("database unavailable");

    const secondPrompt = capturedPrompts[1];
    const toolMessages = secondPrompt.filter((msg) => msg.role === "tool");
    expect(toolMessages).toHaveLength(1);

    const content = toolMessages[0].content;
    expect(content).toHaveLength(3);

    const ids = content.map((part) =>
      part.type === "tool-result" ? part.toolCallId : "",
    );
    expect(ids).toEqual(["call_throw", "call_unknown", "call_invalid"]);

    for (const part of content) {
      expect(part.type).toBe("tool-result");
      if (part.type === "tool-result") {
        expect(part.output.type).toBe("error-text");
      }
    }
  });

  it("stops with steps when maxSteps is reached without answering", async () => {
    const pingTool = tool({
      name: "ping",
      description: "Returns pong.",
      inputSchema: z.object({ step: z.number() }),
      run({ step }) {
        return `pong-${step}`;
      },
    });

    const model = scriptedModel([
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_s1",
              toolName: "ping",
              input: JSON.stringify({ step: 1 }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_s2",
              toolName: "ping",
              input: JSON.stringify({ step: 2 }),
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () => makeResult([{ type: "text", text: "Should never run." }]),
    ]);

    const result = await runAgent({
      model,
      system: "Loop.",
      task: "Ping repeatedly.",
      tools: [pingTool],
      limits: { steps: 2 },
    });

    expect(result.stopped).toBe("steps");
    expect(result.answer).toBe("");
    expect(result.steps).toBe(2);
  });

  it("stops with dollars once accumulated cost reaches the dollar limit (including response.modelId fallback)", async () => {
    const pingTool = tool({
      name: "ping",
      description: "Returns pong.",
      inputSchema: z.object({}),
      run() {
        return "pong";
      },
    });

    const model = scriptedModel(
      [
        () =>
          makeResult(
            [
              {
                type: "tool-call",
                toolCallId: "call_d1",
                toolName: "ping",
                input: "{}",
              },
            ],
            {
              finishReason: "tool-calls",
              inputTokens: 100_000,
              outputTokens: 50_000,
              responseModelId: "models/gemini-3.8-flash",
            },
          ),
        () => makeResult([{ type: "text", text: "Should not run step 2." }]),
      ],
      "unpriced-mock-id",
    );

    const result = await runAgent({
      model,
      system: "Stay within budget.",
      task: "Do work.",
      tools: [pingTool],
      limits: { steps: 5, dollars: 0.05 },
    });

    const expectedDollars = (100_000 * 0.75 + 50_000 * 3.75) / 1_000_000;
    expect(result.stopped).toBe("dollars");
    expect(result.answer).toBe("");
    expect(result.steps).toBe(1);
    expect(result.dollars).toBeCloseTo(expectedDollars, 10);
    expect(result.dollars).toBeGreaterThanOrEqual(0.05);
  });

  it("stops with time when a slow model ignores abortSignal and exceeds the deadline", async () => {
    const model = scriptedModel([
      async () => {
        await new Promise((resolve) => setTimeout(resolve, 400));
        return makeResult([{ type: "text", text: "Too late." }]);
      },
    ]);

    const startedAt = Date.now();
    const result = await runAgent({
      model,
      system: "Respond quickly.",
      task: "Slow model test.",
      tools: [],
      limits: { seconds: 0.05 },
    });
    const elapsedMs = Date.now() - startedAt;

    expect(result.stopped).toBe("time");
    expect(result.answer).toBe("");
    expect(result.steps).toBe(0);
    expect(elapsedMs).toBeLessThan(350);
  });

  it("stops with time when a slow tool exceeds the deadline rather than turning it into error-text", async () => {
    const slowTool = tool({
      name: "slow_op",
      description: "Sleeps longer than the budget.",
      inputSchema: z.object({}),
      async run() {
        await new Promise((resolve) => setTimeout(resolve, 400));
        return "finished too late";
      },
    });

    const onTool = vi.fn();
    const model = scriptedModel([
      () =>
        makeResult(
          [
            {
              type: "tool-call",
              toolCallId: "call_slow",
              toolName: "slow_op",
              input: "{}",
            },
          ],
          { finishReason: "tool-calls" },
        ),
      () =>
        makeResult([{ type: "text", text: "Should never see a tool error." }]),
    ]);

    const startedAt = Date.now();
    const result = await runAgent({
      model,
      system: "Run slow_op.",
      task: "Slow tool test.",
      tools: [slowTool],
      limits: { seconds: 0.06 },
      on: { tool: onTool },
    });
    const elapsedMs = Date.now() - startedAt;

    expect(result.stopped).toBe("time");
    expect(result.answer).toBe("");
    expect(result.steps).toBe(1);
    expect(onTool).not.toHaveBeenCalled();
    expect(elapsedMs).toBeLessThan(350);
  });

  it("rethrows genuine non-deadline upstream API errors", async () => {
    const model = scriptedModel([
      async () => {
        throw new Error("Upstream API 503 Service Unavailable");
      },
    ]);

    await expect(
      runAgent({
        model,
        system: "System.",
        task: "Trigger upstream failure.",
        tools: [],
        limits: { seconds: 10 },
      }),
    ).rejects.toThrow("Upstream API 503 Service Unavailable");
  });
});
