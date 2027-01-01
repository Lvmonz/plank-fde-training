// Keep config first so empty *_BASE_URL env vars are cleared before AI SDK
// provider modules evaluate their top-level default instances.
import { getConfig } from "@/lib/config";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { tool, type LanguageModel, type ToolSet } from "ai";

import { anthropic, openai, type ProviderName } from "@/lib/providers";
import { getTools, type Tool as RegistryTool } from "@/lib/tools";

const DEFAULT_ANTHROPIC_AI_BASE_URL = "https://api.anthropic.com/v1";
const DEFAULT_OPENAI_AI_BASE_URL = "https://api.openai.com/v1";
const GEMINI_DIRECT_HOST = "generativelanguage.googleapis.com";
const MAX_CACHED_EXTRA_CONTENT = 500;

type GeminiDeltaToolCall = {
  index?: number;
  id?: string;
  extra_content?: unknown;
  [key: string]: unknown;
};

type GeminiStreamChunk = {
  choices?: Array<{
    delta?: {
      tool_calls?: GeminiDeltaToolCall[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};

type GeminiJsonResponse = {
  choices?: Array<{
    message?: {
      tool_calls?: GeminiDeltaToolCall[];
      [key: string]: unknown;
    };
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};

type OutgoingToolCall = {
  id?: string;
  extra_content?: unknown;
  [key: string]: unknown;
};

type OutgoingChatBody = {
  messages?: Array<{
    role?: string;
    tool_calls?: OutgoingToolCall[];
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};

function cacheExtraContent(
  cache: Map<string, unknown>,
  id: string,
  extraContent: unknown,
): void {
  if (cache.size >= MAX_CACHED_EXTRA_CONTENT && !cache.has(id)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(id, extraContent);
}

function injectCachedExtraContent(
  body: string,
  cache: Map<string, unknown>,
): string {
  if (cache.size === 0) {
    return body;
  }

  let parsed: OutgoingChatBody;
  try {
    parsed = JSON.parse(body) as OutgoingChatBody;
  } catch {
    return body;
  }

  if (!Array.isArray(parsed.messages)) {
    return body;
  }

  let mutated = false;
  for (const message of parsed.messages) {
    if (message.role !== "assistant" || !Array.isArray(message.tool_calls)) {
      continue;
    }
    for (const call of message.tool_calls) {
      if (
        typeof call.id === "string" &&
        call.extra_content === undefined &&
        cache.has(call.id)
      ) {
        call.extra_content = cache.get(call.id);
        mutated = true;
      }
    }
  }

  return mutated ? JSON.stringify(parsed) : body;
}

function transformGeminiSseLine(
  line: string,
  cache: Map<string, unknown>,
): string {
  if (!line.startsWith("data:")) {
    return line;
  }

  const payload = line.slice(5).trim();
  if (!payload || payload === "[DONE]") {
    return line;
  }

  let parsed: GeminiStreamChunk;
  try {
    parsed = JSON.parse(payload) as GeminiStreamChunk;
  } catch {
    return line;
  }

  if (!Array.isArray(parsed.choices)) {
    return line;
  }

  let mutated = false;
  for (const choice of parsed.choices) {
    const toolCalls = choice.delta?.tool_calls;
    if (!Array.isArray(toolCalls)) {
      continue;
    }
    for (let idx = 0; idx < toolCalls.length; idx += 1) {
      const tc = toolCalls[idx];
      if (typeof tc.index !== "number") {
        tc.index = idx;
        mutated = true;
      }
      if (typeof tc.id === "string" && tc.extra_content !== undefined) {
        cacheExtraContent(cache, tc.id, tc.extra_content);
      }
    }
  }

  return mutated ? `data: ${JSON.stringify(parsed)}` : line;
}

function cacheExtraContentFromJson(
  payload: unknown,
  cache: Map<string, unknown>,
): void {
  if (!payload || typeof payload !== "object") {
    return;
  }

  const parsed = payload as GeminiJsonResponse;
  if (!Array.isArray(parsed.choices)) {
    return;
  }

  for (const choice of parsed.choices) {
    const toolCalls = choice?.message?.tool_calls;
    if (!Array.isArray(toolCalls)) {
      continue;
    }
    for (const tc of toolCalls) {
      if (typeof tc?.id === "string" && tc.extra_content !== undefined) {
        cacheExtraContent(cache, tc.id, tc.extra_content);
      }
    }
  }
}

export function createGeminiCompatFetch(
  baseFetch: typeof globalThis.fetch = globalThis.fetch,
): typeof globalThis.fetch {
  const extraContentByToolCallId = new Map<string, unknown>();

  return async (input, init) => {
    let nextInit = init;
    if (typeof init?.body === "string") {
      const updatedBody = injectCachedExtraContent(
        init.body,
        extraContentByToolCallId,
      );
      if (updatedBody !== init.body) {
        nextInit = { ...init, body: updatedBody };
      }
    }

    const response = await baseFetch(input, nextInit);
    const contentType = (
      response.headers.get("content-type") ?? ""
    ).toLowerCase();

    if (contentType.includes("application/json")) {
      const payload = await response
        .clone()
        .json()
        .catch(() => null);
      cacheExtraContentFromJson(payload, extraContentByToolCallId);
      return response;
    }

    if (!response.body || !contentType.includes("text/event-stream")) {
      return response;
    }

    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = "";

    const transformed = response.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          buffer += decoder.decode(chunk, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          if (lines.length === 0) {
            return;
          }
          const rewritten = lines
            .map((line) => {
              const hasCarriageReturn = line.endsWith("\r");
              const clean = hasCarriageReturn ? line.slice(0, -1) : line;
              const updated = transformGeminiSseLine(
                clean,
                extraContentByToolCallId,
              );
              return hasCarriageReturn ? `${updated}\r` : updated;
            })
            .join("\n");
          controller.enqueue(encoder.encode(`${rewritten}\n`));
        },
        flush(controller) {
          buffer += decoder.decode();
          if (buffer.length > 0) {
            const updated = transformGeminiSseLine(
              buffer,
              extraContentByToolCallId,
            );
            controller.enqueue(encoder.encode(updated));
          }
        },
      }),
    );

    return new Response(transformed, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}

export function aiModel(
  providerName: ProviderName,
  modelId: string,
): LanguageModel {
  const config = getConfig();
  const provider = providerName === "openai" ? openai() : anthropic();
  const resolvedId = provider.resolveModel?.(modelId) ?? modelId;

  if (providerName === "anthropic") {
    if (config.anthropicBaseUrl) {
      return createAnthropic({
        authToken: config.anthropicApiKey,
        baseURL: `${config.anthropicBaseUrl}/v1`,
      })(resolvedId);
    }

    return createAnthropic({
      apiKey: config.anthropicApiKey,
      baseURL: DEFAULT_ANTHROPIC_AI_BASE_URL,
    })(resolvedId);
  }

  if (config.openaiBaseUrl.includes(GEMINI_DIRECT_HOST)) {
    return createOpenAI({
      apiKey: config.openaiApiKey,
      baseURL: config.openaiBaseUrl.replace(/\/+$/, ""),
      fetch: createGeminiCompatFetch(),
    }).chat(resolvedId);
  }

  return createOpenAI({
    apiKey: config.openaiApiKey,
    baseURL: config.openaiBaseUrl || DEFAULT_OPENAI_AI_BASE_URL,
  })(resolvedId);
}

export function chatModel(
  size: "default" | "small" = "default",
): LanguageModel {
  const config = getConfig();
  const provider = config.chatProvider === "openai" ? openai() : anthropic();
  const modelId =
    size === "small"
      ? provider.models[1].id
      : config.chatModel || provider.models[0].id;

  return aiModel(config.chatProvider, modelId);
}

export function chatTools(
  registryTools: readonly RegistryTool[] = getTools(),
): ToolSet {
  const mapped: ToolSet = {};

  for (const entry of registryTools) {
    mapped[entry.name] = tool({
      description: entry.description,
      inputSchema: entry.inputSchema,
      execute: async (input) => entry.run(input),
    });
  }

  return mapped;
}
