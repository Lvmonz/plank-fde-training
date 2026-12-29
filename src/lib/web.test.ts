import { describe, expect, test, vi } from "vitest";

import {
  assertPublicUrl,
  extractTextFromHtml,
  formatSearchResults,
  isBlockedIpAddress,
  MAX_PAGE_BYTES,
  MAX_PAGE_CHARS,
  readPage,
  searchWeb,
} from "@/lib/web";

describe("web SSRF guards", () => {
  test("blocks non-http/https protocols and invalid URLs", async () => {
    await expect(assertPublicUrl("not a url")).rejects.toThrow(/invalid url/i);
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow(
      /protocol/i,
    );
    await expect(assertPublicUrl("ftp://example.com/file")).rejects.toThrow(
      /protocol/i,
    );
    await expect(assertPublicUrl("javascript:alert(1)")).rejects.toThrow(
      /protocol/i,
    );
  });

  test("blocks localhost, internal hostnames, and private/reserved IPv4 & IPv6 literals", async () => {
    const blockedUrls = [
      "http://localhost/admin",
      "http://api.localhost:8080/health",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://0.0.0.0/",
      "http://127.0.0.1/",
      "http://127.255.255.254/",
      "http://10.0.0.1/",
      "http://172.16.0.1/",
      "http://172.31.255.254/",
      "http://192.168.1.1/",
      "http://100.64.0.1/",
      "http://100.127.255.254/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]/",
      "http://[::]/",
      "http://[fc00::1]/",
      "http://[fd12:3456:789a::1]/",
      "http://[fe80::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://[::ffff:169.254.169.254]/",
      "http://2130706433/",
    ];

    for (const url of blockedUrls) {
      await expect(assertPublicUrl(url)).rejects.toThrow(/blocked/i);
    }
  });

  test("allows public IPv4 and IPv6 addresses", () => {
    expect(isBlockedIpAddress("93.184.216.34")).toBe(false);
    expect(isBlockedIpAddress("100.63.255.255")).toBe(false);
    expect(isBlockedIpAddress("100.128.0.1")).toBe(false);
    expect(isBlockedIpAddress("172.15.255.255")).toBe(false);
    expect(isBlockedIpAddress("172.32.0.1")).toBe(false);
    expect(isBlockedIpAddress("2606:4700:4700::1111")).toBe(false);
    expect(isBlockedIpAddress("::ffff:93.184.216.34")).toBe(false);
  });

  test("blocks domains that resolve to private or metadata IP addresses via DNS lookup", async () => {
    const fakeLookup = vi.fn(async () => ["93.184.216.34", "169.254.169.254"]);
    await expect(
      assertPublicUrl("https://rebind.example.com/", { lookup: fakeLookup }),
    ).rejects.toThrow(/resolved to private or reserved ip/i);
    expect(fakeLookup).toHaveBeenCalledWith("rebind.example.com");
  });
});

