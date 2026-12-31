import type { UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, test } from "vitest";

import {
  compact,
  DEFAULT_CONTEXT_BUDGET,
  fitContext,
  sizeOf,
  summarize,
} from "@/lib/context";

const MOCK_USAGE = {
  inputTokens: {
    total: 50,
    noCache: 50,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: { total: 20, text: 20, reasoning: 0 },
};

function textMessage(
  id: string,
  role: "user" | "assistant",
  text: string,
): UIMessage {
  return {
    id,
    role,
    parts: [{ type: "text", text }],
  };
}

function createSummaryMockModel(summaryText: string): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: summaryText }],
      finishReason: { unified: "stop", raw: "end_turn" },
      usage: MOCK_USAGE,
      warnings: [],
    }),
  });
}

function extractPromptText(call: { prompt: unknown[] } | undefined): string {
  if (!call) {
    return "";
  }
  return JSON.stringify(call.prompt);
}

describe("context budget and compaction", () => {
  test("exports DEFAULT_CONTEXT_BUDGET as 24_000", () => {
    expect(DEFAULT_CONTEXT_BUDGET).toBe(24_000);
  });

  test("sizeOf estimates Math.ceil(chars / 4) across text, reasoning, and tool parts", () => {
    expect(sizeOf(textMessage("m0", "user", ""))).toBe(0);
    expect(sizeOf(textMessage("m1", "user", "abcd"))).toBe(1);
    expect(sizeOf(textMessage("m2", "user", "abcde"))).toBe(2);

    const reasoningMsg: UIMessage = {
      id: "m-reason",
      role: "assistant",
      parts: [
        { type: "reasoning", text: "a".repeat(20) },
        { type: "text", text: "b".repeat(12) },
      ],
    };
    expect(sizeOf(reasoningMsg)).toBe(Math.ceil((20 + 12) / 4));

    const toolMsg: UIMessage = {
      id: "m-tool",
      role: "assistant",
      parts: [
        {
          type: "tool-calculator",
          toolCallId: "call_1",
          state: "output-available",
          input: { expression: "2 + 2" },
          output: "4",
        },
        {
          type: "dynamic-tool",
          toolName: "read_url",
          toolCallId: "call_2",
          state: "output-error",
          input: { url: "https://example.com" },
          errorText: "Timed out",
        },
      ],
    };

    const expectedChars =
      "calculator".length +
      JSON.stringify({ expression: "2 + 2" }).length +
      "4".length +
      "read_url".length +
      JSON.stringify({ url: "https://example.com" }).length +
      "Timed out".length;
    expect(sizeOf(toolMsg)).toBe(Math.ceil(expectedChars / 4));
  });

  test("sizeOf safely handles circular tool payloads without throwing", () => {
    const circular: Record<string, unknown> = { key: "value" };
    circular.self = circular;

    const msg: UIMessage = {
      id: "m-circular",
      role: "assistant",
      parts: [
        {
          type: "dynamic-tool",
          toolName: "custom",
          toolCallId: "call_c",
          state: "output-available",
          input: circular,
          output: circular,
        },
      ],
    };

    expect(sizeOf(msg)).toBeGreaterThan(0);
  });

  test("fitContext returns messages untouched when length <= 1 or total <= budget", () => {
    const single = [textMessage("m1", "user", "a".repeat(200_000))];
    expect(fitContext(single, 10)).toEqual({ kept: single, dropped: [] });

    expect(fitContext([], 10)).toEqual({ kept: [], dropped: [] });

    const small = [
      textMessage("m1", "user", "hello"),
      textMessage("m2", "assistant", "hi"),
      textMessage("m3", "user", "how are you?"),
    ];
    expect(fitContext(small, 100)).toEqual({ kept: small, dropped: [] });
  });

  test("fitContext pins messages[0] and newest user turn even under tight budgets", () => {
    const m1 = textMessage("m1", "user", "a".repeat(400)); // 100 tokens
    const m2 = textMessage("m2", "assistant", "b".repeat(400)); // 100 tokens
    const m3 = textMessage("m3", "user", "c".repeat(400)); // 100 tokens
    const m4 = textMessage("m4", "assistant", "d".repeat(400)); // 100 tokens
    const m5 = textMessage("m5", "user", "e".repeat(400)); // 100 tokens

    const result = fitContext([m1, m2, m3, m4, m5], 50);
    expect(result.kept.map((m) => m.id)).toEqual(["m1", "m5"]);
    expect(result.dropped.map((m) => m.id)).toEqual(["m2", "m3", "m4"]);
  });

  test("fitContext greedily keeps newest complete turns and never splits multi-message tool turns", () => {
    const m0 = textMessage("m0", "user", "0".repeat(40)); // 10 tokens
    const m0Reply = textMessage("m0a", "assistant", "1".repeat(40)); // 10 tokens
    // Turn 1: user + assistant tool call + assistant follow-up = 30 tokens total
    const t1User = textMessage("t1-u", "user", "2".repeat(40)); // 10
    const t1Tool: UIMessage = {
      id: "t1-tool",
      role: "assistant",
      parts: [
        {
          type: "tool-calculator",
          toolCallId: "call_1",
          state: "output-available",
          input: { expression: "10 * 10" },
          output: "100",
        },
      ],
    };
    const t1Final = textMessage("t1-a", "assistant", "3".repeat(40)); // 10

    // Turn 2: user + assistant = 20 tokens total
    const t2User = textMessage("t2-u", "user", "4".repeat(40)); // 10
    const t2Reply = textMessage("t2-a", "assistant", "5".repeat(40)); // 10

    // Turn 3 (newest active user question): 10 tokens
    const t3User = textMessage("t3-u", "user", "6".repeat(40)); // 10

    const messages = [
      m0,
      m0Reply,
      t1User,
      t1Tool,
      t1Final,
      t2User,
      t2Reply,
      t3User,
    ];

    // Budget allows m0 (10) + t3User (10) + t2 (20) = 40, plus not enough for all of t1
    const t1Size = sizeOf(t1User) + sizeOf(t1Tool) + sizeOf(t1Final);
    const budget = 10 + 10 + 20 + t1Size - 1;

    const result = fitContext(messages, budget);
    expect(result.kept.map((m) => m.id)).toEqual([
      "m0",
      "t2-u",
      "t2-a",
      "t3-u",
    ]);
    expect(result.dropped.map((m) => m.id)).toEqual([
      "m0a",
      "t1-u",
      "t1-tool",
      "t1-a",
    ]);

    // Increasing budget by 1 keeps the entire t1 turn atomically.
    const expanded = fitContext(messages, budget + 1);
    expect(expanded.kept.map((m) => m.id)).toEqual([
      "m0",
      "t1-u",
      "t1-tool",
      "t1-a",
      "t2-u",
      "t2-a",
      "t3-u",
    ]);
    expect(expanded.dropped.map((m) => m.id)).toEqual(["m0a"]);
  });

  test("summarize truncates tool outputs to 500 chars and bounds huge dropped history with an omission header", async () => {
    const model = createSummaryMockModel("Brief summary of earlier turns.");
    const hugeToolOutput = "X".repeat(2_000);
    const dropped: UIMessage[] = [
      textMessage("old-1", "user", `EARLY_MARKER ${"a".repeat(60_000)}`),
      textMessage("old-2", "assistant", `MID_MARKER ${"b".repeat(60_000)}`),
      {
        id: "recent-tool",
        role: "assistant",
        parts: [
          {
            type: "tool-read_url",
            toolCallId: "call_read",
            state: "output-available",
            input: { url: "https://example.com/policy" },
            output: hugeToolOutput,
          },
          { type: "text", text: "NEWEST_MARKER done reading." },
        ],
      },
    ];

    const summary = await summarize(model, dropped);
    expect(summary).toBe("Brief summary of earlier turns.");
    expect(model.doGenerateCalls).toHaveLength(1);

    const call = model.doGenerateCalls[0];
    const promptJson = extractPromptText(call);
    expect(promptJson).toContain("omitted due to summary input limit");
    expect(promptJson).toContain("NEWEST_MARKER");
    expect(promptJson).not.toContain("EARLY_MARKER");
    expect(promptJson).not.toContain("X".repeat(600));
    expect(promptJson).toContain("... [truncated]");

    const userPrompt = call.prompt.find((p) => p.role === "user");
    const promptChars =
      userPrompt && Array.isArray(userPrompt.content)
        ? userPrompt.content
            .map((part) => ("text" in part ? part.text : ""))
            .join("").length
        : 0;
    expect(promptChars).toBeLessThanOrEqual(24_000 * 4);

    const systemPrompt = call.prompt.find((p) => p.role === "system");
    expect(systemPrompt?.content).toContain("150 words");
  });

  test("summarize returns empty string without calling the model when dropped is empty", async () => {
    const model = createSummaryMockModel("Should not be called.");
    const summary = await summarize(model, []);
    expect(summary).toBe("");
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  test("compact skips summarize when nothing is dropped and invokes summarize when turns are dropped", async () => {
    const model = createSummaryMockModel(
      "The user discussed Q3 vendor onboarding and checked policy limits.",
    );

    const shortMessages = [
      textMessage("m1", "user", "Hi"),
      textMessage("m2", "assistant", "Hello!"),
    ];
    const unchanged = await compact(model, shortMessages, 100);
    expect(unchanged).toEqual({
      kept: shortMessages,
      dropped: [],
      summary: "",
    });
    expect(model.doGenerateCalls).toHaveLength(0);

    const longMessages = [
      textMessage("m1", "user", "Opening goal: " + "a".repeat(200)),
      textMessage("m2", "assistant", "Reply 1: " + "b".repeat(200)),
      textMessage("m3", "user", "Follow-up: " + "c".repeat(200)),
      textMessage("m4", "assistant", "Reply 2: " + "d".repeat(200)),
      textMessage("m5", "user", "Latest question: " + "e".repeat(200)),
    ];
    const compacted = await compact(model, longMessages, 120);
    expect(compacted.kept.map((m) => m.id)).toEqual(["m1", "m5"]);
    expect(compacted.dropped.map((m) => m.id)).toEqual(["m2", "m3", "m4"]);
    expect(compacted.summary).toBe(
      "The user discussed Q3 vendor onboarding and checked policy limits.",
    );
    expect(model.doGenerateCalls).toHaveLength(1);
  });

  test("sizeOf handles shared DAG references without mislabeling them as circular and caps deep nesting", () => {
    const shared = { label: "shared-payload" };
    const dagMsg: UIMessage = {
      id: "m-dag",
      role: "assistant",
      parts: [
        {
          type: "dynamic-tool",
          toolName: "lookup",
          toolCallId: "call_dag",
          state: "output-available",
          input: { a: shared, b: shared },
          output: "ok",
        },
      ],
    };

    const expectedChars =
      "lookup".length +
      JSON.stringify({ a: shared, b: shared }).length +
      "ok".length;
    expect(sizeOf(dagMsg)).toBe(Math.ceil(expectedChars / 4));

    // Build a deeply nested steering-message beyond MAX_PART_NESTING_DEPTH.
    let nestedPart: Record<string, unknown> = {
      type: "text",
      text: "deep-leaf",
    };
    for (let i = 0; i < 20; i += 1) {
      nestedPart = { type: "steering-message", parts: [nestedPart] };
    }
    const deepMsg = {
      id: "m-deep",
      role: "user",
      parts: [nestedPart],
    } as unknown as UIMessage;
    expect(sizeOf(deepMsg)).toBe(0);
  });

  test("summarize wraps transcript in delimiter tags, strips control chars, and caps runaway summaries", async () => {
    const runaway = `\u0000\u0007Injected header\t\tline\n${"w".repeat(3_000)}`;
    const model = createSummaryMockModel(runaway);
    const dropped = [textMessage("d1", "user", "Check Q4 budget approval.")];

    const summary = await summarize(model, dropped);
    expect(summary.length).toBeLessThanOrEqual(1_500);
    expect(summary).toMatch(/\.\.\.$/);
    expect(summary).not.toMatch(
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/,
    );

    const call = model.doGenerateCalls[0];
    const promptJson = extractPromptText(call);
    expect(promptJson).toContain("<conversation_transcript>");
    expect(promptJson).toContain("</conversation_transcript>");
  });
});
