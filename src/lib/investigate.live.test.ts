import { describe, expect, it } from "vitest";

import { aiModel, chatModel } from "@/lib/chat";
import { getConfig } from "@/lib/config";
import { investigate } from "@/lib/investigate";

describe("investigate (live)", () => {
  it("investigates the $250 support refund question on the small model and cites the $200 policy limit", async () => {
    const config = getConfig();
    const model =
      config.chatProvider === "openai"
        ? chatModel("small")
        : aiModel("anthropic", "claude-haiku-5-5");

    const result = await investigate(
      "Can a support agent approve a $250 refund alone?",
      {
        model,
        limits: { steps: 10, dollars: 0.1, seconds: 150 },
      },
    );

    expect(result.stopped).toBe("answered");
    expect(result.findings.length).toBeGreaterThanOrEqual(1);
    expect(result.report).toContain("200");
    expect(result.report.toLowerCase()).toMatch(/refund|refunds/);
    expect(result.usage.inputTokens).toBeGreaterThan(0);
    expect(result.usage.outputTokens).toBeGreaterThan(0);
  });
});
