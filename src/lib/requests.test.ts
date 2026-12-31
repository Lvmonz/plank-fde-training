import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ZodError } from "zod";

import { query } from "@/lib/db";
import {
  CreateRequestSchema,
  PRIORITIES,
  PRIORITY_LABELS,
  RequestFiltersSchema,
  RequestStatusSchema,
  STATUSES,
  STATUS_LABELS,
  TEAMS,
  TEAM_LABELS,
  UpdateRequestSchema,
  WorkRequestSchema,
  createRequest,
  getRequest,
  listRequests,
  parseRequestFilters,
  requestSummary,
  updateRequest,
  type CreateRequestInput,
  type WorkRequest,
} from "@/lib/requests";

const VALID_INPUT: CreateRequestInput = {
  title: "Provision staging database",
  details: "Need a read-replica staging database for upcoming load tests.",
  team: "engineering",
  priority: "high",
};

describe("work request schemas and Postgres store", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("exports expected readonly enum constants and display labels", () => {
    expect(TEAMS).toEqual(["operations", "finance", "support", "engineering"]);
    expect(PRIORITIES).toEqual(["low", "medium", "high"]);
    expect(STATUSES).toEqual(["open", "in_progress", "done"]);
    expect(TEAM_LABELS).toEqual({
      operations: "Operations",
      finance: "Finance",
      support: "Support",
      engineering: "Engineering",
    });
    expect(PRIORITY_LABELS).toEqual({
      low: "Low",
      medium: "Medium",
      high: "High",
    });
    expect(STATUS_LABELS).toEqual({
      open: "Open",
      in_progress: "In Progress",
      done: "Done",
    });
  });

  test("trims title and details and auto-populates id, status, and createdAt", async () => {
    const before = Date.now();
    const created = await createRequest({
      title: "   Sync quarterly invoices   ",
      details: "   Reconcile Q4 vendor invoices across regional accounts.   ",
      team: "finance",
      priority: "medium",
    });
    const after = Date.now();

    expect(created.title).toBe("Sync quarterly invoices");
    expect(created.details).toBe(
      "Reconcile Q4 vendor invoices across regional accounts.",
    );
    expect(created.team).toBe("finance");
    expect(created.priority).toBe("medium");
    expect(created.status).toBe("open");
    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.createdAt.getTime()).toBeGreaterThanOrEqual(before);
    expect(created.createdAt.getTime()).toBeLessThanOrEqual(after);
    expect(WorkRequestSchema.parse(created)).toEqual(created);
  });

  test("ignores extra system fields on input and enforces status = open", async () => {
    const created = await createRequest({
      ...VALID_INPUT,
      id: "00000000-0000-4000-8000-000000000000",
      status: "done",
      createdAt: new Date("2020-01-01T00:00:00.000Z"),
    } as CreateRequestInput);

    expect(created.id).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(created.status).toBe("open");
    expect(created.createdAt.getFullYear()).toBeGreaterThan(2020);
  });

  test("accepts boundary lengths after trimming", () => {
    const minValid = CreateRequestSchema.parse({
      title: `  ${"a".repeat(3)}  `,
      details: `  ${"b".repeat(10)}  `,
      team: "operations",
      priority: "low",
    });
    expect(minValid.title).toHaveLength(3);
    expect(minValid.details).toHaveLength(10);

    const maxValid = CreateRequestSchema.parse({
      title: `  ${"a".repeat(120)}  `,
      details: `  ${"b".repeat(2000)}  `,
      team: "support",
      priority: "high",
    });
    expect(maxValid.title).toHaveLength(120);
    expect(maxValid.details).toHaveLength(2000);
  });

  test("rejects whitespace-only, out-of-range, and invalid enum inputs", async () => {
    const invalidInputs: unknown[] = [
      { ...VALID_INPUT, title: "     " },
      { ...VALID_INPUT, title: "  ab  " },
      { ...VALID_INPUT, title: "a".repeat(121) },
      { ...VALID_INPUT, details: "          " },
      { ...VALID_INPUT, details: "   too short   " },
      { ...VALID_INPUT, details: "b".repeat(2001) },
      { ...VALID_INPUT, team: "marketing" },
      { ...VALID_INPUT, priority: "urgent" },
      { title: "Missing fields" },
    ];

    for (const invalid of invalidInputs) {
      await expect(
        createRequest(invalid as CreateRequestInput),
      ).rejects.toThrow(ZodError);
    }

    expect(await listRequests()).toHaveLength(0);
  });

  test("lists requests newest-first even when created within the same millisecond", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));

    const first = await createRequest({
      ...VALID_INPUT,
      title: "First request in ms",
    });
    const second = await createRequest({
      ...VALID_INPUT,
      title: "Second request in ms",
    });
    const third = await createRequest({
      ...VALID_INPUT,
      title: "Third request in ms",
    });

    expect(first.createdAt.getTime()).toBe(second.createdAt.getTime());
    expect(second.createdAt.getTime()).toBe(third.createdAt.getTime());

    const listed = await listRequests();
    expect(listed.map((item) => item.id)).toEqual([
      third.id,
      second.id,
      first.id,
    ]);
  });

  test("sorts by createdAt descending across timestamps and returns isolated records", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));
    const oldest = await createRequest({
      ...VALID_INPUT,
      title: "Oldest item",
    });

    vi.setSystemTime(new Date("2026-06-01T12:00:05.000Z"));
    const newest = await createRequest({
      ...VALID_INPUT,
      title: "Newest item",
    });

    const listed = await listRequests();
    expect(listed.map((item) => item.id)).toEqual([newest.id, oldest.id]);

    listed[0].title = "Mutated outside";
    listed.pop();

    const listedAgain = await listRequests();
    expect(listedAgain).toHaveLength(2);
    expect(listedAgain[0].title).toBe("Newest item");
  });

  test("persists records in the requests SQL table", async () => {
    expect(await listRequests()).toEqual([]);

    const created = await createRequest(VALID_INPUT);
    const rows = await query<{ id: string; title: string; status: string }>(
      "SELECT id, title, status FROM requests WHERE id = $1",
      [created.id],
    );

    expect(rows).toEqual([
      {
        id: created.id,
        title: VALID_INPUT.title,
        status: "open",
      },
    ]);
  });

  test("gets an existing request by id as an isolated copy and returns null for unknown or non-UUID ids", async () => {
    const first = await createRequest({
      ...VALID_INPUT,
      title: "First stored request",
    });
    const second = await createRequest({
      ...VALID_INPUT,
      title: "Second stored request",
      team: "finance",
      priority: "low",
    });

    const found = await getRequest(second.id);
    expect(found).toEqual(second);
    expect(found?.createdAt).toBeInstanceOf(Date);

    if (found) {
      found.title = "Mutated detail title";
      found.status = "done";
      found.createdAt.setUTCFullYear(2000);
    }

    const foundAgain = await getRequest(second.id);
    expect(foundAgain?.title).toBe("Second stored request");
    expect(foundAgain?.status).toBe("open");
    expect(foundAgain?.createdAt.getTime()).toBe(second.createdAt.getTime());

    expect(await getRequest(first.id)).toEqual(first);
    expect(await getRequest("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await getRequest("non-existent-id")).toBeNull();
  });

  test("updates request status with Zod validation and returns null when id is missing or non-UUID", async () => {
    const created = await createRequest(VALID_INPUT);

    expect(RequestStatusSchema.parse("in_progress")).toBe("in_progress");
    expect(UpdateRequestSchema.parse({ status: "done" })).toEqual({
      status: "done",
    });

    const inProgress = await updateRequest(created.id, {
      status: "in_progress",
    });
    expect(inProgress).not.toBeNull();
    expect(inProgress?.status).toBe("in_progress");
    expect(inProgress?.title).toBe(created.title);
    expect(inProgress?.details).toBe(created.details);
    expect(inProgress?.createdAt.getTime()).toBe(created.createdAt.getTime());

    if (inProgress) {
      inProgress.status = "open";
    }
    expect((await getRequest(created.id))?.status).toBe("in_progress");

    const done = await updateRequest(created.id, { status: "done" });
    expect(done?.status).toBe("done");
    expect((await listRequests())[0]?.status).toBe("done");

    expect(
      await updateRequest("00000000-0000-4000-8000-000000000000", {
        status: "done",
      }),
    ).toBeNull();
    expect(await updateRequest("not-a-uuid", { status: "done" })).toBeNull();

    await expect(
      updateRequest(created.id, {
        status: "archived" as WorkRequest["status"],
      }),
    ).rejects.toThrow(ZodError);
    expect((await getRequest(created.id))?.status).toBe("done");
  });

  test("parses valid request filters and silently ignores invalid or array query params", () => {
    expect(parseRequestFilters()).toEqual({
      team: undefined,
      status: undefined,
    });
    expect(
      parseRequestFilters({ team: "engineering", status: "in_progress" }),
    ).toEqual({
      team: "engineering",
      status: "in_progress",
    });
    expect(
      parseRequestFilters({
        team: "invalid-team",
        status: "done",
        extra: "ignored",
      }),
    ).toEqual({
      team: undefined,
      status: "done",
    });
    expect(
      parseRequestFilters({
        team: "finance",
        status: "archived",
      }),
    ).toEqual({
      team: "finance",
      status: undefined,
    });
    expect(
      RequestFiltersSchema.parse({
        team: ["engineering", "finance"],
        status: ["open", "done"],
      }),
    ).toEqual({
      team: undefined,
      status: undefined,
    });
    expect(parseRequestFilters({ team: "", status: "   " })).toEqual({
      team: undefined,
      status: undefined,
    });
  });

  test("filters listed requests by team, status, and combined criteria while preserving newest-first order", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));

    const engOpen = await createRequest({
      ...VALID_INPUT,
      title: "Engineering open task",
      team: "engineering",
    });
    const finInProgress = await createRequest({
      ...VALID_INPUT,
      title: "Finance in progress task",
      team: "finance",
    });
    const engInProgressOld = await createRequest({
      ...VALID_INPUT,
      title: "Engineering in progress earlier",
      team: "engineering",
    });
    const engInProgressNew = await createRequest({
      ...VALID_INPUT,
      title: "Engineering in progress latest",
      team: "engineering",
    });
    const opsDone = await createRequest({
      ...VALID_INPUT,
      title: "Operations completed task",
      team: "operations",
    });

    await updateRequest(finInProgress.id, { status: "in_progress" });
    await updateRequest(engInProgressOld.id, { status: "in_progress" });
    await updateRequest(engInProgressNew.id, { status: "in_progress" });
    await updateRequest(opsDone.id, { status: "done" });

    expect((await listRequests()).map((item) => item.id)).toEqual([
      opsDone.id,
      engInProgressNew.id,
      engInProgressOld.id,
      finInProgress.id,
      engOpen.id,
    ]);

    expect(
      (await listRequests({ team: "engineering" })).map((item) => item.id),
    ).toEqual([engInProgressNew.id, engInProgressOld.id, engOpen.id]);

    expect(
      (await listRequests({ status: "in_progress" })).map((item) => item.id),
    ).toEqual([engInProgressNew.id, engInProgressOld.id, finInProgress.id]);

    const combined = await listRequests({
      team: "engineering",
      status: "in_progress",
    });
    expect(combined.map((item) => item.id)).toEqual([
      engInProgressNew.id,
      engInProgressOld.id,
    ]);

    combined[0].title = "Mutated filtered copy";
    const refreshed = await listRequests({
      team: "engineering",
      status: "in_progress",
    });
    expect(refreshed[0].title).toBe("Engineering in progress latest");
  });

  test("requestSummary returns zeroed enum buckets and empty latest when store is empty", async () => {
    const summary = await requestSummary();

    expect(summary).toEqual({
      total: 0,
      byStatus: { open: 0, in_progress: 0, done: 0 },
      byTeam: { operations: 0, finance: 0, support: 0, engineering: 0 },
      byPriority: { low: 0, medium: 0, high: 0 },
      latest: [],
    });
  });

  test("requestSummary aggregates total, status, team, priority, and caps latest to 10 newest records", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-02T09:00:00.000Z"));

    const fixtures: Array<{
      title: string;
      team: WorkRequest["team"];
      priority: WorkRequest["priority"];
      status: WorkRequest["status"];
    }> = [
      {
        title: "Request 01",
        team: "operations",
        priority: "low",
        status: "open",
      },
      {
        title: "Request 02",
        team: "finance",
        priority: "medium",
        status: "in_progress",
      },
      {
        title: "Request 03",
        team: "support",
        priority: "high",
        status: "done",
      },
      {
        title: "Request 04",
        team: "engineering",
        priority: "high",
        status: "open",
      },
      {
        title: "Request 05",
        team: "engineering",
        priority: "medium",
        status: "in_progress",
      },
      { title: "Request 06", team: "support", priority: "low", status: "done" },
      {
        title: "Request 07",
        team: "operations",
        priority: "high",
        status: "open",
      },
      { title: "Request 08", team: "finance", priority: "low", status: "open" },
      {
        title: "Request 09",
        team: "engineering",
        priority: "high",
        status: "done",
      },
      {
        title: "Request 10",
        team: "support",
        priority: "medium",
        status: "in_progress",
      },
      {
        title: "Request 11",
        team: "operations",
        priority: "low",
        status: "open",
      },
      {
        title: "Request 12",
        team: "engineering",
        priority: "high",
        status: "done",
      },
    ];

    const createdIds: string[] = [];
    for (const fixture of fixtures) {
      const created = await createRequest({
        ...VALID_INPUT,
        title: fixture.title,
        team: fixture.team,
        priority: fixture.priority,
      });
      if (fixture.status !== "open") {
        await updateRequest(created.id, { status: fixture.status });
      }
      createdIds.push(created.id);
    }

    const summary = await requestSummary();

    expect(summary.total).toBe(12);
    expect(summary.byStatus).toEqual({ open: 5, in_progress: 3, done: 4 });
    expect(summary.byTeam).toEqual({
      operations: 3,
      finance: 2,
      support: 3,
      engineering: 4,
    });
    expect(summary.byPriority).toEqual({ low: 4, medium: 3, high: 5 });
    expect(summary.latest).toHaveLength(10);
    expect(summary.latest.map((item) => item.id)).toEqual(
      createdIds.slice(-10).reverse(),
    );
    expect(summary.latest[0].title).toBe("Request 12");
    expect(summary.latest[0].createdAt).toBeInstanceOf(Date);
    expect(summary.latest[9].title).toBe("Request 03");
  });
});
