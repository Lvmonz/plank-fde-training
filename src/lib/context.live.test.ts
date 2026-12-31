import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";

import { chatModel } from "@/lib/chat";
import { summarize } from "@/lib/context";

describe("context summarization (live)", () => {
  it("summarizes a 3-message dropped transcript on the small model in under 150 words", async () => {
    const dropped: UIMessage[] = [
      {
        id: "live-ctx-1",
        role: "user",
        parts: [
          {
            type: "text",
            text: "We are onboarding vendor Acme Cloud for the Q4 analytics migration with a $45,000 budget cap.",
          },
        ],
      },
      {
        id: "live-ctx-2",
        role: "assistant",
        parts: [
          {
            type: "text",
            text: "Got it. Since $45,000 exceeds the $25,000 procurement threshold, you will need Finance VP sign-off and a SOC 2 security review.",
          },
        ],
      },
      {
        id: "live-ctx-3",
        role: "user",
        parts: [
          {
            type: "text",
            text: "Thanks—please note Priya from Security owns ticket SEC-412 and our target go-live is November 15.",
          },
        ],
      },
    ];

    const summary = await summarize(chatModel("small"), dropped, {
      abortSignal: AbortSignal.timeout(20_000),
    });

    const trimmed = summary.trim();
    expect(trimmed.length).toBeGreaterThan(20);
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    expect(wordCount).toBeLessThanOrEqual(150);
    expect(trimmed.toLowerCase()).toMatch(/acme|45,?000|sec-412|november/);
  });
});
