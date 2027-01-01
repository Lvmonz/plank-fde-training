import {
  generateText,
  tool,
  type LanguageModel,
  type ModelMessage,
  type ToolResultPart,
  type ToolSet,
} from "ai";

import { priceOf, type ToolCallRecord, type Usage } from "@/lib/providers";
import type { Tool } from "@/lib/tools";

export { priceOf } from "@/lib/providers";

export interface AgentLimits {
  steps?: number;
  dollars?: number;
  seconds?: number;
}

export const DEFAULT_AGENT_LIMITS: Readonly<Required<AgentLimits>> = {
  steps: 15,
  dollars: 0.5,
  seconds: 120,
};

export type AgentStopReason = "answered" | "steps" | "dollars" | "time";

export interface AgentEvents {
  thought?: (text: string) => void;
  tool?: (call: ToolCallRecord) => void;
}

export interface AgentResult {
  answer: string;
  stopped: AgentStopReason;
  steps: number;
  usage: Usage;
  dollars: number;
  messages: ModelMessage[];
}

export interface RunAgentOptions {
  model: LanguageModel;
  system: string;
  task: string;
  tools: readonly Tool[];
  done?: string;
  limits?: AgentLimits;
  on?: AgentEvents;
}

const TOKENS_PER_MILLION = 1_000_000;
const DEADLINE_EXPIRED = Symbol("DEADLINE_EXPIRED");

type ToolOutcome =
  { kind: "ok"; value: string } | { kind: "error"; value: string };

function formatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function prefixError(message: string): string {
  return message.startsWith("Error:") ? message : `Error: ${message}`;
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return value;
}

function buildSdkTools(tools: readonly Tool[]): ToolSet | undefined {
  if (tools.length === 0) {
    return undefined;
  }

  const mapped: ToolSet = {};
  for (const entry of tools) {
    mapped[entry.name] = tool({
      description: entry.description,
      inputSchema: entry.inputSchema,
    });
  }
  return mapped;
}

