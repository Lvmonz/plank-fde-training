import Anthropic from "@anthropic-ai/sdk";
import type {
  MessageParam,
  MessageStreamParams,
  Tool as AnthropicTool,
  ToolResultBlockParam,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages/messages";
import OpenAI from "openai";
import type {
  ChatCompletionCreateParamsStreaming,
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions/completions";
import type {
  FunctionTool,
  ResponseCreateParamsStreaming,
  ResponseFunctionToolCall,
  ResponseInputItem,
  ResponseOutputItem,
} from "openai/resources/responses/responses";

import {
  getConfig,
  normalizeAnthropicBaseUrl,
  normalizeOpenaiBaseUrl,
} from "@/lib/config";
import { toToolJsonSchema, type Tool } from "@/lib/tools";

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

export interface ToolCallRecord {
  readonly name: string;
  readonly input: unknown;
  readonly result: string;
  readonly isError: boolean;
}

export interface StreamEvents {
  text?: (delta: string) => void;
  tool?: (call: ToolCallRecord) => void;
}

export type StreamHandler = StreamEvents | ((delta: string) => void);

export interface Completion {
  model: string;
  system: string;
  messages: readonly ChatMessage[];
  tools?: readonly Tool[];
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
  stream(completion: Completion, events: StreamHandler): Promise<Usage>;
}

export interface ProviderOptions {
  apiKey?: string;
  baseURL?: string;
  fetch?: typeof globalThis.fetch;
}

export const MAX_TOOL_ROUNDS = 8;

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

const ALL_MODELS: readonly Model[] = [...ANTHROPIC_MODELS, ...OPENAI_MODELS];

function stripModelsPrefix(modelId: string): string {
  return modelId.trim().replace(/^models\//, "");
}

function resolveAnthropicModelId(modelId: string): string {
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
}

function resolveOpenaiModelId(modelId: string): string {
  const { openaiDefaultModel, openaiSmallModel } = getConfig();
  if (modelId === "gpt-5.4-mini" && openaiSmallModel) {
    return openaiSmallModel;
  }
  if (modelId === "gpt-5.4" && openaiDefaultModel) {
    return openaiDefaultModel;
  }
  return modelId;
}

export function priceOf(modelId: string): ModelPrice | undefined {
  const normalized = stripModelsPrefix(modelId);
  if (!normalized) {
    return undefined;
  }

  const anthropicResolved = stripModelsPrefix(
    resolveAnthropicModelId(normalized),
  );
  const openaiResolved = stripModelsPrefix(resolveOpenaiModelId(normalized));

  const targetId =
    anthropicResolved !== normalized
      ? anthropicResolved
      : openaiResolved !== normalized
        ? openaiResolved
        : normalized;

  const match = ALL_MODELS.find((entry) => entry.id === targetId);
  if (!match?.price) {
    return undefined;
  }

  return { input: match.price.input, output: match.price.output };
}

type AnthropicStreamParams = MessageStreamParams & {
  temperature?: number;
  top_p?: number;
};

type GeminiToolCall = ChatCompletionMessageFunctionToolCall & {
  extra_content?: unknown;
};

function normalizeStreamEvents(events: StreamHandler): StreamEvents {
  return typeof events === "function" ? { text: events } : events;
}

export async function runTool(
  tools: readonly Tool[],
  name: string,
  rawInput: unknown,
): Promise<ToolCallRecord> {
  const target = tools.find((entry) => entry.name === name);
  if (!target) {
    return {
      name,
      input: rawInput,
      result: `Error: Unknown tool "${name}".`,
      isError: true,
    };
  }

  let parsedInput: unknown = rawInput;
  if (typeof rawInput === "string") {
    try {
      parsedInput = JSON.parse(rawInput);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        name,
        input: rawInput,
        result: `Error: Invalid JSON arguments for tool "${name}": ${message}`,
        isError: true,
      };
    }
  }

  const validated = target.inputSchema.safeParse(parsedInput);
  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) =>
        issue.path.length > 0
          ? `${issue.path.join(".")}: ${issue.message}`
          : issue.message,
      )
      .join("; ");
    return {
      name,
      input: parsedInput,
      result: `Error: Invalid input for tool "${name}": ${details}`,
      isError: true,
    };
  }

  try {
    const result = await target.run(validated.data);
    return {
      name,
      input: validated.data,
      result,
      isError: false,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      name,
      input: validated.data,
      result: `Error: Tool "${name}" failed: ${message}`,
      isError: true,
    };
  }
}

function isGeminiDirectEndpoint(baseURL: string): boolean {
  return baseURL.includes("generativelanguage.googleapis.com");
}

