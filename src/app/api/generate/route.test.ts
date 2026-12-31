import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import * as chatModule from "@/lib/chat";
import { query } from "@/lib/db";
import { createRequest, updateRequest } from "@/lib/requests";

import { maxDuration, POST } from "./route";
import { GenerateErrorResponseSchema } from "./types";

const GENERATE_URL = "http://localhost/api/generate";

function buildPostRequest(body: string): Request {
  return new Request(GENERATE_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

function createPatchMockModel(patches: string[]): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "patch_stream" },
          ...patches.map((line) => ({
            type: "text-delta" as const,
            id: "patch_stream",
            delta: `${line}\n`,
          })),
          { type: "text-end", id: "patch_stream" },
          {
            type: "finish",
            finishReason: { unified: "stop", raw: "end_turn" },
            usage: {
              inputTokens: {
                total: 120,
                noCache: 120,
                cacheRead: 0,
                cacheWrite: 0,
              },
              outputTokens: { total: 48, text: 48, reasoning: 0 },
            },
          },
        ],
      }),
    }),
  });
}

function extractPromptText(
  call: MockLanguageModelV4["doStreamCalls"][number],
): { system: string; user: string } {
  const systemParts: string[] = [];
  const userParts: string[] = [];

  for (const message of call.prompt) {
    if (message.role === "system") {
      systemParts.push(message.content);
    } else if (message.role === "user") {
      for (const part of message.content) {
        if (part.type === "text") {
          userParts.push(part.text);
        }
      }
    }
  }

  return {
    system: systemParts.join("\n"),
    user: userParts.join("\n"),
  };
}

describe("/api/generate route handler", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("exports maxDuration of 60 seconds", () => {
    expect(maxDuration).toBe(60);
  });

  test("POST streams JSON Patches with live request summary and accepts empty first-turn currentSpec", async () => {
    const first = await createRequest({
      title: "Migrate billing webhooks",
      details: "Move Stripe billing webhook ingestion to the new queue worker.",
      team: "engineering",
      priority: "high",
    });
    await updateRequest(first.id, { status: "in_progress" });
    await createRequest({
      title: "Audit Q3 vendor invoices",
      details:
        "Review pending vendor invoices ahead of quarterly finance close.",
      team: "finance",
      priority: "low",
    });

    const patchLines = [
      JSON.stringify({ op: "add", path: "/root", value: "page" }),
      JSON.stringify({
        op: "add",
        path: "/elements/page",
        value: {
          type: "Page",
          props: { title: "Operations Dashboard", subtitle: null },
          children: [],
        },
      }),
    ];
    const mockModel = createPatchMockModel(patchLines);
    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          prompt: "Build an operations dashboard",
          currentSpec: { root: "", elements: {} },
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");

    const text = await response.text();
    const receivedLines = text
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    expect(receivedLines).toHaveLength(2);
    expect(receivedLines[0]).toEqual({
      op: "add",
      path: "/root",
      value: "page",
    });
    expect(receivedLines[1]).toMatchObject({
      op: "add",
      path: "/elements/page",
    });

    expect(mockModel.doStreamCalls).toHaveLength(1);
    const call = mockModel.doStreamCalls[0];
    expect(call.maxOutputTokens).toBe(8192);

    const { system, user } = extractPromptText(call);
    expect(system).toContain(
      "Use these numbers as they are and never invent figures.",
    );
    expect(system).toContain('"total": 2');
    expect(system).toContain('"in_progress": 1');
    expect(system).toContain('"engineering": 1');
    expect(system).toContain('"finance": 1');
    expect(system).toContain("Migrate billing webhooks");
    expect(system).toContain("Audit Q3 vendor invoices");
    expect(system).not.toContain("CURRENT ON-SCREEN SPEC");
    expect(user).toContain("Build an operations dashboard");
    expect(user).toContain("Output /root first");
  });

  test("POST includes currentSpec editing context when a non-empty spec is provided", async () => {
    const patchLines = [
      JSON.stringify({
        op: "replace",
        path: "/elements/page/props/subtitle",
        value: "Updated subtitle",
      }),
      JSON.stringify({
        op: "add",
        path: "/elements/badge-1",
        value: {
          type: "Badge",
          props: { label: "Live", tone: "success" },
          children: [],
        },
      }),
    ];
    const mockModel = createPatchMockModel(patchLines);
    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);

    const existingSpec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Existing Dashboard", subtitle: null },
          children: [],
        },
      },
      state: { activeTab: "overview" },
    };

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          prompt: "Add a live status badge",
          currentSpec: existingSpec,
        }),
      ),
    );

    expect(response.status).toBe(200);
    const text = await response.text();
    const receivedLines = text
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(receivedLines).toHaveLength(2);
    expect(receivedLines[0]).toMatchObject({
      op: "replace",
      path: "/elements/page/props/subtitle",
    });

    const { system, user } = extractPromptText(mockModel.doStreamCalls[0]);
    expect(system).toContain("CURRENT ON-SCREEN SPEC");
    expect(system).toContain("Existing Dashboard");
    expect(system).toContain('"activeTab": "overview"');
    expect(user).toContain("Add a live status badge");
    expect(user).toContain("Existing Dashboard");
  });

  test("POST returns 400 with validated error payload for malformed JSON", async () => {
    for (const rawBody of ["{invalid json", ""]) {
      const response = await POST(buildPostRequest(rawBody));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = GenerateErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues[0].message).toContain("JSON");
    }
  });

  test("POST returns 400 with validated error payload when prompt is missing, blank, or invalid", async () => {
    const invalidPayloads: unknown[] = [
      {},
      { prompt: "" },
      { prompt: "    " },
      { prompt: 123 },
      { prompt: "Show dashboard", currentSpec: "not-a-spec" },
      { prompt: "Show dashboard", currentSpec: { root: "page" } },
      null,
      [],
    ];

    for (const payload of invalidPayloads) {
      const response = await POST(buildPostRequest(JSON.stringify(payload)));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = GenerateErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues.length).toBeGreaterThan(0);
    }
  });
});
