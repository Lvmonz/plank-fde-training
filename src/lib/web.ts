import { lookup as dnsLookup } from "node:dns/promises";
import { isIP } from "node:net";

import { getConfig } from "@/lib/config";

export const MAX_PAGE_BYTES = 512 * 1024;
export const MAX_PAGE_CHARS = 8_000;
export const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_SEARCH_COUNT = 5;
const BRAVE_SEARCH_ENDPOINT = "https://api.search.brave.com/res/v1/web/search";

export type DnsLookupFn = (hostname: string) => Promise<readonly string[]>;

export interface ReadPageOptions {
  fetch?: typeof globalThis.fetch;
  lookup?: DnsLookupFn;
  maxBytes?: number;
  maxChars?: number;
  maxRedirects?: number;
  timeoutMs?: number;
}

export interface PageResult {
  url: string;
  content: string;
  truncated: boolean;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchWebOptions {
  apiKey?: string;
  fetch?: typeof globalThis.fetch;
  count?: number;
  timeoutMs?: number;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const BLOCK_TAGS_PATTERN =
  /<\/?(?:address|article|aside|blockquote|br|dd|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|table|tbody|td|tfoot|th|thead|tr|ul)(?:\s[^>]*)?\/?>/gi;

function stripIpv6Brackets(host: string): string {
  const withoutBrackets =
    host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  const zoneIndex = withoutBrackets.indexOf("%");
  return zoneIndex === -1
    ? withoutBrackets
    : withoutBrackets.slice(0, zoneIndex);
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return null;
    }
    const num = Number(part);
    if (num < 0 || num > 255) {
      return null;
    }
    octets.push(num);
  }

  return [octets[0], octets[1], octets[2], octets[3]];
}

function isBlockedIpv4(ip: string): boolean {
  const octets = parseIpv4Octets(ip);
  if (!octets) {
    return true;
  }

  const [a, b] = octets;

  // 0.0.0.0/8 (unspecified / current network)
  if (a === 0) {
    return true;
  }
  // 10.0.0.0/8 (RFC 1918 private)
  if (a === 10) {
    return true;
  }
  // 100.64.0.0/10 (RFC 6598 CGNAT / shared address space)
  if (a === 100 && b >= 64 && b <= 127) {
    return true;
  }
  // 127.0.0.0/8 (loopback)
  if (a === 127) {
    return true;
  }
  // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 169 && b === 254) {
    return true;
  }
  // 172.16.0.0/12 (RFC 1918 private)
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  // 192.168.0.0/16 (RFC 1918 private)
  if (a === 192 && b === 168) {
    return true;
  }

  return false;
}

