import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { VISITOR_COOKIE_NAME } from "@/lib/visitor";

import { config, proxy } from "./proxy";

describe("proxy", () => {
  test("sets an httpOnly UUID visitor cookie when missing and forwards it upstream", () => {
    const request = new NextRequest("http://localhost:3000/requests/new", {
      headers: {
        cookie: "theme=dark",
      },
    });

    const response = proxy(request);
    const cookie = response.cookies.get(VISITOR_COOKIE_NAME);

    expect(cookie).toBeDefined();
    expect(z.uuid().safeParse(cookie?.value).success).toBe(true);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
    expect(cookie?.path).toBe("/");
    expect(cookie?.secure).toBe(false);

    const forwardedCookie = response.headers.get("x-middleware-request-cookie");
    expect(forwardedCookie).toContain("theme=dark");
    expect(forwardedCookie).toContain(
      `${VISITOR_COOKIE_NAME}=${cookie?.value}`,
    );
  });

  test("marks cookie secure over HTTPS or x-forwarded-proto=https", () => {
    const httpsRequest = new NextRequest(
      "https://workbot.example.com/requests",
    );
    const httpsResponse = proxy(httpsRequest);
    expect(httpsResponse.cookies.get(VISITOR_COOKIE_NAME)?.secure).toBe(true);

    const proxiedRequest = new NextRequest("http://internal/requests", {
      headers: {
        "x-forwarded-proto": "https, http",
      },
    });
    const proxiedResponse = proxy(proxiedRequest);
    expect(proxiedResponse.cookies.get(VISITOR_COOKIE_NAME)?.secure).toBe(true);
  });

  test("preserves existing visitor cookie without issuing a new Set-Cookie header", () => {
    const existingId = "11111111-1111-4111-8111-111111111111";
    const request = new NextRequest("http://localhost:3000/requests", {
      headers: {
        cookie: `${VISITOR_COOKIE_NAME}=${existingId}`,
      },
    });

    const response = proxy(request);

    expect(response.cookies.get(VISITOR_COOKIE_NAME)).toBeUndefined();
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("matches application pages and skips /api, /_next, and static metadata routes", () => {
    const shouldMatch = [
      "/",
      "/requests",
      "/requests/new",
      "/requests/11111111-1111-4111-8111-111111111111",
      "/policies",
      "/admin",
    ];
    const shouldSkip = [
      "/api/health",
      "/api/requests",
      "/_next/static/chunks/app.js",
      "/_next/image?url=%2Flogo.png",
      "/favicon.ico",
      "/robots.txt",
      "/sitemap.xml",
      "/icon.svg",
    ];

    for (const url of shouldMatch) {
      expect(
        unstable_doesMiddlewareMatch({ config, url }),
        `expected matcher to include ${url}`,
      ).toBe(true);
    }

    for (const url of shouldSkip) {
      expect(
        unstable_doesMiddlewareMatch({ config, url }),
        `expected matcher to skip ${url}`,
      ).toBe(false);
    }
  });
});
