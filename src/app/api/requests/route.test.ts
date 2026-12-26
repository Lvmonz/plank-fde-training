import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createRequest, type WorkRequest } from "@/lib/requests";

import { GET, POST } from "./route";
import {
  CreateRequestResponseSchema,
  ErrorResponseSchema,
  ListRequestsResponseSchema,
} from "./types";

const globalForRequests = globalThis as typeof globalThis & {
  __workbotRequests?: WorkRequest[];
};

const REQUESTS_URL = "http://localhost/api/requests";

function buildPostRequest(body: string): Request {
  return new Request(REQUESTS_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

describe("/api/requests route handlers", () => {
  beforeEach(() => {
    globalForRequests.__workbotRequests = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    globalForRequests.__workbotRequests = [];
  });

  test("GET returns 200 with an empty list when no requests exist", async () => {
    const response = await GET();

    expect(response.status).toBe(200);

    const json: unknown = await response.json();
    const parsed = ListRequestsResponseSchema.parse(json);

    expect(parsed.requests).toEqual([]);
  });

  test("GET returns 200 with stored requests newest-first and ISO datetime strings", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-01T12:00:00.000Z"));

    const first = createRequest({
      title: "First ticket",
      details: "Provision access to analytics warehouse for operations.",
      team: "operations",
      priority: "low",
    });

    const second = createRequest({
      title: "Second ticket in same ms",
      details: "Audit quarterly invoices across regional business units.",
      team: "finance",
      priority: "medium",
    });

    vi.setSystemTime(new Date("2026-06-01T12:05:00.000Z"));

    const third = createRequest({
      title: "Latest ticket",
      details: "Investigate intermittent webhook retries on billing service.",
      team: "engineering",
      priority: "high",
    });

    const response = await GET();

    expect(response.status).toBe(200);

    const json: unknown = await response.json();
    const parsed = ListRequestsResponseSchema.parse(json);

    expect(parsed.requests.map((item) => item.id)).toEqual([
      third.id,
      second.id,
      first.id,
    ]);
    expect(parsed.requests[0].createdAt).toBe("2026-06-01T12:05:00.000Z");
    expect(parsed.requests[1].createdAt).toBe("2026-06-01T12:00:00.000Z");
  });

  test("POST returns 201 with trimmed created request and persists it for GET", async () => {
    const request = buildPostRequest(
      JSON.stringify({
        title: "   Provision staging database   ",
        details:
          "   Need a read-replica staging database for upcoming load tests.   ",
        team: "engineering",
        priority: "high",
        id: "00000000-0000-4000-8000-000000000000",
        status: "done",
        createdAt: "2020-01-01T00:00:00.000Z",
      }),
    );

    const postResponse = await POST(request);

    expect(postResponse.status).toBe(201);

    const postJson: unknown = await postResponse.json();
    const created = CreateRequestResponseSchema.parse(postJson);

    expect(created.request).toMatchObject({
      title: "Provision staging database",
      details: "Need a read-replica staging database for upcoming load tests.",
      team: "engineering",
      priority: "high",
      status: "open",
    });
    expect(created.request.id).not.toBe("00000000-0000-4000-8000-000000000000");
    expect(created.request.createdAt).not.toBe("2020-01-01T00:00:00.000Z");

    const getResponse = await GET();
    expect(getResponse.status).toBe(200);

    const getJson: unknown = await getResponse.json();
    const listed = ListRequestsResponseSchema.parse(getJson);

    expect(listed.requests).toEqual([created.request]);
  });

  test("POST returns 400 with issues for malformed JSON syntax or empty body", async () => {
    for (const rawBody of ["{invalid json", ""]) {
      const response = await POST(buildPostRequest(rawBody));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = ErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues[0].message).toContain("JSON");
    }

    const getResponse = await GET();
    const listed = ListRequestsResponseSchema.parse(await getResponse.json());
    expect(listed.requests).toEqual([]);
  });

  test("POST returns 400 with field issues when validation fails", async () => {
    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          title: "   ",
          details: "  short  ",
          team: "marketing",
          priority: "urgent",
        }),
      ),
    );

    expect(response.status).toBe(400);

    const json: unknown = await response.json();
    const parsed = ErrorResponseSchema.parse(json);

    expect(parsed.error).toBe("Invalid request");
    const issuePaths = parsed.issues.map((issue) => issue.path.join("."));
    expect(issuePaths).toEqual(
      expect.arrayContaining(["title", "details", "team", "priority"]),
    );

    const getResponse = await GET();
    const listed = ListRequestsResponseSchema.parse(await getResponse.json());
    expect(listed.requests).toEqual([]);
  });

  test("POST returns 400 with issues for non-object JSON payloads", async () => {
    for (const payload of [null, [], "just a string", 42]) {
      const response = await POST(buildPostRequest(JSON.stringify(payload)));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = ErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues.length).toBeGreaterThan(0);
    }
  });
});
