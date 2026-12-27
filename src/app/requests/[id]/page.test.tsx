import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { notFoundMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn((): never => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
}));

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

import { createRequest, type WorkRequest } from "@/lib/requests";

import RequestDetailPage from "./page";
import { RequestDetailCard, RequestDetailContent } from "./request-detail";

const globalForRequests = globalThis as typeof globalThis & {
  __workbotRequests?: WorkRequest[];
};

describe("RequestDetailPage and RequestDetailContent", () => {
  beforeEach(() => {
    globalForRequests.__workbotRequests = [];
    notFoundMock.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalForRequests.__workbotRequests = [];
  });

  test("renders request title, full details, team/priority/status badges, and created timestamp", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T14:30:00.000Z"));

    const created = createRequest({
      title: "Migrate billing webhook signatures",
      details:
        "Rotate HMAC secrets across all production billing endpoints.\nVerify retry delivery before removing legacy keys.",
      team: "engineering",
      priority: "high",
    });

    const element = await RequestDetailContent({
      params: Promise.resolve({ id: created.id }),
    });
    const html = renderToStaticMarkup(element);

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(html).toContain("Migrate billing webhook signatures");
    expect(html).toContain(
      "Rotate HMAC secrets across all production billing endpoints.",
    );
    expect(html).toContain(
      "Verify retry delivery before removing legacy keys.",
    );
    expect(html).toContain('data-request-team="engineering"');
    expect(html).toContain("Engineering");
    expect(html).toContain('data-request-priority="high"');
    expect(html).toContain("high");
    expect(html).toContain('data-request-status="open"');
    expect(html).toContain("open");
    expect(html).toContain('dateTime="2026-06-01T14:30:00.000Z"');
    expect(html).toContain("Jun 1, 2026, 14:30 UTC");
  });

  test("calls notFound() when request id does not exist", async () => {
    await expect(
      RequestDetailContent({
        params: Promise.resolve({ id: "non-existent-request-id" }),
      }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  test("renders RequestDetailCard across non-default statuses and priorities", () => {
    const request: WorkRequest = {
      id: "11111111-1111-4111-8111-111111111111",
      title: "Reconcile vendor tax certificates",
      details: "Collect updated W-9 and W-8BEN forms for Q3 payouts.",
      team: "finance",
      priority: "medium",
      status: "in_progress",
      createdAt: new Date("2026-06-09T09:15:00.000Z"),
    };

    const html = renderToStaticMarkup(
      <RequestDetailCard
        request={request}
        now={new Date("2026-06-10T09:15:00.000Z")}
      />,
    );

    expect(html).toContain("Reconcile vendor tax certificates");
    expect(html).toContain(
      "Collect updated W-9 and W-8BEN forms for Q3 payouts.",
    );
    expect(html).toContain("Finance");
    expect(html).toContain("medium");
    expect(html).toContain("in_progress");
    expect(html).toContain("Yesterday");
    expect(html).toContain("Jun 9, 2026, 09:15 UTC");
  });

  test("renders RequestDetailPage static shell with Back to Requests link and site navigation", () => {
    const html = renderToStaticMarkup(
      <RequestDetailPage
        params={Promise.resolve({ id: "sample-id" })}
        searchParams={Promise.resolve({})}
      />,
    );

    expect(html).toContain("Back to Requests");
    expect(html).toContain('href="/requests"');
    expect(html).toContain("WorkBot");
  });
});
