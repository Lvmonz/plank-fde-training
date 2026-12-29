import { describe, expect, it } from "vitest";

import { anthropic } from "@/lib/providers";
import { research } from "@/lib/research";

describe("research chain (live)", () => {
  it("answers the support refund limit question with citations using the small model", async () => {
    const steps: string[] = [];
    const chunks: string[] = [];
    const spentModels: string[] = [];

    const result = await research(
      "How much can a support agent refund without approval?",
      anthropic(),
      {
        step: (message) => steps.push(message),
        text: (delta) => chunks.push(delta),
        spend: (model) => spentModels.push(model),
      },
      {
        smallModel: "claude-haiku-5-5",
        largeModel: "claude-haiku-5-5",
      },
    );

    const streamed = chunks.join("");
    expect(streamed).toBe(result.answer);
    expect(result.answer).toContain("200");
    expect(result.answer).toMatch(/\[\d+\]/);
    expect(result.answer.toLowerCase()).toContain("refund");
    expect(
      result.sources.some(
        (source) =>
          source.kind === "policy" &&
          source.reference === "content/policies/refunds.md",
      ),
    ).toBe(true);
    expect(steps.length).toBeGreaterThanOrEqual(4);
    expect(spentModels.length).toBeGreaterThanOrEqual(3);
    expect(result.usage.inputTokens).toBeGreaterThan(0);
    expect(result.usage.outputTokens).toBeGreaterThan(0);
  });
});
