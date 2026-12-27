import { spawnSync } from "node:child_process";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, test, vi } from "vitest";

import {
  posthogServer,
  stripInternalProperties,
  type FetchFn,
} from "@/mcp/posthog";

function getTextContent(result: {
  content?: Array<{ type: string; text?: string }>;
}): string {
  const first = result.content?.[0];
  expect(first?.type).toBe("text");
  return first?.text ?? "";
}

function jsonResponse(
  body: unknown,
  status = 200,
  statusText = "OK",
): Response {
  return new Response(JSON.stringify(body), {
    status,
    statusText,
    headers: { "Content-Type": "application/json" },
  });
}

async function connectPostHogClient(options: {
  fetch: FetchFn;
  apiHost?: string;
  projectId?: string;
  personalKey?: string;
  now?: () => Date;
}) {
  const server = posthogServer({
    apiHost: options.apiHost ?? "https://us.posthog.com/",
    projectId: options.projectId ?? "12345",
    personalKey: options.personalKey ?? "phx_personal_secret_key",
    fetch: options.fetch,
    now: options.now ?? (() => new Date("2026-06-01T12:00:00.000Z")),
  });

  const client = new Client({
    name: "workbot-posthog-test-client",
    version: "1.0.0",
  });

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  return { server, client };
}

describe("stripInternalProperties", () => {
  test("removes $-prefixed PostHog keys and preserves custom properties", () => {
    expect(
      stripInternalProperties({
        $lib: "posthog-node",
        $ip: "203.0.113.1",
        $geoip_city_name: "San Francisco",
        requestId: "req-123",
        team: "engineering",
        priority: "high",
      }),
    ).toEqual({
      requestId: "req-123",
      team: "engineering",
      priority: "high",
    });

    expect(stripInternalProperties(null)).toEqual({});
    expect(stripInternalProperties(["$a"])).toEqual({});
  });
});

