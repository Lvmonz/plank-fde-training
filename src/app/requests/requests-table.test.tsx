import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { trackMock } = vi.hoisted(() => ({
  trackMock: vi.fn(async () => {}),
}));

vi.mock("@/lib/analytics", () => ({
  track: trackMock,
}));

import { query } from "@/lib/db";
import { createRequest, updateRequest, type WorkRequest } from "@/lib/requests";

import RequestsPage from "./page";
import { buildRequestsFilterHref } from "./request-filters";
import { RequestsList } from "./requests-list";
import { RequestsTable, formatCreatedAt } from "./requests-table";

describe("RequestsList and RequestsTable", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
    trackMock.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("renders friendly empty state card without an empty table header when there are no requests", async () => {
    const element = await RequestsList();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("No requests yet");
    expect(html).toContain("Create Request");
    expect(html).toContain('href="/requests/new"');
    expect(html).not.toContain("<table");
    expect(html).not.toContain("<thead");
    expect(trackMock).toHaveBeenCalledTimes(1);
    expect(trackMock).toHaveBeenCalledWith("request_list_viewed", {
      hasActiveFilters: false,
      resultCount: 0,
    });
  });

  test("renders requests table newest-first with title, team, priority badge, status badge, and created time", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T10:00:00.000Z"));
    const first = await createRequest({
      title: "Update onboarding webhook URL",
      details:
        "Switch the onboarding notification channel to the new Slack webhook.",
      team: "operations",
      priority: "low",
    });

    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));
    const second = await createRequest({
      title: "Provision Redis cache for billing worker",
      details:
        "Deploy a managed Redis cluster for idempotent billing job locking.",
      team: "engineering",
      priority: "high",
    });

    const element = await RequestsList();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("<table");
    expect(html).toContain("Title");
    expect(html).toContain("Team");
    expect(html).toContain("Priority");
    expect(html).toContain("Status");
    expect(html).toContain("Created");

    expect(html).toContain(`href="/requests/${second.id}"`);
    expect(html).toContain("Provision Redis cache for billing worker");
    expect(html).toContain("Engineering");
    expect(html).toContain("high");
    expect(html).toContain("open");
    expect(html).toContain('dateTime="2026-06-01T12:00:00.000Z"');

    expect(html).toContain(`href="/requests/${first.id}"`);
    expect(html).toContain("Update onboarding webhook URL");
    expect(html).toContain("Operations");
    expect(html).toContain("low");
    expect(html).toContain('dateTime="2026-06-01T10:00:00.000Z"');

    expect(
      html.indexOf("Provision Redis cache for billing worker"),
    ).toBeLessThan(html.indexOf("Update onboarding webhook URL"));
  });

  test("renders all priority and status badge variants and formats relative/fallback timestamps", () => {
    const now = new Date("2026-06-10T12:00:00.000Z");
    const items: WorkRequest[] = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Investigate invoice retry spike",
        details: "Check dead-letter queue for finance billing sync jobs.",
        team: "finance",
        priority: "medium",
        status: "in_progress",
        createdAt: new Date("2026-06-09T12:00:00.000Z"),
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        title: "Archive legacy support routing rules",
        details: "Remove deprecated Zendesk escalation triggers after cutover.",
        team: "support",
        priority: "low",
        status: "done",
        createdAt: new Date("2026-05-20T12:00:00.000Z"),
      },
    ];

    const html = renderToStaticMarkup(
      <RequestsTable requests={items} now={now} />,
    );

    expect(html).toContain("Finance");
    expect(html).toContain("medium");
    expect(html).toContain("in_progress");
    expect(html).toContain("Yesterday");

    expect(html).toContain("Support");
    expect(html).toContain("low");
    expect(html).toContain("done");
    expect(html).toContain("May 20, 2026");

    expect(formatCreatedAt(new Date("2026-06-10T11:59:30.000Z"), now)).toBe(
      "Just now",
    );
    expect(formatCreatedAt(new Date("2026-06-10T10:00:00.000Z"), now)).toBe(
      "2 hours ago",
    );
    expect(formatCreatedAt(new Date("2026-06-07T12:00:00.000Z"), now)).toBe(
      "3 days ago",
    );
  });

  test("RequestsPage static shell renders heading, New Request CTA, and navigation", () => {
    const html = renderToStaticMarkup(
      <RequestsPage
        params={Promise.resolve({})}
        searchParams={Promise.resolve({})}
      />,
    );

    expect(html).toContain("Requests");
    expect(html).toContain("New Request");
    expect(html).toContain('href="/requests/new"');
    expect(html).toContain('href="/requests"');
  });

  test("builds shareable filter hrefs preserving active dimensions", () => {
    expect(buildRequestsFilterHref({})).toBe("/requests");
    expect(buildRequestsFilterHref({ team: "engineering" })).toBe(
      "/requests?team=engineering",
    );
    expect(buildRequestsFilterHref({ status: "in_progress" })).toBe(
      "/requests?status=in_progress",
    );
    expect(
      buildRequestsFilterHref({ team: "engineering", status: "in_progress" }),
    ).toBe("/requests?team=engineering&status=in_progress");
  });

  test("filters RequestsList by combined team and status URL params and preserves the opposite dimension on filter links", async () => {
    await createRequest({
      title: "Engineering open deployment",
      details: "Deploy canary build to staging cluster.",
      team: "engineering",
      priority: "high",
    });

    const activeIncident = await createRequest({
      title: "Engineering active incident",
      details: "Mitigate queue backlog in workflow runner.",
      team: "engineering",
      priority: "high",
    });
    await updateRequest(activeIncident.id, { status: "in_progress" });

    const financeAudit = await createRequest({
      title: "Finance active audit",
      details: "Review quarterly invoice reconciliation logs.",
      team: "finance",
      priority: "medium",
    });
    await updateRequest(financeAudit.id, { status: "in_progress" });

    const element = await RequestsList({
      searchParams: Promise.resolve({
        team: "engineering",
        status: "in_progress",
      }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Engineering active incident");
    expect(html).not.toContain("Engineering open deployment");
    expect(html).not.toContain("Finance active audit");

    expect(html).toContain('href="/requests?status=in_progress"');
    expect(html).toContain(
      'href="/requests?team=finance&amp;status=in_progress"',
    );
    expect(html).toContain('href="/requests?team=engineering"');
    expect(html).toContain('href="/requests?team=engineering&amp;status=done"');
    expect(html).toContain("Clear filters");
    expect(html).toContain('href="/requests"');
    expect(trackMock).toHaveBeenCalledTimes(1);
    expect(trackMock).toHaveBeenCalledWith("request_list_viewed", {
      team: "engineering",
      status: "in_progress",
      hasActiveFilters: true,
      resultCount: 1,
    });
  });

  test("silently ignores invalid query params and keeps valid ones without crashing", async () => {
    await createRequest({
      title: "Engineering open deployment",
      details: "Deploy canary build to staging cluster.",
      team: "engineering",
      priority: "high",
    });

    const supportTicket = await createRequest({
      title: "Support completed ticket",
      details: "Close resolved customer escalation workflow.",
      team: "support",
      priority: "low",
    });
    await updateRequest(supportTicket.id, { status: "done" });

    const invalidBoth = await RequestsList({
      searchParams: Promise.resolve({
        team: "unknown",
        status: ["open", "done"],
      }),
    });
    const invalidBothHtml = renderToStaticMarkup(invalidBoth);

    expect(invalidBothHtml).toContain("Engineering open deployment");
    expect(invalidBothHtml).toContain("Support completed ticket");
    expect(invalidBothHtml).not.toContain("Clear filters");

    const mixedValidity = await RequestsList({
      searchParams: Promise.resolve({
        team: "support",
        status: "bogus",
      }),
    });
    const mixedHtml = renderToStaticMarkup(mixedValidity);

    expect(mixedHtml).toContain("Support completed ticket");
    expect(mixedHtml).not.toContain("Engineering open deployment");
    expect(mixedHtml).toContain(
      'href="/requests?team=support&amp;status=done"',
    );
    expect(trackMock).toHaveBeenNthCalledWith(1, "request_list_viewed", {
      hasActiveFilters: false,
      resultCount: 2,
    });
    expect(trackMock).toHaveBeenNthCalledWith(2, "request_list_viewed", {
      team: "support",
      hasActiveFilters: true,
      resultCount: 1,
    });
  });

  test("renders filtered empty state with Clear filters link when no requests match active filters", async () => {
    await createRequest({
      title: "Engineering open deployment",
      details: "Deploy canary build to staging cluster.",
      team: "engineering",
      priority: "high",
    });

    const element = await RequestsList({
      searchParams: Promise.resolve({ team: "finance", status: "done" }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("No matching requests");
    expect(html).toContain("Clear filters");
    expect(html).not.toContain("<table");
  });
});
