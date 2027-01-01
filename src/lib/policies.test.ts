import { access } from "node:fs/promises";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { ZodError } from "zod";

import {
  POLICY_FILE_PATTERN,
  POLICY_SLUG_PATTERN,
  getPolicy,
  isValidPolicySlug,
  listPolicies,
  parsePolicyDocument,
  searchPolicies,
} from "@/lib/policies";
import { TEAMS } from "@/lib/requests";

describe("policies knowledge base loader", () => {
  test("lists at least 8 valid policies and skips uppercase meta docs like CLAUDE.md", async () => {
    const claudeDocPath = path.resolve(
      process.cwd(),
      "content",
      "policies",
      "CLAUDE.md",
    );
    await expect(access(claudeDocPath)).resolves.toBeUndefined();

    const policies = await listPolicies();

    expect(policies.length).toBeGreaterThanOrEqual(10);

    const slugs = policies.map((policy) => policy.slug);
    expect(slugs).toContain("expense-reimbursement");
    expect(slugs).toContain("business-travel");
    expect(slugs).toContain("office-visitor-and-access-control");
    expect(slugs).toContain("refunds");
    expect(slugs).not.toContain("CLAUDE");
    expect(slugs).not.toContain("README");
    expect(slugs).not.toContain("AGENTS");

    for (const policy of policies) {
      expect(POLICY_SLUG_PATTERN.test(policy.slug)).toBe(true);
      expect(POLICY_FILE_PATTERN.test(`${policy.slug}.md`)).toBe(true);
      expect(policy.title.length).toBeGreaterThan(0);
      expect(policy.summary.length).toBeGreaterThan(0);
      expect(TEAMS).toContain(policy.team);
      expect(policy.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    // Sorted by updatedAt descending
    for (let i = 0; i < policies.length - 1; i += 1) {
      expect(policies[i].updatedAt >= policies[i + 1].updatedAt).toBe(true);
    }
  });

  test("filters policies by team while preserving updatedAt descending order", async () => {
    const operationsPolicies = await listPolicies({ team: "operations" });

    expect(operationsPolicies.length).toBeGreaterThanOrEqual(3);
    expect(
      operationsPolicies.every((policy) => policy.team === "operations"),
    ).toBe(true);
    expect(operationsPolicies.map((policy) => policy.slug)).toContain(
      "office-visitor-and-access-control",
    );

    for (let i = 0; i < operationsPolicies.length - 1; i += 1) {
      expect(
        operationsPolicies[i].updatedAt >= operationsPolicies[i + 1].updatedAt,
      ).toBe(true);
    }
  });

  test("loads a valid policy document with front matter and markdown body", async () => {
    const policy = await getPolicy("expense-reimbursement");

    expect(policy).not.toBeNull();
    expect(policy?.slug).toBe("expense-reimbursement");
    expect(policy?.team).toBe("finance");
    expect(policy?.title).toBe("Expense Reimbursement Policy");
    expect(policy?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(policy?.content).toContain("## Purpose");
    expect(policy?.content).toMatch(/\|\s*Expense Type\s*\|/);

    const visitorPolicy = await getPolicy("office-visitor-and-access-control");
    expect(visitorPolicy).not.toBeNull();
    expect(visitorPolicy?.team).toBe("operations");
    expect(visitorPolicy?.content).toContain("## Scope");
    expect(visitorPolicy?.content).toContain("## Rules");
    expect(visitorPolicy?.content).toContain("## Exceptions");

    const refundsPolicy = await getPolicy("refunds");
    expect(refundsPolicy).not.toBeNull();
    expect(refundsPolicy?.team).toBe("support");
    expect(refundsPolicy?.title).toBe("Customer Refunds and Credits Policy");
    expect(refundsPolicy?.updatedAt).toBe("2026-04-18");
    expect(refundsPolicy?.content).toContain("$200");
    expect(refundsPolicy?.content).toContain("## Scope");
    expect(refundsPolicy?.content).toContain("## Rules");
    expect(refundsPolicy?.content).toContain("## Exceptions");
  });

  test("blocks path traversal, meta doc names, and invalid slug formats before touching disk", async () => {
    const maliciousOrInvalidSlugs = [
      "../package",
      "../package.json",
      "../../package.json",
      "..\\package.json",
      "%2e%2e%2fpackage.json",
      "/etc/passwd",
      "nested/path",
      "CLAUDE",
      "CLAUDE.md",
      "README",
      "expense-reimbursement.md",
      "Expense-Reimbursement",
      "expense_reimbursement",
      "-leading-hyphen",
      "trailing-hyphen-",
      "double--hyphen",
      "",
      "   ",
    ];

    for (const slug of maliciousOrInvalidSlugs) {
      expect(isValidPolicySlug(slug)).toBe(false);
      await expect(getPolicy(slug)).resolves.toBeNull();
    }
  });

  test("returns null for a well-formed but non-existent policy slug", async () => {
    expect(isValidPolicySlug("non-existent-policy")).toBe(true);
    await expect(getPolicy("non-existent-policy")).resolves.toBeNull();
  });

  test("validates front matter schema strictly in parsePolicyDocument", () => {
    const validRaw = `---
title: "  Sample Policy  "
team: engineering
summary: "  Short summary of the policy.  "
updatedAt: "2026-04-01"
---

## Heading

Body paragraph.
`;

    const parsed = parsePolicyDocument("sample-policy", validRaw);
    expect(parsed).toEqual({
      slug: "sample-policy",
      title: "Sample Policy",
      team: "engineering",
      summary: "Short summary of the policy.",
      updatedAt: "2026-04-01",
      content: "## Heading\n\nBody paragraph.",
    });

    // Missing front matter
    expect(() =>
      parsePolicyDocument("sample-policy", "# Just markdown"),
    ).toThrow(/front matter/i);

    // Invalid team enum
    expect(() =>
      parsePolicyDocument(
        "sample-policy",
        `---
title: "Invalid Team"
team: marketing
summary: "Invalid team value."
updatedAt: "2026-04-01"
---
Body`,
      ),
    ).toThrow(ZodError);

    // Invalid updatedAt date format
    expect(() =>
      parsePolicyDocument(
        "sample-policy",
        `---
title: "Bad Date"
team: finance
summary: "Bad date format."
updatedAt: "04/01/2026"
---
Body`,
      ),
    ).toThrow(ZodError);

    // Blank title
    expect(() =>
      parsePolicyDocument(
        "sample-policy",
        `---
title: "   "
team: operations
summary: "Blank title."
updatedAt: "2026-04-01"
---
Body`,
      ),
    ).toThrow(ZodError);
  });

  test("searchPolicies ranks refunds first for singular and plural queries and returns $200 rule lines", async () => {
    const singularResults = await searchPolicies(
      "Can a support agent approve a $250 refund alone?",
    );
    expect(singularResults.length).toBeGreaterThan(0);
    expect(singularResults[0].slug).toBe("refunds");
    expect(
      singularResults[0].matches.some((line) => line.includes("$200")),
    ).toBe(true);

    const pluralResults = await searchPolicies("refunds");
    expect(pluralResults.length).toBeGreaterThan(0);
    expect(pluralResults[0].slug).toBe("refunds");
    expect(pluralResults[0].score).toBe(pluralResults[0].matches.length + 3);
    expect(
      pluralResults[0].matches.some(
        (line) => line.includes("$200") && /\brefund\b/i.test(line),
      ),
    ).toBe(true);

    // Descending score ordering
    for (let i = 0; i < singularResults.length - 1; i += 1) {
      expect(singularResults[i].score).toBeGreaterThanOrEqual(
        singularResults[i + 1].score,
      );
    }
  });

  test("searchPolicies excludes zero-score policies and handles empty or stop-word-only queries", async () => {
    expect(await searchPolicies("")).toEqual([]);
    expect(await searchPolicies("   ?!.,  ")).toEqual([]);
    expect(await searchPolicies("zzzznonexistenttoken12345")).toEqual([]);

    // Raw-word fallback when all tokens are stop words
    const stopWordFallback = await searchPolicies("the");
    expect(stopWordFallback.length).toBeGreaterThan(0);
    expect(stopWordFallback.every((match) => match.score > 0)).toBe(true);
  });
});