export function anthropic(options?: ProviderOptions): Provider {
  let client: Anthropic | undefined;

  const resolveModel = resolveAnthropicModelId;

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
    async stream(completion, eventsOrOnText) {
      const sdk = getClient();
      const events = normalizeStreamEvents(eventsOrOnText);
      const model = resolveModel(completion.model);
      const registeredTools = completion.tools ?? [];
      const anthropicTools: AnthropicTool[] | undefined =
        registeredTools.length > 0
          ? registeredTools.map((registered) => ({
              name: registered.name,
              description: registered.description,
              input_schema: toToolJsonSchema(
                registered.inputSchema,
              ) as AnthropicTool.InputSchema,
              eager_input_streaming: true,
            }))
          : undefined;

      const messages: MessageParam[] = completion.messages.map((message) => ({
        role: message.role,
        content: message.content,
      }));
      const totalUsage: Usage = { inputTokens: 0, outputTokens: 0 };

      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const params: AnthropicStreamParams = {
          model,
          system: completion.system,
          messages,
          max_tokens: completion.maxTokens ?? DEFAULT_ANTHROPIC_MAX_TOKENS,
        };

        if (anthropicTools) {
          params.tools = anthropicTools;
        }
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
            events.text?.(textDelta);
          }
        });

        const finalMessage = await stream.finalMessage();
        totalUsage.inputTokens += finalMessage.usage.input_tokens;
        totalUsage.outputTokens += finalMessage.usage.output_tokens;

        if (finalMessage.stop_reason !== "tool_use") {
          break;
        }

        const toolUseBlocks = finalMessage.content.filter(
          (block): block is ToolUseBlock => block.type === "tool_use",
        );
        if (toolUseBlocks.length === 0 || round === MAX_TOOL_ROUNDS - 1) {
          break;
        }

        const records = await Promise.all(
          toolUseBlocks.map((block) =>
            runTool(registeredTools, block.name, block.input),
          ),
        );
        for (const record of records) {
          events.tool?.(record);
        }

        messages.push({
          role: "assistant",
          content: finalMessage.content as MessageParam["content"],
        });

        const toolResultBlocks: ToolResultBlockParam[] = toolUseBlocks.map(
          (block, index) => {
            const record = records[index];
            return {
              type: "tool_result",
              tool_use_id: block.id,
              content: record.result,
              ...(record.isError ? { is_error: true } : {}),
            };
          },
        );

        messages.push({
          role: "user",
          content: toolResultBlocks,
        });
      }

      return totalUsage;
    },
  };
}

