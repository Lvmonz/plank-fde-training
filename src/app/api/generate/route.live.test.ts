import { parseSpecStreamLine } from "@json-render/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import { createRequest } from "@/lib/requests";

import { POST } from "./route";

describe("/api/generate route handler (live)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("streams valid JSONL UI patches grounded in live database requests on the small model", async () => {
    vi.stubEnv("DATABASE_URL", "memory://");
    vi.stubEnv("CHAT_PROVIDER", "anthropic");
    vi.stubEnv("CHAT_MODEL", "claude-haiku-5-5");

    await query("DELETE FROM requests");

    const uniqueTitle = `Live GenUI Sentinel ${Date.now()}`;
    await createRequest({
      title: uniqueTitle,
      details:
        "Verify that the live generative UI patch stream renders real database records.",
      team: "engineering",
      priority: "high",
    });

    const response = await POST(
      new Request("http://localhost/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt:
            "Build an operations dashboard showing request totals, a BarChart by team, and a Table listing the latest work requests including their exact titles.",
          currentSpec: { root: "", elements: {} },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");

    const rawBody = await response.text();
    const lines = rawBody
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    expect(lines.length).toBeGreaterThan(0);

    const patches = lines
      .map((line) => parseSpecStreamLine(line))
      .filter((patch) => patch !== null);

    expect(patches.some((patch) => patch.path === "/root")).toBe(true);
    expect(rawBody).toMatch(
      /"type"\s*:\s*"(?:BarChart|LineChart|PieChart|Table)"/,
    );
    expect(rawBody).toContain(uniqueTitle);
  });
});
