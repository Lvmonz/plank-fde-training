import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const { refreshMock, notFoundMock, trackMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  notFoundMock: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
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

import { AdminOverviewContent } from "@/app/admin/admin-overview";
import { RequestsList } from "@/app/requests/requests-list";
import { query } from "@/lib/db";
import {
  createRequest,
  getRequest,
  listRequests,
  type RequestStatus,
} from "@/lib/requests";

import { setStatus } from "./actions";
import { RequestDetailContent } from "./request-detail";

function readStatusCountFromHtml(html: string, status: RequestStatus): number {
  const match = html.match(
    new RegExp(`data-status-count="${status}"[^>]*>(\\d+)<`),
  );
  expect(match).not.toBeNull();
  return Number(match?.[1]);
}

describe("setStatus server action", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
    refreshMock.mockClear();
    notFoundMock.mockClear();
    trackMock.mockClear();
  });

  test("validates id and status, updates stored request, and calls refresh()", async () => {
    const created = await createRequest({
      title: "Provision staging database",
      details: "Need a staging database instance for integration testing.",
      team: "engineering",
      priority: "high",
    });

    await setStatus(created.id, "in_progress");

    expect((await getRequest(created.id))?.status).toBe("in_progress");
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(trackMock).toHaveBeenNthCalledWith(1, "request_status_changed", {
      requestId: created.id,
      team: "engineering",
      priority: "high",
      previousStatus: "open",
      status: "in_progress",
    });

    await setStatus(created.id, "done");

    expect((await getRequest(created.id))?.status).toBe("done");
    expect(refreshMock).toHaveBeenCalledTimes(2);
    expect(trackMock).toHaveBeenNthCalledWith(2, "request_status_changed", {
      requestId: created.id,
      team: "engineering",
      priority: "high",
      previousStatus: "in_progress",
      status: "done",
    });
  });

  test("ignores no-op transition to the current status without refreshing or tracking", async () => {
    const created = await createRequest({
      title: "Verify idempotent status transitions",
      details: "Ensure re-submitting the active status does not emit events.",
      team: "operations",
      priority: "low",
    });

    await setStatus(created.id, "open");

    expect((await getRequest(created.id))?.status).toBe("open");
    expect(refreshMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
  });

  test("rejects invalid id or invalid status without mutating store or refreshing", async () => {
    const created = await createRequest({
      title: "Reconcile vendor billing",
      details: "Compare monthly billing exports against ERP invoices.",
      team: "finance",
      priority: "medium",
    });

    await setStatus("not-a-uuid", "done");
    await setStatus("", "in_progress");
    await setStatus(created.id, "cancelled" as RequestStatus);
    await setStatus(created.id, "" as RequestStatus);

    expect((await getRequest(created.id))?.status).toBe("open");
    expect(refreshMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
  });

  test("does not refresh when target uuid does not exist in store", async () => {
    await setStatus("00000000-0000-4000-8000-000000000000", "done");

    expect(await listRequests()).toEqual([]);
    expect(refreshMock).not.toHaveBeenCalled();
    expect(trackMock).not.toHaveBeenCalled();
  });

  test("keeps detail page, /requests list, and /admin overview counts synchronized after transitions", async () => {
    const target = await createRequest({
      title: "Migrate support escalation routing",
      details:
        "Switch priority support alerts to the new on-call rotation group.",
      team: "support",
      priority: "high",
    });

    await createRequest({
      title: "Audit quarterly access logs",
      details: "Review IAM permissions across production services for Q4.",
      team: "operations",
      priority: "low",
    });

    // Transition target from open -> in_progress
    await setStatus(target.id, "in_progress");

    const detailInProgressHtml = renderToStaticMarkup(
      await RequestDetailContent({
        params: Promise.resolve({ id: target.id }),
      }),
    );
    expect(detailInProgressHtml).toContain('data-request-status="in_progress"');
    expect(detailInProgressHtml).toContain('data-status-action="open"');
    expect(detailInProgressHtml).toContain('data-status-action="done"');
    expect(detailInProgressHtml).not.toContain(
      'data-status-action="in_progress"',
    );

    const listInProgressHtml = renderToStaticMarkup(await RequestsList());
    expect(listInProgressHtml).toContain("Migrate support escalation routing");
    expect(listInProgressHtml).toContain("in_progress");

    const adminInProgressHtml = renderToStaticMarkup(
      await AdminOverviewContent(),
    );
    expect(readStatusCountFromHtml(adminInProgressHtml, "open")).toBe(1);
    expect(readStatusCountFromHtml(adminInProgressHtml, "in_progress")).toBe(1);
    expect(readStatusCountFromHtml(adminInProgressHtml, "done")).toBe(0);

    // Transition target from in_progress -> done
    await setStatus(target.id, "done");

    const detailDoneHtml = renderToStaticMarkup(
      await RequestDetailContent({
        params: Promise.resolve({ id: target.id }),
      }),
    );
    expect(detailDoneHtml).toContain('data-request-status="done"');
    expect(detailDoneHtml).toContain('data-status-action="open"');
    expect(detailDoneHtml).toContain('data-status-action="in_progress"');
    expect(detailDoneHtml).not.toContain('data-status-action="done"');

    const listDoneHtml = renderToStaticMarkup(await RequestsList());
    expect(listDoneHtml).toContain("done");

    const adminDoneHtml = renderToStaticMarkup(await AdminOverviewContent());
    expect(readStatusCountFromHtml(adminDoneHtml, "open")).toBe(1);
    expect(readStatusCountFromHtml(adminDoneHtml, "in_progress")).toBe(0);
    expect(readStatusCountFromHtml(adminDoneHtml, "done")).toBe(1);
  });
});
