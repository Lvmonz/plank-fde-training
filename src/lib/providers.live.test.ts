import { describe, expect, it } from "vitest";

import { anthropic } from "@/lib/providers";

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
});
