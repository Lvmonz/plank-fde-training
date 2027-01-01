import { afterEach, describe, expect, it, vi } from "vitest";

import {
  aiModel,
  chatModel,
  chatTools,
  createGeminiCompatFetch,
} from "@/lib/chat";
import { getTools } from "@/lib/tools";

function sseResponse(lines: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`${lines.join("\n")}\n`));
      controller.close();
    },
  });

  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

describe("chat helpers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reads config dynamically on each chatModel call without top-level caching", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "ant-key");
    vi.stubEnv("OPENAI_API_KEY", "oai-key");

    const defaultAnthropic = chatModel();
    expect(typeof defaultAnthropic).toBe("object");
    expect(defaultAnthropic).toMatchObject({
      modelId: "claude-sonnet-5-5",
      provider: "anthropic.messages",
    });

    vi.stubEnv("ANTHROPIC_SMALL_MODEL", "deepseek/deepseek-v4.1-flash");
    const smallAnthropic = chatModel("small");
    expect(smallAnthropic).toMatchObject({
      modelId: "deepseek/deepseek-v4.1-flash",
      provider: "anthropic.messages",
    });

    vi.stubEnv("CHAT_PROVIDER", "openai");
    vi.stubEnv("CHAT_MODEL", "gpt-5.4");
    vi.stubEnv("OPENAI_DEFAULT_MODEL", "gemini-4-neon");
    vi.stubEnv(
      "OPENAI_BASE_URL",
      "https://generativelanguage.googleapis.com/v1beta/openai",
    );

    const geminiDefault = chatModel();
    expect(geminiDefault).toMatchObject({
      modelId: "gemini-4-neon",
      provider: "openai.chat",
    });
  });

  it("uses OpenAI Responses API by default and resolves small model aliases", () => {
    vi.stubEnv("OPENAI_API_KEY", "oai-key");
    vi.stubEnv("OPENAI_SMALL_MODEL", "gpt-5.4-mini-custom");
    vi.stubEnv("CHAT_PROVIDER", "openai");

    const smallOpenai = chatModel("small");
    expect(smallOpenai).toMatchObject({
      modelId: "gpt-5.4-mini-custom",
      provider: "openai.responses",
    });
  });

  it("configures Anthropic gateway with /v1 prefix and Bearer authToken when ANTHROPIC_BASE_URL is set", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "or-secret");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://openrouter.ai/api/");
    vi.stubEnv("ANTHROPIC_DEFAULT_MODEL", "deepseek/deepseek-v4-pro");

    const requests: Array<{ url: string; headers: Headers }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      requests.push({ url, headers: new Headers(init?.headers) });
      return new Response(
        JSON.stringify({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "deepseek/deepseek-v4-pro",
          content: [{ type: "text", text: "ok" }],
          stop_reason: "end_turn",
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const model = aiModel("anthropic", "claude-sonnet-5-5");
    if (typeof model === "string") {
      throw new Error("Expected a LanguageModelV4 instance");
    }

    expect(model.modelId).toBe("deepseek/deepseek-v4-pro");
    await model.doGenerate({
      prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
    });

    expect(requests).toHaveLength(1);
    expect(requests[0].url).toBe("https://openrouter.ai/api/v1/messages");
    expect(requests[0].headers.get("authorization")).toBe("Bearer or-secret");
    expect(requests[0].headers.get("x-api-key")).toBeNull();
  });

  it("patches missing Gemini tool_calls index and re-injects extra_content on follow-up requests", async () => {
    const sentBodies: string[] = [];
    const baseFetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      if (typeof init?.body === "string") {
        sentBodies.push(init.body);
      }
      if (sentBodies.length === 1) {
        return sseResponse([
          `data: ${JSON.stringify({
            id: "chatcmpl_1",
            choices: [
              {
                delta: {
                  role: "assistant",
                  tool_calls: [
                    {
                      id: "call_gem_1",
                      type: "function",
                      function: {
                        name: "calculator",
                        arguments: '{"expression":"2+2"}',
                      },
                      extra_content: {
                        google: { thought_signature: "sig_abc123" },
                      },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          })}`,
          "",
          "data: [DONE]",
          "",
        ]);
      }

      return sseResponse([
        `data: ${JSON.stringify({
          id: "chatcmpl_2",
          choices: [{ delta: { content: "4" }, finish_reason: "stop" }],
        })}`,
        "",
        "data: [DONE]",
        "",
      ]);
    });

    const compatFetch = createGeminiCompatFetch(baseFetch);

    const firstRes = await compatFetch(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      {
        method: "POST",
        body: JSON.stringify({
          model: "gemini-3.8-flash",
          messages: [{ role: "user", content: "2+2?" }],
        }),
      },
    );

    const firstText = await firstRes.text();
    const dataLine = firstText
      .split("\n")
      .find((line) => line.startsWith("data: {"));
    expect(dataLine).toBeDefined();
    const parsedChunk = JSON.parse(dataLine!.slice(6)) as {
      choices: Array<{ delta: { tool_calls: Array<{ index?: number }> } }>;
    };
    expect(parsedChunk.choices[0].delta.tool_calls[0].index).toBe(0);

    await compatFetch(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      {
        method: "POST",
        body: JSON.stringify({
          model: "gemini-3.8-flash",
          messages: [
            { role: "user", content: "2+2?" },
            {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_gem_1",
                  type: "function",
                  function: {
                    name: "calculator",
                    arguments: '{"expression":"2+2"}',
                  },
                },
              ],
            },
            { role: "tool", tool_call_id: "call_gem_1", content: "4" },
          ],
        }),
      },
    );

    expect(sentBodies).toHaveLength(2);
    const secondPayload = JSON.parse(sentBodies[1]) as {
      messages: Array<{
        role: string;
        tool_calls?: Array<{ id: string; extra_content?: unknown }>;
      }>;
    };
    const assistantMsg = secondPayload.messages.find(
      (msg) => msg.role === "assistant",
    );
    expect(assistantMsg?.tool_calls?.[0].extra_content).toEqual({
      google: { thought_signature: "sig_abc123" },
    });
  });

  it("caches Gemini extra_content from non-streaming application/json responses and re-injects it", async () => {
    const sentBodies: string[] = [];
    const baseFetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
      if (typeof init?.body === "string") {
        sentBodies.push(init.body);
      }
      if (sentBodies.length === 1) {
        return new Response(
          JSON.stringify({
            id: "chatcmpl_json_1",
            choices: [
              {
                message: {
                  role: "assistant",
                  content: null,
                  tool_calls: [
                    {
                      id: "call_json_1",
                      type: "function",
                      function: {
                        name: "calculator",
                        arguments: '{"expression":"6*7"}',
                      },
                      extra_content: {
                        google: { thought_signature: "sig_json_42" },
                      },
                    },
                  ],
                },
                finish_reason: "tool_calls",
              },
            ],
          }),
          {
            status: 200,
            headers: { "content-type": "application/json; charset=utf-8" },
          },
        );
      }

      if (sentBodies.length === 2) {
        return new Response("not-valid-json", {
          status: 500,
          headers: { "content-type": "application/json" },
        });
      }

      return new Response(
        JSON.stringify({
          id: "chatcmpl_json_3",
          choices: [
            {
              message: { role: "assistant", content: "42" },
              finish_reason: "stop",
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });

    const compatFetch = createGeminiCompatFetch(baseFetch);

    const firstRes = await compatFetch(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      {
        method: "POST",
        body: JSON.stringify({
          model: "gemini-3.8-flash",
          messages: [{ role: "user", content: "6*7?" }],
        }),
      },
    );

    const firstJson = (await firstRes.json()) as { id: string };
    expect(firstJson.id).toBe("chatcmpl_json_1");

    const badJsonRes = await compatFetch(
      "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      {
        method: "POST",
        body: JSON.stringify({
          model: "gemini-3.8-flash",
          messages: [
            { role: "user", content: "6*7?" },
            {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_json_1",
                  type: "function",
                  function: {
                    name: "calculator",
                    arguments: '{"expression":"6*7"}',
                  },
                },
              ],
            },
            { role: "tool", tool_call_id: "call_json_1", content: "42" },
          ],
        }),
      },
    );
    expect(badJsonRes.status).toBe(500);
    expect(await badJsonRes.text()).toBe("not-valid-json");

    expect(sentBodies).toHaveLength(2);
    const secondPayload = JSON.parse(sentBodies[1]) as {
      messages: Array<{
        role: string;
        tool_calls?: Array<{ id: string; extra_content?: unknown }>;
      }>;
    };
    const assistantMsg = secondPayload.messages.find(
      (msg) => msg.role === "assistant",
    );
    expect(assistantMsg?.tool_calls?.[0].extra_content).toEqual({
      google: { thought_signature: "sig_json_42" },
    });
  });

  it("maps the shared tool registry into an AI SDK ToolSet and executes tools", async () => {
    const tools = chatTools(getTools({ braveSearchKey: "" }));
    expect(Object.keys(tools).sort()).toEqual([
      "calculator",
      "read_url",
      "save_note",
    ]);

    const calc = tools.calculator;
    expect(calc.execute).toBeDefined();
    const output = await calc.execute!(
      { expression: "12 * 34" },
      { toolCallId: "tc_1", messages: [], context: {} },
    );
    expect(output).toBe("408");
  });
});
