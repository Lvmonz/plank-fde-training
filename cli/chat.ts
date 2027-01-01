import { realpathSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

import { aiModel } from "../src/lib/chat";
import { investigate, type InvestigateOptions } from "../src/lib/investigate";
import {
  anthropic,
  openai,
  type Effort,
  type Model,
  type Provider,
  type ProviderName,
  type ToolCallRecord,
} from "../src/lib/providers";
import {
  research,
  type ResearchOptions,
  type ResearchSource,
} from "../src/lib/research";
import { Session, type CostSummary } from "../src/lib/session";
import type { Tool } from "../src/lib/tools";

const VALID_PROVIDERS: readonly ProviderName[] = ["anthropic", "openai"];
const VALID_EFFORTS: readonly Effort[] = ["low", "medium", "high"];

export interface ChatCliOptions {
  readonly provider: ProviderName;
  readonly model?: string;
  readonly effort?: Effort;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly help: boolean;
}

export interface ChatIo {
  readonly input: NodeJS.ReadableStream;
  readonly output: NodeJS.WritableStream;
  readonly errorOutput: NodeJS.WritableStream;
  readonly isTTY: boolean;
}

export interface RunChatOptions {
  readonly argv?: readonly string[];
  readonly providers?: Record<ProviderName, Provider>;
  readonly tools?: readonly Tool[];
  readonly researchOptions?: ResearchOptions;
  readonly investigateOptions?: InvestigateOptions;
  readonly io?: ChatIo;
}

const ANSI_DIM = "\x1b[2m";
const ANSI_RESET = "\x1b[0m";
const MAX_INVESTIGATE_TOOL_INPUT_CHARS = 160;

function serializeToolInput(input: unknown): string {
  if (typeof input === "string") {
    return input;
  }
  try {
    return JSON.stringify(input) ?? String(input);
  } catch {
    return String(input);
  }
}

export function formatToolCallEcho(
  call: ToolCallRecord,
  maxInputChars?: number,
): string {
  let serializedInput = serializeToolInput(call.input);
  if (maxInputChars !== undefined && serializedInput.length > maxInputChars) {
    serializedInput = `${serializedInput.slice(0, maxInputChars - 3)}...`;
  }
  return `${ANSI_DIM}[tool] ${call.name}(${serializedInput})${ANSI_RESET}`;
}

export function formatInvestigateThought(text: string): string {
  return `${ANSI_DIM}[thought] ${text}${ANSI_RESET}`;
}

function isProviderName(value: string): value is ProviderName {
  return (VALID_PROVIDERS as readonly string[]).includes(value);
}

function isEffort(value: string): value is Effort {
  return (VALID_EFFORTS as readonly string[]).includes(value);
}

export function formatCliUsage(): string {
  return [
    "Usage: pnpm chat [options]",
    "",
    "Options:",
    "  --provider <anthropic|openai>  Provider to use (default: anthropic)",
    "  --model <id>                   Model ID override",
    "  --effort <low|medium|high>     Reasoning effort level",
    "  --temperature <number>         Sampling temperature",
    "  --max-tokens <integer>         Maximum output tokens",
    "  -h, --help                     Show this help message",
  ].join("\n");
}

export function formatSlashHelp(): string {
  return [
    "Commands:",
    "  /model [provider] [model]  List available models/prices, or switch provider/model",
    "  /system [text]             Show or replace the current system prompt",
    "  /research <question>       Run 4-step cited research across policies and web",
    "  /investigate <question>    Run ReAct ticket investigation across policies and web",
    "  /cost                      Show cumulative tokens, USD cost, and unpriced models",
    "  /help                      Show this help message",
    "  /exit                      Exit the chat session",
  ].join("\n");
}

export function formatResearchStep(message: string): string {
  return `${ANSI_DIM}[research] ${message}${ANSI_RESET}`;
}

export function formatResearchSources(
  sources: readonly ResearchSource[],
): string {
  if (sources.length === 0) {
    return "Sources: none";
  }

  const lines = ["Sources:"];
  for (const source of sources) {
    const suffix = source.fallbackUsed ? " [snippet fallback]" : "";
    lines.push(
      `  [${source.id}] ${source.title} (${source.reference})${suffix}`,
    );
  }
  return lines.join("\n");
}

function formatModelPrice(model: Model): string {
  if (!model.price) {
    return "unpriced";
  }
  return `$${model.price.input} in / $${model.price.output} out per 1M tokens`;
}

export function formatModelCatalog(
  providers: Record<ProviderName, Provider>,
  session: Session,
): string {
  const lines: string[] = [
    `Current: ${session.provider.name} / ${session.model}`,
  ];

  for (const name of VALID_PROVIDERS) {
    const provider = providers[name];
    lines.push("", `${provider.name}:`);
    for (const model of provider.models) {
      const marker =
        session.provider.name === provider.name && session.model === model.id
          ? "*"
          : " ";
      lines.push(`  ${marker} ${model.id} (${formatModelPrice(model)})`);
    }
  }

  return lines.join("\n");
}

export function formatCostSummary(summary: CostSummary): string {
  const lines = [
    `Input tokens: ${summary.inputTokens}`,
    `Output tokens: ${summary.outputTokens}`,
    `Cost (USD): $${summary.usd.toFixed(6)}`,
  ];

  if (summary.unpricedModels.length > 0) {
    lines.push(`Unpriced models: ${summary.unpricedModels.join(", ")}`);
  }

  return lines.join("\n");
}

export function parseChatArgs(argv: readonly string[]): ChatCliOptions {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      provider: { type: "string" },
      model: { type: "string" },
      effort: { type: "string" },
      temperature: { type: "string" },
      "max-tokens": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    strict: true,
    allowPositionals: false,
  });

  if (values.help) {
    return { provider: "anthropic", help: true };
  }

  const rawProvider = values.provider?.trim() || "anthropic";
  if (!isProviderName(rawProvider)) {
    throw new Error(
      `Invalid --provider "${rawProvider}". Expected one of: ${VALID_PROVIDERS.join(", ")}.`,
    );
  }

  let model: string | undefined;
  if (values.model !== undefined) {
    model = values.model.trim();
    if (!model) {
      throw new Error("Invalid --model: value must be non-empty.");
    }
  }

  let effort: Effort | undefined;
  if (values.effort !== undefined) {
    const rawEffort = values.effort.trim();
    if (!isEffort(rawEffort)) {
      throw new Error(
        `Invalid --effort "${rawEffort}". Expected one of: ${VALID_EFFORTS.join(", ")}.`,
      );
    }
    effort = rawEffort;
  }

  let temperature: number | undefined;
  if (values.temperature !== undefined) {
    const rawTemperature = values.temperature.trim();
    const parsed = Number(rawTemperature);
    if (!rawTemperature || !Number.isFinite(parsed)) {
      throw new Error(
        `Invalid --temperature "${values.temperature}". Expected a finite number.`,
      );
    }
    temperature = parsed;
  }

  let maxTokens: number | undefined;
  if (values["max-tokens"] !== undefined) {
    const rawMaxTokens = values["max-tokens"].trim();
    const parsed = Number(rawMaxTokens);
    if (
      !/^\d+$/.test(rawMaxTokens) ||
      !Number.isSafeInteger(parsed) ||
      parsed <= 0
    ) {
      throw new Error(
        `Invalid --max-tokens "${values["max-tokens"]}". Expected a positive integer.`,
      );
    }
    maxTokens = parsed;
  }

  return {
    provider: rawProvider,
    model,
    effort,
    temperature,
    maxTokens,
    help: false,
  };
}