describe("readPage HTML extraction, redirects, and byte/char caps", () => {
  test("extracts text while stripping scripts/styles and preserving block newlines", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <title>Policy</title>
          <style>body { color: red; }</style>
          <script>window.__secret = "do not leak";</script>
        </head>
        <body>
          <h1>Refunds &amp; Credits</h1>
          <p>Agents may approve up to $200.</p>
          <noscript>Enable JS</noscript>
          <div><span>Line two</span> with <b>bold</b> text.</div>
          <ul><li>First item</li><li>Second item</li></ul>
        </body>
      </html>
    `;

    const extracted = extractTextFromHtml(html);
    expect(extracted.truncated).toBe(false);
    expect(extracted.content).not.toContain("do not leak");
    expect(extracted.content).not.toContain("color: red");
    expect(extracted.content).not.toContain("Enable JS");
    expect(extracted.content).toContain("Refunds & Credits");
    expect(extracted.content).toContain("Agents may approve up to $200.");
    expect(extracted.content).toContain("Line two with bold text.");
    expect(extracted.content).toContain("First item\nSecond item");
  });

  test("manually follows redirects and re-checks SSRF on every hop", async () => {
    const fakeFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://docs.example.com/final" },
        }),
      )
      .mockResolvedValueOnce(
        new Response("<h1>Final Page</h1><p>Hello world</p>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );

    const page = await readPage("https://example.com/start", {
      fetch: fakeFetch,
      lookup: async () => ["93.184.216.34"],
    });

    expect(page.url).toBe("https://docs.example.com/final");
    expect(page.content).toBe("Final Page\nHello world");
    expect(fakeFetch).toHaveBeenCalledTimes(2);
    expect(fakeFetch.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  test("rejects redirects that point to private or metadata addresses", async () => {
    const fakeFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "http://169.254.169.254/latest/meta-data/" },
      }),
    );

    await expect(
      readPage("https://example.com/redirect-internal", {
        fetch: fakeFetch,
        lookup: async () => ["93.184.216.34"],
      }),
    ).rejects.toThrow(/blocked/i);
    expect(fakeFetch).toHaveBeenCalledTimes(1);
  });

  test("rejects redirect loops exceeding 5 hops", async () => {
    let hop = 0;
    const fakeFetch = vi.fn<typeof globalThis.fetch>(async () => {
      hop += 1;
      return new Response(null, {
        status: 302,
        headers: { location: `https://example.com/hop-${hop}` },
      });
    });

    await expect(
      readPage("https://example.com/hop-0", {
        fetch: fakeFetch,
        lookup: async () => ["93.184.216.34"],
      }),
    ).rejects.toThrow(/too many redirects/i);
    expect(fakeFetch).toHaveBeenCalledTimes(6);
  });

  test("caps streamed response body at 512 KB and output text at 8,000 chars", async () => {
    let chunksPulled = 0;
    const chunkBytes = 64 * 1024;
    const chunkPayload = new Uint8Array(chunkBytes).fill(65); // 'A'

    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          chunksPulled += 1;
          if (chunksPulled > 20) {
            controller.close();
            return;
          }
          controller.enqueue(chunkPayload);
        },
      },
      { highWaterMark: 0 },
    );

    const fakeFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(stream, {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    );

    const page = await readPage("https://example.com/large.txt", {
      fetch: fakeFetch,
      lookup: async () => ["93.184.216.34"],
    });

    expect(page.truncated).toBe(true);
    expect(page.content.length).toBe(MAX_PAGE_CHARS);
    // 512 KB = 8 chunks of 64 KB; the 9th pull detects overflow and cancels immediately
    expect(chunksPulled).toBeLessThanOrEqual(MAX_PAGE_BYTES / chunkBytes + 1);
  });

  test("marks truncated when byte cap is hit even below the 8,000-character limit", async () => {
    const fakeFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response("x".repeat(300), {
        status: 200,
        headers: { "content-type": "text/plain" },
      }),
    );

    const page = await readPage("https://example.com/capped.txt", {
      fetch: fakeFetch,
      lookup: async () => ["93.184.216.34"],
      maxBytes: 100,
      maxChars: MAX_PAGE_CHARS,
    });

    expect(page.truncated).toBe(true);
    expect(page.content).toBe("x".repeat(100));
  });

  test("throws on HTTP error status codes", async () => {
    const fakeFetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }));

    await expect(
      readPage("https://example.com/missing", {
        fetch: fakeFetch,
        lookup: async () => ["93.184.216.34"],
      }),
    ).rejects.toThrow(/HTTP 404/);
  });
});

describe("searchWeb Brave Search client", () => {
  test("queries Brave Search API with X-Subscription-Token header and parses results", async () => {
    const fakeFetch = vi.fn<typeof globalThis.fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          web: {
            results: [
              {
                title: "Next.js Docs",
                url: "https://nextjs.org/docs",
                description: "Official Next.js documentation.",
              },
              {
                title: "Vitest Guide",
                url: "https://vitest.dev/guide/",
                description: "Fast unit test framework.",
              },
            ],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const results = await searchWeb("nextjs testing", {
      apiKey: "test-brave-key",
      fetch: fakeFetch,
      count: 3,
    });

    expect(results).toEqual([
      {
        title: "Next.js Docs",
        url: "https://nextjs.org/docs",
        snippet: "Official Next.js documentation.",
      },
      {
        title: "Vitest Guide",
        url: "https://vitest.dev/guide/",
        snippet: "Fast unit test framework.",
      },
    ]);

    expect(fakeFetch).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fakeFetch.mock.calls[0] ?? [];
    expect(String(requestUrl)).toContain(
      "https://api.search.brave.com/res/v1/web/search",
    );
    expect(String(requestUrl)).toContain("q=nextjs+testing");
    expect(String(requestUrl)).toContain("count=3");
    expect(
      (requestInit?.headers as Record<string, string>)["X-Subscription-Token"],
    ).toBe("test-brave-key");
  });

  test("formats empty results with helpful guidance", () => {
    const formatted = formatSearchResults("obscure internal query", []);
    expect(formatted).toContain("No results found");
    expect(formatted).toContain("obscure internal query");
    expect(formatted.toLowerCase()).toContain("try");
  });

  test("rejects empty queries or missing API keys", async () => {
    await expect(searchWeb("   ", { apiKey: "k" })).rejects.toThrow(/empty/i);
    await expect(searchWeb("valid query", { apiKey: "" })).rejects.toThrow(
      /BRAVE_SEARCH_KEY/i,
    );
  });
});