export async function runAgent(options: RunAgentOptions): Promise<AgentResult> {
  const { model, system, task, tools, done, limits, on } = options;

  const maxSteps = normalizeLimit(limits?.steps, DEFAULT_AGENT_LIMITS.steps);
  const maxDollars = normalizeLimit(
    limits?.dollars,
    DEFAULT_AGENT_LIMITS.dollars,
  );
  const maxSeconds = normalizeLimit(
    limits?.seconds,
    DEFAULT_AGENT_LIMITS.seconds,
  );

  const deadline = Date.now() + maxSeconds * 1000;
  const messages: ModelMessage[] = [{ role: "user", content: task }];
  const usage: Usage = { inputTokens: 0, outputTokens: 0 };
  let dollars = 0;
  let steps = 0;

  if (maxSteps <= 0) {
    return { answer: "", stopped: "steps", steps, usage, dollars, messages };
  }
  if (maxDollars <= 0) {
    return { answer: "", stopped: "dollars", steps, usage, dollars, messages };
  }

  const sdkTools = buildSdkTools(tools);
  const toolMap = new Map<string, Tool>(
    tools.map((entry) => [entry.name, entry]),
  );

  for (let step = 0; step < maxSteps; step += 1) {
    if (Date.now() >= deadline) {
      return { answer: "", stopped: "time", steps, usage, dollars, messages };
    }

    const remainingModelMs = Math.max(1, Math.ceil(deadline - Date.now()));
    const signal = AbortSignal.timeout(remainingModelMs);
    let timedOut = false;
    let modelTimer: ReturnType<typeof setTimeout> | undefined;

    const modelPromise = generateText({
      model,
      instructions: system,
      messages,
      ...(sdkTools ? { tools: sdkTools } : {}),
      abortSignal: signal,
    });
    // Prevent unhandled rejections if the deadline timer wins before abort settles.
    modelPromise.catch(() => {});

    const modelTimeoutPromise = new Promise<typeof DEADLINE_EXPIRED>(
      (resolve) => {
        modelTimer = setTimeout(() => {
          timedOut = true;
          resolve(DEADLINE_EXPIRED);
        }, remainingModelMs);
      },
    );

    let result: Awaited<typeof modelPromise> | typeof DEADLINE_EXPIRED;
    try {
      result = await Promise.race([modelPromise, modelTimeoutPromise]);
    } catch (error) {
      if (timedOut || signal.aborted || Date.now() >= deadline) {
        return { answer: "", stopped: "time", steps, usage, dollars, messages };
      }
      throw error;
    } finally {
      if (modelTimer !== undefined) {
        clearTimeout(modelTimer);
      }
    }

    if (result === DEADLINE_EXPIRED) {
      return { answer: "", stopped: "time", steps, usage, dollars, messages };
    }

    steps += 1;

    const stepInput = result.usage.inputTokens ?? 0;
    const stepOutput = result.usage.outputTokens ?? 0;
    usage.inputTokens += stepInput;
    usage.outputTokens += stepOutput;

    const requestedId = typeof model === "string" ? model : model.modelId;
    const price = priceOf(requestedId) ?? priceOf(result.response.modelId);
    if (price) {
      dollars +=
        (stepInput * price.input + stepOutput * price.output) /
        TOKENS_PER_MILLION;
    }

    const assistantMessages = result.response.messages.filter(
      (message) => message.role === "assistant",
    );
    messages.push(...assistantMessages);

    if (result.toolCalls.length === 0) {
      return {
        answer: result.text,
        stopped: "answered",
        steps,
        usage,
        dollars,
        messages,
      };
    }

    const thought = result.text.trim();
    if (thought.length > 0) {
      on?.thought?.(thought);
    }

    const toolResults: ToolResultPart[] = [];
    let doneAnswer: string | undefined;

    for (const call of result.toolCalls) {
      if (Date.now() >= deadline) {
        return { answer: "", stopped: "time", steps, usage, dollars, messages };
      }

      if ("invalid" in call && call.invalid) {
        const errorMessage =
          "error" in call && call.error !== undefined
            ? prefixError(formatErrorMessage(call.error))
            : `Error: Invalid tool call for "${call.toolName}".`;
        const record: ToolCallRecord = {
          name: call.toolName,
          input: call.input,
          result: errorMessage,
          isError: true,
        };
        on?.tool?.(record);
        toolResults.push({
          type: "tool-result",
          toolCallId: call.toolCallId,
          toolName: call.toolName,
          output: { type: "error-text", value: record.result },
        });
        continue;
      }

      const target = toolMap.get(call.toolName);
      if (!target) {
        const record: ToolCallRecord = {
          name: call.toolName,
          input: call.input,
          result: `Error: Unknown tool "${call.toolName}".`,
          isError: true,
        };
        on?.tool?.(record);
        toolResults.push({
          type: "tool-result",
          toolCallId: call.toolCallId,
          toolName: call.toolName,
          output: { type: "error-text", value: record.result },
        });
        continue;
      }

      let parsedInput: unknown = call.input;
      if (typeof call.input === "string") {
        try {
          parsedInput = JSON.parse(call.input);
        } catch (error) {
          const record: ToolCallRecord = {
            name: call.toolName,
            input: call.input,
            result: `Error: Invalid JSON arguments for tool "${call.toolName}": ${formatErrorMessage(error)}`,
            isError: true,
          };
          on?.tool?.(record);
          toolResults.push({
            type: "tool-result",
            toolCallId: call.toolCallId,
            toolName: call.toolName,
            output: { type: "error-text", value: record.result },
          });
          continue;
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
        const record: ToolCallRecord = {
          name: call.toolName,
          input: parsedInput,
          result: `Error: Invalid input for tool "${call.toolName}": ${details}`,
          isError: true,
        };
        on?.tool?.(record);
        toolResults.push({
          type: "tool-result",
          toolCallId: call.toolCallId,
          toolName: call.toolName,
          output: { type: "error-text", value: record.result },
        });
        continue;
      }

      const remainingToolMs = Math.max(1, Math.ceil(deadline - Date.now()));
      let toolTimer: ReturnType<typeof setTimeout> | undefined;

      const toolPromise: Promise<ToolOutcome> = Promise.resolve()
        .then(() => target.run(validated.data))
        .then(
          (value): ToolOutcome => ({ kind: "ok", value }),
          (error): ToolOutcome => ({
            kind: "error",
            value: `Error: Tool "${call.toolName}" failed: ${formatErrorMessage(error)}`,
          }),
        );

      const toolTimeoutPromise = new Promise<typeof DEADLINE_EXPIRED>(
        (resolve) => {
          toolTimer = setTimeout(
            () => resolve(DEADLINE_EXPIRED),
            remainingToolMs,
          );
        },
      );

      let raced: ToolOutcome | typeof DEADLINE_EXPIRED;
      try {
        raced = await Promise.race([toolPromise, toolTimeoutPromise]);
      } finally {
        if (toolTimer !== undefined) {
          clearTimeout(toolTimer);
        }
      }

      if (raced === DEADLINE_EXPIRED) {
        return { answer: "", stopped: "time", steps, usage, dollars, messages };
      }

      const record: ToolCallRecord = {
        name: call.toolName,
        input: validated.data,
        result: raced.value,
        isError: raced.kind === "error",
      };
      on?.tool?.(record);
      toolResults.push({
        type: "tool-result",
        toolCallId: call.toolCallId,
        toolName: call.toolName,
        output:
          raced.kind === "error"
            ? { type: "error-text", value: record.result }
            : { type: "text", value: record.result },
      });

      if (!record.isError && done !== undefined && call.toolName === done) {
        doneAnswer = record.result;
      }
    }

    messages.push({
      role: "tool",
      content: toolResults,
    });

    if (doneAnswer !== undefined) {
      return {
        answer: doneAnswer,
        stopped: "answered",
        steps,
        usage,
        dollars,
        messages,
      };
    }

    if (dollars >= maxDollars) {
      return {
        answer: "",
        stopped: "dollars",
        steps,
        usage,
        dollars,
        messages,
      };
    }
  }

  return { answer: "", stopped: "steps", steps, usage, dollars, messages };
}
