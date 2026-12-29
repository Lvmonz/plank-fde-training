import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { afterEach, describe, expect, test, vi } from "vitest";

import * as chatModule from "@/lib/chat";

import { maxDuration, POST } from "./route";
import { ChatErrorResponseSchema } from "./types";

const CHAT_URL = "http://localhost/api/chat";

function buildPostRequest(body: string): Request {
  return new Request(CHAT_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

function parseSseEvents(rawBody: string): Array<Record<string, unknown>> {
  const events: Array<Record<string, unknown>> = [];

  for (const line of rawBody.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) {
      continue;
    }
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") {
      continue;
    }
    events.push(JSON.parse(payload) as Record<string, unknown>);
  }

  return events;
}

describe("/api/chat route handler", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("exports maxDuration of 60 seconds", () => {
    expect(maxDuration).toBe(60);
  });

  test("POST streams a two-step tool call and final text response as UI message SSE events", async () => {
    let step = 0;
    const mockModel = new MockLanguageModelV4({
      doStream: async () => {
        step += 1;
        if (step === 1) {
          return {
            stream: simulateReadableStream({
              chunks: [
                {
                  type: "tool-call",
                  toolCallId: "call_calc_1",
                  toolName: "calculator",
                  input: JSON.stringify({ expression: "1234 * 5678" }),
                },
                {
                  type: "finish",
                  finishReason: { unified: "tool-calls", raw: "tool_use" },
                  usage: {
                    inputTokens: {
                      total: 25,
                      noCache: 25,
                      cacheRead: 0,
                      cacheWrite: 0,
                    },
                    outputTokens: { total: 12, text: 12, reasoning: 0 },
                  },
                },
              ],
            }),
          };
        }

        return {
          stream: simulateReadableStream({
            chunks: [
              { type: "text-start", id: "text_1" },
              {
                type: "text-delta",
                id: "text_1",
                delta: "1234 * 5678 equals ",
              },
              { type: "text-delta", id: "text_1", delta: "7006652." },
              { type: "text-end", id: "text_1" },
              {
                type: "finish",
                finishReason: { unified: "stop", raw: "end_turn" },
                usage: {
                  inputTokens: {
                    total: 40,
                    noCache: 40,
                    cacheRead: 0,
                    cacheWrite: 0,
                  },
                  outputTokens: { total: 10, text: 10, reasoning: 0 },
                },
              },
            ],
          }),
        };
      },
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          id: "conv-123",
          messages: [
            {
              id: "msg-1",
              role: "user",
              parts: [{ type: "text", text: "What is 1234 * 5678?" }],
            },
          ],
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("x-vercel-ai-ui-message-stream")).toBe("v1");

    const rawBody = await response.text();
    const events = parseSseEvents(rawBody);

    expect(mockModel.doStreamCalls).toHaveLength(2);
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "start" }),
        expect.objectContaining({
          type: "tool-input-available",
          toolCallId: "call_calc_1",
          toolName: "calculator",
          input: { expression: "1234 * 5678" },
        }),
        expect.objectContaining({
          type: "tool-output-available",
          toolCallId: "call_calc_1",
          output: "7006652",
        }),
        expect.objectContaining({
          type: "text-delta",
          delta: "1234 * 5678 equals ",
        }),
        expect.objectContaining({
          type: "text-delta",
          delta: "7006652.",
        }),
        expect.objectContaining({
          type: "finish",
          finishReason: "stop",
        }),
      ]),
    );
  });

  test("POST returns 400 with validated error payload for malformed JSON", async () => {
    for (const rawBody of ["{invalid json", ""]) {
      const response = await POST(buildPostRequest(rawBody));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = ChatErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues[0].message).toContain("JSON");
    }
  });

  test("POST returns 400 with validated error payload when id is missing or blank", async () => {
    const payloads = [
      {
        messages: [
          {
            id: "msg-1",
            role: "user",
            parts: [{ type: "text", text: "Hello" }],
          },
        ],
      },
      {
        id: "   ",
        messages: [
          {
            id: "msg-1",
            role: "user",
            parts: [{ type: "text", text: "Hello" }],
          },
        ],
      },
    ];

    for (const payload of payloads) {
      const response = await POST(buildPostRequest(JSON.stringify(payload)));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = ChatErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues.some((issue) => issue.path.includes("id"))).toBe(
        true,
      );
    }
  });

  test("POST returns 400 with validated error payload when a message is missing parts", async () => {
    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          id: "conv-123",
          messages: [{ id: "msg-1", role: "user" }],
        }),
      ),
    );

    expect(response.status).toBe(400);

    const json: unknown = await response.json();
    const parsed = ChatErrorResponseSchema.parse(json);

    expect(parsed.error).toBe("Invalid request");
    expect(parsed.issues[0].path).toEqual(["messages"]);
    expect(parsed.issues[0].message).toContain("parts");
  });

  test("POST returns 400 with validated error payload for non-object JSON bodies", async () => {
    for (const payload of [null, [], "hello", 42]) {
      const response = await POST(buildPostRequest(JSON.stringify(payload)));

      expect(response.status).toBe(400);

      const json: unknown = await response.json();
      const parsed = ChatErrorResponseSchema.parse(json);

      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues.length).toBeGreaterThan(0);
    }
  });
});
