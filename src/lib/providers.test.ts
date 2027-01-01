import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  getConfig,
  normalizeAnthropicBaseUrl,
  normalizeOpenaiBaseUrl,
} from "@/lib/config";
import {
  anthropic,
  MAX_TOOL_ROUNDS,
  openai,
  priceOf,
  runTool,
  type ToolCallRecord,
} from "@/lib/providers";
import { tool } from "@/lib/tools";

interface CapturedRequest {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

function makeSseResponse(events: string[]): Response {
  const payload = events.join("");
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(payload));
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream; charset=utf-8" },
  });
}

function createFakeFetch(events: string[]): {
  fetch: typeof globalThis.fetch;
  captured: CapturedRequest[];
} {
  return createSequenceFetch([events]);
}

function createSequenceFetch(rounds: string[][]): {
  fetch: typeof globalThis.fetch;
  captured: CapturedRequest[];
} {
  const captured: CapturedRequest[] = [];
  const queue = [...rounds];

  const fakeFetch: typeof globalThis.fetch = async (input, init) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const headers = new Headers(init?.headers);
    const rawBody = typeof init?.body === "string" ? init.body : "{}";
    captured.push({
      url,
      headers,
      body: JSON.parse(rawBody) as Record<string, unknown>,
    });

    const nextEvents = queue.shift();
    if (!nextEvents) {
      throw new Error(
        `Unexpected request #${captured.length}: no scripted SSE round remaining`,
      );
    }

    return makeSseResponse(nextEvents);
  };

  return { fetch: fakeFetch, captured };
}

function sse(event: string | null, data: unknown): string {
  const prefix = event ? `event: ${event}\n` : "";
  const body = typeof data === "string" ? data : JSON.stringify(data);
  return `${prefix}data: ${body}\n\n`;
}

describe("provider config normalization", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("strips trailing slashes and /v1 from ANTHROPIC_BASE_URL", () => {
    expect(normalizeAnthropicBaseUrl("https://openrouter.ai/api/")).toBe(
      "https://openrouter.ai/api",
    );
    expect(normalizeAnthropicBaseUrl("https://openrouter.ai/api/v1")).toBe(
      "https://openrouter.ai/api",
    );
    expect(normalizeAnthropicBaseUrl("https://openrouter.ai/api/v1/")).toBe(
      "https://openrouter.ai/api",
    );
    expect(normalizeAnthropicBaseUrl("  ")).toBe("");
    expect(normalizeAnthropicBaseUrl(undefined)).toBe("");
  });

  it("preserves or appends trailing slash for Gemini direct OPENAI_BASE_URL", () => {
    expect(
      normalizeOpenaiBaseUrl(
        "https://generativelanguage.googleapis.com/v1beta/openai",
      ),
    ).toBe("https://generativelanguage.googleapis.com/v1beta/openai/");
    expect(
      normalizeOpenaiBaseUrl(
        "https://generativelanguage.googleapis.com/v1beta/openai/",
      ),
    ).toBe("https://generativelanguage.googleapis.com/v1beta/openai/");
    expect(normalizeOpenaiBaseUrl("https://api.example.com/v1")).toBe(
      "https://api.example.com/v1",
    );
  });

  it("reads all provider environment variables through getConfig()", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-env");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://openrouter.ai/api/v1/");
    vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "deepseek/deepseek-v4-pro");
    vi.stubEnv("ANTHROPIC_SMALL_MODEL", "deepseek/deepseek-v4.1-flash");
    vi.stubEnv("OPENAI_API_KEY", "sk-oai-env");
    vi.stubEnv(
      "OPENAI_BASE_URL",
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );
    vi.stubEnv("OPENAI_DEFAULT_MODEL", "gemini-4-neon");
    vi.stubEnv("OPENAI_SMALL_MODEL", "gemini-helium");

    const cfg = getConfig();
    expect(cfg.anthropicApiKey).toBe("sk-ant-env");
    expect(cfg.anthropicBaseUrl).toBe("https://openrouter.ai/api");
    expect(cfg.anthropicDefaultModel).toBe("deepseek/deepseek-v4-pro");
    expect(cfg.anthropicSmallModel).toBe("deepseek/deepseek-v4.1-flash");
    expect(cfg.openaiApiKey).toBe("sk-oai-env");
    expect(cfg.openaiBaseUrl).toBe(
      "https://generativelanguage.googleapis.com/v1beta/openai/",
    );
    expect(cfg.openaiDefaultModel).toBe("gemini-4-neon");
    expect(cfg.openaiSmallModel).toBe("gemini-helium");
  });
});

