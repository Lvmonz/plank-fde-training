import { createSpecStreamCompiler, type Spec } from "@json-render/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import { createRequest } from "@/lib/requests";

import { POST } from "./route";

const CHART_OR_TABLE_TYPES = new Set([
  "BarChart",
  "LineChart",
  "PieChart",
  "Table",
]);

describe("/api/generate route handler (live)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("streams a dashboard spec grounded in isolated memory database requests on the small model", async () => {
    vi.stubEnv("DATABASE_URL", "memory://");
    vi.stubEnv("CHAT_MODEL", "claude-haiku-5-5");

    await query("DELETE FROM requests");

    const markerTitle = "Aurora Telemetry Cluster Rollout";
    await createRequest({
      title: markerTitle,
      details:
        "Roll out regional telemetry collectors for operations visibility and alerting.",
      team: "operations",
      priority: "high",
    });

    const response = await POST(
      new Request("http://localhost/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt:
            "Build an operations dashboard summarizing current WorkBot requests with a chart and a table listing the latest requests including their exact titles.",
          currentSpec: { root: "", elements: {} },
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");

    const rawBody = await response.text();
    const compiler = createSpecStreamCompiler<Spec>();
    compiler.push(rawBody);
    const spec = compiler.getResult();

    expect(rawBody).toContain('"/root"');
    expect(typeof spec.root).toBe("string");
    expect(spec.root.length).toBeGreaterThan(0);

    const elementTypes = Object.values(spec.elements ?? {}).map(
      (element) => element.type,
    );
    expect(elementTypes.some((type) => CHART_OR_TABLE_TYPES.has(type))).toBe(
      true,
    );
    expect(rawBody).toContain(markerTitle);
  });
});