describe("posthog MCP server", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const cleanup = cleanups.pop();
      if (cleanup) {
        await cleanup();
      }
    }
  });

  async function setup(fetchMock: FetchFn, now?: () => Date) {
    const { server, client } = await connectPostHogClient({
      fetch: fetchMock,
      now,
    });
    cleanups.push(async () => {
      await client.close();
      await server.close();
    });
    return client;
  }

  test("exposes get-events, get-event-definitions, and check-event-fired tools", async () => {
    const fetchMock = vi.fn<FetchFn>();
    const client = await setup(fetchMock);

    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "check-event-fired",
      "get-event-definitions",
      "get-events",
    ]);
  });

  test("get-events builds filtered URL with ISO after timestamp, sends Bearer auth, and strips $ properties", async () => {
    const fetchMock = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({
        next: null,
        results: [
          {
            id: "evt-1",
            event: "request_submitted",
            distinct_id: "visitor-42",
            timestamp: "2026-06-01T11:55:00.000Z",
            properties: {
              $lib: "posthog-node",
              $host: "workbot.example.com",
              $ip: "198.51.100.8",
              requestId: "00000000-0000-4000-8000-000000000001",
              team: "engineering",
              priority: "high",
            },
          },
        ],
      }),
    );

    const client = await setup(
      fetchMock,
      () => new Date("2026-06-01T12:00:00.000Z"),
    );

    const result = await client.callTool({
      name: "get-events",
      arguments: {
        event: "request_submitted",
        distinct_id: "visitor-42",
        minutes: 30,
        limit: 10,
      },
    });

    expect(result.isError).not.toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [rawUrl, requestInit] = fetchMock.mock.calls[0] ?? [];
    const parsedUrl = new URL(String(rawUrl));
    expect(parsedUrl.origin).toBe("https://us.posthog.com");
    expect(parsedUrl.pathname).toBe("/api/projects/12345/events/");
    expect(parsedUrl.searchParams.get("event")).toBe("request_submitted");
    expect(parsedUrl.searchParams.get("distinct_id")).toBe("visitor-42");
    expect(parsedUrl.searchParams.get("after")).toBe(
      "2026-06-01T11:30:00.000Z",
    );
    expect(parsedUrl.searchParams.get("limit")).toBe("10");

    expect(requestInit?.method).toBe("GET");
    expect(requestInit?.headers).toEqual({
      Authorization: "Bearer phx_personal_secret_key",
      Accept: "application/json",
    });

    const payload = JSON.parse(
      getTextContent(
        result as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as {
      count: number;
      hasMore: boolean;
      events: Array<{
        id: string;
        event: string;
        distinct_id: string;
        timestamp: string;
        properties: Record<string, unknown>;
      }>;
    };

    expect(payload).toEqual({
      count: 1,
      hasMore: false,
      events: [
        {
          id: "evt-1",
          event: "request_submitted",
          distinct_id: "visitor-42",
          timestamp: "2026-06-01T11:55:00.000Z",
          properties: {
            requestId: "00000000-0000-4000-8000-000000000001",
            team: "engineering",
            priority: "high",
          },
        },
      ],
    });
  });

  test("get-events passes explicit after and before ISO timestamps without overwriting them", async () => {
    const fetchMock = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({
        next: "https://us.posthog.com/api/projects/12345/events/?cursor=abc",
        results: [],
      }),
    );

    const client = await setup(fetchMock);

    const result = await client.callTool({
      name: "get-events",
      arguments: {
        after: "2026-06-01T00:00:00.000Z",
        before: "2026-06-01T06:00:00.000Z",
      },
    });

    expect(result.isError).not.toBe(true);
    const [rawUrl] = fetchMock.mock.calls[0] ?? [];
    const parsedUrl = new URL(String(rawUrl));
    expect(parsedUrl.searchParams.get("after")).toBe(
      "2026-06-01T00:00:00.000Z",
    );
    expect(parsedUrl.searchParams.get("before")).toBe(
      "2026-06-01T06:00:00.000Z",
    );
    expect(parsedUrl.searchParams.get("limit")).toBe("20");

    const payload = JSON.parse(
      getTextContent(
        result as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as { count: number; hasMore: boolean; events: unknown[] };
    expect(payload).toEqual({ count: 0, hasMore: true, events: [] });
  });

  test("get-event-definitions returns observed event names and last_seen_at timestamps", async () => {
    const fetchMock = vi.fn<FetchFn>().mockResolvedValue(
      jsonResponse({
        results: [
          {
            id: "def-1",
            name: "request_form_viewed",
            last_seen_at: "2026-06-01T11:50:00.000Z",
          },
          {
            id: "def-2",
            name: "request_submitted",
            last_seen_at: "2026-06-01T11:55:00.000Z",
          },
        ],
      }),
    );

    const client = await setup(fetchMock);

    const result = await client.callTool({
      name: "get-event-definitions",
      arguments: { search: "request_", limit: 50 },
    });

    expect(result.isError).not.toBe(true);
    const [rawUrl, requestInit] = fetchMock.mock.calls[0] ?? [];
    const parsedUrl = new URL(String(rawUrl));
    expect(parsedUrl.pathname).toBe("/api/projects/12345/event_definitions/");
    expect(parsedUrl.searchParams.get("search")).toBe("request_");
    expect(parsedUrl.searchParams.get("limit")).toBe("50");
    expect(requestInit?.headers).toEqual({
      Authorization: "Bearer phx_personal_secret_key",
      Accept: "application/json",
    });

    const payload = JSON.parse(
      getTextContent(
        result as { content?: Array<{ type: string; text?: string }> },
      ),
    ) as {
      count: number;
      definitions: Array<{ name: string; last_seen_at: string | null }>;
    };

    expect(payload).toEqual({
      count: 2,
      definitions: [
        {
          name: "request_form_viewed",
          last_seen_at: "2026-06-01T11:50:00.000Z",
        },
        {
          name: "request_submitted",
          last_seen_at: "2026-06-01T11:55:00.000Z",
        },
      ],
    });
  });

  test("check-event-fired answers in one sentence when events fired or did not fire", async () => {
    const fetchMock = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(
        jsonResponse({
          next: null,
          results: [
            {
              id: "evt-2",
              event: "request_status_changed",
              distinct_id: "visitor-99",
              timestamp: "2026-06-01T11:58:00.000Z",
              properties: { $lib: "posthog-node", status: "done" },
            },
            {
              id: "evt-1",
              event: "request_status_changed",
              distinct_id: "visitor-99",
              timestamp: "2026-06-01T11:40:00.000Z",
              properties: { $lib: "posthog-node", status: "in_progress" },
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          next: null,
          results: [],
        }),
      );

    const client = await setup(
      fetchMock,
      () => new Date("2026-06-01T12:00:00.000Z"),
    );

    const firedResult = await client.callTool({
      name: "check-event-fired",
      arguments: {
        event: "request_status_changed",
        minutes: 30,
        distinct_id: "visitor-99",
      },
    });
    expect(firedResult.isError).not.toBe(true);
    expect(
      getTextContent(
        firedResult as { content?: Array<{ type: string; text?: string }> },
      ),
    ).toBe(
      'Yes, "request_status_changed" fired 2 times in the last 30 minutes for distinct_id "visitor-99" (latest at 2026-06-01T11:58:00.000Z).',
    );

    const [firstUrl] = fetchMock.mock.calls[0] ?? [];
    const parsedFirstUrl = new URL(String(firstUrl));
    expect(parsedFirstUrl.pathname).toBe("/api/projects/12345/events/");
    expect(parsedFirstUrl.searchParams.get("event")).toBe(
      "request_status_changed",
    );
    expect(parsedFirstUrl.searchParams.get("distinct_id")).toBe("visitor-99");
    expect(parsedFirstUrl.searchParams.get("after")).toBe(
      "2026-06-01T11:30:00.000Z",
    );

    const missingResult = await client.callTool({
      name: "check-event-fired",
      arguments: {
        event: "request_viewed",
        minutes: 15,
      },
    });
    expect(missingResult.isError).not.toBe(true);
    expect(
      getTextContent(
        missingResult as { content?: Array<{ type: string; text?: string }> },
      ),
    ).toBe('No, "request_viewed" did not fire in the last 15 minutes.');
  });

  test("returns isError when PostHog API responds with an HTTP error or network failure", async () => {
    const fetchMock = vi
      .fn<FetchFn>()
      .mockResolvedValueOnce(
        new Response("Invalid personal API key", {
          status: 401,
          statusText: "Unauthorized",
        }),
      )
      .mockRejectedValueOnce(new Error("connect ECONNREFUSED"));

    const client = await setup(fetchMock);

    const authError = await client.callTool({
      name: "get-event-definitions",
      arguments: {},
    });
    expect(authError.isError).toBe(true);
    expect(
      getTextContent(
        authError as { content?: Array<{ type: string; text?: string }> },
      ),
    ).toContain("401 Unauthorized");

    const networkError = await client.callTool({
      name: "check-event-fired",
      arguments: { event: "request_submitted" },
    });
    expect(networkError.isError).toBe(true);
    expect(
      getTextContent(
        networkError as { content?: Array<{ type: string; text?: string }> },
      ),
    ).toContain("ECONNREFUSED");
  });
});

describe("mcp/posthog.ts stdio entrypoint", () => {
  test("refuses to start without POSTHOG_PROJECT_ID and POSTHOG_PERSONAL_KEY and writes only to stderr", () => {
    const entryPath = path.resolve(process.cwd(), "mcp/posthog.ts");
    const result = spawnSync(process.execPath, ["--import", "tsx", entryPath], {
      env: {
        ...process.env,
        POSTHOG_PROJECT_ID: "",
        POSTHOG_PERSONAL_KEY: "",
      },
      encoding: "utf8",
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("POSTHOG_PROJECT_ID");
    expect(result.stderr).toContain("POSTHOG_PERSONAL_KEY");
  });
});
