import { describe, expect, it, vi } from "vitest";

import {
  createKnowledgeTools,
  readPolicy,
  searchKnowledgeBase,
} from "@/lib/knowledge-tools";
import type { Policy, PolicySearchMatch } from "@/lib/policies";

describe("knowledge-tools", () => {
  it("exposes ZodObject inputSchema.shape on both shared tools", () => {
    expect(searchKnowledgeBase.name).toBe("search_knowledge_base");
    expect(Object.keys(searchKnowledgeBase.inputSchema.shape)).toEqual([
      "query",
    ]);
    expect(
      searchKnowledgeBase.inputSchema.shape.query.parse("  refunds  "),
    ).toBe("refunds");

    expect(readPolicy.name).toBe("read_policy");
    expect(Object.keys(readPolicy.inputSchema.shape)).toEqual(["slug"]);
    expect(readPolicy.inputSchema.shape.slug.parse("  refunds  ")).toBe(
      "refunds",
    );
  });

  it("returns ranked searchKnowledgeBase output from real company policies", async () => {
    const output = await searchKnowledgeBase.run(
      searchKnowledgeBase.inputSchema.parse({
        query: "Can a support agent approve a $250 refund alone?",
      }),
    );

    expect(output).toContain("Slug: refunds");
    expect(output).toContain("Customer Refunds and Credits Policy");
    expect(output).toContain("$200");
  });

  it("returns a clear no-match message and truncates preview lines past 8", async () => {
    const mockMatches: PolicySearchMatch[] = [
      {
        slug: "refunds",
        title: "Customer Refunds and Credits Policy",
        team: "support",
        summary: "Refund limits and approvals.",
        updatedAt: "2026-01-15",
        score: 12,
        matches: Array.from({ length: 10 }, (_, idx) => `Line ${idx + 1}`),
      },
      {
        slug: "billing",
        title: "Billing Policy",
        team: "finance",
        summary: "Billing overview.",
        updatedAt: "2026-01-10",
        score: 3,
        matches: ["Secondary match"],
      },
    ];

    const searchMock = vi
      .fn<(question: string) => Promise<PolicySearchMatch[]>>()
      .mockResolvedValueOnce(mockMatches)
      .mockResolvedValueOnce([]);

    const { searchKnowledgeBase: customSearch } = createKnowledgeTools({
      searchPolicies: searchMock,
    });

    const ranked = await customSearch.run({ query: "refunds" });
    expect(ranked.indexOf("Slug: refunds")).toBeLessThan(
      ranked.indexOf("Slug: billing"),
    );
    expect(ranked).toContain("  - Line 8");
    expect(ranked).not.toContain("  - Line 9");
    expect(ranked).toContain("... (2 more matching lines)");

    const empty = await customSearch.run({ query: "nonexistent-topic" });
    expect(empty).toBe('No internal policies matched "nonexistent-topic".');
  });

  it("reads a valid policy document and throws a clear Error on unknown slugs", async () => {
    const valid = await readPolicy.run(
      readPolicy.inputSchema.parse({ slug: "refunds" }),
    );
    expect(valid).toContain("Slug: refunds");
    expect(valid).toContain("Title: Customer Refunds and Credits Policy");
    expect(valid).toContain("Team: support");
    expect(valid).toContain("$200");

    await expect(
      readPolicy.run(readPolicy.inputSchema.parse({ slug: "unknown-policy" })),
    ).rejects.toThrow(
      'Unknown policy slug "unknown-policy". Use search_knowledge_base to find valid policy slugs.',
    );
  });

  it("supports injected getPolicy dependency via createKnowledgeTools", async () => {
    const mockPolicy: Policy = {
      slug: "custom-policy",
      title: "Custom Policy",
      team: "operations",
      summary: "Injected summary.",
      updatedAt: "2026-02-01",
      content: "Custom policy body.",
    };

    const getPolicyMock = vi
      .fn<(slug: string) => Promise<Policy | null>>()
      .mockImplementation(async (slug) =>
        slug === "custom-policy" ? mockPolicy : null,
      );

    const { readPolicy: customRead } = createKnowledgeTools({
      getPolicy: getPolicyMock,
    });

    const content = await customRead.run({ slug: "custom-policy" });
    expect(content).toContain("Slug: custom-policy");
    expect(content).toContain("Custom policy body.");

    await expect(customRead.run({ slug: "missing" })).rejects.toThrow(
      'Unknown policy slug "missing".',
    );
  });
});
