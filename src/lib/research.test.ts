import { describe, expect, it, vi } from "vitest";

import type { Policy, PolicySummary } from "@/lib/policies";
import type { Completion, Model, Provider, Usage } from "@/lib/providers";
import { research, stripMarkdownCodeFences } from "@/lib/research";

interface ScriptedStep {
  readonly chunks?: readonly string[];
  readonly usage?: Usage;
  readonly error?: Error;
  readonly delayMs?: number;
  readonly onCall?: (completion: Completion) => Promise<void> | void;
}

function createScriptedProvider(options: {
  name?: "anthropic" | "openai";
  models?: readonly Model[];
  resolveModel?: (modelId: string) => string;
  steps: readonly ScriptedStep[];
}) {
  const calls: Completion[] = [];
  const queue = [...options.steps];
  const provider: Provider = {
    name: options.name ?? "anthropic",
    models: options.models ?? [
      { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
      { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
    ],
    resolveModel: options.resolveModel,
    async stream(completion, events) {
      calls.push({
        ...completion,
        messages: completion.messages.map((m) => ({ ...m })),
      });
      const step = queue.shift();
      if (!step) {
        throw new Error(`Unexpected provider call #${calls.length}`);
      }

      if (step.onCall) {
        await step.onCall(completion);
      }
      if (step.delayMs) {
        await new Promise((resolve) => setTimeout(resolve, step.delayMs));
      }

      const onText = typeof events === "function" ? events : events.text;
      for (const chunk of step.chunks ?? []) {
        onText?.(chunk);
      }

      if (step.error) {
        throw step.error;
      }

      return step.usage ?? { inputTokens: 100, outputTokens: 40 };
    },
  };

  return { provider, calls };
}

const SAMPLE_POLICIES: Record<string, Policy> = {
  refunds: {
    slug: "refunds",
    title: "Customer Refunds and Credits Policy",
    team: "support",
    summary: "Self-service refund approval limits for support agents.",
    updatedAt: "2026-04-18",
    content:
      "## Scope\nSupport agents.\n\n## Rules\nSupport agents can approve refunds up to $200 without manager approval.",
  },
  "customer-escalation-sla": {
    slug: "customer-escalation-sla",
    title: "Customer Escalation and SLA Policy",
    team: "support",
    summary: "Response time commitments and escalation paths.",
    updatedAt: "2026-04-11",
    content: "## Rules\nEscalate high-priority issues within 4 hours.",
  },
};

const SAMPLE_SUMMARIES: PolicySummary[] = Object.values(SAMPLE_POLICIES).map(
  ({ slug, title, team, summary, updatedAt }) => ({
    slug,
    title,
    team,
    summary,
    updatedAt,
  }),
);

describe("stripMarkdownCodeFences", () => {
  it("strips fenced json blocks and leaves plain JSON untouched", () => {
    expect(
      stripMarkdownCodeFences(
        '```json\n{"policies":["refunds"],"searches":[]}\n```',
      ),
    ).toBe('{"policies":["refunds"],"searches":[]}');
    expect(stripMarkdownCodeFences('  {"policies":[],"searches":[]}  ')).toBe(
      '{"policies":[],"searches":[]}',
    );
  });
});

describe("research chain", () => {
  it("runs 4 stages with small/large model split, parallel extraction, fixed citations, and spend tracking", async () => {
    let activeExtractions = 0;
    let maxConcurrentExtractions = 0;

    const { provider, calls } = createScriptedProvider({
      resolveModel: (id) =>
        id === "claude-haiku-5-5"
          ? "deepseek/deepseek-v4.1-flash"
          : "deepseek/deepseek-v4-pro",
      steps: [
        // Step 1: planner returns fenced JSON with 2 policies
        {
          chunks: [
            '```json\n{"policies":["refunds","customer-escalation-sla"],"searches":[]}\n```',
          ],
          usage: { inputTokens: 120, outputTokens: 30 },
        },
        // Step 3a: parallel extraction for source [1]
        {
          delayMs: 25,
          onCall: () => {
            activeExtractions += 1;
            maxConcurrentExtractions = Math.max(
              maxConcurrentExtractions,
              activeExtractions,
            );
          },
          chunks: ["- Support agents may refund up to $200 without approval."],
          usage: { inputTokens: 200, outputTokens: 50 },
        },
        // Step 3b: parallel extraction for source [2]
        {
          delayMs: 25,
          onCall: () => {
            activeExtractions += 1;
            maxConcurrentExtractions = Math.max(
              maxConcurrentExtractions,
              activeExtractions,
            );
          },
          chunks: ["- Escalations over threshold follow SLA tiers."],
          usage: { inputTokens: 180, outputTokens: 45 },
        },
        // Step 4: streaming synthesis
        {
          chunks: [
            "Support agents can approve refunds up to $200 without approval [1]. ",
            "Escalations follow SLA rules [2].\n\nSources:\n[1] Customer Refunds and Credits Policy\n[2] Customer Escalation and SLA Policy",
          ],
          usage: { inputTokens: 300, outputTokens: 90 },
        },
      ],
    });

    const steps: string[] = [];
    const streamedChunks: string[] = [];
    const spends: Array<{ model: string; usage: Usage }> = [];

    const result = await research(
      "How much can a support agent refund without approval?",
      provider,
      {
        step: (message) => steps.push(message),
        text: (delta) => streamedChunks.push(delta),
        spend: (model, usage) => spends.push({ model, usage }),
      },
      {
        listPolicies: async () => SAMPLE_SUMMARIES,
        getPolicy: async (slug) => SAMPLE_POLICIES[slug] ?? null,
      },
    );

    // 1 plan + 2 extractions + 1 synthesis = 4 calls
    expect(calls).toHaveLength(4);
    expect(calls[0].model).toBe("claude-haiku-5-5");
    expect(calls[1].model).toBe("claude-sonnet-5-5");
    expect(calls[2].model).toBe("claude-sonnet-5-5");
    expect(calls[3].model).toBe("claude-sonnet-5-5");

    // Both extractions ran concurrently via Promise.all
    expect(maxConcurrentExtractions).toBe(2);

    // Fixed numbering preserved across sources, extraction prompts, and synthesis prompt
    expect(result.sources.map((s) => ({ id: s.id, title: s.title }))).toEqual([
      { id: 1, title: "Customer Refunds and Credits Policy" },
      { id: 2, title: "Customer Escalation and SLA Policy" },
    ]);
    expect(calls[1].messages[0].content).toContain(
      "Source [1]: Customer Refunds and Credits Policy",
    );
    expect(calls[2].messages[0].content).toContain(
      "Source [2]: Customer Escalation and SLA Policy",
    );
    expect(calls[3].messages[0].content).toContain(
      "[1] Customer Refunds and Credits Policy (content/policies/refunds.md)",
    );
    expect(calls[3].messages[0].content).toContain(
      "[2] Customer Escalation and SLA Policy (content/policies/customer-escalation-sla.md)",
    );

    // Streaming output and final answer match
    expect(streamedChunks.join("")).toBe(result.answer);
    expect(result.answer).toContain("$200");
    expect(result.answer).toContain("[1]");

    // All 4 phases reported via step callback
    expect(steps).toHaveLength(4);
    expect(steps[0]).toContain("Planning");
    expect(steps[1]).toContain("Gathering");
    expect(steps[2]).toContain("Extracting");
    expect(steps[3]).toContain("Synthesizing");

    // Spend callback received resolved gateway model IDs and cumulative usage matches
    expect(spends).toEqual([
      {
        model: "deepseek/deepseek-v4.1-flash",
        usage: { inputTokens: 120, outputTokens: 30 },
      },
      {
        model: "deepseek/deepseek-v4-pro",
        usage: { inputTokens: 200, outputTokens: 50 },
      },
      {
        model: "deepseek/deepseek-v4-pro",
        usage: { inputTokens: 180, outputTokens: 45 },
      },
      {
        model: "deepseek/deepseek-v4-pro",
        usage: { inputTokens: 300, outputTokens: 90 },
      },
    ]);
    expect(result.usage).toEqual({ inputTokens: 800, outputTokens: 215 });
  });

  it("uses openai small/large defaults (gpt-5.4-mini / gpt-5.4) and ignores planned web searches when BRAVE_SEARCH_KEY is empty", async () => {
    const searchWebMock = vi.fn();
    const readPageMock = vi.fn();

    const { provider, calls } = createScriptedProvider({
      name: "openai",
      models: [
        { id: "gpt-5.4", price: { input: 2.5, output: 15 } },
        { id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } },
      ],
      steps: [
        {
          chunks: [
            JSON.stringify({
              policies: ["refunds"],
              searches: ["industry standard SaaS refund policy"],
            }),
          ],
        },
        { chunks: ["- Agents approve up to $200."] },
        { chunks: ["Limit is $200 [1]."] },
      ],
    });

    const result = await research(
      "What is our refund limit?",
      provider,
      {},
      {
        braveSearchKey: "",
        listPolicies: async () => SAMPLE_SUMMARIES,
        getPolicy: async (slug) => SAMPLE_POLICIES[slug] ?? null,
        searchWeb: searchWebMock,
        readPage: readPageMock,
      },
    );

    expect(searchWebMock).not.toHaveBeenCalled();
    expect(readPageMock).not.toHaveBeenCalled();
    expect(calls[0].model).toBe("gpt-5.4-mini");
    expect(calls[1].model).toBe("gpt-5.4");
    expect(calls[2].model).toBe("gpt-5.4");
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0].kind).toBe("policy");
  });

  it("fetches top web search result when BRAVE_SEARCH_KEY is set and falls back to snippet when readPage fails", async () => {
    const searchWebMock = vi.fn(async (query: string) => [
      {
        title: `Result for ${query}`,
        url: "https://docs.example.com/refund-benchmarks",
        snippet:
          "SaaS self-serve refund thresholds typically range from $100 to $250.",
      },
    ]);
    const readPageMock = vi.fn(async () => {
      throw new Error("HTTP 403 Forbidden");
    });

    const { provider, calls } = createScriptedProvider({
      steps: [
        {
          chunks: [
            JSON.stringify({
              policies: ["refunds"],
              searches: ["SaaS refund benchmark"],
            }),
          ],
        },
        { chunks: ["- Internal refund cap is $200."] },
        { chunks: ["- Industry benchmark is $100 to $250."] },
        {
          chunks: [
            "Internal cap is $200 [1], aligned with $100-$250 industry norms [2].",
          ],
        },
      ],
    });

    const result = await research(
      "Compare our refund limit to industry benchmarks",
      provider,
      {},
      {
        braveSearchKey: "test-brave-key",
        listPolicies: async () => SAMPLE_SUMMARIES,
        getPolicy: async (slug) => SAMPLE_POLICIES[slug] ?? null,
        searchWeb: searchWebMock,
        readPage: readPageMock,
      },
    );

    expect(searchWebMock).toHaveBeenCalledTimes(1);
    expect(readPageMock).toHaveBeenCalledWith(
      "https://docs.example.com/refund-benchmarks",
    );
    expect(result.sources).toHaveLength(2);
    expect(result.sources[1]).toMatchObject({
      id: 2,
      kind: "web",
      reference: "https://docs.example.com/refund-benchmarks",
      fallbackUsed: true,
    });
    expect(result.sources[1].content).toContain(
      "SaaS self-serve refund thresholds typically range from $100 to $250.",
    );
    expect(calls[2].messages[0].content).toContain(
      "SaaS self-serve refund thresholds typically range from $100 to $250.",
    );
  });

  it("retries planning once with the exact validation error when the first output is invalid JSON", async () => {
    const { provider, calls } = createScriptedProvider({
      steps: [
        // Invalid first response
        {
          chunks: ["Sure, I will look up refunds for you!"],
          usage: { inputTokens: 50, outputTokens: 15 },
        },
        // Valid retry response
        {
          chunks: ['{"policies":["refunds"],"searches":[]}'],
          usage: { inputTokens: 80, outputTokens: 20 },
        },
        // Extraction
        {
          chunks: ["- Refund limit is $200."],
          usage: { inputTokens: 100, outputTokens: 25 },
        },
        // Synthesis
        {
          chunks: ["The self-approval limit is $200 [1]."],
          usage: { inputTokens: 120, outputTokens: 30 },
        },
      ],
    });

    const steps: string[] = [];
    const result = await research(
      "What is the refund limit?",
      provider,
      { step: (message) => steps.push(message) },
      {
        listPolicies: async () => SAMPLE_SUMMARIES,
        getPolicy: async (slug) => SAMPLE_POLICIES[slug] ?? null,
      },
    );

    // 1 initial plan + 1 retry + 1 extract + 1 synthesis = 4 calls
    expect(calls).toHaveLength(4);
    expect(calls[0].model).toBe("claude-haiku-5-5");
    expect(calls[1].model).toBe("claude-haiku-5-5");
    // Retry carries previous assistant reply + validation error feedback
    expect(calls[1].messages).toHaveLength(3);
    expect(calls[1].messages[1]).toEqual({
      role: "assistant",
      content: "Sure, I will look up refunds for you!",
    });
    expect(calls[1].messages[2].content).toContain("failed validation");
    expect(calls[1].messages[2].content).toContain("Invalid JSON");
    expect(steps.some((s) => /retrying planning/i.test(s))).toBe(true);
    expect(result.answer).toContain("$200");
  });

  it("throws an Error containing the raw model output when planning still fails after retry", async () => {
    const secondRawOutput = '{"policies":["a","b","c","d"],"searches":[]}';
    const { provider, calls } = createScriptedProvider({
      steps: [{ chunks: ["not json at all"] }, { chunks: [secondRawOutput] }],
    });

    await expect(
      research(
        "What is the refund limit?",
        provider,
        {},
        {
          listPolicies: async () => SAMPLE_SUMMARIES,
          getPolicy: async (slug) => SAMPLE_POLICIES[slug] ?? null,
        },
      ),
    ).rejects.toThrow(secondRawOutput);

    expect(calls).toHaveLength(2);
  });

  it("propagates errors from extraction or synthesis without swallowing them", async () => {
    const { provider } = createScriptedProvider({
      steps: [
        { chunks: ['{"policies":["refunds"],"searches":[]}'] },
        { error: new Error("upstream extraction timeout") },
      ],
    });

    await expect(
      research(
        "What is the refund limit?",
        provider,
        {},
        {
          listPolicies: async () => SAMPLE_SUMMARIES,
          getPolicy: async (slug) => SAMPLE_POLICIES[slug] ?? null,
        },
      ),
    ).rejects.toThrow("upstream extraction timeout");
  });

  it("rejects empty questions", async () => {
    const { provider } = createScriptedProvider({ steps: [] });
    await expect(research("   ", provider)).rejects.toThrow(/empty/i);
  });
});
