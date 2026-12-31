import { parseSpecStreamLine } from "@json-render/core";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import * as chatModule from "@/lib/chat";
import { query } from "@/lib/db";
import { createRequest } from "@/lib/requests";

import { maxDuration, POST } from "./route";
import { GenerateErrorResponseSchema } from "./types";

const GENERATE_URL = "http://localhost/api/generate";

function buildPostRequest(body: string, signal?: AbortSignal): Request {
  return new Request(GENERATE_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    signal,
  });
}

function makeFinishChunk(unified: "stop" | "length" | "error" = "stop") {
  return {
    type: "finish" as const,
    finishReason: { unified, raw: unified },
    usage: {
      inputTokens: { total: 30, noCache: 30, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 20, text: 20, reasoning: 0 },
    },
  };
}

function extractSystemText(call: {
  prompt: Array<{ role: string; content: unknown }>;
}): string {
  return call.prompt
    .filter((message) => message.role === "system")
    .map((message) =>
      typeof message.content === "string"
        ? message.content
        : JSON.stringify(message.content),
    )
    .join("\n");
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

  test("POST streams a 2-patch JSONL response and includes live summary and catalog rules in instructions", async () => {
    const seeded = await createRequest({
      title: "Audit Q4 cloud spend",
      details: "Review engineering cloud compute invoices for Q4 variance.",
      team: "finance",
      priority: "high",
    });

    const patch1 = JSON.stringify({
      op: "add",
      path: "/root",
      value: "page",
    });
    const patch2 = JSON.stringify({
      op: "add",
      path: "/elements/page",
      value: {
        type: "Page",
        props: { title: "WorkBot Ops", subtitle: null },
        children: [],
      },
    });

    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: `${patch1}\n` },
            { type: "text-delta", id: "t1", delta: `${patch2}\n` },
            { type: "text-end", id: "t1" },
            makeFinishChunk("stop"),
          ],
        }),
      }),
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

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
    const lines = text.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(parseSpecStreamLine(lines[0])).toEqual(JSON.parse(patch1));
    expect(parseSpecStreamLine(lines[1])).toEqual(JSON.parse(patch2));

    expect(mockModel.doStreamCalls).toHaveLength(1);
    const call = mockModel.doStreamCalls[0];
    expect(call.maxOutputTokens).toBe(8192);
    expect(call.abortSignal).toBeDefined();

    const systemText = extractSystemText(call);
    expect(systemText).toContain("Page");
    expect(systemText).toContain("BarChart");
    expect(systemText).toContain("submit_request");
    expect(systemText).toContain(seeded.title);
    expect(systemText).toContain('"total":1');
    expect(systemText).toContain(
      "Use these numbers as they are and never invent figures.",
    );
    expect(systemText).toMatch(/code fences/i);
    expect(systemText).not.toContain("CURRENT SPEC");
    expect(errorSpy).not.toHaveBeenCalled();
  });

  test("POST includes currentSpec in instructions only when non-empty (edit mode)", async () => {
    const existingSpec = {
      root: "page",
      elements: {
        page: {
          type: "Page",
          props: { title: "Existing Dashboard", subtitle: null },
          children: [],
        },
      },
      state: { filter: "open" },
    };

    const editPatch = JSON.stringify({
      op: "replace",
      path: "/elements/page/props/title",
      value: "Updated Dashboard",
    });

    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: `${editPatch}\n` },
            { type: "text-end", id: "t1" },
            makeFinishChunk("stop"),
          ],
        }),
      }),
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          prompt: "Rename the dashboard title to Updated Dashboard",
          currentSpec: existingSpec,
        }),
      ),
    );

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(parseSpecStreamLine(text.trim())).toEqual(JSON.parse(editPatch));

    const systemText = extractSystemText(mockModel.doStreamCalls[0]);
    expect(systemText).toContain("CURRENT SPEC");
    expect(systemText).toContain("Existing Dashboard");
    expect(systemText).toContain('"filter":"open"');
    expect(errorSpy).not.toHaveBeenCalled();
  });

  test("POST falls back to validated context.previousSpec and ignores malformed context.previousSpec", async () => {
    const patch = JSON.stringify({
      op: "replace",
      path: "/elements/page/props/title",
      value: "Patched",
    });

    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: `${patch}\n` },
            { type: "text-end", id: "t1" },
            makeFinishChunk("stop"),
          ],
        }),
      }),
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);

    const validResponse = await POST(
      buildPostRequest(
        JSON.stringify({
          prompt: "Update heading",
          currentSpec: { root: "", elements: {} },
          context: {
            previousSpec: {
              root: "page",
              elements: {
                page: {
                  type: "Page",
                  props: { title: "From Context", subtitle: null },
                  children: [],
                },
              },
            },
          },
        }),
      ),
    );
    expect(validResponse.status).toBe(200);
    await validResponse.text();
    expect(extractSystemText(mockModel.doStreamCalls[0])).toContain(
      "From Context",
    );

    const malformedResponse = await POST(
      buildPostRequest(
        JSON.stringify({
          prompt: "Fresh view",
          currentSpec: { root: "", elements: {} },
          context: {
            previousSpec: {
              root: "page",
              elements: { page: { bad: true } },
            },
          },
        }),
      ),
    );
    expect(malformedResponse.status).toBe(200);
    await malformedResponse.text();
    expect(extractSystemText(mockModel.doStreamCalls[1])).not.toContain(
      "CURRENT SPEC",
    );

    const oversizedElements: Record<
      string,
      { type: string; props: Record<string, unknown>; children: string[] }
    > = {};
    for (let i = 0; i < 251; i += 1) {
      oversizedElements[`n${i}`] = { type: "Text", props: {}, children: [] };
    }
    const oversizedResponse = await POST(
      buildPostRequest(
        JSON.stringify({
          prompt: "Fresh view after oversized context",
          currentSpec: { root: "", elements: {} },
          context: {
            previousSpec: {
              root: "n0",
              elements: oversizedElements,
            },
          },
        }),
      ),
    );
    expect(oversizedResponse.status).toBe(200);
    await oversizedResponse.text();
    expect(extractSystemText(mockModel.doStreamCalls[2])).not.toContain(
      "CURRENT SPEC",
    );
  });

  test("POST strips accidental Markdown code fences and stray prose across streamed chunks", async () => {
    const patch1 = JSON.stringify({
      op: "add",
      path: "/root",
      value: "page",
    });
    const patch2 = JSON.stringify({
      op: "add",
      path: "/elements/page",
      value: {
        type: "Page",
        props: { title: "Clean Output", subtitle: null },
        children: [],
      },
    });

    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "```json\n" },
            { type: "text-delta", id: "t1", delta: patch1.slice(0, 15) },
            { type: "text-delta", id: "t1", delta: `${patch1.slice(15)}\n` },
            { type: "text-delta", id: "t1", delta: "Here is the element:\n" },
            { type: "text-delta", id: "t1", delta: `${patch2}\n` },
            { type: "text-delta", id: "t1", delta: "```" },
            { type: "text-end", id: "t1" },
            makeFinishChunk("stop"),
          ],
        }),
      }),
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);

    const response = await POST(
      buildPostRequest(JSON.stringify({ prompt: "Show clean output" })),
    );

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain("```");
    expect(text).not.toContain("Here is the element");

    const lines = text.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(parseSpecStreamLine(lines[0])).toEqual(JSON.parse(patch1));
    expect(parseSpecStreamLine(lines[1])).toEqual(JSON.parse(patch2));
  });

  test("POST logs structured diagnostics when upstream emits an error frame", async () => {
    const mockModel = new MockLanguageModelV4({
      provider: "anthropic.messages",
      modelId: "claude-haiku-5-5",
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "error", error: new Error("upstream rate limited") },
          ],
        }),
      }),
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(
      buildPostRequest(JSON.stringify({ prompt: "Render dashboard" })),
    );

    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toBe("");

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [label, diagnostics] = errorSpy.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(label).toContain("/api/generate");
    expect(diagnostics).toEqual(
      expect.objectContaining({
        provider: "anthropic.messages",
        model: "claude-haiku-5-5",
        patchCount: 0,
        droppedLineCount: 0,
        hasRoot: false,
        abortedByClient: false,
        timedOut: false,
        finishReason: "error",
        upstreamError: "upstream rate limited",
      }),
    );
    expect(typeof diagnostics.durationMs).toBe("number");
  });

  test("POST logs structured diagnostics when stream finishes with zero valid patches", async () => {
    const mockModel = new MockLanguageModelV4({
      provider: "openai.responses",
      modelId: "gpt-5.4-mini",
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            {
              type: "text-delta",
              id: "t1",
              delta: "```json\nnot valid json\n```\n",
            },
            { type: "text-end", id: "t1" },
            makeFinishChunk("stop"),
          ],
        }),
      }),
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(
      buildPostRequest(JSON.stringify({ prompt: "Render dashboard" })),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [, diagnostics] = errorSpy.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(diagnostics).toEqual(
      expect.objectContaining({
        provider: "openai.responses",
        model: "gpt-5.4-mini",
        patchCount: 0,
        droppedLineCount: 3,
        hasRoot: false,
        abortedByClient: false,
        timedOut: false,
        finishReason: "stop",
        upstreamError: null,
      }),
    );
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

  test("POST returns 400 with validated error payload for invalid prompts, specs, or non-object bodies", async () => {
    const invalidPayloads: unknown[] = [
      {},
      { prompt: "" },
      { prompt: "   " },
      { prompt: "x".repeat(4001) },
      { prompt: "Valid prompt", currentSpec: "not-a-spec" },
      { prompt: "Valid prompt", currentSpec: { root: 42, elements: {} } },
      null,
      [],
      "hello",
      123,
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
