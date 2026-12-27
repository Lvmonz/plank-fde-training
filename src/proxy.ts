import { NextResponse, type NextRequest } from "next/server";

import { VISITOR_COOKIE_NAME } from "@/lib/visitor";

const VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

export function proxy(request: NextRequest) {
  const existing = request.cookies.get(VISITOR_COOKIE_NAME)?.value?.trim();
  if (existing) {
    return NextResponse.next();
  }

  const visitorId = crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  const cookieParts = (requestHeaders.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter(
      (part) => part.length > 0 && !part.startsWith(`${VISITOR_COOKIE_NAME}=`),
    );

  cookieParts.push(`${VISITOR_COOKIE_NAME}=${visitorId}`);
  requestHeaders.set("cookie", cookieParts.join("; "));

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();

  response.cookies.set({
    name: VISITOR_COOKIE_NAME,
    value: visitorId,
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:" || forwardedProto === "https",
    path: "/",
    maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
  });

  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next|favicon\\.ico|sitemap\\.xml|robots\\.txt|icon\\.svg).*)",
  ],
};
