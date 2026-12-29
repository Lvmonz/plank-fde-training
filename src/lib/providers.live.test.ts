import { describe, expect, it } from "vitest";

import { getConfig } from "@/lib/config";
import { anthropic, openai, type ToolCallRecord } from "@/lib/providers";
import { getTools } from "@/lib/tools";

describe("providers (live)", () => {
  it("streams a response from the small model with non-zero token usage", async () => {
    const chunks: string[] = [];
    const usage = await anthropic().stream(
      {
        model: "claude-haiku-5-5",
        system: "Answer in one word.",
        messages: [
          { role: "user", content: "What color is a clear daytime sky?" },
        ],
      },
      (delta) => chunks.push(delta),
    );

    const reply = chunks.join("");
    expect(reply.toLowerCase()).toContain("blue");
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
  });

  it("executes the calculator tool on anthropic small model", async () => {
    const chunks: string[] = [];
    const calls: ToolCallRecord[] = [];
    const usage = await anthropic().stream(
      {
        model: "claude-haiku-5-5",
        system:
          "Use the calculator tool for all arithmetic and report the exact result.",
        messages: [{ role: "user", content: "What is 1234 * 5678?" }],
        tools: getTools(),
      },
      {
        text: (delta) => chunks.push(delta),
        tool: (call) => calls.push(call),
      },
    );

    const reply = chunks.join("");
    expect(calls.some((call) => call.name === "calculator")).toBe(true);
    expect(reply.replaceAll(",", "")).toContain("7006652");
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
  });

  it.skipIf(!getConfig().openaiApiKey)(
    "executes the calculator tool on openai small model",
    async () => {
      const chunks: string[] = [];
      const calls: ToolCallRecord[] = [];
      const usage = await openai().stream(
        {
          model: "gpt-5.4-mini",
          system:
            "Use the calculator tool for all arithmetic and report the exact result.",
          messages: [{ role: "user", content: "What is 1234 * 5678?" }],
          tools: getTools(),
        },
        {
          text: (delta) => chunks.push(delta),
          tool: (call) => calls.push(call),
        },
      );

      const reply = chunks.join("");
      expect(calls.some((call) => call.name === "calculator")).toBe(true);
      expect(reply.replaceAll(",", "")).toContain("7006652");
      expect(usage.inputTokens).toBeGreaterThan(0);
      expect(usage.outputTokens).toBeGreaterThan(0);
    },
  );
});
