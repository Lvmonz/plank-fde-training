import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import * as analyticsModule from "@/lib/analytics";
import * as chatModule from "@/lib/chat";
import { query } from "@/lib/db";
import { listRequests } from "@/lib/requests";

import { maxDuration, POST } from "./route";
import {
  INTAKE_MESSAGE_MAX_LENGTH,
  IntakeErrorResponseSchema,
  IntakeResponseSchema,
} from "./types";

const INTAKE_URL = "http://localhost/api/intake";

const MOCK_USAGE = {
  inputTokens: {
    total: 35,
    noCache: 35,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: {
    total: 30,
    text: 30,
    reasoning: 0,
  },
};

function buildPostRequest(body: string, signal?: AbortSignal): Request {
  return new Request(INTAKE_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    signal,
  });
}

function createJsonMockModel(payload: unknown): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: "text", text: JSON.stringify(payload) }],
      finishReason: { unified: "stop", raw: "end_turn" },
      usage: MOCK_USAGE,
      warnings: [],
    }),
  });
}

describe("/api/intake route handler", () => {
  beforeEach(async () => {
    await query("DELETE FROM requests");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("exports maxDuration of 60 seconds", () => {
    expect(maxDuration).toBe(60);
  });

  test("POST returns 201 with schema-valid request, persists it, and tracks channel: api", async () => {
    const mockModel = createJsonMockModel({
      title: "Warehouse label printer down",
      body: "The label printer in dock B stopped printing shipping labels and orders are backing up.",
      team: "operations",
      priority: "high",
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);
    const trackSpy = vi
      .spyOn(analyticsModule, "track")
      .mockResolvedValue(undefined);

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          message:
            "Hi ops, the label printer in dock B stopped printing shipping labels and orders are backing up. Please send a replacement.",
        }),
      ),
    );

    expect(response.status).toBe(201);

    const json: unknown = await response.json();
    const parsed = IntakeResponseSchema.parse(json);

    expect(parsed.request).toMatchObject({
      title: "Warehouse label printer down",
      details:
        "The label printer in dock B stopped printing shipping labels and orders are backing up.",
      team: "operations",
      priority: "high",
      status: "open",
    });

    expect(trackSpy).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith("request_submitted", {
      requestId: parsed.request.id,
      team: "operations",
      priority: "high",
      status: "open",
      channel: "api",
    });

    const stored = await listRequests();
    expect(stored).toHaveLength(1);
    expect(stored[0].id).toBe(parsed.request.id);
  });

  test("POST returns 400 with issues for malformed JSON or empty body", async () => {
    const chatModelSpy = vi.spyOn(chatModule, "chatModel");
    const trackSpy = vi.spyOn(analyticsModule, "track");

    for (const rawBody of ["{invalid json", ""]) {
      const response = await POST(buildPostRequest(rawBody));

      expect(response.status).toBe(400);

      const parsed = IntakeErrorResponseSchema.parse(await response.json());
      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues?.[0]?.message).toContain("JSON");
    }

    expect(chatModelSpy).not.toHaveBeenCalled();
    expect(trackSpy).not.toHaveBeenCalled();
    expect(await listRequests()).toEqual([]);
  });

  test("POST returns 400 with issues when message is too short, too long, or missing", async () => {
    const chatModelSpy = vi.spyOn(chatModule, "chatModel");
    const trackSpy = vi.spyOn(analyticsModule, "track");

    const invalidPayloads = [
      {},
      { message: "   too short   " },
      { message: "x".repeat(INTAKE_MESSAGE_MAX_LENGTH + 1) },
      { message: 12345 },
    ];

    for (const payload of invalidPayloads) {
      const response = await POST(buildPostRequest(JSON.stringify(payload)));

      expect(response.status).toBe(400);

      const parsed = IntakeErrorResponseSchema.parse(await response.json());
      expect(parsed.error).toBe("Invalid request");
      expect(parsed.issues?.length).toBeGreaterThan(0);
      expect(parsed.issues?.[0]?.path).toEqual(["message"]);
    }

    expect(chatModelSpy).not.toHaveBeenCalled();
    expect(trackSpy).not.toHaveBeenCalled();
    expect(await listRequests()).toEqual([]);
  });

  test("POST returns 422 when triaged output fails CreateRequestSchema validation", async () => {
    const mockModel = createJsonMockModel({
      title: "T".repeat(125),
      body: "The label printer in dock B stopped printing shipping labels.",
      team: "operations",
      priority: "high",
    });

    vi.spyOn(chatModule, "chatModel").mockReturnValue(mockModel);
    const trackSpy = vi.spyOn(analyticsModule, "track");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await POST(
      buildPostRequest(
        JSON.stringify({
          message:
            "The label printer in dock B stopped printing shipping labels this morning.",
        }),
      ),
    );

    expect(response.status).toBe(422);

    const parsed = IntakeErrorResponseSchema.parse(await response.json());
    expect(parsed.error).toContain("validation");
    expect(parsed.issues?.length).toBeGreaterThan(0);
    expect(errorSpy).toHaveBeenCalled();
    expect(trackSpy).not.toHaveBeenCalled();
    expect(await listRequests()).toEqual([]);
  });

  test("POST returns 502 on upstream model errors and 504 on timeout", async () => {
    const trackSpy = vi.spyOn(analyticsModule, "track");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const failingModel = new MockLanguageModelV4({
      doGenerate: async () => {
        throw new Error("provider 503 unavailable");
      },
    });
    vi.spyOn(chatModule, "chatModel").mockReturnValue(failingModel);

    const upstreamResp = await POST(
      buildPostRequest(
        JSON.stringify({
          message:
            "Need help fixing the office shipping label printer in bay 2.",
        }),
      ),
    );

    expect(upstreamResp.status).toBe(502);
    const upstreamParsed = IntakeErrorResponseSchema.parse(
      await upstreamResp.json(),
    );
    expect(upstreamParsed.error).toContain("Upstream");

    const timeoutError = new Error("timed out");
    timeoutError.name = "TimeoutError";
    const timingOutModel = new MockLanguageModelV4({
      doGenerate: async () => {
        throw timeoutError;
      },
    });
    vi.spyOn(chatModule, "chatModel").mockReturnValue(timingOutModel);

    const timeoutResp = await POST(
      buildPostRequest(
        JSON.stringify({
          message:
            "Need help fixing the office shipping label printer in bay 2.",
        }),
      ),
    );

    expect(timeoutResp.status).toBe(504);
    const timeoutParsed = IntakeErrorResponseSchema.parse(
      await timeoutResp.json(),
    );
    expect(timeoutParsed.error).toContain("timed out");

    expect(errorSpy).toHaveBeenCalledTimes(2);
    expect(trackSpy).not.toHaveBeenCalled();
    expect(await listRequests()).toEqual([]);
  });
});
