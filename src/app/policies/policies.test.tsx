import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

import PoliciesPage from "@/app/policies/page";
import PolicyDetailPage, {
  generateMetadata,
  generateStaticParams,
} from "@/app/policies/[slug]/page";
import { listPolicies } from "@/lib/policies";

describe("Policies pages and static params", () => {
  beforeEach(() => {
    notFoundMock.mockClear();
  });

  test("PoliciesPage renders directory cards linking to every policy", async () => {
    const policies = await listPolicies();
    const element = await PoliciesPage();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Company Policies");
    expect(policies.length).toBeGreaterThanOrEqual(8);

    for (const policy of policies) {
      expect(html).toContain(policy.title);
      expect(html).toContain(policy.summary);
      expect(html).toContain(`href="/policies/${policy.slug}"`);
    }
  });

  test("generateStaticParams returns a non-empty list matching all policy slugs", async () => {
    const [params, policies] = await Promise.all([
      generateStaticParams(),
      listPolicies(),
    ]);

    expect(params.length).toBeGreaterThanOrEqual(8);
    expect(params).toEqual(policies.map((policy) => ({ slug: policy.slug })));
  });

  test("PolicyDetailPage renders markdown content with prose typography classes", async () => {
    const element = await PolicyDetailPage({
      params: Promise.resolve({ slug: "expense-reimbursement" }),
      searchParams: Promise.resolve({}),
    });
    const html = renderToStaticMarkup(element);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(html).toContain("Expense Reimbursement Policy");
    expect(html).toContain('href="/policies"');
    expect(html).toContain("prose");
    expect(html).toContain("dark:prose-invert");
    expect(html).toContain("<h2>Purpose</h2>");
    expect(html).toContain("<table");
    expect(html).toContain("Finance");
  });

  test("PolicyDetailPage calls notFound() for missing or path-traversal slugs", async () => {
    for (const badSlug of [
      "non-existent-policy",
      "../package.json",
      "CLAUDE",
      "../package",
    ]) {
      notFoundMock.mockClear();

      await expect(
        PolicyDetailPage({
          params: Promise.resolve({ slug: badSlug }),
          searchParams: Promise.resolve({}),
        }),
      ).rejects.toThrow("NEXT_NOT_FOUND");

      expect(notFoundMock).toHaveBeenCalledTimes(1);
    }
  });

  test("generateMetadata returns policy metadata for valid slugs and fallback for unknown slugs", async () => {
    const parentMetadata = Promise.resolve({
      openGraph: {
        siteName: "WorkBot",
        images: [],
      },
    }) as unknown as Parameters<typeof generateMetadata>[1];

    const validMeta = await generateMetadata(
      {
        params: Promise.resolve({ slug: "business-travel" }),
        searchParams: Promise.resolve({}),
      },
      parentMetadata,
    );
    expect(validMeta.title).toBe("Business Travel Policy");
    expect(validMeta.description).toContain("travel");

    const missingMeta = await generateMetadata(
      {
        params: Promise.resolve({ slug: "../package.json" }),
        searchParams: Promise.resolve({}),
      },
      parentMetadata,
    );
    expect(missingMeta.title).toBe("Policy not found");
  });
});