function expandIpv6Groups(rawIp: string): number[] | null {
  const ip = stripIpv6Brackets(rawIp).toLowerCase();
  if (!ip) {
    return null;
  }

  let normalized = ip;
  const lastColon = normalized.lastIndexOf(":");
  if (lastColon !== -1 && normalized.slice(lastColon + 1).includes(".")) {
    const ipv4 = parseIpv4Octets(normalized.slice(lastColon + 1));
    if (!ipv4) {
      return null;
    }
    const high = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const low = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon)}:${high}:${low}`;
  }

  const doubleColonParts = normalized.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  const parseSegment = (segment: string): number[] | null => {
    if (!segment) {
      return [];
    }
    const pieces = segment.split(":");
    const values: number[] = [];
    for (const piece of pieces) {
      if (!/^[0-9a-f]{1,4}$/.test(piece)) {
        return null;
      }
      values.push(parseInt(piece, 16));
    }
    return values;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSegment(doubleColonParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseSegment(doubleColonParts[0]);
  const right = parseSegment(doubleColonParts[1]);
  if (!left || !right || left.length + right.length >= 8) {
    return null;
  }

  const missing = 8 - (left.length + right.length);
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(ip: string): boolean {
  const groups = expandIpv6Groups(ip);
  if (!groups) {
    return true;
  }

  const allZeroPrefix =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0;

  // :: (unspecified) and ::1 (loopback)
  if (allZeroPrefix && groups[5] === 0 && groups[6] === 0) {
    if (groups[7] === 0 || groups[7] === 1) {
      return true;
    }
  }

  // ::ffff:0:0/96 (IPv4-mapped IPv6)
  if (allZeroPrefix && groups[5] === 0xffff) {
    const a = (groups[6] >> 8) & 0xff;
    const b = groups[6] & 0xff;
    const c = (groups[7] >> 8) & 0xff;
    const d = groups[7] & 0xff;
    return isBlockedIpv4(`${a}.${b}.${c}.${d}`);
  }

  // fc00::/7 (unique local IPv6)
  if ((groups[0] & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 (link-local IPv6)
  if ((groups[0] & 0xffc0) === 0xfe80) {
    return true;
  }

  return false;
}

export function isBlockedIpAddress(address: string): boolean {
  const cleaned = stripIpv6Brackets(address.trim());
  const version = isIP(cleaned);
  if (version === 4) {
    return isBlockedIpv4(cleaned);
  }
  if (version === 6) {
    return isBlockedIpv6(cleaned);
  }
  return true;
}

function assertPublicHostname(hostname: string): void {
  const normalized = stripIpv6Brackets(hostname.trim())
    .toLowerCase()
    .replace(/\.+$/, "");

  if (!normalized) {
    throw new Error("URL hostname cannot be empty");
  }

  if (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized === "internal" ||
    normalized.endsWith(".internal") ||
    normalized === "0.0.0.0"
  ) {
    throw new Error(
      `Blocked host "${hostname}": private or local hosts are not allowed`,
    );
  }

  const ipVersion = isIP(normalized);
  if (ipVersion !== 0 && isBlockedIpAddress(normalized)) {
    throw new Error(
      `Blocked IP address "${hostname}": private or reserved network`,
    );
  }
}

async function defaultDnsLookup(hostname: string): Promise<readonly string[]> {
  const records = await dnsLookup(hostname, { all: true });
  return records.map((record) => record.address);
}

export async function assertPublicUrl(
  rawUrl: string,
  options?: { lookup?: DnsLookupFn; verifyDns?: boolean },
): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}"`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported URL protocol "${parsed.protocol}": only http: and https: are allowed`,
    );
  }

  assertPublicHostname(parsed.hostname);

  const cleanedHost = stripIpv6Brackets(parsed.hostname);
  const shouldVerifyDns =
    isIP(cleanedHost) === 0 &&
    (options?.lookup !== undefined || options?.verifyDns === true);

  if (shouldVerifyDns) {
    const resolver = options?.lookup ?? defaultDnsLookup;
    const addresses = await resolver(cleanedHost);
    if (addresses.length === 0) {
      throw new Error(`DNS lookup returned no addresses for "${cleanedHost}"`);
    }
    for (const address of addresses) {
      if (isBlockedIpAddress(address)) {
        throw new Error(
          `Blocked host "${cleanedHost}": resolved to private or reserved IP "${address}"`,
        );
      }
    }
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      switch (lower) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        case "nbsp":
          return " ";
        default: {
          const codePoint = lower.startsWith("#x")
            ? parseInt(lower.slice(2), 16)
            : parseInt(lower.slice(1), 10);
          if (
            !Number.isFinite(codePoint) ||
            codePoint <= 0 ||
            codePoint > 0x10ffff
          ) {
            return match;
          }
          try {
            return String.fromCodePoint(codePoint);
          } catch {
            return match;
          }
        }
      }
    },
  );
}

export function extractTextFromHtml(
  html: string,
  maxChars: number = MAX_PAGE_CHARS,
): { content: string; truncated: boolean } {
  const withoutIgnoredBlocks = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "\n")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "\n")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, "\n");

  const withBlockNewlines = withoutIgnoredBlocks.replace(
    BLOCK_TAGS_PATTERN,
    "\n",
  );
  const withoutTags = withBlockNewlines.replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(withoutTags);

  const normalized = decoded
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");

  if (normalized.length > maxChars) {
    return {
      content: normalized.slice(0, maxChars),
      truncated: true,
    };
  }

  return {
    content: normalized,
    truncated: false,
  };
}

async function readBodyCapped(
  response: Response,
  maxBytes: number,
): Promise<{ text: string; truncatedByBytes: boolean }> {
  if (!response.body) {
    const raw = await response.text();
    const encoded = new TextEncoder().encode(raw);
    if (encoded.byteLength > maxBytes) {
      return {
        text: new TextDecoder("utf-8", { fatal: false }).decode(
          encoded.subarray(0, maxBytes),
        ),
        truncatedByBytes: true,
      };
    }
    return { text: raw, truncatedByBytes: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let truncatedByBytes = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value || value.byteLength === 0) {
        continue;
      }

      const remaining = maxBytes - totalBytes;
      if (value.byteLength >= remaining) {
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          totalBytes += remaining;
        }
        if (value.byteLength > remaining) {
          truncatedByBytes = true;
          await reader.cancel();
          break;
        }
        const nextCheck = await reader.read();
        if (
          !nextCheck.done &&
          nextCheck.value &&
          nextCheck.value.byteLength > 0
        ) {
          truncatedByBytes = true;
          await reader.cancel();
        }
        break;
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return {
    text: new TextDecoder("utf-8", { fatal: false }).decode(combined),
    truncatedByBytes,
  };
}

export async function readPage(
  rawUrl: string,
  options?: ReadPageOptions,
): Promise<PageResult> {
  const fetchImpl = options?.fetch ?? globalThis.fetch;
  const maxBytes = options?.maxBytes ?? MAX_PAGE_BYTES;
  const maxChars = options?.maxChars ?? MAX_PAGE_CHARS;
  const maxRedirects = options?.maxRedirects ?? MAX_REDIRECTS;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const verifyDns =
    options?.lookup !== undefined || options?.fetch === undefined;

  let currentUrl = await assertPublicUrl(rawUrl, {
    lookup: options?.lookup,
    verifyDns,
  });

  let redirects = 0;
  let response: Response;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      response = await fetchImpl(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "WorkBot/1.0",
          Accept:
            "text/html, text/plain, application/xhtml+xml;q=0.9, */*;q=0.1",
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(
          `Redirect response (${response.status}) missing Location header`,
        );
      }
      redirects += 1;
      if (redirects > maxRedirects) {
        throw new Error(
          `Too many redirects (exceeded maximum of ${maxRedirects})`,
        );
      }

      const nextRawUrl = new URL(location, currentUrl).toString();
      currentUrl = await assertPublicUrl(nextRawUrl, {
        lookup: options?.lookup,
        verifyDns,
      });
      continue;
    }

    break;
  }

  if (!response.ok) {
    throw new Error(
      `Failed to fetch ${currentUrl.toString()}: HTTP ${response.status}`,
    );
  }

  const { text, truncatedByBytes } = await readBodyCapped(response, maxBytes);
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  const isHtml =
    contentType.includes("text/html") ||
    contentType.includes("application/xhtml+xml") ||
    (contentType === "" &&
      /<\s*(?:!doctype|html|body|head|p|div)\b/i.test(text));

  if (isHtml) {
    const extracted = extractTextFromHtml(text, maxChars);
    return {
      url: currentUrl.toString(),
      content: extracted.content,
      truncated: truncatedByBytes || extracted.truncated,
    };
  }

  const normalized = text.replace(/\r\n?/g, "\n").trim();
  const truncatedByChars = normalized.length > maxChars;
  return {
    url: currentUrl.toString(),
    content: truncatedByChars ? normalized.slice(0, maxChars) : normalized,
    truncated: truncatedByBytes || truncatedByChars,
  };
}

interface BraveWebResult {
  title?: unknown;
  url?: unknown;
  description?: unknown;
}

interface BraveSearchResponse {
  web?: {
    results?: BraveWebResult[];
  };
}

export async function searchWeb(
  rawQuery: string,
  options?: SearchWebOptions,
): Promise<SearchResult[]> {
  const queryText = rawQuery.trim();
  if (!queryText) {
    throw new Error("Search query cannot be empty");
  }

  const apiKey = (options?.apiKey ?? getConfig().braveSearchKey).trim();
  if (!apiKey) {
    throw new Error("BRAVE_SEARCH_KEY is required for web search");
  }

  const fetchImpl = options?.fetch ?? globalThis.fetch;
  const count = options?.count ?? DEFAULT_SEARCH_COUNT;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const url = new URL(BRAVE_SEARCH_ENDPOINT);
  url.searchParams.set("q", queryText);
  url.searchParams.set("count", String(count));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "GET",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey,
      },
    });
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`Brave Search request failed: HTTP ${response.status}`);
  }

  const payload = (await response.json()) as BraveSearchResponse;
  const items = payload.web?.results ?? [];

  const results: SearchResult[] = [];
  for (const item of items) {
    if (typeof item.title !== "string" || typeof item.url !== "string") {
      continue;
    }
    const title = item.title.trim();
    const resultUrl = item.url.trim();
    const snippet =
      typeof item.description === "string" ? item.description.trim() : "";

    if (title && resultUrl) {
      results.push({ title, url: resultUrl, snippet });
    }
  }

  return results;
}

export function formatSearchResults(
  queryText: string,
  results: readonly SearchResult[],
): string {
  const cleanedQuery = queryText.trim();
  if (results.length === 0) {
    return `No results found for query "${cleanedQuery}". Try broadening or rephrasing the search.`;
  }

  return results
    .map((result, index) => {
      const lines = [`[${index + 1}] ${result.title}`, `URL: ${result.url}`];
      if (result.snippet) {
        lines.push(`Snippet: ${result.snippet}`);
      }
      return lines.join("\n");
    })
    .join("\n\n");
}