export function openai(options?: ProviderOptions): Provider {
  let client: OpenAI | undefined;
  let resolvedBaseUrl = "";

  const resolveModel = resolveOpenaiModelId;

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
    async stream(completion, eventsOrOnText) {
      const { sdk, baseURL } = getClient();
      const events = normalizeStreamEvents(eventsOrOnText);
      const model = resolveModel(completion.model);
      const registeredTools = completion.tools ?? [];
      const totalUsage: Usage = { inputTokens: 0, outputTokens: 0 };

      if (isGeminiDirectEndpoint(baseURL)) {
        const chatTools: ChatCompletionTool[] | undefined =
          registeredTools.length > 0
            ? registeredTools.map((registered) => ({
                type: "function",
                function: {
                  name: registered.name,
                  description: registered.description,
                  parameters: toToolJsonSchema(registered.inputSchema),
                },
              }))
            : undefined;

        const chatMessages: ChatCompletionMessageParam[] = [
          { role: "system", content: completion.system },
          ...completion.messages.map((message) => ({
            role: message.role,
            content: message.content,
          })),
        ];

        for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
          const params: ChatCompletionCreateParamsStreaming = {
            model,
            messages: chatMessages,
            stream: true,
            stream_options: { include_usage: true },
          };

          if (chatTools) {
            params.tools = chatTools;
          }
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
          let roundUsage: Usage = { inputTokens: 0, outputTokens: 0 };
          let assistantText = "";
          let finishReason: string | null = null;
          const toolCallsByIndex = new Map<
            number,
            {
              id: string;
              name: string;
              arguments: string;
              extra_content?: unknown;
            }
          >();

          for await (const chunk of stream) {
            const choice = chunk.choices[0];
            if (choice) {
              const delta = choice.delta?.content;
              if (delta) {
                assistantText += delta;
                events.text?.(delta);
              }

              const deltaToolCalls = choice.delta?.tool_calls;
              if (deltaToolCalls) {
                for (let i = 0; i < deltaToolCalls.length; i += 1) {
                  const tc = deltaToolCalls[
                    i
                  ] as (typeof deltaToolCalls)[number] & {
                    extra_content?: unknown;
                  };
                  const slotIndex = tc.index ?? i;
                  let entry = toolCallsByIndex.get(slotIndex);
                  if (!entry) {
                    entry = { id: "", name: "", arguments: "" };
                    toolCallsByIndex.set(slotIndex, entry);
                  }
                  if (tc.id) {
                    entry.id = tc.id;
                  }
                  if (tc.function?.name) {
                    entry.name += tc.function.name;
                  }
                  if (tc.function?.arguments) {
                    entry.arguments += tc.function.arguments;
                  }
                  if (tc.extra_content !== undefined) {
                    entry.extra_content = tc.extra_content;
                  }
                }
              }

              if (choice.finish_reason) {
                finishReason = choice.finish_reason;
              }
            }

            if (chunk.usage) {
              roundUsage = {
                inputTokens: chunk.usage.prompt_tokens ?? 0,
                outputTokens: chunk.usage.completion_tokens ?? 0,
              };
            }
          }

          totalUsage.inputTokens += roundUsage.inputTokens;
          totalUsage.outputTokens += roundUsage.outputTokens;

          if (finishReason === "length") {
            break;
          }

          const orderedToolCalls: GeminiToolCall[] = Array.from(
            toolCallsByIndex.entries(),
          )
            .sort(([a], [b]) => a - b)
            .map(([, call], idx) => ({
              id: call.id || `call_${idx}`,
              type: "function" as const,
              function: {
                name: call.name,
                arguments: call.arguments,
              },
              ...(call.extra_content !== undefined
                ? { extra_content: call.extra_content }
                : {}),
            }));

          if (orderedToolCalls.length === 0 || round === MAX_TOOL_ROUNDS - 1) {
            break;
          }

          const records = await Promise.all(
            orderedToolCalls.map((call) =>
              runTool(
                registeredTools,
                call.function.name,
                call.function.arguments,
              ),
            ),
          );
          for (const record of records) {
            events.tool?.(record);
          }

          chatMessages.push({
            role: "assistant",
            content: assistantText || null,
            tool_calls: orderedToolCalls,
          });

          for (let i = 0; i < orderedToolCalls.length; i += 1) {
            chatMessages.push({
              role: "tool",
              tool_call_id: orderedToolCalls[i].id,
              content: records[i].result,
            });
          }
        }

        return totalUsage;
      }

      const responseTools: FunctionTool[] | undefined =
        registeredTools.length > 0
          ? registeredTools.map((registered) => ({
              type: "function",
              name: registered.name,
              description: registered.description,
              parameters: toToolJsonSchema(registered.inputSchema),
              strict: true,
            }))
          : undefined;

      const input: ResponseInputItem[] = completion.messages.map((message) => ({
        role: message.role,
        content: message.content,
      }));

      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const params: ResponseCreateParamsStreaming = {
          model,
          instructions: completion.system,
          input,
          stream: true,
        };

        if (responseTools) {
          params.tools = responseTools;
        }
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
        let roundStatus: "completed" | "incomplete" | "other" = "other";
        let roundOutput: ResponseOutputItem[] = [];

        for await (const event of stream) {
          if (event.type === "response.output_text.delta") {
            if (event.delta) {
              events.text?.(event.delta);
            }
          } else if (event.type === "response.completed") {
            roundStatus = "completed";
            roundOutput = event.response.output ?? [];
            totalUsage.inputTokens += event.response.usage?.input_tokens ?? 0;
            totalUsage.outputTokens += event.response.usage?.output_tokens ?? 0;
          } else if (event.type === "response.incomplete") {
            roundStatus = "incomplete";
            totalUsage.inputTokens += event.response.usage?.input_tokens ?? 0;
            totalUsage.outputTokens += event.response.usage?.output_tokens ?? 0;
          } else if (event.type === "response.failed") {
            throw new Error(
              event.response.error?.message || "OpenAI response failed",
            );
          }
        }

        if (roundStatus !== "completed") {
          break;
        }

        const functionCalls = roundOutput.filter(
          (item): item is ResponseFunctionToolCall =>
            item.type === "function_call",
        );
        if (functionCalls.length === 0 || round === MAX_TOOL_ROUNDS - 1) {
          break;
        }

        const records = await Promise.all(
          functionCalls.map((call) =>
            runTool(registeredTools, call.name, call.arguments),
          ),
        );
        for (const record of records) {
          events.tool?.(record);
        }

        input.push(...(roundOutput as ResponseInputItem[]));
        for (let i = 0; i < functionCalls.length; i += 1) {
          input.push({
            type: "function_call_output",
            call_id: functionCalls[i].call_id,
            output: records[i].result,
          });
        }
      }

      return totalUsage;
    },
  };
}
