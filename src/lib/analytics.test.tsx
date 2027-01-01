import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const { cookiesMock, afterMock } = vi.hoisted(() => ({
  cookiesMock: vi.fn(),
  afterMock: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

vi.mock("next/server", () => ({
  after: afterMock,
}));

import { VISITOR_COOKIE_NAME } from "@/lib/visitor";

import { Track, track } from "./analytics";

describe("analytics", () => {
  const originalPosthogKey = process.env.POSTHOG_KEY;
  const originalPosthogHost = process.env.POSTHOG_HOST;
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    cookiesMock.mockReset();
    afterMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    process.env.POSTHOG_KEY = "";
    delete process.env.POSTHOG_HOST;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalPosthogKey === undefined) {
      delete process.env.POSTHOG_KEY;
    } else {
      process.env.POSTHOG_KEY = originalPosthogKey;
    }

    if (originalPosthogHost === undefined) {
      delete process.env.POSTHOG_HOST;
    } else {
      process.env.POSTHOG_HOST = originalPosthogHost;
    }
  });

  test("skips cookies, after, and fetch when POSTHOG_KEY is unset", async () => {
    await track("request_form_viewed");

    expect(cookiesMock).not.toHaveBeenCalled();
    expect(afterMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("reads cookies before scheduling after() and posts event payload to PostHog", async () => {
    process.env.POSTHOG_KEY = "phc_test_key";
    process.env.POSTHOG_HOST = "https://eu.i.posthog.com/";

    const callOrder: string[] = [];
    const scheduledCallbacks: Array<() => Promise<void> | void> = [];

    cookiesMock.mockImplementation(async () => {
      callOrder.push("cookies");
      return {
        get: (name: string) =>
          name === VISITOR_COOKIE_NAME
            ? {
                name: VISITOR_COOKIE_NAME,
                value: "22222222-2222-4222-8222-222222222222",
              }
            : undefined,
      };
    });

    afterMock.mockImplementation((callback: () => Promise<void> | void) => {
      callOrder.push("after");
      scheduledCallbacks.push(callback);
    });

    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await track("request_submitted", {
      requestId: "33333333-3333-4333-8333-333333333333",
      team: "engineering",
      priority: "high",
    });

    expect(callOrder).toEqual(["cookies", "after"]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(scheduledCallbacks).toHaveLength(1);

    await scheduledCallbacks[0]?.();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://eu.i.posthog.com/i/v0/e/");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });

    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      api_key: "phc_test_key",
      event: "request_submitted",
      distinct_id: "22222222-2222-4222-8222-222222222222",
      properties: {
        requestId: "33333333-3333-4333-8333-333333333333",
        team: "engineering",
        priority: "high",
      },
    });
    expect(typeof body.timestamp).toBe("string");
  });

  test("falls back to anonymous distinct_id when visitor cookie is absent and swallows fetch errors", async () => {
    process.env.POSTHOG_KEY = "phc_test_key";

    const scheduledCallbacks: Array<() => Promise<void> | void> = [];
    cookiesMock.mockResolvedValue({
      get: () => undefined,
    });
    afterMock.mockImplementation((callback: () => Promise<void> | void) => {
      scheduledCallbacks.push(callback);
    });
    fetchMock.mockRejectedValue(new Error("network down"));

    await track("request_form_viewed");
    expect(scheduledCallbacks).toHaveLength(1);

    await expect(scheduledCallbacks[0]?.()).resolves.toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe("https://us.i.posthog.com/i/v0/e/");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body.distinct_id).toBe("anonymous");
  });

  test("Track server component forwards event and properties to track() and returns null", async () => {
    process.env.POSTHOG_KEY = "phc_test_key";

    const scheduledCallbacks: Array<() => Promise<void> | void> = [];
    cookiesMock.mockResolvedValue({
      get: (name: string) =>
        name === VISITOR_COOKIE_NAME
          ? { name, value: "44444444-4444-4444-8444-444444444444" }
          : undefined,
    });
    afterMock.mockImplementation((callback: () => Promise<void> | void) => {
      scheduledCallbacks.push(callback);
    });
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    const rendered = await Track({
      event: "request_form_viewed",
      properties: { source: "new_page" },
    });

    expect(rendered).toBeNull();
    expect(scheduledCallbacks).toHaveLength(1);

    await scheduledCallbacks[0]?.();
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      event: "request_form_viewed",
      distinct_id: "44444444-4444-4444-8444-444444444444",
      properties: { source: "new_page" },
    });
  });

  test("falls back to sending inline when after() throws outside a request scope", async () => {
    process.env.POSTHOG_KEY = "phc_test_key";

    cookiesMock.mockRejectedValue(
      new Error("cookies was called outside a request scope"),
    );
    afterMock.mockImplementation(() => {
      throw new Error("after was called outside a request scope");
    });
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await track("request_submitted", {
      requestId: "55555555-5555-4555-8555-555555555555",
      team: "operations",
      priority: "high",
      channel: "api",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      event: "request_submitted",
      distinct_id: "anonymous",
      properties: {
        requestId: "55555555-5555-4555-8555-555555555555",
        team: "operations",
        priority: "high",
        channel: "api",
      },
    });
  });
});
