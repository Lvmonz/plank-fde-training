import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  STATUSES,
  createRequest,
  type RequestStatus,
  type WorkRequest,
} from "@/lib/requests";

import {
  AdminOverviewContent,
  AdminOverviewView,
  RECENT_REQUESTS_LIMIT,
  summarizeRequests,
} from "./admin-overview";
import AdminOverviewPage from "./page";

const globalForRequests = globalThis as typeof globalThis & {
  __workbotRequests?: WorkRequest[];
};

function readStatusCountFromHtml(html: string, status: RequestStatus): number {
  const match = html.match(
    new RegExp(`data-status-count="${status}"[^>]*>(\\d+)<`),
  );
  expect(match).not.toBeNull();
  return Number(match?.[1]);
}

function countRecentRequestRows(html: string): number {
  return (html.match(/data-recent-request-row=""/g) ?? []).length;
}

describe("Admin overview page and summary", () => {
  beforeEach(() => {
    globalForRequests.__workbotRequests = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    globalForRequests.__workbotRequests = [];
  });

  test("renders zero counts for all STATUSES and empty state when there are no requests", async () => {
    const element = await AdminOverviewContent();
    const html = renderToStaticMarkup(element);

    for (const status of STATUSES) {
      expect(html).toContain(`data-status-card="${status}"`);
      expect(readStatusCountFromHtml(html, status)).toBe(0);
    }

    expect(countRecentRequestRows(html)).toBe(0);
    expect(html).toContain("No requests yet");
    expect(html).toContain('href="/requests"');
    expect(html).toContain('href="/requests/new"');
    expect(html).not.toContain("<table");
  });

  test("counts all requests across every status while limiting recent list to 5 newest items", async () => {
    vi.useFakeTimers();

    const seeds: Array<{
      title: string;
      team: WorkRequest["team"];
      priority: WorkRequest["priority"];
      status: RequestStatus;
      timestamp: string;
    }> = [
      {
        title: "Archive legacy invoice batch scripts",
        team: "finance",
        priority: "low",
        status: "done",
        timestamp: "2026-06-01T08:00:00.000Z",
      },
      {
        title: "Migrate quarterly tax export job",
        team: "finance",
        priority: "medium",
        status: "done",
        timestamp: "2026-06-01T09:00:00.000Z",
      },
      {
        title: "Update onboarding Slack webhook URL",
        team: "operations",
        priority: "low",
        status: "done",
        timestamp: "2026-06-01T10:00:00.000Z",
      },
      {
        title: "Configure PagerDuty escalation for API latency",
        team: "engineering",
        priority: "medium",
        status: "in_progress",
        timestamp: "2026-06-01T11:00:00.000Z",
      },
      {
        title: "Add SOC2 audit log export endpoint",
        team: "engineering",
        priority: "medium",
        status: "in_progress",
        timestamp: "2026-06-01T12:00:00.000Z",
      },
      {
        title: "Rotate staging Postgres read-replica credentials",
        team: "support",
        priority: "high",
        status: "open",
        timestamp: "2026-06-01T13:00:00.000Z",
      },
      {
        title: "Provision Redis cache for billing worker",
        team: "operations",
        priority: "high",
        status: "open",
        timestamp: "2026-06-01T14:00:00.000Z",
      },
    ];

    for (const seed of seeds) {
      vi.setSystemTime(new Date(seed.timestamp));
      createRequest({
        title: seed.title,
        details: `Detailed workflow plan for ${seed.title}.`,
        team: seed.team,
        priority: seed.priority,
      });

      const store = globalForRequests.__workbotRequests;
      if (store && store.length > 0) {
        store[store.length - 1].status = seed.status;
      }
    }

    const element = await AdminOverviewContent();
    const html = renderToStaticMarkup(element);

    const openCount = readStatusCountFromHtml(html, "open");
    const inProgressCount = readStatusCountFromHtml(html, "in_progress");
    const doneCount = readStatusCountFromHtml(html, "done");

    expect(openCount).toBe(2);
    expect(inProgressCount).toBe(2);
    expect(doneCount).toBe(3);
    expect(openCount + inProgressCount + doneCount).toBe(seeds.length);

    expect(countRecentRequestRows(html)).toBe(RECENT_REQUESTS_LIMIT);

    // Latest 5 items are present in newest-first order
    const newestTitles = [
      "Provision Redis cache for billing worker",
      "Rotate staging Postgres read-replica credentials",
      "Add SOC2 audit log export endpoint",
      "Configure PagerDuty escalation for API latency",
      "Update onboarding Slack webhook URL",
    ];
    for (const title of newestTitles) {
      expect(html).toContain(title);
    }
    for (let i = 0; i < newestTitles.length - 1; i += 1) {
      expect(html.indexOf(newestTitles[i])).toBeLessThan(
        html.indexOf(newestTitles[i + 1]),
      );
    }

    // Older items beyond the top 5 are excluded from the recent table
    expect(html).not.toContain("Migrate quarterly tax export job");
    expect(html).not.toContain("Archive legacy invoice batch scripts");

    // Team, priority, and status badges render properly
    expect(html).toContain("Operations");
    expect(html).toContain("Support");
    expect(html).toContain("Engineering");
    expect(html).toContain("high");
    expect(html).toContain("medium");
    expect(html).toContain("low");
    expect(html).toContain("open");
    expect(html).toContain("in_progress");
    expect(html).toContain("done");
  });

  test("keeps 0 count card when some statuses have no requests across 6+ items", () => {
    const requests: WorkRequest[] = Array.from({ length: 6 }, (_, index) => ({
      id: `10000000-0000-4000-8000-00000000000${index}`,
      title: `Open request #${index + 1}`,
      details: `Workflow request description number ${index + 1}.`,
      team: "engineering",
      priority: "medium",
      status: "open",
      createdAt: new Date(Date.UTC(2026, 5, 10, 12, 0, 6 - index)),
    }));

    const summary = summarizeRequests(requests);
    expect(summary.statusCounts).toEqual({
      open: 6,
      in_progress: 0,
      done: 0,
    });
    expect(summary.recentRequests).toHaveLength(5);

    const html = renderToStaticMarkup(
      <AdminOverviewView
        requests={requests}
        now={new Date("2026-06-10T12:05:00.000Z")}
      />,
    );
    expect(readStatusCountFromHtml(html, "open")).toBe(6);
    expect(readStatusCountFromHtml(html, "in_progress")).toBe(0);
    expect(readStatusCountFromHtml(html, "done")).toBe(0);
    expect(countRecentRequestRows(html)).toBe(5);
  });

  test("renders AdminOverviewPage static shell with heading and Suspense fallback", () => {
    const html = renderToStaticMarkup(<AdminOverviewPage />);

    expect(html).toContain("Overview");
    expect(html).toContain(
      "Live request status metrics and the 5 most recent workflow submissions.",
    );
  });
});
