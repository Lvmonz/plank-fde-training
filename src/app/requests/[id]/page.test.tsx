import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { refreshMock, notFoundMock, trackMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  notFoundMock: vi.fn((): never => {
    throw new Error("NEXT_HTTP_ERROR_FALLBACK;404");
  }),
  trackMock: vi.fn(async () => {}),
}));

vi.mock("next/cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/cache")>();
  return {
    ...actual,
    refresh: refreshMock,
  };
});

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

vi.mock("@/lib/analytics", () => ({
  track: trackMock,
}));

import { query } from "@/lib/db";
import {
  STATUSES,
  createRequest,
  getRequest,
  type RequestStatus,
  type WorkRequest,
} from "@/lib/requests";

import RequestDetailPage from "./page";
import { RequestDetailCard, RequestDetailContent } from "./request-detail";

interface ElementWithProps {
  children?: ReactNode;
  formAction?: () => Promise<void>;
  "data-status-action"?: RequestStatus;
}

function collectElements(
  node: ReactNode,
  predicate: (el: ReactElement<ElementWithProps>) => boolean,
  found: Array<ReactElement<ElementWithProps>> = [],
): Array<ReactElement<ElementWithProps>> {
  if (Array.isArray(node)) {
    for (const child of node) {
      collectElements(child, predicate, found);
    }
    return found;
  }

  if (isValidElement<ElementWithProps>(node)) {
    if (predicate(node)) {
      found.push(node);
    }
    if (node.props.children) {
      collectElements(node.props.children, predicate, found);
    }
  }

  return found;
}

describe("RequestDetailPage, RequestDetailContent, and RequestDetailCard", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
    refreshMock.mockClear();
    notFoundMock.mockClear();
    trackMock.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("renders request title, full details, team/priority/status badges, and created timestamp", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T14:30:00.000Z"));

    const created = await createRequest({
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
    expect(trackMock).toHaveBeenCalledTimes(1);
    expect(trackMock).toHaveBeenCalledWith("request_viewed", {
      requestId: created.id,
      team: "engineering",
      status: "open",
      priority: "high",
    });
  });

  test("renders request details and only non-current STATUSES buttons inside a single shared form", () => {
    const now = new Date("2026-06-10T12:00:00.000Z");

    for (const currentStatus of STATUSES) {
      const request: WorkRequest = {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Provision staging database",
        details:
          "Need a read-replica staging database for upcoming load tests.",
        team: "engineering",
        priority: "high",
        status: currentStatus,
        createdAt: new Date("2026-06-09T12:00:00.000Z"),
      };

      const element = RequestDetailCard({ request, now });
      const html = renderToStaticMarkup(element);

      expect(html).toContain(request.title);
      expect(html).toContain(request.details);
      expect(html).toContain("Engineering");
      expect(html).toContain('data-request-priority="high"');
      expect(html).toContain(`data-request-status="${currentStatus}"`);
      expect(html).toContain("Yesterday");
      expect(html).toContain("Jun 9, 2026, 12:00 UTC");

      const forms = collectElements(element, (el) => el.type === "form");
      expect(forms).toHaveLength(1);

      const actionButtons = collectElements(
        forms[0],
        (el) => typeof el.props["data-status-action"] === "string",
      );
      const expectedTargets = STATUSES.filter(
        (status) => status !== currentStatus,
      );

      expect(actionButtons).toHaveLength(expectedTargets.length);
      expect(
        actionButtons.map((btn) => btn.props["data-status-action"]),
      ).toEqual(expectedTargets);

      for (const button of actionButtons) {
        expect(typeof button.props.formAction).toBe("function");
      }
    }
  });

  test("invoking a button formAction updates the stored request status and refreshes", async () => {
    const created = await createRequest({
      title: "Automate invoice reconciliation",
      details: "Sync monthly vendor statements into finance ledger nightly.",
      team: "finance",
      priority: "medium",
    });

    const element = RequestDetailCard({ request: created });
    const forms = collectElements(element, (el) => el.type === "form");
    const doneButton = collectElements(
      forms[0],
      (el) => el.props["data-status-action"] === "done",
    )[0];

    expect(doneButton).toBeDefined();
    await doneButton.props.formAction?.();

    expect((await getRequest(created.id))?.status).toBe("done");
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  test("calls notFound() when request id does not exist", async () => {
    await expect(
      RequestDetailContent({
        params: Promise.resolve({ id: "non-existent-request-id" }),
      }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    await expect(
      RequestDetailContent({
        params: Promise.resolve({
          id: "00000000-0000-4000-8000-000000000000",
        }),
      }),
    ).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");

    expect(notFoundMock).toHaveBeenCalledTimes(2);
    expect(trackMock).not.toHaveBeenCalled();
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
