import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ZodError } from "zod";

import {
  CreateRequestSchema,
  PRIORITIES,
  RequestFiltersSchema,
  RequestStatusSchema,
  STATUSES,
  TEAMS,
  UpdateRequestSchema,
  WorkRequestSchema,
  createRequest,
  getRequest,
  listRequests,
  parseRequestFilters,
  updateRequest,
  type CreateRequestInput,
  type WorkRequest,
} from "@/lib/requests";

const globalForRequests = globalThis as typeof globalThis & {
  __workbotRequests?: WorkRequest[];
};

function readGlobalStore(): WorkRequest[] | undefined {
  return globalForRequests.__workbotRequests;
}

const VALID_INPUT: CreateRequestInput = {
  title: "Provision staging database",
  details: "Need a read-replica staging database for upcoming load tests.",
  team: "engineering",
  priority: "high",
};

describe("work request schemas and store", () => {
  beforeEach(() => {
    globalForRequests.__workbotRequests = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    globalForRequests.__workbotRequests = [];
  });

  test("exports expected readonly enum constants", () => {
    expect(TEAMS).toEqual(["operations", "finance", "support", "engineering"]);
    expect(PRIORITIES).toEqual(["low", "medium", "high"]);
    expect(STATUSES).toEqual(["open", "in_progress", "done"]);
  });

  test("trims title and details and auto-populates id, status, and createdAt", () => {
    const before = Date.now();
    const created = createRequest({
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

  test("ignores extra system fields on input and enforces status = open", () => {
    const created = createRequest({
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

  test("rejects whitespace-only, out-of-range, and invalid enum inputs", () => {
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
      expect(() => createRequest(invalid as CreateRequestInput)).toThrow(
        ZodError,
      );
    }

    expect(globalForRequests.__workbotRequests).toHaveLength(0);
  });

  test("lists requests newest-first even when created within the same millisecond", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));

    const first = createRequest({
      ...VALID_INPUT,
      title: "First request in ms",
    });
    const second = createRequest({
      ...VALID_INPUT,
      title: "Second request in ms",
    });
    const third = createRequest({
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

  test("sorts by createdAt descending across timestamps and returns defensive copies", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));
    const oldest = createRequest({ ...VALID_INPUT, title: "Oldest item" });

    vi.setSystemTime(new Date("2026-06-01T12:00:05.000Z"));
    const newest = createRequest({ ...VALID_INPUT, title: "Newest item" });

    const listed = await listRequests();
    expect(listed.map((item) => item.id)).toEqual([newest.id, oldest.id]);

    listed[0].title = "Mutated outside";
    listed.pop();

    const listedAgain = await listRequests();
    expect(listedAgain).toHaveLength(2);
    expect(listedAgain[0].title).toBe("Newest item");
  });

  test("stores records on globalThis and initializes via ??=", async () => {
    delete globalForRequests.__workbotRequests;

    expect(await listRequests()).toEqual([]);
    expect(Array.isArray(readGlobalStore())).toBe(true);

    const created = createRequest(VALID_INPUT);
    const store = readGlobalStore();
    expect(store).toHaveLength(1);
    expect(store?.[0].id).toBe(created.id);
  });

  test("gets an existing request by id as a defensive copy and returns null when missing", async () => {
    const first = createRequest({
      ...VALID_INPUT,
      title: "First stored request",
    });
    const second = createRequest({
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

  test("updates request status with Zod validation and returns null when id is missing", async () => {
    const created = createRequest(VALID_INPUT);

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
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));

    const engOpen = createRequest({
      ...VALID_INPUT,
      title: "Engineering open task",
      team: "engineering",
    });
    const finInProgress = createRequest({
      ...VALID_INPUT,
      title: "Finance in progress task",
      team: "finance",
    });
    const engInProgressOld = createRequest({
      ...VALID_INPUT,
      title: "Engineering in progress earlier",
      team: "engineering",
    });
    const engInProgressNew = createRequest({
      ...VALID_INPUT,
      title: "Engineering in progress latest",
      team: "engineering",
    });
    const opsDone = createRequest({
      ...VALID_INPUT,
      title: "Operations completed task",
      team: "operations",
    });

    const store = readGlobalStore();
    if (!store) {
      throw new Error("Expected request store to be initialized");
    }
    store[1].status = "in_progress";
    store[2].status = "in_progress";
    store[3].status = "in_progress";
    store[4].status = "done";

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
});