describe("providers", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_BASE_URL", "");
    vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "");
    vi.stubEnv("ANTHROPIC_SMALL_MODEL", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("OPENAI_BASE_URL", "");
    vi.stubEnv("OPENAI_DEFAULT_MODEL", "");
    vi.stubEnv("OPENAI_SMALL_MODEL", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("models catalog & lazy initialization", () => {
    it("exposes expected models and public pricing without requiring API keys", () => {
      const ant = anthropic({ apiKey: "" });
      expect(ant.name).toBe("anthropic");
      expect(ant.models).toEqual([
        { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
        { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
        { id: "claude-opus-5-5", price: { input: 4, output: 20 } },
        {
          id: "deepseek/deepseek-v4-pro",
          price: { input: 0.89, output: 1.507 },
        },
        {
          id: "deepseek/deepseek-v4.1-flash",
          price: { input: 0.05, output: 0.24 },
        },
      ]);

      const oai = openai({ apiKey: "" });
      expect(oai.name).toBe("openai");
      expect(oai.models).toEqual([
        { id: "gpt-5.4", price: { input: 2.5, output: 15 } },
        { id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } },
        { id: "gemini-4-neon", price: { input: 3, output: 15 } },
        { id: "gemini-helium", price: { input: 1.5, output: 7.5 } },
        { id: "gemini-3.8-flash", price: { input: 0.75, output: 3.75 } },
        { id: "gemini-3.5-flash-lite", price: { input: 0.3, output: 2.5 } },
      ]);
    });

    it("throws clear error only when stream() is called without an API key", async () => {
      const ant = anthropic({ apiKey: "" });
      await expect(
        ant.stream(
          {
            model: "claude-sonnet-5-5",
            system: "sys",
            messages: [{ role: "user", content: "hi" }],
          },
          () => {},
        ),
      ).rejects.toThrow(/ANTHROPIC_API_KEY/);

      const oai = openai({ apiKey: "" });
      await expect(
        oai.stream(
          {
            model: "gpt-5.4",
            system: "sys",
            messages: [{ role: "user", content: "hi" }],
          },
          () => {},
        ),
      ).rejects.toThrow(/OPENAI_API_KEY/);
    });
  });

  describe("anthropic()", () => {
    const sampleAnthropicEvents = [
      sse("message_start", {
        type: "message_start",
        message: {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "claude-sonnet-5-5",
          content: [],
          stop_reason: null,
          stop_sequence: null,
          usage: { input_tokens: 120, output_tokens: 1 },
        },
      }),
      sse("content_block_start", {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      }),
      sse("content_block_delta", {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text: "Hello " },
      }),
      sse("content_block_delta", {
        type: "content_block_delta",
        index: 0,
        delta: { type: "text_delta", text: "WorkBot" },
      }),
      sse("content_block_stop", {
        type: "content_block_stop",
        index: 0,
      }),
      sse("message_delta", {
        type: "message_delta",
        delta: { stop_reason: "end_turn", stop_sequence: null },
        usage: { output_tokens: 42 },
      }),
      sse("message_stop", { type: "message_stop" }),
    ];

    it("streams text deltas in order and returns final usage with default max_tokens", async () => {
      const { fetch, captured } = createFakeFetch(sampleAnthropicEvents);
      const provider = anthropic({ apiKey: "sk-ant-test", fetch });

      const chunks: string[] = [];
      const usage = await provider.stream(
        {
          model: "claude-sonnet-5-5",
          system: "You are concise.",
          messages: [{ role: "user", content: "Say hi" }],
        },
        (delta) => chunks.push(delta),
      );

      expect(chunks).toEqual(["Hello ", "WorkBot"]);
      expect(usage).toEqual({ inputTokens: 120, outputTokens: 42 });
      expect(captured).toHaveLength(1);
      expect(captured[0].url).toBe("https://api.anthropic.com/v1/messages");
      expect(captured[0].body).toMatchObject({
        model: "claude-sonnet-5-5",
        system: "You are concise.",
        messages: [{ role: "user", content: "Say hi" }],
        max_tokens: 4096,
        stream: true,
      });
      expect(captured[0].body).not.toHaveProperty("temperature");
      expect(captured[0].body).not.toHaveProperty("top_p");
      expect(captured[0].body).not.toHaveProperty("output_config");
      expect(captured[0].body).not.toHaveProperty("stop_sequences");
    });

    it("uses Bearer authToken and normalized baseURL for OpenRouter-compatible gateways", async () => {
      const { fetch, captured } = createFakeFetch(sampleAnthropicEvents);
      const provider = anthropic({
        apiKey: "or-key-123",
        baseURL: "https://openrouter.ai/api/v1/",
        fetch,
      });

      await provider.stream(
        {
          model: "deepseek/deepseek-v4-pro",
          system: "sys",
          messages: [{ role: "user", content: "ping" }],
          maxTokens: 512,
          effort: "high",
          topP: 0.9,
          temperature: 0.7,
          stopSequences: ["END"],
        },
        () => {},
      );

      expect(captured).toHaveLength(1);
      expect(captured[0].url).toBe("https://openrouter.ai/api/v1/messages");
      expect(captured[0].headers.get("authorization")).toBe(
        "Bearer or-key-123",
      );
      expect(captured[0].headers.get("x-api-key")).toBeNull();
      expect(captured[0].body).toMatchObject({
        model: "deepseek/deepseek-v4-pro",
        max_tokens: 512,
        output_config: { effort: "high" },
        top_p: 0.9,
        stop_sequences: ["END"],
      });
      // temperature is omitted when topP or effort is set
      expect(captured[0].body).not.toHaveProperty("temperature");
    });

    it("forwards temperature only when explicitly provided without topP or effort", async () => {
      const { fetch: fetch1, captured: captured1 } = createFakeFetch(
        sampleAnthropicEvents,
      );
      await anthropic({ apiKey: "sk-ant-test", fetch: fetch1 }).stream(
        {
          model: "claude-sonnet-5-5",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
          temperature: 0.3,
          stopSequences: [],
        },
        () => {},
      );

      expect(captured1[0].body.temperature).toBe(0.3);
      expect(captured1[0].body).not.toHaveProperty("top_p");
      expect(captured1[0].body).not.toHaveProperty("stop_sequences");

      const { fetch: fetch2, captured: captured2 } = createFakeFetch(
        sampleAnthropicEvents,
      );
      await anthropic({ apiKey: "sk-ant-test", fetch: fetch2 }).stream(
        {
          model: "claude-sonnet-5-5",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
          temperature: 0.3,
          effort: "low",
        },
        () => {},
      );

      expect(captured2[0].body).not.toHaveProperty("temperature");
      expect(captured2[0].body.output_config).toEqual({ effort: "low" });
    });

    it("resolves standard Claude aliases from ANTHROPIC_DEFAULT_MODEL and ANTHROPIC_SMALL_MODEL", async () => {
      vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "deepseek/deepseek-v4-pro");
      vi.stubEnv("ANTHROPIC_SMALL_MODEL", "deepseek/deepseek-v4.1-flash");

      const { fetch, captured } = createFakeFetch(sampleAnthropicEvents);
      const provider = anthropic({ apiKey: "sk-ant-test", fetch });

      expect(provider.resolveModel?.("claude-sonnet-5-5")).toBe(
        "deepseek/deepseek-v4-pro",
      );
      expect(provider.resolveModel?.("claude-opus-5-5")).toBe(
        "deepseek/deepseek-v4-pro",
      );
      expect(provider.resolveModel?.("claude-haiku-5-5")).toBe(
        "deepseek/deepseek-v4.1-flash",
      );
      expect(provider.resolveModel?.("custom/model-id")).toBe(
        "custom/model-id",
      );

      await provider.stream(
        {
          model: "claude-haiku-5-5",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
        () => {},
      );

      expect(captured[0].body.model).toBe("deepseek/deepseek-v4.1-flash");
    });
  });

  describe("openai() — Responses API", () => {
    it("streams output_text deltas and extracts usage on response.completed", async () => {
      const { fetch, captured } = createFakeFetch([
        sse("response.output_text.delta", {
          type: "response.output_text.delta",
          delta: "Blue ",
        }),
        sse("response.output_text.delta", {
          type: "response.output_text.delta",
          delta: "sky",
        }),
        sse("response.completed", {
          type: "response.completed",
          response: {
            id: "resp_1",
            status: "completed",
            usage: { input_tokens: 80, output_tokens: 15 },
          },
        }),
      ]);

      const provider = openai({ apiKey: "sk-oai-test", fetch });
      const chunks: string[] = [];
      const usage = await provider.stream(
        {
          model: "gpt-5.4",
          system: "Be brief.",
          messages: [
            { role: "user", content: "Hi" },
            { role: "assistant", content: "Hello" },
            { role: "user", content: "Sky?" },
          ],
          maxTokens: 256,
          effort: "medium",
          temperature: 0.4,
          topP: 0.95,
        },
        (delta) => chunks.push(delta),
      );

      expect(chunks).toEqual(["Blue ", "sky"]);
      expect(usage).toEqual({ inputTokens: 80, outputTokens: 15 });
      expect(captured[0].url).toBe("https://api.openai.com/v1/responses");
      expect(captured[0].headers.get("authorization")).toBe(
        "Bearer sk-oai-test",
      );
      expect(captured[0].body).toEqual({
        model: "gpt-5.4",
        instructions: "Be brief.",
        input: [
          { role: "user", content: "Hi" },
          { role: "assistant", content: "Hello" },
          { role: "user", content: "Sky?" },
        ],
        stream: true,
        max_output_tokens: 256,
        reasoning: { effort: "medium" },
        temperature: 0.4,
        top_p: 0.95,
      });
    });

    it("omits optional sampling fields when not explicitly supplied", async () => {
      const { fetch, captured } = createFakeFetch([
        sse("response.completed", {
          type: "response.completed",
          response: {
            id: "resp_2",
            status: "completed",
            usage: { input_tokens: 10, output_tokens: 5 },
          },
        }),
      ]);

      const provider = openai({ apiKey: "sk-oai-test", fetch });
      await provider.stream(
        {
          model: "gpt-5.4",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
        () => {},
      );

      expect(captured[0].body).not.toHaveProperty("max_output_tokens");
      expect(captured[0].body).not.toHaveProperty("reasoning");
      expect(captured[0].body).not.toHaveProperty("temperature");
      expect(captured[0].body).not.toHaveProperty("top_p");
    });

    it("returns usage on response.incomplete (truncated response)", async () => {
      const { fetch } = createFakeFetch([
        sse("response.output_text.delta", {
          type: "response.output_text.delta",
          delta: "Partial",
        }),
        sse("response.incomplete", {
          type: "response.incomplete",
          response: {
            id: "resp_inc",
            status: "incomplete",
            usage: { input_tokens: 60, output_tokens: 32 },
          },
        }),
      ]);

      const provider = openai({ apiKey: "sk-oai-test", fetch });
      const chunks: string[] = [];
      const usage = await provider.stream(
        {
          model: "gpt-5.4",
          system: "sys",
          messages: [{ role: "user", content: "long answer" }],
          maxTokens: 32,
        },
        (delta) => chunks.push(delta),
      );

      expect(chunks).toEqual(["Partial"]);
      expect(usage).toEqual({ inputTokens: 60, outputTokens: 32 });
    });

    it("throws Error with event.response.error.message on response.failed", async () => {
      const { fetch } = createFakeFetch([
        sse("response.failed", {
          type: "response.failed",
          response: {
            id: "resp_fail",
            status: "failed",
            error: {
              code: "server_error",
              message: "Upstream model failure",
            },
          },
        }),
      ]);

      const provider = openai({ apiKey: "sk-oai-test", fetch });
      await expect(
        provider.stream(
          {
            model: "gpt-5.4",
            system: "sys",
            messages: [{ role: "user", content: "hi" }],
          },
          () => {},
        ),
      ).rejects.toThrow("Upstream model failure");
    });

    it("resolves standard OpenAI aliases from OPENAI_DEFAULT_MODEL and OPENAI_SMALL_MODEL", async () => {
      vi.stubEnv("OPENAI_DEFAULT_MODEL", "gemini-4-neon");
      vi.stubEnv("OPENAI_SMALL_MODEL", "gemini-helium");

      const { fetch, captured } = createFakeFetch([
        sse("response.completed", {
          type: "response.completed",
          response: {
            id: "resp_alias",
            status: "completed",
            usage: { input_tokens: 12, output_tokens: 3 },
          },
        }),
      ]);

      const provider = openai({ apiKey: "sk-oai-test", fetch });
      expect(provider.resolveModel?.("gpt-5.4")).toBe("gemini-4-neon");
      expect(provider.resolveModel?.("gpt-5.4-mini")).toBe("gemini-helium");
      expect(provider.resolveModel?.("gemini-3.8-flash")).toBe(
        "gemini-3.8-flash",
      );

      await provider.stream(
        {
          model: "gpt-5.4-mini",
          system: "sys",
          messages: [{ role: "user", content: "hi" }],
        },
        () => {},
      );

      expect(captured[0].body.model).toBe("gemini-helium");
    });
  });

  describe("openai() — Google Gemini direct endpoint", () => {
    const geminiEvents = [
      sse(null, {
        id: "chatcmpl-1",
        object: "chat.completion.chunk",
        choices: [
          { index: 0, delta: { content: "Gemini " }, finish_reason: null },
        ],
      }),
      sse(null, {
        id: "chatcmpl-1",
        object: "chat.completion.chunk",
        choices: [
          { index: 0, delta: { content: "direct" }, finish_reason: "stop" },
        ],
      }),
      sse(null, {
        id: "chatcmpl-1",
        object: "chat.completion.chunk",
        choices: [],
        usage: { prompt_tokens: 45, completion_tokens: 18, total_tokens: 63 },
      }),
      sse(null, "[DONE]"),
    ];

    it("uses /chat/completions with trailing slash preserved and omits unset optional params", async () => {
      const { fetch, captured } = createFakeFetch(geminiEvents);
      const provider = openai({
        apiKey: "gemini-key",
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
        fetch,
      });

      const chunks: string[] = [];
      const usage = await provider.stream(
        {
          model: "gemini-4-neon",
          system: "Answer concisely.",
          messages: [{ role: "user", content: "Hello" }],
          stopSequences: [],
        },
        (delta) => chunks.push(delta),
      );

      expect(chunks).toEqual(["Gemini ", "direct"]);
      expect(usage).toEqual({ inputTokens: 45, outputTokens: 18 });
      expect(captured).toHaveLength(1);
      expect(captured[0].url).toBe(
        "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      );
      expect(captured[0].body).toEqual({
        model: "gemini-4-neon",
        messages: [
          { role: "system", content: "Answer concisely." },
          { role: "user", content: "Hello" },
        ],
        stream: true,
        stream_options: { include_usage: true },
      });
      expect(captured[0].body).not.toHaveProperty("max_completion_tokens");
      expect(captured[0].body).not.toHaveProperty("reasoning_effort");
      expect(captured[0].body).not.toHaveProperty("temperature");
      expect(captured[0].body).not.toHaveProperty("top_p");
      expect(captured[0].body).not.toHaveProperty("stop");
    });

    it("forwards explicit optional parameters on Gemini direct endpoint", async () => {
      const { fetch, captured } = createFakeFetch(geminiEvents);
      const provider = openai({
        apiKey: "gemini-key",
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
        fetch,
      });

      await provider.stream(
        {
          model: "gemini-helium",
          system: "sys",
          messages: [{ role: "user", content: "go" }],
          maxTokens: 2048,
          effort: "low",
          temperature: 0.2,
          topP: 0.8,
          stopSequences: ["STOP"],
        },
        () => {},
      );

      expect(captured[0].body).toMatchObject({
        model: "gemini-helium",
        max_completion_tokens: 2048,
        reasoning_effort: "low",
        temperature: 0.2,
        top_p: 0.8,
        stop: ["STOP"],
      });
    });
  });

  describe("shared runTool() executor", () => {
    const addTool = tool({
      name: "add",
      description: "Add two numbers.",
      inputSchema: z.object({
        a: z.number(),
        b: z.number(),
      }),
      run({ a, b }) {
        return String(a + b);
      },
    });

    const boomTool = tool({
      name: "boom",
      description: "Always throws.",
      inputSchema: z.object({
        reason: z.string(),
      }),
      run({ reason }) {
        throw new Error(reason);
      },
    });

    it("returns structured error records instead of throwing for unknown tools, bad JSON, invalid schema, and runtime errors", async () => {
      const tools = [addTool, boomTool];

      const unknown = await runTool(tools, "missing_tool", { x: 1 });
      expect(unknown).toMatchObject({
        name: "missing_tool",
        isError: true,
      });
      expect(unknown.result).toContain('Unknown tool "missing_tool"');

      const badJson = await runTool(tools, "add", "{not-json");
      expect(badJson).toMatchObject({ name: "add", isError: true });
      expect(badJson.result).toContain("Invalid JSON arguments");

      const invalidInput = await runTool(tools, "add", '{"a":"nope","b":2}');
      expect(invalidInput).toMatchObject({ name: "add", isError: true });
      expect(invalidInput.result).toContain("Invalid input");

      const runtimeErr = await runTool(tools, "boom", { reason: "disk full" });
      expect(runtimeErr).toMatchObject({
        name: "boom",
        input: { reason: "disk full" },
        isError: true,
      });
      expect(runtimeErr.result).toContain("disk full");

      const ok = await runTool(tools, "add", '{"a":19,"b":23}');
      expect(ok).toEqual({
        name: "add",
        input: { a: 19, b: 23 },
        result: "42",
        isError: false,
      });
    });
  });

  describe("tool loop — Anthropic Messages API", () => {
    it("runs parallel tool calls, preserves order and is_error in a single user message, and sums multi-round usage", async () => {
      const executionOrder: string[] = [];
      const slowCalc = tool({
        name: "slow_calc",
        description: "Compute asynchronously.",
        inputSchema: z.object({ value: z.number() }),
        async run({ value }) {
          await new Promise((resolve) => setTimeout(resolve, 25));
          executionOrder.push("slow_calc");
          return String(value * 2);
        },
      });
      const failingTool = tool({
        name: "fail_fast",
        description: "Fails fast.",
        inputSchema: z.object({ tag: z.string() }),
        async run({ tag }) {
          executionOrder.push("fail_fast");
          throw new Error(`boom:${tag}`);
        },
      });

      const round1 = [
        sse("message_start", {
          type: "message_start",
          message: {
            id: "msg_r1",
            type: "message",
            role: "assistant",
            model: "claude-sonnet-5-5",
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 150, output_tokens: 1 },
          },
        }),
        sse("content_block_start", {
          type: "content_block_start",
          index: 0,
          content_block: {
            type: "tool_use",
            id: "toolu_1",
            name: "slow_calc",
            input: {},
          },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index: 0,
          delta: { type: "input_json_delta", partial_json: '{"value":' },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index: 0,
          delta: { type: "input_json_delta", partial_json: "21}" },
        }),
        sse("content_block_stop", { type: "content_block_stop", index: 0 }),
        sse("content_block_start", {
          type: "content_block_start",
          index: 1,
          content_block: {
            type: "tool_use",
            id: "toolu_2",
            name: "fail_fast",
            input: {},
          },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index: 1,
          delta: { type: "input_json_delta", partial_json: '{"tag":"x"}' },
        }),
        sse("content_block_stop", { type: "content_block_stop", index: 1 }),
        sse("message_delta", {
          type: "message_delta",
          delta: { stop_reason: "tool_use", stop_sequence: null },
          usage: { output_tokens: 40 },
        }),
        sse("message_stop", { type: "message_stop" }),
      ];

      const round2 = [
        sse("message_start", {
          type: "message_start",
          message: {
            id: "msg_r2",
            type: "message",
            role: "assistant",
            model: "claude-sonnet-5-5",
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 240, output_tokens: 1 },
          },
        }),
        sse("content_block_start", {
          type: "content_block_start",
          index: 0,
          content_block: { type: "text", text: "" },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: "Result is 42." },
        }),
        sse("content_block_stop", { type: "content_block_stop", index: 0 }),
        sse("message_delta", {
          type: "message_delta",
          delta: { stop_reason: "end_turn", stop_sequence: null },
          usage: { output_tokens: 12 },
        }),
        sse("message_stop", { type: "message_stop" }),
      ];

      const { fetch, captured } = createSequenceFetch([round1, round2]);
      const provider = anthropic({ apiKey: "sk-ant-test", fetch });

      const chunks: string[] = [];
      const seenTools: ToolCallRecord[] = [];
      const usage = await provider.stream(
        {
          model: "claude-sonnet-5-5",
          system: "Use tools.",
          messages: [
            { role: "user", content: "Double 21 and check fail_fast" },
          ],
          tools: [slowCalc, failingTool],
        },
        {
          text: (delta) => chunks.push(delta),
          tool: (call) => seenTools.push(call),
        },
      );

      expect(chunks).toEqual(["Result is 42."]);
      expect(usage).toEqual({ inputTokens: 390, outputTokens: 52 });
      // Parallel execution lets fail_fast finish before slow_calc
      expect(executionOrder).toEqual(["fail_fast", "slow_calc"]);
      // Reported tool records preserve tool_use request order
      expect(seenTools).toEqual([
        {
          name: "slow_calc",
          input: { value: 21 },
          result: "42",
          isError: false,
        },
        {
          name: "fail_fast",
          input: { tag: "x" },
          result: 'Error: Tool "fail_fast" failed: boom:x',
          isError: true,
        },
      ]);

      expect(captured).toHaveLength(2);
      expect(captured[0].body.tools).toEqual([
        {
          name: "slow_calc",
          description: "Compute asynchronously.",
          input_schema: {
            type: "object",
            properties: { value: { type: "number" } },
            required: ["value"],
            additionalProperties: false,
          },
          eager_input_streaming: true,
        },
        {
          name: "fail_fast",
          description: "Fails fast.",
          input_schema: {
            type: "object",
            properties: { tag: { type: "string" } },
            required: ["tag"],
            additionalProperties: false,
          },
          eager_input_streaming: true,
        },
      ]);

      const round2Messages = captured[1].body.messages as Array<{
        role: string;
        content: unknown;
      }>;
      expect(round2Messages).toHaveLength(3);
      expect(round2Messages[1].role).toBe("assistant");
      expect(round2Messages[1].content).toEqual([
        {
          type: "tool_use",
          id: "toolu_1",
          name: "slow_calc",
          input: { value: 21 },
        },
        {
          type: "tool_use",
          id: "toolu_2",
          name: "fail_fast",
          input: { tag: "x" },
        },
      ]);
      expect(round2Messages[2]).toEqual({
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_1",
            content: "42",
          },
          {
            type: "tool_result",
            tool_use_id: "toolu_2",
            content: 'Error: Tool "fail_fast" failed: boom:x',
            is_error: true,
          },
        ],
      });
    });

    it("never executes truncated tool_use blocks when stop_reason is max_tokens", async () => {
      const runSpy = vi.fn(() => "should-not-run");
      const calcTool = tool({
        name: "calculator",
        description: "Evaluate arithmetic.",
        inputSchema: z.object({ expression: z.string() }),
        run: runSpy,
      });

      const truncatedRound = [
        sse("message_start", {
          type: "message_start",
          message: {
            id: "msg_trunc",
            type: "message",
            role: "assistant",
            model: "claude-sonnet-5-5",
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 90, output_tokens: 1 },
          },
        }),
        sse("content_block_start", {
          type: "content_block_start",
          index: 0,
          content_block: {
            type: "tool_use",
            id: "toolu_trunc",
            name: "calculator",
            input: {},
          },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index: 0,
          delta: {
            type: "input_json_delta",
            partial_json: '{"expression": "1234 * 56',
          },
        }),
        sse("content_block_stop", { type: "content_block_stop", index: 0 }),
        sse("message_delta", {
          type: "message_delta",
          delta: { stop_reason: "max_tokens", stop_sequence: null },
          usage: { output_tokens: 16 },
        }),
        sse("message_stop", { type: "message_stop" }),
      ];

      const { fetch, captured } = createSequenceFetch([truncatedRound]);
      const provider = anthropic({ apiKey: "sk-ant-test", fetch });
      const onTool = vi.fn();

      const usage = await provider.stream(
        {
          model: "claude-sonnet-5-5",
          system: "sys",
          messages: [{ role: "user", content: "Calculate" }],
          tools: [calcTool],
          maxTokens: 16,
        },
        { tool: onTool },
      );

      expect(runSpy).not.toHaveBeenCalled();
      expect(onTool).not.toHaveBeenCalled();
      expect(captured).toHaveLength(1);
      expect(usage).toEqual({ inputTokens: 90, outputTokens: 16 });
    });

    it("stops after MAX_TOOL_ROUNDS when the model keeps requesting tools", async () => {
      const runSpy = vi.fn(() => "next");
      const pingTool = tool({
        name: "ping",
        description: "Ping.",
        inputSchema: z.object({ step: z.number() }),
        run: runSpy,
      });

      const makeToolRound = (idx: number) => [
        sse("message_start", {
          type: "message_start",
          message: {
            id: `msg_${idx}`,
            type: "message",
            role: "assistant",
            model: "claude-sonnet-5-5",
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 10, output_tokens: 1 },
          },
        }),
        sse("content_block_start", {
          type: "content_block_start",
          index: 0,
          content_block: {
            type: "tool_use",
            id: `toolu_${idx}`,
            name: "ping",
            input: {},
          },
        }),
        sse("content_block_delta", {
          type: "content_block_delta",
          index: 0,
          delta: {
            type: "input_json_delta",
            partial_json: JSON.stringify({ step: idx }),
          },
        }),
        sse("content_block_stop", { type: "content_block_stop", index: 0 }),
        sse("message_delta", {
          type: "message_delta",
          delta: { stop_reason: "tool_use", stop_sequence: null },
          usage: { output_tokens: 5 },
        }),
        sse("message_stop", { type: "message_stop" }),
      ];

      const rounds = Array.from({ length: MAX_TOOL_ROUNDS }, (_, i) =>
        makeToolRound(i),
      );
      const { fetch, captured } = createSequenceFetch(rounds);
      const provider = anthropic({ apiKey: "sk-ant-test", fetch });

      const usage = await provider.stream(
        {
          model: "claude-sonnet-5-5",
          system: "sys",
          messages: [{ role: "user", content: "loop" }],
          tools: [pingTool],
        },
        () => {},
      );

      expect(captured).toHaveLength(MAX_TOOL_ROUNDS);
      expect(runSpy).toHaveBeenCalledTimes(MAX_TOOL_ROUNDS - 1);
      expect(usage).toEqual({
        inputTokens: 10 * MAX_TOOL_ROUNDS,
        outputTokens: 5 * MAX_TOOL_ROUNDS,
      });
    });
  });

  describe("tool loop — OpenAI Responses API", () => {
    it("sets strict: true, preserves reasoning + function_call items, validates inputs with Zod, and appends function_call_output", async () => {
      const calcTool = tool({
        name: "calculator",
        description: "Compute arithmetic.",
        inputSchema: z.object({ expression: z.string().min(1) }),
        run({ expression }) {
          return expression === "6 * 7" ? "42" : "0";
        },
      });

      const reasoningItem = {
        id: "rs_1",
        type: "reasoning",
        summary: [{ type: "summary_text", text: "Need to multiply 6 and 7." }],
      };
      const validCallItem = {
        id: "fc_1",
        type: "function_call",
        call_id: "call_1",
        name: "calculator",
        arguments: '{"expression":"6 * 7"}',
        status: "completed",
      };
      const invalidCallItem = {
        id: "fc_2",
        type: "function_call",
        call_id: "call_2",
        name: "calculator",
        arguments: '{"expression":""}',
        status: "completed",
      };

      const round1 = [
        sse("response.completed", {
          type: "response.completed",
          response: {
            id: "resp_r1",
            status: "completed",
            output: [reasoningItem, validCallItem, invalidCallItem],
            usage: { input_tokens: 110, output_tokens: 35 },
          },
        }),
      ];

      const round2 = [
        sse("response.output_text.delta", {
          type: "response.output_text.delta",
          delta: "6 * 7 = 42.",
        }),
        sse("response.completed", {
          type: "response.completed",
          response: {
            id: "resp_r2",
            status: "completed",
            output: [],
            usage: { input_tokens: 180, output_tokens: 15 },
          },
        }),
      ];

      const { fetch, captured } = createSequenceFetch([round1, round2]);
      const provider = openai({ apiKey: "sk-oai-test", fetch });

      const chunks: string[] = [];
      const seenTools: ToolCallRecord[] = [];
      const usage = await provider.stream(
        {
          model: "gpt-5.4",
          system: "Use tools.",
          messages: [{ role: "user", content: "What is 6 * 7?" }],
          tools: [calcTool],
        },
        {
          text: (delta) => chunks.push(delta),
          tool: (call) => seenTools.push(call),
        },
      );

      expect(chunks).toEqual(["6 * 7 = 42."]);
      expect(usage).toEqual({ inputTokens: 290, outputTokens: 50 });
      expect(seenTools).toHaveLength(2);
      expect(seenTools[0]).toEqual({
        name: "calculator",
        input: { expression: "6 * 7" },
        result: "42",
        isError: false,
      });
      expect(seenTools[1]).toMatchObject({
        name: "calculator",
        isError: true,
      });
      expect(seenTools[1].result).toContain("Invalid input");

      expect(captured).toHaveLength(2);
      expect(captured[0].body.tools).toEqual([
        {
          type: "function",
          name: "calculator",
          description: "Compute arithmetic.",
          parameters: {
            type: "object",
            properties: {
              expression: { type: "string", minLength: 1 },
            },
            required: ["expression"],
            additionalProperties: false,
          },
          strict: true,
        },
      ]);

      expect(captured[1].body.input).toEqual([
        { role: "user", content: "What is 6 * 7?" },
        reasoningItem,
        validCallItem,
        invalidCallItem,
        {
          type: "function_call_output",
          call_id: "call_1",
          output: "42",
        },
        {
          type: "function_call_output",
          call_id: "call_2",
          output: seenTools[1].result,
        },
      ]);
    });

    it("never executes function_call items when response finishes as response.incomplete", async () => {
      const runSpy = vi.fn(() => "should-not-run");
      const calcTool = tool({
        name: "calculator",
        description: "Compute arithmetic.",
        inputSchema: z.object({ expression: z.string() }),
        run: runSpy,
      });

      const incompleteRound = [
        sse("response.incomplete", {
          type: "response.incomplete",
          response: {
            id: "resp_inc",
            status: "incomplete",
            output: [
              {
                id: "fc_trunc",
                type: "function_call",
                call_id: "call_trunc",
                name: "calculator",
                arguments: '{"expression":"1234 *',
                status: "incomplete",
              },
            ],
            usage: { input_tokens: 75, output_tokens: 20 },
          },
        }),
      ];

      const { fetch, captured } = createSequenceFetch([incompleteRound]);
      const provider = openai({ apiKey: "sk-oai-test", fetch });
      const onTool = vi.fn();

      const usage = await provider.stream(
        {
          model: "gpt-5.4",
          system: "sys",
          messages: [{ role: "user", content: "Calc" }],
          tools: [calcTool],
          maxTokens: 20,
        },
        { tool: onTool },
      );

      expect(runSpy).not.toHaveBeenCalled();
      expect(onTool).not.toHaveBeenCalled();
      expect(captured).toHaveLength(1);
      expect(usage).toEqual({ inputTokens: 75, outputTokens: 20 });
    });
  });

  describe("tool loop — Google Gemini direct endpoint", () => {
    it("aggregates streamed tool_calls by index, preserves extra_content thought_signature, handles stop finish_reason, and returns tool messages", async () => {
      const calcTool = tool({
        name: "calculator",
        description: "Evaluate arithmetic.",
        inputSchema: z.object({ expression: z.string() }),
        run({ expression }) {
          return expression === "1234 * 5678" ? "7006652" : "0";
        },
      });

      const extraContent = {
        google: {
          thought_signature: "sig_gemini_thought_token_001",
        },
      };

      const round1 = [
        sse(null, {
          id: "chatcmpl-r1",
          object: "chat.completion.chunk",
          choices: [
            {
              index: 0,
              delta: {
                role: "assistant",
                tool_calls: [
                  {
                    index: 0,
                    id: "call_gem_1",
                    type: "function",
                    function: {
                      name: "calculator",
                      arguments: '{"expression":',
                    },
                    extra_content: extraContent,
                  },
                ],
              },
              finish_reason: null,
            },
          ],
        }),
        sse(null, {
          id: "chatcmpl-r1",
          object: "chat.completion.chunk",
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    function: {
                      arguments: '"1234 * 5678"}',
                    },
                  },
                ],
              },
              finish_reason: "stop",
            },
          ],
        }),
        sse(null, {
          id: "chatcmpl-r1",
          object: "chat.completion.chunk",
          choices: [],
          usage: {
            prompt_tokens: 100,
            completion_tokens: 30,
            total_tokens: 130,
          },
        }),
        sse(null, "[DONE]"),
      ];

      const round2 = [
        sse(null, {
          id: "chatcmpl-r2",
          object: "chat.completion.chunk",
          choices: [
            {
              index: 0,
              delta: { content: "7,006,652" },
              finish_reason: "stop",
            },
          ],
        }),
        sse(null, {
          id: "chatcmpl-r2",
          object: "chat.completion.chunk",
          choices: [],
          usage: {
            prompt_tokens: 140,
            completion_tokens: 10,
            total_tokens: 150,
          },
        }),
        sse(null, "[DONE]"),
      ];

      const { fetch, captured } = createSequenceFetch([round1, round2]);
      const provider = openai({
        apiKey: "gemini-key",
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
        fetch,
      });

      const chunks: string[] = [];
      const seenTools: ToolCallRecord[] = [];
      const usage = await provider.stream(
        {
          model: "gemini-helium",
          system: "Use calculator.",
          messages: [{ role: "user", content: "What is 1234 * 5678?" }],
          tools: [calcTool],
        },
        {
          text: (delta) => chunks.push(delta),
          tool: (call) => seenTools.push(call),
        },
      );

      expect(chunks).toEqual(["7,006,652"]);
      expect(usage).toEqual({ inputTokens: 240, outputTokens: 40 });
      expect(seenTools).toEqual([
        {
          name: "calculator",
          input: { expression: "1234 * 5678" },
          result: "7006652",
          isError: false,
        },
      ]);

      expect(captured).toHaveLength(2);
      expect(captured[1].body.messages).toEqual([
        { role: "system", content: "Use calculator." },
        { role: "user", content: "What is 1234 * 5678?" },
        {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: "call_gem_1",
              type: "function",
              function: {
                name: "calculator",
                arguments: '{"expression":"1234 * 5678"}',
              },
              extra_content: extraContent,
            },
          ],
        },
        {
          role: "tool",
          tool_call_id: "call_gem_1",
          content: "7006652",
        },
      ]);
    });

    it("never executes tool_calls on Gemini direct endpoint when finish_reason is length", async () => {
      const runSpy = vi.fn(() => "should-not-run");
      const calcTool = tool({
        name: "calculator",
        description: "Evaluate arithmetic.",
        inputSchema: z.object({ expression: z.string() }),
        run: runSpy,
      });

      const truncatedRound = [
        sse(null, {
          id: "chatcmpl-trunc",
          object: "chat.completion.chunk",
          choices: [
            {
              index: 0,
              delta: {
                role: "assistant",
                tool_calls: [
                  {
                    index: 0,
                    id: "call_gem_trunc",
                    type: "function",
                    function: {
                      name: "calculator",
                      arguments: '{"expression":"1234 *',
                    },
                  },
                ],
              },
              finish_reason: "length",
            },
          ],
        }),
        sse(null, {
          id: "chatcmpl-trunc",
          object: "chat.completion.chunk",
          choices: [],
          usage: { prompt_tokens: 60, completion_tokens: 15, total_tokens: 75 },
        }),
        sse(null, "[DONE]"),
      ];

      const { fetch, captured } = createSequenceFetch([truncatedRound]);
      const provider = openai({
        apiKey: "gemini-key",
        baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
        fetch,
      });
      const onTool = vi.fn();

      const usage = await provider.stream(
        {
          model: "gemini-helium",
          system: "sys",
          messages: [{ role: "user", content: "Calc" }],
          tools: [calcTool],
          maxTokens: 15,
        },
        { tool: onTool },
      );

      expect(runSpy).not.toHaveBeenCalled();
      expect(onTool).not.toHaveBeenCalled();
      expect(captured).toHaveLength(1);
      expect(usage).toEqual({ inputTokens: 60, outputTokens: 15 });
    });
  });

  describe("priceOf", () => {
    it("looks up prices across Anthropic and OpenAI catalogs and strips leading models/ prefix", () => {
      expect(priceOf("claude-sonnet-5-5")).toEqual({ input: 2, output: 10 });
      expect(priceOf("gpt-5.4-mini")).toEqual({ input: 0.75, output: 4.5 });
      expect(priceOf("models/gemini-3.8-flash")).toEqual({
        input: 0.75,
        output: 3.75,
      });
      expect(priceOf("  models/deepseek/deepseek-v4.1-flash  ")).toEqual({
        input: 0.05,
        output: 0.24,
      });
      expect(priceOf("unknown-model")).toBeUndefined();
      expect(priceOf("   ")).toBeUndefined();
    });

    it("resolves Anthropic and OpenAI model alias overrides", () => {
      vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "deepseek/deepseek-v4-pro");
      vi.stubEnv("ANTHROPIC_SMALL_MODEL", "deepseek/deepseek-v4.1-flash");
      vi.stubEnv("OPENAI_DEFAULT_MODEL", "gemini-4-neon");
      vi.stubEnv("OPENAI_SMALL_MODEL", "gemini-3.5-flash-lite");

      expect(priceOf("claude-sonnet-5-5")).toEqual({
        input: 0.89,
        output: 1.507,
      });
      expect(priceOf("claude-haiku-5-5")).toEqual({
        input: 0.05,
        output: 0.24,
      });
      expect(priceOf("gpt-5.4")).toEqual({ input: 3, output: 15 });
      expect(priceOf("gpt-5.4-mini")).toEqual({ input: 0.3, output: 2.5 });
    });

    it("returns undefined when an alias resolves to an unpriced custom model", () => {
      vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "custom/unpriced-model");
      expect(priceOf("claude-sonnet-5-5")).toBeUndefined();
    });
  });
});