export type SlashCommandOutcome = "continue" | "exit";

export async function handleSlashCommand(
  line: string,
  session: Session,
  providers: Record<ProviderName, Provider>,
  output: NodeJS.WritableStream,
  errorOutput: NodeJS.WritableStream,
  researchOptions?: ResearchOptions,
  investigateOptions?: InvestigateOptions,
): Promise<SlashCommandOutcome> {
  const trimmed = line.trim();
  const spaceIndex = trimmed.search(/\s/);
  const command = spaceIndex === -1 ? trimmed : trimmed.slice(0, spaceIndex);
  const rest = spaceIndex === -1 ? "" : trimmed.slice(spaceIndex).trim();

  switch (command) {
    case "/exit":
      return "exit";

    case "/help":
      output.write(`${formatSlashHelp()}\n`);
      return "continue";

    case "/cost":
      output.write(`${formatCostSummary(session.cost())}\n`);
      return "continue";

    case "/system":
      if (!rest) {
        output.write(`${session.systemPrompt}\n`);
      } else {
        session.systemPrompt = rest;
        output.write("System prompt updated.\n");
      }
      return "continue";

    case "/research": {
      if (!rest) {
        errorOutput.write("Usage: /research <question>\n");
        return "continue";
      }

      let wroteText = false;
      let lastChar = "";

      try {
        const result = await research(
          rest,
          session.provider,
          {
            step(message) {
              if (wroteText && lastChar !== "\n") {
                output.write("\n");
                lastChar = "\n";
              }
              output.write(`${formatResearchStep(message)}\n`);
            },
            text(delta) {
              if (delta) {
                wroteText = true;
                lastChar = delta[delta.length - 1] ?? "";
                output.write(delta);
              }
            },
            spend(model, usage) {
              session.record(model, usage, session.provider);
            },
          },
          researchOptions,
        );

        if (wroteText && lastChar !== "\n") {
          output.write("\n");
        }
        output.write(`\n${formatResearchSources(result.sources)}\n`);
        output.write(
          `${ANSI_DIM}Research tokens: ${result.usage.inputTokens} in / ${result.usage.outputTokens} out${ANSI_RESET}\n`,
        );
      } catch (error: unknown) {
        if (wroteText && lastChar !== "\n") {
          output.write("\n");
        }
        const message = error instanceof Error ? error.message : String(error);
        errorOutput.write(`Error: ${message}\n`);
      }

      return "continue";
    }

    case "/investigate": {
      if (!rest) {
        errorOutput.write("Usage: /investigate <question>\n");
        return "continue";
      }

      try {
        const model =
          investigateOptions?.model ??
          aiModel(session.provider.name, session.model);
        const result = await investigate(rest, {
          ...investigateOptions,
          model,
          on: {
            thought(text) {
              investigateOptions?.on?.thought?.(text);
              output.write(`${formatInvestigateThought(text)}\n`);
            },
            tool(call) {
              investigateOptions?.on?.tool?.(call);
              output.write(
                `${formatToolCallEcho(call, MAX_INVESTIGATE_TOOL_INPUT_CHARS)}\n`,
              );
            },
          },
        });

        session.record(session.model, result.usage, session.provider);
        output.write(`\n${result.report}\n`);
        output.write(
          `${ANSI_DIM}Investigation (${result.stopped}, ${result.steps} steps, ${result.findings.length} findings): ${result.usage.inputTokens} in / ${result.usage.outputTokens} out ($${result.dollars.toFixed(6)})${ANSI_RESET}\n`,
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        errorOutput.write(`Error: ${message}\n`);
      }

      return "continue";
    }

    case "/model": {
      if (!rest) {
        output.write(`${formatModelCatalog(providers, session)}\n`);
        return "continue";
      }

      const parts = rest.split(/\s+/);
      if (parts.length === 1) {
        const [arg] = parts;
        if (isProviderName(arg)) {
          session.use(providers[arg]);
        } else {
          session.use(session.provider, arg);
        }
        output.write(
          `Switched to ${session.provider.name} / ${session.model}\n`,
        );
        return "continue";
      }

      if (parts.length === 2) {
        const [providerArg, modelArg] = parts;
        if (!isProviderName(providerArg)) {
          errorOutput.write(
            `Unknown provider "${providerArg}". Expected one of: ${VALID_PROVIDERS.join(", ")}.\n`,
          );
          return "continue";
        }
        session.use(providers[providerArg], modelArg);
        output.write(
          `Switched to ${session.provider.name} / ${session.model}\n`,
        );
        return "continue";
      }

      errorOutput.write("Usage: /model [provider] [model]\n");
      return "continue";
    }

    default:
      errorOutput.write(
        `Unknown command "${command}". Type /help to see available commands.\n`,
      );
      return "continue";
  }
}

export async function runChat(options: RunChatOptions = {}): Promise<void> {
  const io: ChatIo = options.io ?? {
    input: process.stdin,
    output: process.stdout,
    errorOutput: process.stderr,
    isTTY: Boolean(process.stdin.isTTY),
  };

  const parsed = parseChatArgs(options.argv ?? process.argv.slice(2));
  if (parsed.help) {
    io.output.write(`${formatCliUsage()}\n`);
    return;
  }

  const providers: Record<ProviderName, Provider> = options.providers ?? {
    anthropic: anthropic(),
    openai: openai(),
  };

  const session = new Session({
    provider: providers[parsed.provider],
    model: parsed.model,
    tools: options.tools,
    effort: parsed.effort,
    temperature: parsed.temperature,
    maxTokens: parsed.maxTokens,
  });

  const rl = createInterface({
    input: io.input,
    output: io.isTTY ? io.output : undefined,
    terminal: io.isTTY,
    prompt: "> ",
  });

  let closed = false;
  rl.on("close", () => {
    closed = true;
  });

  const promptIfInteractive = (): void => {
    if (io.isTTY && !closed) {
      rl.prompt();
    }
  };

  try {
    promptIfInteractive();

    for await (const rawLine of rl) {
      const trimmed = rawLine.trim();

      if (!trimmed) {
        promptIfInteractive();
        continue;
      }

      if (trimmed.startsWith("/")) {
        const outcome = await handleSlashCommand(
          trimmed,
          session,
          providers,
          io.output,
          io.errorOutput,
          options.researchOptions,
          options.investigateOptions,
        );
        if (outcome === "exit") {
          break;
        }
        promptIfInteractive();
        continue;
      }

      let wroteOutput = false;
      let lastChar = "";

      try {
        await session.send(trimmed, {
          text(delta) {
            if (delta) {
              wroteOutput = true;
              lastChar = delta[delta.length - 1] ?? "";
              io.output.write(delta);
            }
          },
          tool(call) {
            if (wroteOutput && lastChar !== "\n") {
              io.output.write("\n");
            }
            io.output.write(`${formatToolCallEcho(call)}\n`);
            wroteOutput = true;
            lastChar = "\n";
          },
        });
        if (!wroteOutput || lastChar !== "\n") {
          io.output.write("\n");
        }
      } catch (error: unknown) {
        if (wroteOutput && lastChar !== "\n") {
          io.output.write("\n");
        }
        const message = error instanceof Error ? error.message : String(error);
        io.errorOutput.write(`Error: ${message}\n`);
      }

      promptIfInteractive();
    }
  } finally {
    rl.close();
  }
}

function isDirectEntry(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    return pathToFileURL(realpathSync(entry)).href === import.meta.url;
  } catch {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  }
}

if (isDirectEntry()) {
  void runChat()
    .then(() => {
      process.exit(0);
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      process.stderr.write(`Error: ${message}\n`);
      process.exit(1);
    });
}
