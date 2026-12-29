import Anthropic from "@anthropic-ai/sdk";
import type { MessageStreamParams } from "@anthropic-ai/sdk/resources/messages/messages";
import OpenAI from "openai";
import type { ChatCompletionCreateParamsStreaming } from "openai/resources/chat/completions/completions";
import type { ResponseCreateParamsStreaming } from "openai/resources/responses/responses";

import {
  getConfig,
  normalizeAnthropicBaseUrl,
  normalizeOpenaiBaseUrl,
} from "@/lib/config";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ModelPrice {
  input: number;
  output: number;
}

export interface Model {
  id: string;
  price?: ModelPrice;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export type Effort = "low" | "medium" | "high";

export interface Completion {
  model: string;
  system: string;
  messages: readonly ChatMessage[];
  maxTokens?: number;
  effort?: Effort;
  temperature?: number;
  topP?: number;
  stopSequences?: readonly string[];
}

export type ProviderName = "anthropic" | "openai";

export interface Provider {
  readonly name: ProviderName;
  readonly models: readonly Model[];
  readonly resolveModel?: (modelId: string) => string;
  stream(
    completion: Completion,
    onText: (delta: string) => void,
  ): Promise<Usage>;
}

export interface ProviderOptions {
  apiKey?: string;
  baseURL?: string;
  fetch?: typeof globalThis.fetch;
}

const DEFAULT_ANTHROPIC_MAX_TOKENS = 4096;
const MAX_RETRIES = 3;

const ANTHROPIC_MODELS: readonly Model[] = [
  { id: "claude-sonnet-5-5", price: { input: 2, output: 10 } },
  { id: "claude-haiku-5-5", price: { input: 0.1, output: 0.5 } },
  { id: "claude-opus-5-5", price: { input: 4, output: 20 } },
  { id: "deepseek/deepseek-v4-pro", price: { input: 0.89, output: 1.507 } },
  { id: "deepseek/deepseek-v4.1-flash", price: { input: 0.05, output: 0.24 } },
];

const OPENAI_MODELS: readonly Model[] = [
  { id: "gpt-5.4", price: { input: 2.5, output: 15 } },
  { id: "gpt-5.4-mini", price: { input: 0.75, output: 4.5 } },
  { id: "gemini-4-neon", price: { input: 3, output: 15 } },
  { id: "gemini-helium", price: { input: 1.5, output: 7.5 } },
  { id: "gemini-3.8-flash", price: { input: 0.75, output: 3.75 } },
  { id: "gemini-3.5-flash-lite", price: { input: 0.3, output: 2.5 } },
];

type AnthropicStreamParams = MessageStreamParams & {
  temperature?: number;
  top_p?: number;
};

function isGeminiDirectEndpoint(baseURL: string): boolean {
  return baseURL.includes("generativelanguage.googleapis.com");
}

export function anthropic(options?: ProviderOptions): Provider {
  let client: Anthropic | undefined;

  const resolveModel = (modelId: string): string => {
    const { anthropicDefaultModel, anthropicSmallModel } = getConfig();
    if (modelId === "claude-haiku-5-5" && anthropicSmallModel) {
      return anthropicSmallModel;
    }
    if (
      (modelId === "claude-sonnet-5-5" || modelId === "claude-opus-5-5") &&
      anthropicDefaultModel
    ) {
      return anthropicDefaultModel;
    }
    return modelId;
  };

  const getClient = (): Anthropic => {
    if (client) {
      return client;
    }

    const config = getConfig();
    const key = (options?.apiKey ?? config.anthropicApiKey).trim();
    if (!key) {
      throw new Error(
        "ANTHROPIC_API_KEY is required to stream from the anthropic provider.",
      );
    }

    const baseURL = normalizeAnthropicBaseUrl(
      options?.baseURL ?? config.anthropicBaseUrl,
    );

    client = baseURL
      ? new Anthropic({
          apiKey: null,
          authToken: key,
          baseURL,
          fetch: options?.fetch,
          maxRetries: MAX_RETRIES,
        })
      : new Anthropic({
          apiKey: key,
          baseURL: null,
          fetch: options?.fetch,
          maxRetries: MAX_RETRIES,
        });

    return client;
  };

  return {
    name: "anthropic",
    models: ANTHROPIC_MODELS,
    resolveModel,
    async stream(completion, onText) {
      const sdk = getClient();
      const params: AnthropicStreamParams = {
        model: resolveModel(completion.model),
        system: completion.system,
        messages: completion.messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
        max_tokens: completion.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS,
      };

      if (completion.effort !== undefined) {
        params.output_config = { effort: completion.effort };
      }

      if (completion.stopSequences?.length) {
        params.stop_sequences = [...completion.stopSequences];
      }

      if (completion.topP !== undefined) {
        params.top_p = completion.topP;
      } else if (
        completion.temperature !== undefined &&
        completion.effort === undefined
      ) {
        params.temperature = completion.temperature;
      }

      const stream = sdk.messages.stream(params);
      stream.on("text", (textDelta) => {
        if (textDelta) {
          onText(textDelta);
        }
      });

      const finalMessage = await stream.finalMessage();
      return {
        inputTokens: finalMessage.usage.input_tokens,
        outputTokens: finalMessage.usage.output_tokens,
      };
    },
  };
}

export function openai(options?: ProviderOptions): Provider {
  let client: OpenAI | undefined;
  let resolvedBaseUrl = "";

  const resolveModel = (modelId: string): string => {
    const { openaiDefaultModel, openaiSmallModel } = getConfig();
    if (modelId === "gpt-5.4-mini" && openaiSmallModel) {
      return openaiSmallModel;
    }
    if (modelId === "gpt-5.4" && openaiDefaultModel) {
      return openaiDefaultModel;
    }
    return modelId;
  };

  const getClient = (): { sdk: OpenAI; baseURL: string } => {
    if (client) {
      return { sdk: client, baseURL: resolvedBaseUrl };
    }

    const config = getConfig();
    const key = (options?.apiKey ?? config.openaiApiKey).trim();
    if (!key) {
      throw new Error(
        "OPENAI_API_KEY is required to stream from the openai provider.",
      );
    }

    const baseURL = normalizeOpenaiBaseUrl(
      options?.baseURL ?? config.openaiBaseUrl,
    );

    client = new OpenAI({
      apiKey: key,
      baseURL: baseURL || null,
      fetch: options?.fetch,
      maxRetries: MAX_RETRIES,
    });
    resolvedBaseUrl = baseURL;

    return { sdk: client, baseURL: resolvedBaseUrl };
  };

  return {
    name: "openai",
    models: OPENAI_MODELS,
    resolveModel,
    async stream(completion, onText) {
      const { sdk, baseURL } = getClient();
      const model = resolveModel(completion.model);

      if (isGeminiDirectEndpoint(baseURL)) {
        const params: ChatCompletionCreateParamsStreaming = {
          model,
          messages: [
            { role: "system", content: completion.system },
            ...completion.messages.map((message) => ({
              role: message.role,
              content: message.content,
            })),
          ],
          stream: true,
          stream_options: { include_usage: true },
        };

        if (completion.maxTokens !== undefined) {
          params.max_completion_tokens = completion.maxTokens;
        }
        if (completion.effort !== undefined) {
          params.reasoning_effort = completion.effort;
        }
        if (completion.temperature !== undefined) {
          params.temperature = completion.temperature;
        }
        if (completion.topP !== undefined) {
          params.top_p = completion.topP;
        }
        if (completion.stopSequences?.length) {
          params.stop = [...completion.stopSequences];
        }

        const stream = await sdk.chat.completions.create(params);
        let usage: Usage = { inputTokens: 0, outputTokens: 0 };

        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta?.content;
          if (delta) {
            onText(delta);
          }
          if (chunk.usage) {
            usage = {
              inputTokens: chunk.usage.prompt_tokens ?? 0,
              outputTokens: chunk.usage.completion_tokens ?? 0,
            };
          }
        }

        return usage;
      }

      const params: ResponseCreateParamsStreaming = {
        model,
        instructions: completion.system,
        input: completion.messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
        stream: true,
      };

      if (completion.maxTokens !== undefined) {
        params.max_output_tokens = completion.maxTokens;
      }
      if (completion.effort !== undefined) {
        params.reasoning = { effort: completion.effort };
      }
      if (completion.temperature !== undefined) {
        params.temperature = completion.temperature;
      }
      if (completion.topP !== undefined) {
        params.top_p = completion.topP;
      }

      const stream = await sdk.responses.create(params);
      let usage: Usage = { inputTokens: 0, outputTokens: 0 };

      for await (const event of stream) {
        if (event.type === "response.output_text.delta") {
          if (event.delta) {
            onText(event.delta);
          }
        } else if (
          event.type === "response.completed" ||
          event.type === "response.incomplete"
        ) {
          usage = {
            inputTokens: event.response.usage?.input_tokens ?? 0,
            outputTokens: event.response.usage?.output_tokens ?? 0,
          };
        } else if (event.type === "response.failed") {
          throw new Error(
            event.response.error?.message || "OpenAI response failed",
          );
        }
      }

      return usage;
    },
  };
}
