import { beforeEach, describe, expect, test, vi } from "vitest";

const { ioMock, cookiesMock } = vi.hoisted(() => ({
  ioMock: vi.fn(async () => {}),
  cookiesMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  io: ioMock,
}));

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

import { VISITOR_COOKIE_NAME, visitorId } from "./visitor";

function mockCookieStore(value: string | undefined) {
  cookiesMock.mockResolvedValue({
    get: (name: string) =>
      name === VISITOR_COOKIE_NAME && value !== undefined
        ? { name: VISITOR_COOKIE_NAME, value }
        : undefined,
  });
}

describe("visitorId", () => {
  beforeEach(() => {
    ioMock.mockReset();
    ioMock.mockResolvedValue(undefined);
    cookiesMock.mockReset();
  });

  test("awaits io() before reading the visitor cookie via next/headers", async () => {
    const order: string[] = [];

    ioMock.mockImplementationOnce(async () => {
      order.push("io");
    });
    cookiesMock.mockImplementationOnce(async () => {
      order.push("cookies");
      return {
        get: (name: string) =>
          name === VISITOR_COOKIE_NAME
            ? {
                name: VISITOR_COOKIE_NAME,
                value: "  11111111-1111-4111-8111-111111111111  ",
              }
            : undefined,
      };
    });

    const id = await visitorId();

    expect(id).toBe("11111111-1111-4111-8111-111111111111");
    expect(order).toEqual(["io", "cookies"]);
  });

  test("returns undefined when cookie is absent or blank", async () => {
    mockCookieStore(undefined);
    expect(await visitorId()).toBeUndefined();

    mockCookieStore("   \t ");
    expect(await visitorId()).toBeUndefined();
  });

  test("accepts ids up to 128 chars and rejects ids over 128 chars", async () => {
    const maxLenId = "a".repeat(128);
    mockCookieStore(maxLenId);
    expect(await visitorId()).toBe(maxLenId);

    mockCookieStore("a".repeat(129));
    expect(await visitorId()).toBeUndefined();
  });

  test("rejects ids containing ASCII control characters", async () => {
    const adversarialValues = [
      "visitor\u0000id",
      "visitor\nid",
      "visitor\rid",
      "visitor\tid",
      "visitor\u001fid",
      "visitor\u007fid",
    ];

    for (const value of adversarialValues) {
      mockCookieStore(value);
      expect(await visitorId()).toBeUndefined();
    }
  });

  test("falls back to request Cookie header when cookies() throws outside a request scope", async () => {
    cookiesMock.mockRejectedValue(
      new Error(
        "`cookies` was called outside a request scope. Read more: https://nextjs.org/docs/messages/next-dynamic-api-wrong-context",
      ),
    );

    const request = new Request("http://localhost:3000/api/chat", {
      headers: {
        cookie: `theme=dark; ${VISITOR_COOKIE_NAME}=%2022222222-2222-4222-8222-222222222222%20; other=1`,
      },
    });

    expect(await visitorId(request)).toBe(
      "22222222-2222-4222-8222-222222222222",
    );
  });

  test("returns undefined outside a request scope when no request or no matching cookie is provided", async () => {
    cookiesMock.mockRejectedValue(
      new Error("`cookies` was called outside a request scope."),
    );

    expect(await visitorId()).toBeUndefined();

    const noCookieRequest = new Request("http://localhost:3000/api/chat");
    expect(await visitorId(noCookieRequest)).toBeUndefined();

    const otherCookieRequest = new Request("http://localhost:3000/api/chat", {
      headers: {
        cookie: "theme=dark; wb_visitor_id_extra=wrong",
      },
    });
    expect(await visitorId(otherCookieRequest)).toBeUndefined();
  });

  test("applies the identical sanitizer to request Cookie header fallback values", async () => {
    cookiesMock.mockRejectedValue(
      new Error("`cookies` was called outside a request scope."),
    );

    const overLongRequest = new Request("http://localhost:3000/api/chat", {
      headers: {
        cookie: `${VISITOR_COOKIE_NAME}=${"x".repeat(129)}`,
      },
    });
    expect(await visitorId(overLongRequest)).toBeUndefined();

    const controlCharRequest = new Request("http://localhost:3000/api/chat", {
      headers: {
        cookie: `${VISITOR_COOKIE_NAME}=bad%0Avalue`,
      },
    });
    expect(await visitorId(controlCharRequest)).toBeUndefined();

    const malformedEncodingRequest = new Request(
      "http://localhost:3000/api/chat",
      {
        headers: {
          cookie: `${VISITOR_COOKIE_NAME}=raw%ZZvalue`,
        },
      },
    );
    expect(await visitorId(malformedEncodingRequest)).toBe("raw%ZZvalue");
  });

  test("rethrows non-request-scope errors from cookies() without falling back", async () => {
    const prerenderError = new Error(
      "Route used `cookies()` during prerendering.",
    );
    cookiesMock.mockRejectedValue(prerenderError);

    const request = new Request("http://localhost:3000/api/chat", {
      headers: {
        cookie: `${VISITOR_COOKIE_NAME}=33333333-3333-4333-8333-333333333333`,
      },
    });

    await expect(visitorId(request)).rejects.toBe(prerenderError);
  });
});
