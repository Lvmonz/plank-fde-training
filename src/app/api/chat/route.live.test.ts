import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { query } from "@/lib/db";
import { listMemories } from "@/lib/memory";
import { VISITOR_COOKIE_NAME } from "@/lib/visitor";

import { POST } from "./route";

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

describe("/api/chat route handler (live)", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "memory://");
  });

  afterEach(async () => {
    await query("DELETE FROM memories");
    vi.unstubAllEnvs();
  });

  it("streams a calculator tool call and exact answer on the small model", async () => {
    vi.stubEnv("CHAT_MODEL", "claude-haiku-5-5");

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: "live-chat-calc-test",
          messages: [
            {
              id: "msg-1",
              role: "user",
              parts: [{ type: "text", text: "What is 1234 * 5678?" }],
            },
          ],
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("x-vercel-ai-ui-message-stream")).toBe("v1");

    const rawBody = await response.text();
    const events = parseSseEvents(rawBody);

    const hasCalculatorCall = events.some(
      (event) =>
        event.type === "tool-input-available" &&
        event.toolName === "calculator",
    );
    const hasCalculatorOutput = events.some(
      (event) =>
        event.type === "tool-output-available" && event.output === "7006652",
    );
    const textReply = events
      .filter((event) => event.type === "text-delta")
      .map((event) => String(event.delta ?? ""))
      .join("");

    expect(hasCalculatorCall).toBe(true);
    expect(hasCalculatorOutput).toBe(true);
    expect(textReply.replaceAll(",", "")).toContain("7006652");
  });

  it("extracts and stores visitor memories after a chat turn on the small model", async () => {
    vi.stubEnv("CHAT_MODEL", "claude-haiku-5-5");
    const visitor = "live-chat-memory-visitor";

    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `${VISITOR_COOKIE_NAME}=${visitor}`,
        },
        body: JSON.stringify({
          id: "live-chat-memory-test",
          messages: [
            {
              id: "msg-1",
              role: "user",
              parts: [
                {
                  type: "text",
                  text: "Hi, I'm Elena from the procurement team and I always prefer short bulleted summaries.",
                },
              ],
            },
          ],
        }),
      }),
    );

    expect(response.status).toBe(200);
    await response.text();

    const stored = await listMemories(visitor);
    expect(stored.length).toBeGreaterThanOrEqual(1);
    expect(stored.length).toBeLessThanOrEqual(3);
  });
});
