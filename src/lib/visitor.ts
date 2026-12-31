import { io } from "next/cache";
import { cookies } from "next/headers";

export const VISITOR_COOKIE_NAME = "wb_visitor_id";

const MAX_VISITOR_ID_LENGTH = 128;

function sanitizeVisitorId(raw: string | undefined): string | undefined {
  if (raw === undefined) {
    return undefined;
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_VISITOR_ID_LENGTH) {
    return undefined;
  }

  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return undefined;
    }
  }

  return trimmed;
}

function decodeCookieValue(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function readVisitorCookieFromHeader(
  header: string | null | undefined,
): string | undefined {
  if (!header) {
    return undefined;
  }

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const name = part.slice(0, separator).trim();
    if (name !== VISITOR_COOKIE_NAME) {
      continue;
    }

    const value = decodeCookieValue(part.slice(separator + 1).trim());
    return sanitizeVisitorId(value);
  }

  return undefined;
}

function isOutsideRequestScopeError(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes("outside a request scope")
  );
}

export async function visitorId(
  request?: Request,
): Promise<string | undefined> {
  await io();

  try {
    const cookieStore = await cookies();
    return sanitizeVisitorId(cookieStore.get(VISITOR_COOKIE_NAME)?.value);
  } catch (error) {
    if (!isOutsideRequestScopeError(error)) {
      throw error;
    }

    if (!request) {
      return undefined;
    }

    return readVisitorCookieFromHeader(request.headers.get("cookie"));
  }
}
