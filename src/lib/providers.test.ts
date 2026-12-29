import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getConfig,
  normalizeAnthropicBaseUrl,
  normalizeOpenaiBaseUrl,
} from "@/lib/config";
import { anthropic, openai } from "@/lib/providers";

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
  const captured: CapturedRequest[] = [];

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

    return makeSseResponse(events);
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
});
